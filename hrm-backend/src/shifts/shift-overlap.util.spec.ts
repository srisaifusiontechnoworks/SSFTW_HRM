import { describe, expect, it } from 'vitest';
import { hasShiftTimeOverlap } from './shift-overlap.util.js';

describe('hasShiftTimeOverlap', () => {
  const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

  it('1. blocks identical shift on same date', () => {
    expect(
      hasShiftTimeOverlap(
        { effectiveFrom: d('2026-12-24'), effectiveTo: d('2026-12-24'), startTime: '09:00', endTime: '18:00', isOvernight: false },
        { effectiveFrom: d('2026-12-24'), effectiveTo: d('2026-12-24'), startTime: '09:00', endTime: '18:00', isOvernight: false },
      ),
    ).toBe(true);
  });

  it('2. blocks overlapping shift on same date (09:00-18:00 vs 14:00-22:00)', () => {
    expect(
      hasShiftTimeOverlap(
        { effectiveFrom: d('2026-12-24'), effectiveTo: d('2026-12-24'), startTime: '09:00', endTime: '18:00', isOvernight: false },
        { effectiveFrom: d('2026-12-24'), effectiveTo: d('2026-12-24'), startTime: '14:00', endTime: '22:00', isOvernight: false },
      ),
    ).toBe(true);
  });

  it('3. allows touching boundaries (09:00-18:00 vs 18:00-02:30)', () => {
    expect(
      hasShiftTimeOverlap(
        { effectiveFrom: d('2026-12-24'), effectiveTo: d('2026-12-24'), startTime: '09:00', endTime: '18:00', isOvernight: false },
        { effectiveFrom: d('2026-12-24'), effectiveTo: d('2026-12-24'), startTime: '18:00', endTime: '02:30', isOvernight: true },
      ),
    ).toBe(false);
  });

  it('4. blocks overnight spillover (Night Dec 24 18:00-02:30 vs Dec 25 01:00-09:00)', () => {
    expect(
      hasShiftTimeOverlap(
        { effectiveFrom: d('2026-12-24'), effectiveTo: d('2026-12-24'), startTime: '18:00', endTime: '02:30', isOvernight: true },
        { effectiveFrom: d('2026-12-25'), effectiveTo: d('2026-12-25'), startTime: '01:00', endTime: '09:00', isOvernight: false },
      ),
    ).toBe(true);
  });

  it('5. allows same shift on different dates (Dec 24 vs Dec 25)', () => {
    expect(
      hasShiftTimeOverlap(
        { effectiveFrom: d('2026-12-24'), effectiveTo: d('2026-12-24'), startTime: '09:00', endTime: '18:00', isOvernight: false },
        { effectiveFrom: d('2026-12-25'), effectiveTo: d('2026-12-25'), startTime: '09:00', endTime: '18:00', isOvernight: false },
      ),
    ).toBe(false);
  });
});
