import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import {
  computeIstInterval,
  formatIst12Hour,
  parseTimeToMinutes,
} from '../common/ist-time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PunchInterpretationResult } from './punch-interpretation.service.js';
import type { ResolvedShiftContext } from './shift-resolution.service.js';

export type CalculatedAttendanceStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'HALF_DAY'
  | 'MISSING_PUNCH'
  | 'INCOMPLETE';

export interface AttendanceCalculationResult {
  status: CalculatedAttendanceStatus;
  workDate: string | null;
  shiftCode: string | null;
  actualCheckIn: string | null;
  actualCheckOut: string | null;
  scheduledDurationMinutes: number | null;
  configuredBreakMinutes: number | null;
  actualBreakMinutes: number | null;
  grossElapsedMinutes: number | null;
  actualWorkingMinutes: number | null;
  lateCheckInMinutes: number;
  earlyCheckOutMinutes: number;
  scheduledStartIst?: string | null;
  scheduledEndIst?: string | null;
  gracePeriodStatus: 'CONFIGURED' | 'NOT_CONFIGURED';
  gracePeriodMinutes: number;
  needsHrReview: boolean;
  exceptions: string[];
}

const GRACE_PERIOD_SETTING_KEY = 'ATTENDANCE_COMPANY_GRACE_PERIOD';

@Injectable()
export class AttendanceCalculationService {
  constructor(private readonly prisma: PrismaService) {}

