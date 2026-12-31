import { Injectable } from '@nestjs/common';
import { computeIstInterval, parseTimeToMinutes } from '../common/ist-time.js';
import type { ResolvedShiftContext } from './shift-resolution.service.js';

export type InterpretedPunchKind =
  | 'CHECK_IN'
  | 'CHECK_OUT'
  | 'BREAK_PUNCH'
  | 'DUPLICATE_OR_UNEXPLAINED'
  | 'UNINTERPRETABLE';

export interface InterpretedPunchItem {
  punchId: string;
  originalTimestamp: string;
  kind: InterpretedPunchKind;
  flags: string[];
}

export interface PunchInterpretationResult {
  status: 'INTERPRETED' | 'UNRESOLVED_SHIFT' | 'NO_PUNCHES';
  workDate: string | null;
  shiftCode: string | null;
  checkInTimestamp: string | null;
  checkOutTimestamp: string | null;
  breakPunches: string[];
  duplicateOrUnexplainedPunches: string[];
  missingCheckIn: boolean;
  missingCheckOut: boolean;
  needsHrReview: boolean;
  flags: string[];
  punches: InterpretedPunchItem[];
}

function getMinutesSinceIstMidnight(punch: Date, workDateStr: string): number {
  const istStart = computeIstInterval(workDateStr, '00:00', '23:59').startAt;
  return Math.round((punch.getTime() - istStart.getTime()) / 60000);
}

@Injectable()
export class PunchInterpretationService {
  interpretPunchesForShift(
    shiftContext: ResolvedShiftContext,
    rawPunches: Array<{ id: string; punchTimestamp: Date }>,
    gracePeriodMinutes = 0,
  ): PunchInterpretationResult {
    if (shiftContext.status !== 'RESOLVED' || !shiftContext.shift || !shiftContext.workDate) {
      return {
        status: 'UNRESOLVED_SHIFT',
        workDate: null,
        shiftCode: null,
        checkInTimestamp: null,
        checkOutTimestamp: null,
        breakPunches: [],
        duplicateOrUnexplainedPunches: [],
        missingCheckIn: false,
        missingCheckOut: false,
        needsHrReview: true,
        flags: ['UNRESOLVED_SHIFT'],
        punches: rawPunches.map((p) => ({
          punchId: p.id,
          originalTimestamp: p.punchTimestamp.toISOString(),
          kind: 'UNINTERPRETABLE',
          flags: ['UNRESOLVED_SHIFT'],
        })),
      };
    }

    const workDateStr = shiftContext.workDate.toISOString().slice(0, 10);
    if (rawPunches.length === 0) {
      return {
        status: 'NO_PUNCHES',
        workDate: workDateStr,
        shiftCode: shiftContext.shift.code,
        checkInTimestamp: null,
        checkOutTimestamp: null,
        breakPunches: [],
        duplicateOrUnexplainedPunches: [],
        missingCheckIn: true,
        missingCheckOut: true,
        needsHrReview: true,
        flags: ['NO_VALID_PUNCHES', 'MISSING_CHECK_IN', 'MISSING_CHECK_OUT'],
        punches: [],
      };
    }

    const sorted = [...rawPunches].sort(
      (a, b) => a.punchTimestamp.getTime() - b.punchTimestamp.getTime(),
    );

    const startMin = parseTimeToMinutes(shiftContext.shift.startTime);
    let endMin = parseTimeToMinutes(shiftContext.shift.endTime);
    if (shiftContext.shift.isOvernight || endMin <= startMin) {
      endMin += 24 * 60;
    }

    // Deduplicate rapid repeated punches within 2 minutes of the previous punch
    const validPunches: Array<{ id: string; punchTimestamp: Date; relMin: number }> = [];
    const duplicateOrUnexplainedPunches: string[] = [];
    const interpreted: InterpretedPunchItem[] = [];

    for (const p of sorted) {
      const relMin = getMinutesSinceIstMidnight(p.punchTimestamp, workDateStr);
      const prev = validPunches[validPunches.length - 1];
      if (prev && Math.abs(relMin - prev.relMin) <= 2) {
        duplicateOrUnexplainedPunches.push(p.punchTimestamp.toISOString());
        interpreted.push({
          punchId: p.id,
          originalTimestamp: p.punchTimestamp.toISOString(),
          kind: 'DUPLICATE_OR_UNEXPLAINED',
          flags: ['DUPLICATE_PUNCH'],
        });
        continue;
      }
      validPunches.push({ id: p.id, punchTimestamp: p.punchTimestamp, relMin });
    }

    const first = validPunches[0];
    const last = validPunches.length > 1 ? validPunches[validPunches.length - 1] : null;
    const middle = validPunches.slice(1, validPunches.length - 1);

    const flags: string[] = [];
    const breakPunches: string[] = [];

    if (first) {
      const firstFlags: string[] = [];
      const safeGraceMin =
        Number.isInteger(gracePeriodMinutes) && gracePeriodMinutes > 0
          ? gracePeriodMinutes
          : 0;
      const scheduledStartMs = computeIstInterval(
        workDateStr,
        shiftContext.shift.startTime,
        shiftContext.shift.endTime,
      ).startAt.getTime();
      const graceThresholdMs = scheduledStartMs + safeGraceMin * 60_000;
      if (first.relMin < startMin) {
        firstFlags.push('EARLY_CHECK_IN');
        flags.push('EARLY_CHECK_IN');
      } else if (first.punchTimestamp.getTime() > graceThresholdMs) {
        firstFlags.push('LATE_CHECK_IN');
        flags.push('LATE_CHECK_IN');
      }
      interpreted.push({
        punchId: first.id,
        originalTimestamp: first.punchTimestamp.toISOString(),
        kind: 'CHECK_IN',
        flags: firstFlags,
      });
    }

    for (const mid of middle) {
      if (shiftContext.shift.paidBreakMinutes > 0) {
        breakPunches.push(mid.punchTimestamp.toISOString());
        interpreted.push({
          punchId: mid.id,
          originalTimestamp: mid.punchTimestamp.toISOString(),
          kind: 'BREAK_PUNCH',
          flags: ['CONFIGURED_BREAK_WINDOW'],
        });
      } else {
        duplicateOrUnexplainedPunches.push(mid.punchTimestamp.toISOString());
        flags.push('UNEXPLAINED_INTERMEDIATE_PUNCH');
        interpreted.push({
          punchId: mid.id,
          originalTimestamp: mid.punchTimestamp.toISOString(),
          kind: 'DUPLICATE_OR_UNEXPLAINED',
          flags: ['UNEXPLAINED_INTERMEDIATE_PUNCH'],
        });
      }
    }

    if (last) {
      const lastFlags: string[] = [];
      if (last.relMin < endMin) {
        lastFlags.push('EARLY_CHECK_OUT_HR_REVIEW');
        flags.push('EARLY_CHECK_OUT_HR_REVIEW');
      }
      interpreted.push({
        punchId: last.id,
        originalTimestamp: last.punchTimestamp.toISOString(),
        kind: 'CHECK_OUT',
        flags: lastFlags,
      });
    } else if (first) {
      flags.push('MISSING_CHECK_OUT');
    }

    if (duplicateOrUnexplainedPunches.length > 0) {
      flags.push('HAS_DUPLICATE_OR_UNEXPLAINED_PUNCHES');
    }

    const missingCheckIn = !first;
    const missingCheckOut = !last;
    const needsHrReview =
      missingCheckIn ||
      missingCheckOut ||
      flags.includes('EARLY_CHECK_OUT_HR_REVIEW') ||
      duplicateOrUnexplainedPunches.length > 0;

    return {
      status: 'INTERPRETED',
      workDate: workDateStr,
      shiftCode: shiftContext.shift.code,
      checkInTimestamp: first ? first.punchTimestamp.toISOString() : null,
      checkOutTimestamp: last ? last.punchTimestamp.toISOString() : null,
      breakPunches,
      duplicateOrUnexplainedPunches,
      missingCheckIn,
      missingCheckOut,
      needsHrReview,
      flags: Array.from(new Set(flags)),
      punches: interpreted.sort((a, b) =>
        a.originalTimestamp.localeCompare(b.originalTimestamp),
      ),
    };
  }

