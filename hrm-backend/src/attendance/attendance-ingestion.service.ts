import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { BUSINESS_TIMEZONE } from '../common/ist-time.js';
import {
  AttendanceStatus,
  PunchSource,
  PunchType,
  SundayWorkScope,
  SundayWorkStatus,
  UserCategory,
  UserStatus,
} from '../generated/prisma/client.js';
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

export interface NormalizedPunchEvent {
  employeeId?: string;
  employeeCode?: string;
  punchTime: Date;
  punchType: PunchType;
  source: PunchSource;
  deviceId?: string;
  notes?: string;
}

export interface RawPunchInput {
  employeeId?: string;
  employeeCode?: string;
  punchTimestamp: Date;
  source: PunchSource;
  punchType?: PunchType;
  deviceId?: string;
  externalEventId?: string;
  notes?: string;
  actorUserId?: string;
}

export interface RawPunchIngestionResult {
  attendance: unknown;
  punch: { id: string; punchTime: Date; punchType: PunchType; source: PunchSource };
  exception: 'SHIFT_NOT_ASSIGNED' | 'AMBIGUOUS_SHIFT' | 'AMBIGUOUS_PUNCH_SEQUENCE' | null;
  shiftResolution: ResolvedShiftContext | null;
  punchInterpretation: PunchInterpretationResult | null;
  attendanceCalculation: AttendanceCalculationResult | null;
  calendarLeaveEvaluation: CalendarLeaveEvaluationResult | null;
  overtimeIntegration: OvertimeIntegrationPayload | null;
}

export function normalizeUtcDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function getIstDateOnly(date: Date): Date {
  const istDateIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return new Date(`${istDateIso}T00:00:00.000Z`);
}

