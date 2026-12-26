export interface ShiftIntervalInput {
  effectiveFrom: Date;
  effectiveTo: Date | null;
  startTime: string;
  endTime: string;
  isOvernight: boolean;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function normalizeUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

/**
 * Checks whether two shift assignments overlap in actual UTC date-time intervals.
 * Touching boundaries (e.g. 09:00-18:00 and 18:00-02:30) do NOT overlap.
 */
export function hasShiftTimeOverlap(
  a: ShiftIntervalInput,
  b: ShiftIntervalInput,
): boolean {
  const aFrom = normalizeUtcDay(a.effectiveFrom);
  const bFrom = normalizeUtcDay(b.effectiveFrom);
  const aTo = a.effectiveTo ? normalizeUtcDay(a.effectiveTo) : null;
  const bTo = b.effectiveTo ? normalizeUtcDay(b.effectiveTo) : null;

  // Quick date-range disjoint check (accounting for +1 day overnight spillover)
  const aEndMax = aTo ? addDays(aTo, a.isOvernight ? 1 : 0) : null;
  const bEndMax = bTo ? addDays(bTo, b.isOvernight ? 1 : 0) : null;
  if (aEndMax && bFrom.getTime() > aEndMax.getTime()) return false;
  if (bEndMax && aFrom.getTime() > bEndMax.getTime()) return false;

  // Sample candidate days around the overlap window (bounded to 31 days for open-ended ranges)
  const windowStart = new Date(Math.max(aFrom.getTime(), bFrom.getTime()) - 86400000);
  const maxEndMs = Math.min(
    aEndMax ? aEndMax.getTime() : windowStart.getTime() + 31 * 86400000,
    bEndMax ? bEndMax.getTime() : windowStart.getTime() + 31 * 86400000,
  );

  const aStartMin = toMinutes(a.startTime);
  let aEndMin = toMinutes(a.endTime);
  if (a.isOvernight || aEndMin <= aStartMin) aEndMin += 1440;

  const bStartMin = toMinutes(b.startTime);
  let bEndMin = toMinutes(b.endTime);
  if (b.isOvernight || bEndMin <= bStartMin) bEndMin += 1440;

  const buildIntervals = (
    from: Date,
    to: Date | null,
    startMin: number,
    endMin: number,
  ) => {
    const intervals: Array<[number, number]> = [];
    for (let ms = windowStart.getTime(); ms <= maxEndMs; ms += 86400000) {
      if (ms < from.getTime()) continue;
      if (to && ms > to.getTime()) continue;
      intervals.push([ms + startMin * 60000, ms + endMin * 60000]);
    }
    return intervals;
  };

  const aIntervals = buildIntervals(aFrom, aTo, aStartMin, aEndMin);
  const bIntervals = buildIntervals(bFrom, bTo, bStartMin, bEndMin);

  for (const [as, ae] of aIntervals) {
    for (const [bs, be] of bIntervals) {
      if (as < be && bs < ae) {
        return true;
      }
    }
  }
  return false;
}