  /**
   * Explicit HR manual punch projection: never infers or converts CHECK_IN/CHECK_OUT
   * from punch count or sequence. Uses the persisted explicit punchType authoritatively.
   */
  interpretExplicitManualPunches(
    shiftContext: ResolvedShiftContext,
    manualPunches: Array<{
      id: string;
      punchTime: Date;
      punchType: 'CHECK_IN' | 'CHECK_OUT';
    }>,
  ): PunchInterpretationResult {
    if (shiftContext.status !== 'RESOLVED' || !shiftContext.shift || !shiftContext.workDate) {
      return {
        status: 'UNRESOLVED_SHIFT',
        workDate: null,
        shiftCode: null,
        checkInTimestamp: null,
        checkOutTimestamp: null,
        breakPunches: [],
        duplicateOrUnexplainedPunches: [],
        missingCheckIn: false,
        missingCheckOut: false,
        needsHrReview: true,
        flags: ['UNRESOLVED_SHIFT'],
        punches: manualPunches.map((p) => ({
          punchId: p.id,
          originalTimestamp: p.punchTime.toISOString(),
          kind: p.punchType,
          flags: ['UNRESOLVED_SHIFT'],
        })),
      };
    }

    const sorted = [...manualPunches].sort(
      (a, b) => a.punchTime.getTime() - b.punchTime.getTime(),
    );
    const checkIns = sorted.filter((p) => p.punchType === 'CHECK_IN');
    const checkOuts = sorted.filter((p) => p.punchType === 'CHECK_OUT');
    const firstIn = checkIns[0] ?? null;
    const lastOut = checkOuts.length > 0 ? checkOuts[checkOuts.length - 1] : null;

    const flags: string[] = [];
    if (!firstIn) flags.push('MISSING_CHECK_IN');
    if (!lastOut) flags.push('MISSING_CHECK_OUT');
    const hasConsecutive = checkIns.length > 1 || checkOuts.length > 1;
    if (hasConsecutive) flags.push('HAS_DUPLICATE_OR_UNEXPLAINED_PUNCHES');

    const extraPunches = [
      ...checkIns.slice(1).map((p) => p.punchTime.toISOString()),
      ...checkOuts.slice(0, -1).map((p) => p.punchTime.toISOString()),
    ];

    return {
      status: 'INTERPRETED',
      workDate: shiftContext.workDate.toISOString().slice(0, 10),
      shiftCode: shiftContext.shift.code,
      checkInTimestamp: firstIn ? firstIn.punchTime.toISOString() : null,
      checkOutTimestamp: lastOut ? lastOut.punchTime.toISOString() : null,
      breakPunches: [],
      duplicateOrUnexplainedPunches: extraPunches,
      missingCheckIn: !firstIn,
      missingCheckOut: !lastOut,
      needsHrReview: !firstIn || !lastOut || hasConsecutive,
      flags,
      punches: sorted.map((p) => ({
        punchId: p.id,
        originalTimestamp: p.punchTime.toISOString(),
        kind: p.punchType,
        flags: [],
      })),
    };
  }
}
