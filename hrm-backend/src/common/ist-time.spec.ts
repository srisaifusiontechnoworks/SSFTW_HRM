import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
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
    expect(formatIst12Hour(parseIstDateTime('2026-12-25', '00:00'))).toBe('12:00 AM');
    expect(formatIst12Hour(parseIstDateTime('2026-12-25', '12:00'))).toBe('12:00 PM');
    expect(formatIst12Hour(parseIstDateTime('2026-12-25', '18:00'))).toBe('06:00 PM');
  });
});
