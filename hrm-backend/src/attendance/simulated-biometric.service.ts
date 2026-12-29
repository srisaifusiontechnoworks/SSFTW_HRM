import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  AttendanceCalculationService,
  type AttendanceCalculationResult,
} from './attendance-calculation.service.js';
import {
  CalendarAndLeaveEvaluationService,
  type CalendarLeaveEvaluationResult,
} from './calendar-leave-evaluation.service.js';
import {
  OvertimeEligibilityService,
  type OvertimeIntegrationPayload,
} from './overtime-eligibility.service.js';
import {
  PunchInterpretationService,
  type PunchInterpretationResult,
} from './punch-interpretation.service.js';
import {
  ShiftResolutionService,
  type ResolvedShiftContext,
} from './shift-resolution.service.js';

export interface SimulatedPunchInput {
  employeeId: string;
  biometricPin?: string;
  punchTimestamp: string;
  verificationMode?: 'PIN' | 'FINGERPRINT' | 'FACE' | 'CARD' | 'MANUAL_SIMULATION';
  reference?: string;
}

export interface SimulatedPunchResult {
  id: string;
  source: 'SIMULATED_DEVICE';
  employeeId: string;
  biometricPin: string;
  punchTimestamp: string;
  verificationMode: string;
  reference: string | null;
  enteredById: string;
  enteredByUsername: string;
  createdAt: string;
  processingStatus: 'SHIFT_RESOLVED' | 'SHIFT_UNASSIGNED' | 'SHIFT_AMBIGUOUS';
  shiftResolution: ResolvedShiftContext;
  punchInterpretation: PunchInterpretationResult;
  attendanceCalculation: AttendanceCalculationResult;
  calendarLeaveEvaluation: CalendarLeaveEvaluationResult;
  overtimeIntegration: OvertimeIntegrationPayload;
}

