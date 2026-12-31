import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
<<<<<<< HEAD
  BUSINESS_TIMEZONE,
  computeIstInterval,
  formatIst12Hour,
  parseIstDateTime,
  parseTimeToMinutes,
} from './ist-time.js';

describe('ist-time shared utility', () => {
  it('exposes Asia/Kolkata as BUSINESS_TIMEZONE', () => {
    expect(BUSINESS_TIMEZONE).toBe('Asia/Kolkata');
  });

  it('parses valid HH:mm and rejects malformed times', () => {
    expect(parseTimeToMinutes('00:00')).toBe(0);
    expect(parseTimeToMinutes('18:30')).toBe(1110);
    expect(() => parseTimeToMinutes('25:00')).toThrow(BadRequestException);
    expect(() => parseTimeToMinutes('09:60')).toThrow(BadRequestException);
  });

  it('parseIstDateTime("2026-12-25", "18:00") converts to 2026-12-25T12:30:00.000Z', () => {
    const dt = parseIstDateTime('2026-12-25', '18:00');
    expect(dt.toISOString()).toBe('2026-12-25T12:30:00.000Z');
  });

  it('computeIstInterval("2026-12-31", "22:00", "02:00") handles year-end overnight', () => {
    const res = computeIstInterval('2026-12-31', '22:00', '02:00');
    expect(res.startAt.toISOString()).toBe('2026-12-31T16:30:00.000Z');
    expect(res.endAt.toISOString()).toBe('2026-12-31T20:30:00.000Z');
    expect(res.crossesMidnight).toBe(true);
  });

  it('formatIst12Hour formats midnight, noon, and 18:00 IST accurately', () => {
=======
  computeIstInterval,
  formatIst12Hour,
  parseIstDateTime,
} from './ist-time.js';
import { evaluateOtAttendance } from '../overtime/overtime-calculator.js';

describe('ist-time', () => {
  it('converts IST business date/time to exact UTC instants', () => {
    const start = parseIstDateTime('2026-12-25', '18:00');
    const end = parseIstDateTime('2026-12-25', '20:00');
    expect(start.toISOString()).toBe('2026-12-25T12:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-25T14:30:00.000Z');
  });

  it('reproduces uat_emp scenario: 08:20 AM - 08:21 PM IST covers 06:00 PM - 08:00 PM IST without mismatch', () => {
    const { startAt, endAt } = computeIstInterval('2026-12-25', '18:00', '20:00');
    const res = evaluateOtAttendance({
      otStart: startAt,
      otEnd: endAt,
      graceMinutes: 15,
      punches: [
        { punchTime: parseIstDateTime('2026-12-25', '08:20'), punchType: 'IN' },
        { punchTime: parseIstDateTime('2026-12-25', '20:21'), punchType: 'OUT' },
      ],
    });
    expect(res.outcome).toBe('LATE_OUT_BEYOND_GRACE');
    expect(res.scheduledMinutes).toBe(120);
    expect(res.payableMinutes).toBe(120);
  });

  it('handles overnight, month-end, year-end, and 12-hour AM/PM formatting', () => {
    const { startAt, endAt, crossesMidnight } = computeIstInterval(
      '2026-12-31',
      '22:00',
      '02:00',
    );
    expect(crossesMidnight).toBe(true);
    expect(startAt.toISOString()).toBe('2026-12-31T16:30:00.000Z');
    expect(endAt.toISOString()).toBe('2026-12-31T20:30:00.000Z');
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
    expect(formatIst12Hour(parseIstDateTime('2026-12-25', '00:00'))).toBe('12:00 AM');
    expect(formatIst12Hour(parseIstDateTime('2026-12-25', '12:00'))).toBe('12:00 PM');
    expect(formatIst12Hour(parseIstDateTime('2026-12-25', '18:00'))).toBe('06:00 PM');
  });
<<<<<<< HEAD
=======

  it('rejects invalid date or time formats', () => {
    expect(() => parseIstDateTime('2026-12-25', '25:00')).toThrow(BadRequestException);
    expect(() => parseIstDateTime('25-12-2026', '18:00')).toThrow(BadRequestException);
  });
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
});
