import { BadRequestException } from '@nestjs/common';

export const BUSINESS_TIMEZONE = 'Asia/Kolkata';

export function parseTimeToMinutes(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm?.trim() ?? '');
  if (!match) {
    throw new BadRequestException(`Invalid time format "${hhmm}"; expected HH:mm`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function parseIstDateTime(dateIso: string, hhmm: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    throw new BadRequestException(`Invalid date format "${dateIso}"; expected YYYY-MM-DD`);
  }
  parseTimeToMinutes(hhmm);
  const dt = new Date(`${dateIso}T${hhmm.trim()}:00+05:30`);
  if (Number.isNaN(dt.getTime())) {
    throw new BadRequestException(`Invalid IST date/time "${dateIso} ${hhmm}"`);
  }
  return dt;
}

export function computeIstInterval(
  dateIso: string,
  startTime: string,
  endTime: string,
): { startAt: Date; endAt: Date; crossesMidnight: boolean } {
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  const crossesMidnight = endMin <= startMin;
  const startAt = parseIstDateTime(dateIso, startTime);
  const durationMin = crossesMidnight ? endMin + 24 * 60 - startMin : endMin - startMin;
  const endAt = new Date(startAt.getTime() + durationMin * 60_000);
  return { startAt, endAt, crossesMidnight };
}

export function formatIst12Hour(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}
