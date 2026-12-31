export type PunchEvent = {
  punchTime: Date;
  punchType: 'IN' | 'OUT';
};

export type OtVerificationOutcome =
  | 'VERIFIED'
  | 'MISSING_IN'
  | 'MISSING_OUT'
  | 'LATE_IN'
  | 'EARLY_CHECKOUT'
  | 'LATE_OUT_BEYOND_GRACE';

export interface OtAttendanceEvalResult {
  outcome: OtVerificationOutcome;
  scheduledMinutes: number;
  netEligibleMinutes: number;
  payableMinutes: number;
  graceMinutesApplied: number;
  firstInAt: Date | null;
  finalOutAt: Date | null;
  reason: string;
}

/**
 * Evaluates authoritative IN/OUT punches against an approved OT window [otStart, otEnd]
 * with a configured OUT-punch grace period (in minutes).
 *
 * Rules:
 * - Exact whole minutes; no block rounding.
 * - Grace validates final OUT timing only; it never increases payable minutes.
 * - Subtracts any OUT -> IN interval overlapping [otStart, otEnd].
 * - Earlier daytime absence does not reduce OT if an IN punch is active at otStart.
 */
export function evaluateOtAttendance(params: {
  otStart: Date;
  otEnd: Date;
  punches: PunchEvent[];
  graceMinutes: number;
}): OtAttendanceEvalResult {
  const { otStart, otEnd, punches, graceMinutes } = params;
  const scheduledMinutes = Math.max(
    0,
    Math.floor((otEnd.getTime() - otStart.getTime()) / 60000),
  );

  const sorted = [...punches].sort(
    (a, b) => a.punchTime.getTime() - b.punchTime.getTime(),
  );

  // Pair IN -> OUT intervals
  const intervals: Array<{ start: Date; end: Date | null }> = [];
  let currentIn: Date | null = null;
  for (const p of sorted) {
    if (p.punchType === 'IN') {
      if (!currentIn) {
        currentIn = p.punchTime;
      }
    } else if (p.punchType === 'OUT') {
      if (currentIn) {
        intervals.push({ start: currentIn, end: p.punchTime });
        currentIn = null;
      }
    }
  }
  if (currentIn) {
    intervals.push({ start: currentIn, end: null });
  }

  const firstIn = sorted.find((p) => p.punchType === 'IN')?.punchTime ?? null;
  if (!firstIn || firstIn.getTime() >= otEnd.getTime()) {
    return {
      outcome: 'MISSING_IN',
      scheduledMinutes,
      netEligibleMinutes: 0,
      payableMinutes: 0,
      graceMinutesApplied: graceMinutes,
      firstInAt: firstIn,
      finalOutAt: null,
      reason: 'No valid IN punch within approved OT window',
    };
  }

  const openInterval = intervals.find((iv) => iv.end === null);
  const outPunches = sorted.filter((p) => p.punchType === 'OUT');
  const finalOut =
    outPunches.length > 0 ? outPunches[outPunches.length - 1].punchTime : null;

  if (openInterval || !finalOut) {
    return {
      outcome: 'MISSING_OUT',
      scheduledMinutes,
      netEligibleMinutes: 0,
      payableMinutes: 0,
      graceMinutesApplied: graceMinutes,
      firstInAt: firstIn,
      finalOutAt: null,
      reason: 'Missing final OUT punch for approved OT session',
    };
  }

  // Sum presence minutes strictly within [otStart, otEnd]
  let netMs = 0;
  for (const iv of intervals) {
    if (!iv.end) continue;
    const overlapStart = Math.max(iv.start.getTime(), otStart.getTime());
    const overlapEnd = Math.min(iv.end.getTime(), otEnd.getTime());
    if (overlapEnd > overlapStart) {
      netMs += overlapEnd - overlapStart;
    }
  }

  const netEligibleMinutes = Math.min(
    scheduledMinutes,
    Math.floor(netMs / 60000),
  );

  if (firstIn.getTime() > otStart.getTime()) {
    return {
      outcome: 'LATE_IN',
      scheduledMinutes,
      netEligibleMinutes,
      payableMinutes: netEligibleMinutes,
      graceMinutesApplied: graceMinutes,
      firstInAt: firstIn,
      finalOutAt: finalOut,
      reason: 'Employee arrived after approved OT start',
    };
  }

  if (finalOut.getTime() < otEnd.getTime()) {
    return {
      outcome: 'EARLY_CHECKOUT',
      scheduledMinutes,
      netEligibleMinutes,
      payableMinutes: netEligibleMinutes,
      graceMinutesApplied: graceMinutes,
      firstInAt: firstIn,
      finalOutAt: finalOut,
      reason: 'Employee checked out before approved OT end',
    };
  }

  const graceCutoffMs = otEnd.getTime() + graceMinutes * 60000;
  if (finalOut.getTime() > graceCutoffMs) {
    return {
      outcome: 'LATE_OUT_BEYOND_GRACE',
      scheduledMinutes,
      netEligibleMinutes,
      payableMinutes: netEligibleMinutes,
      graceMinutesApplied: graceMinutes,
      firstInAt: firstIn,
      finalOutAt: finalOut,
      reason: 'Final OUT punch exceeded configured grace period',
    };
  }

  return {
    outcome: 'VERIFIED',
    scheduledMinutes,
    netEligibleMinutes,
    payableMinutes: Math.min(scheduledMinutes, netEligibleMinutes),
    graceMinutesApplied: graceMinutes,
    firstInAt: firstIn,
    finalOutAt: finalOut,
    reason: 'OT attendance verified within approved window and grace period',
  };
}

/**
 * Checks whether two OT intervals [aStart, aEnd] and [bStart, bEnd] overlap.
 */
export function doOtSessionsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}

/**
 * Calculates OT pay using the approved formula:
 * (perDaySalary / 9) * 1.5 * (payableMinutes / 60)
 */
export function calculateOtPay(
  perDaySalary: number,
  payableMinutes: number,
  multiplier = 1.5,
): number {
  return (perDaySalary / 9) * multiplier * (payableMinutes / 60);
}