  async getGracePeriodConfig() {
    const logs = await this.prisma.shiftAuditLog.findMany({
      where: { entityType: 'GRACE_PERIOD_CONFIG' },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const approved = logs.find((l) => l.action === 'GRACE_PERIOD_APPROVED');
    const pending = logs.find((l) => l.action === 'GRACE_PERIOD_PROPOSED');
    return {
      approvedConfig: approved
        ? { id: approved.id, createdAt: approved.createdAt, ...(approved.newValue as object) }
        : null,
      pendingProposal:
        pending && (!approved || pending.createdAt > approved.createdAt)
          ? { id: pending.id, createdAt: pending.createdAt, ...(pending.newValue as object) }
          : null,
      history: logs.map((l) => ({
        id: l.id,
        action: l.action,
        reason: l.reason,
        createdAt: l.createdAt,
        ...(l.newValue as object),
      })),
    };
  }

  async proposeGracePeriodConfig(
    actor: AuthenticatedUser,
    recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY',
    reason: string,
  ) {
    if (actor.category !== 'HR') {
      throw new ForbiddenException('Only HR can propose grace-period configuration');
    }
    if (!['DAILY', 'WEEKLY', 'MONTHLY'].includes(recurrence)) {
      throw new BadRequestException('recurrence must be DAILY, WEEKLY, or MONTHLY');
    }
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestException('Mandatory reason (min 3 chars) is required');
    }
    return this.prisma.shiftAuditLog.create({
      data: {
        entityType: 'GRACE_PERIOD_CONFIG',
        entityId: 'FOUR_HOUR_ALLOWANCE',
        action: 'GRACE_PERIOD_PROPOSED',
        actorUserId: actor.id,
        actorRole: actor.category,
        reason: reason.trim(),
        newValue: {
          allowanceHours: 4,
          recurrence,
          proposedById: actor.id,
          proposedByUsername: actor.username,
          status: 'PENDING_CEO',
        } as never,
      },
    });
  }

  async decideGracePeriodConfig(
    actor: AuthenticatedUser,
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    remarks?: string,
  ) {
    if (actor.category !== 'CEO') {
      throw new ForbiddenException('Only CEO can approve or reject grace-period configuration');
    }
    const proposal = await this.prisma.shiftAuditLog.findUnique({ where: { id } });
    if (!proposal || proposal.entityType !== 'GRACE_PERIOD_CONFIG') {
      throw new NotFoundException('Grace-period proposal not found');
    }
    if (proposal.action !== 'GRACE_PERIOD_PROPOSED') {
      throw new BadRequestException('Proposal is not pending CEO approval');
    }
    const prev = (proposal.newValue as Record<string, unknown>) ?? {};
    return this.prisma.shiftAuditLog.create({
      data: {
        entityType: 'GRACE_PERIOD_CONFIG',
        entityId: 'FOUR_HOUR_ALLOWANCE',
        action: decision === 'APPROVED' ? 'GRACE_PERIOD_APPROVED' : 'GRACE_PERIOD_REJECTED',
        actorUserId: actor.id,
        actorRole: actor.category,
        decision,
        approverId: actor.id,
        reason: remarks?.trim() || proposal.reason,
        previousValue: prev as never,
        newValue: {
          ...prev,
          status: decision,
          decidedById: actor.id,
          decidedByUsername: actor.username,
        } as never,
      },
    });
  }
  async getCompanyGracePeriodSetting(): Promise<{
    gracePeriodMinutes: number;
    updatedAt: string | null;
    updatedById: string | null;
  }> {
    if (!this.prisma.systemSetting?.findUnique) {
      return { gracePeriodMinutes: 0, updatedAt: null, updatedById: null };
    }
    const row = await this.prisma.systemSetting.findUnique({
      where: { key: GRACE_PERIOD_SETTING_KEY },
    });
    const raw = (row?.value as Record<string, unknown> | null) ?? null;
    const mins =
      typeof raw?.gracePeriodMinutes === 'number' &&
      Number.isInteger(raw.gracePeriodMinutes) &&
      raw.gracePeriodMinutes >= 0 &&
      raw.gracePeriodMinutes <= 240
        ? raw.gracePeriodMinutes
        : 0;
    return {
      gracePeriodMinutes: mins,
      updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
      updatedById: row?.updatedById ?? null,
    };
  }

  async getCompanyGracePeriodMinutes(): Promise<number> {
    const setting = await this.getCompanyGracePeriodSetting();
    return setting.gracePeriodMinutes;
  }

  async updateCompanyGracePeriod(
    actor: AuthenticatedUser,
    gracePeriodMinutes: unknown,
  ) {
    if (actor.category !== 'HR') {
      throw new ForbiddenException(
        'Only HR users can update company grace-period settings',
      );
    }
    if (
      typeof gracePeriodMinutes !== 'number' ||
      !Number.isInteger(gracePeriodMinutes) ||
      gracePeriodMinutes < 0 ||
      gracePeriodMinutes > 240
    ) {
      throw new BadRequestException(
        'gracePeriodMinutes must be a whole number between 0 and 240',
      );
    }

    const previous = await this.getCompanyGracePeriodSetting();
    const updated = await this.prisma.systemSetting.upsert({
      where: { key: GRACE_PERIOD_SETTING_KEY },
      create: {
        key: GRACE_PERIOD_SETTING_KEY,
        value: { gracePeriodMinutes } as never,
        description: 'Company-wide check-in grace period in minutes (0-240)',
        updatedById: actor.id,
      },
      update: {
        value: { gracePeriodMinutes } as never,
        updatedById: actor.id,
      },
    });

    if (this.prisma.auditLog?.create) {
      await this.prisma.auditLog.create({
        data: {
          userId: actor.id,
          action: 'ATTENDANCE_GRACE_PERIOD_UPDATED',
          resource: 'system_setting',
          targetId: GRACE_PERIOD_SETTING_KEY,
          metadata: {
            previousValue: { gracePeriodMinutes: previous.gracePeriodMinutes },
            newValue: { gracePeriodMinutes },
          },
        },
      });
    }

    return {
      gracePeriodMinutes,
      updatedAt: updated.updatedAt.toISOString(),
      updatedById: updated.updatedById ?? actor.id,
    };
  }

  calculate(
    shiftContext: ResolvedShiftContext,
    interpretation: PunchInterpretationResult,
    gracePeriodMinutes = 0,
  ): AttendanceCalculationResult {
    const safeGraceMinutes =
      Number.isInteger(gracePeriodMinutes) && gracePeriodMinutes > 0
        ? gracePeriodMinutes
        : 0;
    if (shiftContext.status !== 'RESOLVED' || !shiftContext.shift || !shiftContext.workDate) {
      return {
        status: 'MISSING_PUNCH',
        workDate: null,
        shiftCode: null,
        actualCheckIn: interpretation.checkInTimestamp,
        actualCheckOut: interpretation.checkOutTimestamp,
        scheduledDurationMinutes: null,
        configuredBreakMinutes: null,
        actualBreakMinutes: null,
        grossElapsedMinutes: null,
        actualWorkingMinutes: null,
        lateCheckInMinutes: 0,
        earlyCheckOutMinutes: 0,
        gracePeriodStatus: safeGraceMinutes > 0 ? 'CONFIGURED' : 'NOT_CONFIGURED',
        gracePeriodMinutes: safeGraceMinutes,
        needsHrReview: true,
        exceptions: ['UNRESOLVED_SHIFT'],
      };
    }

    const workDateStr = shiftContext.workDate.toISOString().slice(0, 10);
    const startMin = parseTimeToMinutes(shiftContext.shift.startTime);
    let endMin = parseTimeToMinutes(shiftContext.shift.endTime);
    if (shiftContext.shift.isOvernight || endMin <= startMin) {
      endMin += 24 * 60;
    }
    const scheduledDurationMinutes = endMin - startMin;
    const configuredBreakMinutes = shiftContext.shift.paidBreakMinutes;

    const { startAt: scheduledStart, endAt: scheduledEnd } = computeIstInterval(
      workDateStr,
      shiftContext.shift.startTime,
      shiftContext.shift.endTime,
    );

    const checkInDate = interpretation.checkInTimestamp
      ? new Date(interpretation.checkInTimestamp)
      : null;
    const checkOutDate = interpretation.checkOutTimestamp
      ? new Date(interpretation.checkOutTimestamp)
      : null;

    const graceThresholdMs = scheduledStart.getTime() + safeGraceMinutes * 60_000;
    const isLate =
      checkInDate !== null && checkInDate.getTime() > graceThresholdMs;
    const lateCheckInMinutes = isLate
      ? Math.round((checkInDate.getTime() - scheduledStart.getTime()) / 60000)
      : 0;

    const earlyCheckOutMinutes =
      checkOutDate && checkOutDate.getTime() < scheduledEnd.getTime()
        ? Math.round((scheduledEnd.getTime() - checkOutDate.getTime()) / 60000)
        : 0;

    // Calculate actual break duration only when paired break-out / break-in punches exist
    let actualBreakMinutes: number | null = null;
    if (
      interpretation.breakPunches.length >= 2 &&
      interpretation.breakPunches.length % 2 === 0
    ) {
      let totalBreakMs = 0;
      for (let i = 0; i < interpretation.breakPunches.length; i += 2) {
        const bOut = new Date(interpretation.breakPunches[i]).getTime();
        const bIn = new Date(interpretation.breakPunches[i + 1]).getTime();
        if (bIn > bOut) {
          totalBreakMs += bIn - bOut;
        }
      }
      actualBreakMinutes = Math.round(totalBreakMs / 60000);
    }

    const grossElapsedMinutes =
      checkInDate && checkOutDate
        ? Math.max(
            0,
            Math.round((checkOutDate.getTime() - checkInDate.getTime()) / 60000),
          )
        : null;

    // Confirmed rule: Break duration is informational and is NOT deducted from actual working duration
    const actualWorkingMinutes = grossElapsedMinutes;

    let status: CalculatedAttendanceStatus;
    if (
      interpretation.status === 'NO_PUNCHES' ||
      (interpretation.missingCheckIn && interpretation.missingCheckOut)
    ) {
      status = 'MISSING_PUNCH';
    } else if (interpretation.missingCheckIn || interpretation.missingCheckOut) {
      status = 'INCOMPLETE';
    } else {
      status = 'PRESENT';
    }

    const exceptions = interpretation.flags.filter((f) => f !== 'LATE_CHECK_IN');
    if (lateCheckInMinutes > 0) {
      exceptions.push('LATE_CHECK_IN');
    }
    if (earlyCheckOutMinutes > 0 && !exceptions.includes('EARLY_CHECK_OUT_HR_REVIEW')) {
      exceptions.push('EARLY_CHECK_OUT_HR_REVIEW');
    }

    const needsHrReview =
      status !== 'PRESENT' ||
      lateCheckInMinutes > 0 ||
      earlyCheckOutMinutes > 0 ||
      interpretation.needsHrReview;

    return {
      status,
      workDate: workDateStr,
      shiftCode: shiftContext.shift.code,
      actualCheckIn: interpretation.checkInTimestamp,
      actualCheckOut: interpretation.checkOutTimestamp,
      scheduledDurationMinutes,
      configuredBreakMinutes,
      actualBreakMinutes,
      grossElapsedMinutes,
      actualWorkingMinutes,
      lateCheckInMinutes,
      earlyCheckOutMinutes,
      scheduledStartIst: formatIst12Hour(scheduledStart),
      scheduledEndIst: formatIst12Hour(scheduledEnd),
      gracePeriodStatus: safeGraceMinutes > 0 ? 'CONFIGURED' : 'NOT_CONFIGURED',
      gracePeriodMinutes: safeGraceMinutes,
      needsHrReview,
      exceptions: Array.from(new Set(exceptions)),
    };
  }

  /**
   * Computes display shift and Late difference for persisted Attendance rows
   * using the single shared shift resolution and calculation logic.
   */
  async computeDisplayLateForRecord(
    shiftResolutionService: {
      resolveForPunch: (
        employeeId: string,
        punchTimestamp: Date,
      ) => Promise<ResolvedShiftContext>;
    },
    employeeId: string,
    checkIn: Date | null,
    status: string,
    notes: string | null,
    gracePeriodMinutesOverride?: number,
  ): Promise<{
    shiftCode: string | null;
    shiftName: string | null;
    scheduledStart: string | null;
    scheduledMinutes: number | null;
    lateCheckInMinutes: number | null;
  }> {
    if (
      !checkIn ||
      status === 'CANCELLED' ||
      notes?.includes('SHIFT_NOT_ASSIGNED') ||
      notes?.includes('AMBIGUOUS_SHIFT')
    ) {
      return {
        shiftCode: null,
        shiftName: null,
        scheduledStart: null,
        scheduledMinutes: null,
        lateCheckInMinutes: null,
      };
    }

    const shiftCtx = await shiftResolutionService.resolveForPunch(
      employeeId,
      checkIn,
    );
    if (shiftCtx.status !== 'RESOLVED' || !shiftCtx.shift || !shiftCtx.workDate) {
      return {
        shiftCode: null,
        shiftName: null,
        scheduledStart: null,
        scheduledMinutes: null,
        lateCheckInMinutes: null,
      };
    }

    const graceMinutes =
      gracePeriodMinutesOverride !== undefined
        ? gracePeriodMinutesOverride
        : status === 'LATE'
          ? 0
          : await this.getCompanyGracePeriodMinutes();

    const syntheticInterp: PunchInterpretationResult = {
      status: 'INTERPRETED',
      workDate: shiftCtx.workDate.toISOString().slice(0, 10),
      shiftCode: shiftCtx.shift.code,
      checkInTimestamp: checkIn.toISOString(),
      checkOutTimestamp: null,
      breakPunches: [],
      duplicateOrUnexplainedPunches: [],
      missingCheckIn: false,
      missingCheckOut: true,
      needsHrReview: false,
      flags: [],
      punches: [],
    };
    const calc = this.calculate(shiftCtx, syntheticInterp, graceMinutes);

    return {
      shiftCode: shiftCtx.shift.code,
      shiftName: shiftCtx.shift.name,
      scheduledStart: shiftCtx.shift.startTime,
      scheduledMinutes: calc.scheduledDurationMinutes,
      lateCheckInMinutes: calc.lateCheckInMinutes,
    };
  }
}
