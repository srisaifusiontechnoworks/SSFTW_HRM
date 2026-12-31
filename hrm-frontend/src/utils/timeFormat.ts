export const BUSINESS_TIMEZONE = 'Asia/Kolkata';

/**
 * Formats a 24-hour "HH:mm" string (e.g. "18:00") or ISO/Date into 12-hour "hh:mm AM/PM" in IST.
 */
export function formatTime12h(value: string | Date | null | undefined): string {
  if (!value) return '-';
  if (typeof value === 'string') {
    const hhmmMatch = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
    if (hhmmMatch) {
      const h = Number(hhmmMatch[1]);
      const m = Number(hhmmMatch[2]);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        const period = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 === 0 ? 12 : h % 12;
        return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
      }
    }
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString('en-IN', {
    timeZone: BUSINESS_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
}

/**
 * Computes duration in minutes between two "HH:mm" strings, handling overnight windows.
 */
export function computeDurationMinutes(startTime: string, endTime: string): number {
  const parse = (t: string): number | null => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  };
  const s = parse(startTime);
  const e = parse(endTime);
  if (s === null || e === null) return 0;
  return e > s ? e - s : e + 24 * 60 - s;
}