@Injectable()
export class SimulatedBiometricService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shiftResolutionService: ShiftResolutionService,
    private readonly punchInterpretationService: PunchInterpretationService,
    private readonly attendanceCalculationService: AttendanceCalculationService,
    private readonly calendarAndLeaveEvaluationService: CalendarAndLeaveEvaluationService,
    private readonly overtimeEligibilityService: OvertimeEligibilityService,
  ) {}

  async submitSimulatedPunch(
    actor: AuthenticatedUser,
    input: SimulatedPunchInput,
  ): Promise<SimulatedPunchResult> {
    if (actor.category !== 'HR') {
      throw new ForbiddenException(
        'Only HR users can submit simulated biometric punches',
      );
    }

    if (!input?.employeeId) {
      throw new BadRequestException('employeeId is required');
    }
    if (!input?.punchTimestamp) {
      throw new BadRequestException('punchTimestamp is required');
    }

    const parsedTimestamp = new Date(input.punchTimestamp);
    if (Number.isNaN(parsedTimestamp.getTime())) {
      throw new BadRequestException('Invalid punchTimestamp');
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: input.employeeId },
      select: { id: true, employeeCode: true, firstName: true, lastName: true },
    });
    if (!employee) {
      throw new NotFoundException(`Employee ${input.employeeId} not found`);
    }

    const shiftResolution = await this.shiftResolutionService.resolveForPunch(
      employee.id,
      parsedTimestamp,
    );

    const processingStatus =
      shiftResolution.status === 'RESOLVED'
        ? 'SHIFT_RESOLVED'
        : shiftResolution.status === 'AMBIGUOUS'
          ? 'SHIFT_AMBIGUOUS'
          : 'SHIFT_UNASSIGNED';

    const rawPayload = {
      source: 'SIMULATED_DEVICE' as const,
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      biometricPin: input.biometricPin?.trim() || employee.employeeCode,
      punchTimestamp: parsedTimestamp.toISOString(),
      verificationMode: input.verificationMode || 'MANUAL_SIMULATION',
      reference: input.reference?.trim() || null,
      enteredById: actor.id,
      enteredByUsername: actor.username,
      processingStatus,
      shiftResolution: {
        status: shiftResolution.status,
        reason: shiftResolution.reason ?? null,
        workDate: shiftResolution.workDate
          ? shiftResolution.workDate.toISOString().slice(0, 10)
          : null,
        assignmentSource: shiftResolution.assignmentSource,
        shift: shiftResolution.shift,
      },
    };

    const audit = await this.prisma.shiftAuditLog.create({
      data: {
        entityType: 'SIMULATED_BIOMETRIC_PUNCH',
        entityId: employee.id,
        action: 'SIMULATED_PUNCH_INGESTED',
        actorUserId: actor.id,
        actorRole: actor.category,
        reason: rawPayload.reference || 'Simulated biometric punch entry',
        newValue: rawPayload as never,
      },
    });

    const workDateStr = shiftResolution.workDate
      ? shiftResolution.workDate.toISOString().slice(0, 10)
      : null;

    let punchesForWorkDate: Array<{ id: string; punchTimestamp: Date }> = [
      { id: audit.id, punchTimestamp: parsedTimestamp },
    ];

    if (workDateStr && this.prisma.shiftAuditLog.findMany) {
      const priorLogs = await this.prisma.shiftAuditLog.findMany({
        where: {
          entityType: 'SIMULATED_BIOMETRIC_PUNCH',
          entityId: employee.id,
          action: 'SIMULATED_PUNCH_INGESTED',
        },
        orderBy: { createdAt: 'asc' },
      });
      const matched = priorLogs
        .filter((l) => {
          const val = l.newValue as Record<string, unknown> | null;
          const sr = val?.shiftResolution as Record<string, unknown> | undefined;
          return sr?.workDate === workDateStr && typeof val?.punchTimestamp === 'string';
        })
        .map((l) => {
          const val = l.newValue as Record<string, unknown>;
          return {
            id: l.id,
            punchTimestamp: new Date(String(val.punchTimestamp)),
          };
        });
      if (matched.length > 0) {
        punchesForWorkDate = matched;
      }
    }

    const gracePeriodMinutes =
      (await this.attendanceCalculationService.getCompanyGracePeriodMinutes?.()) ??
      0;
    const punchInterpretation =
      this.punchInterpretationService.interpretPunchesForShift(
        shiftResolution,
        punchesForWorkDate,
        gracePeriodMinutes,
      );
    const attendanceCalculation = this.attendanceCalculationService.calculate(
      shiftResolution,
      punchInterpretation,
      gracePeriodMinutes,
    );
    const calendarLeaveEvaluation =
      await this.calendarAndLeaveEvaluationService.evaluate(
        shiftResolution,
        attendanceCalculation,
      );
    const overtimeIntegration =
      this.overtimeEligibilityService.prepareOvertimeInput(
        shiftResolution,
        attendanceCalculation,
        calendarLeaveEvaluation,
      );

    if (shiftResolution.status === 'RESOLVED' && shiftResolution.workDate && this.prisma.attendance?.upsert) {
      const mappedStatus =
        calendarLeaveEvaluation.effectiveOutcome === 'ON_LEAVE'
          ? 'ON_LEAVE'
          : attendanceCalculation.status === 'HALF_DAY'
            ? 'HALF_DAY'
            : attendanceCalculation.lateCheckInMinutes > 0
              ? 'LATE'
              : 'PRESENT';

      await this.prisma.attendance.upsert({
        where: {
          employeeId_date: {
            employeeId: employee.id,
            date: shiftResolution.workDate,
          },
        },
        create: {
          employeeId: employee.id,
          date: shiftResolution.workDate,
          checkIn: attendanceCalculation.actualCheckIn
            ? new Date(attendanceCalculation.actualCheckIn)
            : null,
          checkOut: attendanceCalculation.actualCheckOut
            ? new Date(attendanceCalculation.actualCheckOut)
            : null,
          status: mappedStatus,
          notes: `Simulated biometric (${attendanceCalculation.status})${attendanceCalculation.exceptions.length ? ': ' + attendanceCalculation.exceptions.join(', ') : ''}`,
        },
        update: {
          checkIn: attendanceCalculation.actualCheckIn
            ? new Date(attendanceCalculation.actualCheckIn)
            : null,
          checkOut: attendanceCalculation.actualCheckOut
            ? new Date(attendanceCalculation.actualCheckOut)
            : null,
          status: mappedStatus,
          notes: `Simulated biometric (${attendanceCalculation.status})${attendanceCalculation.exceptions.length ? ': ' + attendanceCalculation.exceptions.join(', ') : ''}`,
        },
      });
    }

    return {
      id: audit.id,
      source: 'SIMULATED_DEVICE',
      employeeId: employee.id,
      biometricPin: rawPayload.biometricPin,
      punchTimestamp: rawPayload.punchTimestamp,
      verificationMode: rawPayload.verificationMode,
      reference: rawPayload.reference,
      enteredById: actor.id,
      enteredByUsername: actor.username,
      createdAt: audit.createdAt.toISOString(),
      processingStatus,
      shiftResolution,
      punchInterpretation,
      attendanceCalculation,
      calendarLeaveEvaluation,
      overtimeIntegration,
    };
  }

  async listSimulatedPunches(actor: AuthenticatedUser) {
    if (actor.category !== 'HR') {
      throw new ForbiddenException(
        'Only HR users can view simulated biometric punches',
      );
    }

    const logs = await this.prisma.shiftAuditLog.findMany({
      where: {
        entityType: 'SIMULATED_BIOMETRIC_PUNCH',
        action: 'SIMULATED_PUNCH_INGESTED',
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return logs.map((log) => ({
      id: log.id,
      createdAt: log.createdAt.toISOString(),
      ...(log.newValue as Record<string, unknown>),
    }));
  }
}
