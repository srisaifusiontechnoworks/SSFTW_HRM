import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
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
  gracePeriodStatus: 'NOT_CONFIGURED';
  needsHrReview: boolean;
  exceptions: string[];
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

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
  calculate(
    shiftContext: ResolvedShiftContext,
    interpretation: PunchInterpretationResult,
  ): AttendanceCalculationResult {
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
        gracePeriodStatus: 'NOT_CONFIGURED',
        needsHrReview: true,
        exceptions: ['UNRESOLVED_SHIFT'],
      };
    }

    const workDateStr = shiftContext.workDate.toISOString().slice(0, 10);
    const startMin = toMinutes(shiftContext.shift.startTime);
    let endMin = toMinutes(shiftContext.shift.endTime);
    if (shiftContext.shift.isOvernight || endMin <= startMin) {
      endMin += 24 * 60;
    }
    const scheduledDurationMinutes = endMin - startMin;
    const configuredBreakMinutes = shiftContext.shift.paidBreakMinutes;

    const scheduledStart = new Date(shiftContext.workDate.getTime() + startMin * 60000);
    const scheduledEnd = new Date(shiftContext.workDate.getTime() + endMin * 60000);

    const checkInDate = interpretation.checkInTimestamp
      ? new Date(interpretation.checkInTimestamp)
      : null;
    const checkOutDate = interpretation.checkOutTimestamp
      ? new Date(interpretation.checkOutTimestamp)
      : null;

    const lateCheckInMinutes =
      checkInDate && checkInDate.getTime() > scheduledStart.getTime()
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

    const exceptions = [...interpretation.flags];
    if (lateCheckInMinutes > 0 && !exceptions.includes('LATE_CHECK_IN')) {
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
      gracePeriodStatus: 'NOT_CONFIGURED',
      needsHrReview,
      exceptions: Array.from(new Set(exceptions)),
    };
  }
}