@Injectable()
export class AttendanceIngestionService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly shiftResolutionService?: ShiftResolutionService,
    @Optional() private readonly punchInterpretationService?: PunchInterpretationService,
    @Optional() private readonly attendanceCalculationService?: AttendanceCalculationService,
    @Optional() private readonly calendarAndLeaveEvaluationService?: CalendarAndLeaveEvaluationService,
    @Optional() private readonly overtimeEligibilityService?: OvertimeEligibilityService,
  ) {}

  /**
   * Device-independent punch ingestion used by manual check-in/out, CSV import,
   * and future biometric (e.g. ZKTeco) adapters.
   */
  async ingestPunch(event: NormalizedPunchEvent, actor?: AuthenticatedUser) {
    if (!event.employeeId && !event.employeeCode) {
      throw new BadRequestException('employeeId or employeeCode is required');
    }

    if (Number.isNaN(event.punchTime.getTime())) {
      throw new BadRequestException('Valid punchTime is required');
    }

    const employee = await this.prisma.employee.findUnique({
      where: event.employeeId
        ? { id: event.employeeId }
        : { employeeCode: event.employeeCode },
      select: {
        id: true,
        employeeCode: true,
        departmentId: true,
        user: {
          select: {
            status: true,
          },
        },
      },
    });

    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (actor?.category === UserCategory.SUPERVISOR) {
      const scopeIds = actor.departmentScopeIds ?? [];
      if (
        scopeIds.length === 0 ||
        !employee.departmentId ||
        !scopeIds.includes(employee.departmentId)
      ) {
        throw new ForbiddenException(
          'Access denied outside assigned department scope',
        );
      }
    }

    if (employee.user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException(
        'Cannot record attendance for an INACTIVE or SUSPENDED employee',
      );
    }

    const istDateIso = new Intl.DateTimeFormat('en-CA', {
      timeZone: BUSINESS_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(event.punchTime);
    const dateOnly = new Date(`${istDateIso}T00:00:00.000Z`);
    const isSunday = dateOnly.getUTCDay() === 0;

    return this.prisma.$transaction(async (tx) => {
      let isUnexpectedSundayPunch = false;
      if (isSunday && tx.sundayWorkProposal?.findFirst) {
        const approvedSunday = await tx.sundayWorkProposal.findFirst({
          where: {
            date: dateOnly,
            status: SundayWorkStatus.APPROVED,
            OR: [
              { scope: SundayWorkScope.ALL_EMPLOYEES },
              ...(employee.departmentId
                ? [
                    {
                      scope: SundayWorkScope.SELECTED_DEPARTMENTS,
                      departments: { some: { departmentId: employee.departmentId } },
                    },
                  ]
                : []),
            ],
          },
          select: { id: true },
        });
        isUnexpectedSundayPunch = !approvedSunday;
      } else if (isSunday) {
        isUnexpectedSundayPunch = true;
      }
      let attendance = await tx.attendance.findUnique({
        where: {
          employeeId_date: {
            employeeId: employee.id,
            date: dateOnly,
          },
        },
      });

      const existingExactPunch = await tx.attendancePunch.findUnique({
        where: {
          employeeId_punchTime_punchType: {
            employeeId: employee.id,
            punchTime: event.punchTime,
            punchType: event.punchType,
          },
        },
      });

      if (existingExactPunch) {
        throw new ConflictException('Duplicate attendance punch');
      }

      const allowRepeatedDev = process.env.NODE_ENV !== 'production';

      if (event.punchType === PunchType.CHECK_IN) {
        if (attendance?.checkIn && (!allowRepeatedDev || !attendance.checkOut)) {
          throw new ConflictException(
            'Employee has already checked in for this date',
          );
        }

        if (!attendance) {
          attendance = await tx.attendance.create({
            data: {
              employeeId: employee.id,
              date: dateOnly,
              checkIn: event.punchTime,
              status: AttendanceStatus.PRESENT,
              ...(isUnexpectedSundayPunch
                ? {
                    isUnexpectedSundayPunch: true,
                    notes:
                      event.notes ??
                      '[Unexpected Sunday Punch - Review Required]',
                  }
                : {}),
            },
          });
        } else {
          attendance = await tx.attendance.update({
            where: { id: attendance.id },
            data: {
              checkOut: null,
              ...(isUnexpectedSundayPunch ? { isUnexpectedSundayPunch: true } : {}),
            },
          });
        }
      } else {
        if (
          !attendance ||
          !attendance.checkIn ||
          (allowRepeatedDev && attendance.checkOut)
        ) {
          throw new BadRequestException(
            'Cannot check out without a valid check-in for this date',
          );
        }

        if (event.punchTime < attendance.checkIn) {
          throw new BadRequestException(
            'Check-out time cannot be earlier than check-in time',
          );
        }

        attendance = await tx.attendance.update({
          where: { id: attendance.id },
          data: { checkOut: event.punchTime },
        });
      }

      const punch = await tx.attendancePunch.create({
        data: {
          attendanceId: attendance.id,
          employeeId: employee.id,
          punchTime: event.punchTime,
          punchType: event.punchType,
          source: event.source,
          deviceId: event.deviceId ?? null,
          notes: event.notes ?? null,
        },
      });

      return { attendance, punch };
    });
  }

  /**
   * Common biometric-ready punch ingestion pipeline shared by HR manual entry
   * and future biometric devices. Preserves raw punches even when no confirmed
   * shift is assigned (flagging Shift Not Assigned without inventing shift calculations).
   */
  async ingestRawPunch(
    input: RawPunchInput,
    actor?: AuthenticatedUser,
  ): Promise<RawPunchIngestionResult> {
    if (!input.employeeId && !input.employeeCode) {
      throw new BadRequestException('employeeId or employeeCode is required');
    }
    if (Number.isNaN(input.punchTimestamp.getTime())) {
      throw new BadRequestException('Valid punchTimestamp is required');
    }

    const employee = await this.prisma.employee.findUnique({
      where: input.employeeId
        ? { id: input.employeeId }
        : { employeeCode: input.employeeCode },
      select: {
        id: true,
        employeeCode: true,
        departmentId: true,
        user: { select: { status: true } },
      },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (actor?.category === UserCategory.SUPERVISOR) {
      const scopeIds = actor.departmentScopeIds ?? [];
      if (
        scopeIds.length === 0 ||
        !employee.departmentId ||
        !scopeIds.includes(employee.departmentId)
      ) {
        throw new ForbiddenException(
          'Access denied outside assigned department scope',
        );
      }
    }

    if (employee.user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException(
        'Cannot record attendance for an INACTIVE or SUSPENDED employee',
      );
    }

    const shiftResolution = this.shiftResolutionService
      ? await this.shiftResolutionService.resolveForPunch(
          employee.id,
          input.punchTimestamp,
        )
      : null;

    const workDate =
      shiftResolution?.status === 'RESOLVED' && shiftResolution.workDate
        ? shiftResolution.workDate
        : getIstDateOnly(input.punchTimestamp);

    return this.prisma.$transaction(async (tx) => {
      if (input.punchType) {
        const existingExact = await tx.attendancePunch.findUnique({
          where: {
            employeeId_punchTime_punchType: {
              employeeId: employee.id,
              punchTime: input.punchTimestamp,
              punchType: input.punchType,
            },
          },
        });
        if (existingExact) {
          throw new ConflictException('Duplicate attendance punch');
        }
      } else if (tx.attendancePunch?.findFirst) {
        const existingByTime = await tx.attendancePunch.findFirst({
          where: {
            employeeId: employee.id,
            punchTime: input.punchTimestamp,
          },
        });
        if (existingByTime) {
          throw new ConflictException('Duplicate attendance punch');
        }
      }

      if (input.externalEventId && tx.attendancePunch?.findFirst) {
        const existingExternal = await tx.attendancePunch.findFirst({
          where: {
            employeeId: employee.id,
            notes: { contains: `[EXT:${input.externalEventId}]` },
          },
        });
        if (existingExternal) {
          throw new ConflictException('Duplicate external punch event');
        }
      }

      let attendance = await tx.attendance.findUnique({
        where: { employeeId_date: { employeeId: employee.id, date: workDate } },
      });

      const isShiftResolved = shiftResolution?.status === 'RESOLVED';
      const isAmbiguousShift = shiftResolution?.status === 'AMBIGUOUS';

      const baseNote = input.notes?.trim() || '';
      const extTag = input.externalEventId ? `[EXT:${input.externalEventId}]` : '';
      const punchNote = [baseNote, extTag].filter(Boolean).join(' ') || null;

      if (!attendance) {
        attendance = await tx.attendance.create({
          data: {
            employeeId: employee.id,
            date: workDate,
            checkIn:
              input.punchType === PunchType.CHECK_OUT
                ? null
                : input.punchTimestamp,
            checkOut:
              input.punchType === PunchType.CHECK_OUT
                ? input.punchTimestamp
                : null,
            status: AttendanceStatus.PRESENT,
            notes: !isShiftResolved
              ? isAmbiguousShift
                ? '[AMBIGUOUS_SHIFT] Multiple active shifts — HR reconciliation required.'
                : '[SHIFT_NOT_ASSIGNED] Shift Not Assigned — raw punches preserved; shift-dependent calculations deferred.'
              : baseNote || null,
          },
        });
      }

      const existingPunches = tx.attendancePunch?.findMany
        ? await tx.attendancePunch.findMany({
            where: { attendanceId: attendance.id },
            orderBy: { punchTime: 'asc' },
          })
        : [];

      const resolvedPunchType =
        input.punchType ??
        (existingPunches.length === 0 ? PunchType.CHECK_IN : PunchType.CHECK_OUT);

      const punch = await tx.attendancePunch.create({
        data: {
          attendanceId: attendance.id,
          employeeId: employee.id,
          punchTime: input.punchTimestamp,
          punchType: resolvedPunchType,
          source: input.source,
          deviceId: input.deviceId ?? null,
          notes: punchNote,
        },
      });

      if (!isShiftResolved || !this.punchInterpretationService || !this.attendanceCalculationService) {
        const nextCheckIn =
          attendance.checkIn ??
          (resolvedPunchType === PunchType.CHECK_IN ? input.punchTimestamp : null);
        const nextCheckOut =
          resolvedPunchType === PunchType.CHECK_OUT
            ? input.punchTimestamp
            : attendance.checkOut;

        const unassignedMsg = isAmbiguousShift
          ? '[AMBIGUOUS_SHIFT] Multiple active shifts — HR reconciliation required.'
          : '[SHIFT_NOT_ASSIGNED] Shift Not Assigned — raw punches preserved; shift-dependent calculations deferred.';
        const mergedNotes = [unassignedMsg, baseNote].filter(Boolean).join(' | ');

        attendance = await tx.attendance.update({
          where: { id: attendance.id },
          data: {
            checkIn: nextCheckIn,
            checkOut: nextCheckOut,
            notes: mergedNotes,
          },
        });

        return {
          attendance,
          punch,
          exception: isAmbiguousShift ? 'AMBIGUOUS_SHIFT' : 'SHIFT_NOT_ASSIGNED',
          shiftResolution,
          punchInterpretation: null,
          attendanceCalculation: null,
          calendarLeaveEvaluation: null,
          overtimeIntegration: null,
        };
      }

      const gracePeriodMinutes =
        (await this.attendanceCalculationService.getCompanyGracePeriodMinutes?.()) ??
        0;

      const isExplicitManualMode =
        input.source === PunchSource.MANUAL && Boolean(input.punchType);

      let punchInterpretation: PunchInterpretationResult;
      if (isExplicitManualMode) {
        const allManualPunches = [
          ...existingPunches.map((p) => ({
            id: p.id,
            punchTime: p.punchTime,
            punchType:
              ((p as { punchType?: PunchType }).punchType ??
                PunchType.CHECK_IN) as 'CHECK_IN' | 'CHECK_OUT',
          })),
          {
            id: punch.id,
            punchTime: punch.punchTime,
            punchType: punch.punchType as 'CHECK_IN' | 'CHECK_OUT',
          },
        ];
        punchInterpretation =
          this.punchInterpretationService.interpretExplicitManualPunches(
            shiftResolution,
            allManualPunches,
          );
      } else {
        const allRawPunches = [
          ...existingPunches.map((p) => ({
            id: p.id,
            punchTimestamp: p.punchTime,
          })),
          { id: punch.id, punchTimestamp: punch.punchTime },
        ];
        punchInterpretation =
          this.punchInterpretationService.interpretPunchesForShift(
            shiftResolution,
            allRawPunches,
            gracePeriodMinutes,
          );
      }

      const attendanceCalculation = this.attendanceCalculationService.calculate(
        shiftResolution,
        punchInterpretation,
        gracePeriodMinutes,
      );
      const calendarLeaveEvaluation = this.calendarAndLeaveEvaluationService
        ? await this.calendarAndLeaveEvaluationService.evaluate(
            shiftResolution,
            attendanceCalculation,
          )
        : null;
      const overtimeIntegration =
        calendarLeaveEvaluation && this.overtimeEligibilityService
          ? this.overtimeEligibilityService.prepareOvertimeInput(
              shiftResolution,
              attendanceCalculation,
              calendarLeaveEvaluation,
            )
          : null;

      const mappedStatus =
        calendarLeaveEvaluation?.effectiveOutcome === 'ON_LEAVE'
          ? AttendanceStatus.ON_LEAVE
          : attendanceCalculation.status === 'HALF_DAY'
            ? AttendanceStatus.HALF_DAY
            : attendanceCalculation.lateCheckInMinutes > 0
              ? AttendanceStatus.LATE
              : AttendanceStatus.PRESENT;

      const hasAmbiguousSeq =
        punchInterpretation.duplicateOrUnexplainedPunches.length > 0 ||
        punchInterpretation.flags.includes('UNEXPLAINED_INTERMEDIATE_PUNCH');

      const calcNotes = [
        `Processed (${attendanceCalculation.status})`,
        hasAmbiguousSeq ? '[AMBIGUOUS_PUNCH_SEQUENCE]' : null,
        attendanceCalculation.exceptions.length
          ? attendanceCalculation.exceptions.join(', ')
          : null,
        baseNote || null,
      ]
        .filter(Boolean)
        .join(' | ');

      attendance = await tx.attendance.update({
        where: { id: attendance.id },
        data: {
          checkIn: attendanceCalculation.actualCheckIn
            ? new Date(attendanceCalculation.actualCheckIn)
            : null,
          checkOut: attendanceCalculation.actualCheckOut
            ? new Date(attendanceCalculation.actualCheckOut)
            : null,
          status: mappedStatus,
          notes: calcNotes,
        },
      });

      return {
        attendance,
        punch,
        exception: hasAmbiguousSeq ? 'AMBIGUOUS_PUNCH_SEQUENCE' : null,
        shiftResolution,
        punchInterpretation,
        attendanceCalculation,
        calendarLeaveEvaluation,
        overtimeIntegration,
      };
    });
  }
}
