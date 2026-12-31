import { describe, expect, it } from 'vitest';
import {
  calculateOtPay,
  doOtSessionsOverlap,
  evaluateOtAttendance,
} from './overtime-calculator.js';

describe('overtime-calculator', () => {
  it('calculates exact-minute net eligible time with outside-company break subtraction (example: 150 min)', () => {
    const otStart = new Date('2026-12-25T18:00:00.000Z');
    const otEnd = new Date('2026-12-25T21:00:00.000Z');
    const res = evaluateOtAttendance({
      otStart,
      otEnd,
      graceMinutes: 30,
      punches: [
        { punchTime: new Date('2026-12-25T17:00:00.000Z'), punchType: 'IN' },
        { punchTime: new Date('2026-12-25T19:00:00.000Z'), punchType: 'OUT' },
        { punchTime: new Date('2026-12-25T19:30:00.000Z'), punchType: 'IN' },
        { punchTime: new Date('2026-12-25T21:20:00.000Z'), punchType: 'OUT' },
      ],
    });
    expect(res.outcome).toBe('VERIFIED');
    expect(res.scheduledMinutes).toBe(180);
    expect(res.netEligibleMinutes).toBe(150);
    expect(res.payableMinutes).toBe(150);
  });

  it('allows normal shift IN punch before OT and never lets grace increase payable minutes', () => {
    const otStart = new Date('2026-12-25T18:00:00.000Z');
    const otEnd = new Date('2026-12-25T21:00:00.000Z');
    const res = evaluateOtAttendance({
      otStart,
      otEnd,
      graceMinutes: 30,
      punches: [
        { punchTime: new Date('2026-12-25T09:00:00.000Z'), punchType: 'IN' },
        { punchTime: new Date('2026-12-25T21:25:00.000Z'), punchType: 'OUT' },
      ],
    });
    expect(res.outcome).toBe('VERIFIED');
    expect(res.payableMinutes).toBe(180);
  });

  it('flags missing OUT punch as MISSING_OUT with 0 payable minutes', () => {
    const res = evaluateOtAttendance({
      otStart: new Date('2026-12-25T18:00:00.000Z'),
      otEnd: new Date('2026-12-25T21:00:00.000Z'),
      graceMinutes: 15,
      punches: [
        { punchTime: new Date('2026-12-25T09:00:00.000Z'), punchType: 'IN' },
      ],
    });
    expect(res.outcome).toBe('MISSING_OUT');
    expect(res.payableMinutes).toBe(0);
  });

  it('flags early checkout and preserves exact net eligible minutes', () => {
    const res = evaluateOtAttendance({
      otStart: new Date('2026-12-25T18:00:00.000Z'),
      otEnd: new Date('2026-12-25T21:00:00.000Z'),
      graceMinutes: 15,
      punches: [
        { punchTime: new Date('2026-12-25T18:00:00.000Z'), punchType: 'IN' },
        { punchTime: new Date('2026-12-25T20:17:00.000Z'), punchType: 'OUT' },
      ],
    });
    expect(res.outcome).toBe('EARLY_CHECKOUT');
    expect(res.netEligibleMinutes).toBe(137);
    expect(res.payableMinutes).toBe(137);
  });

  it('flags OUT beyond configured grace period as LATE_OUT_BEYOND_GRACE', () => {
    const res = evaluateOtAttendance({
      otStart: new Date('2026-12-25T18:00:00.000Z'),
      otEnd: new Date('2026-12-25T21:00:00.000Z'),
      graceMinutes: 15,
      punches: [
        { punchTime: new Date('2026-12-25T18:00:00.000Z'), punchType: 'IN' },
        { punchTime: new Date('2026-12-25T21:16:00.000Z'), punchType: 'OUT' },
      ],
    });
    expect(res.outcome).toBe('LATE_OUT_BEYOND_GRACE');
  });

  it('supports cross-midnight, month-end, and year-end OT sessions', () => {
    const res = evaluateOtAttendance({
      otStart: new Date('2026-12-31T22:00:00.000Z'),
      otEnd: new Date('2027-01-01T02:00:00.000Z'),
      graceMinutes: 30,
      punches: [
        { punchTime: new Date('2026-12-31T21:55:00.000Z'), punchType: 'IN' },
        { punchTime: new Date('2027-01-01T02:10:00.000Z'), punchType: 'OUT' },
      ],
    });
    expect(res.outcome).toBe('VERIFIED');
    expect(res.payableMinutes).toBe(240);
  });

  it('detects overlapping sessions and computes OT pay with 1.5x multiplier', () => {
    expect(
      doOtSessionsOverlap(
        new Date('2026-12-25T18:00:00.000Z'),
        new Date('2026-12-25T20:00:00.000Z'),
        new Date('2026-12-25T19:30:00.000Z'),
        new Date('2026-12-25T21:00:00.000Z'),
      ),
    ).toBe(true);
    expect(
      doOtSessionsOverlap(
        new Date('2026-12-25T18:00:00.000Z'),
        new Date('2026-12-25T19:00:00.000Z'),
        new Date('2026-12-25T19:00:00.000Z'),
        new Date('2026-12-25T21:00:00.000Z'),
      ),
    ).toBe(false);
    expect(calculateOtPay(900, 120, 1.5)).toBe(300);
  });

  it('classifies late arrival as LATE_IN and computes exact net eligible minutes (example: 135 min)', () => {
    const res = evaluateOtAttendance({
      otStart: new Date('2026-12-25T18:00:00.000Z'),
      otEnd: new Date('2026-12-25T21:00:00.000Z'),
      graceMinutes: 15,
      punches: [
        { punchTime: new Date('2026-12-25T18:30:00.000Z'), punchType: 'IN' },
        { punchTime: new Date('2026-12-25T19:30:00.000Z'), punchType: 'OUT' },
        { punchTime: new Date('2026-12-25T19:45:00.000Z'), punchType: 'IN' },
        { punchTime: new Date('2026-12-25T21:00:00.000Z'), punchType: 'OUT' },
      ],
    });
    expect(res.outcome).toBe('LATE_IN');
    expect(res.scheduledMinutes).toBe(180);
    expect(res.netEligibleMinutes).toBe(135);
    expect(res.payableMinutes).toBe(135);
  });

  it('handles late arrival across midnight and late arrival with missing OUT', () => {
    const crossMidnight = evaluateOtAttendance({
      otStart: new Date('2026-12-31T22:00:00.000Z'),
      otEnd: new Date('2027-01-01T02:00:00.000Z'),
      graceMinutes: 15,
      punches: [
        { punchTime: new Date('2026-12-31T22:20:00.000Z'), punchType: 'IN' },
        { punchTime: new Date('2027-01-01T02:00:00.000Z'), punchType: 'OUT' },
      ],
    });
    expect(crossMidnight.outcome).toBe('LATE_IN');
    expect(crossMidnight.netEligibleMinutes).toBe(220);

    const missingOut = evaluateOtAttendance({
      otStart: new Date('2026-12-25T18:00:00.000Z'),
      otEnd: new Date('2026-12-25T21:00:00.000Z'),
      graceMinutes: 15,
      punches: [
        { punchTime: new Date('2026-12-25T18:30:00.000Z'), punchType: 'IN' },
      ],
    });
    expect(missingOut.outcome).toBe('MISSING_OUT');
    expect(missingOut.payableMinutes).toBe(0);
  });
});
