import { describe, expect, it, vi } from 'vitest';
import { LeaveBridgingService } from './leave-bridging.service.js';

function makeBridgingService(options?: {
  holidays?: string[];
  weeklyOffDays?: number[];
  attendanceByIso?: Record<string, { status: string; checkIn?: Date | null }>;
  fullDayLeaveByIso?: Record<string, boolean>;
}) {
  const holidaySet = new Set(options?.holidays ?? []);
  const weeklyOffSet = new Set(options?.weeklyOffDays ?? [0]); // Sunday default

  const prisma = {
    holidayCalendar: {
      findMany: vi.fn(async ({ where }: { where: { date: Date } }) => {
        const iso = where.date.toISOString().slice(0, 10);
        if (holidaySet.has(iso)) {
          return [{ scope: 'COMPANY', holidayType: 'PUBLIC', name: 'Holiday' }];
        }
        return [];
      }),
    },
    weeklyOffRule: {
      findMany: vi.fn(async ({ where }: { where: { dayOfWeek: number } }) => {
        if (weeklyOffSet.has(where.dayOfWeek)) {
          return [{ scope: 'COMPANY', shiftCode: null }];
        }
        return [];
      }),
    },
    employeeShiftAssignment: {
      findFirst: vi.fn(async () => null),
    },
    attendance: {
      findUnique: vi.fn(
        async ({ where }: { where: { employeeId_date: { date: Date } } }) => {
          const iso = where.employeeId_date.date.toISOString().slice(0, 10);
          const rec = options?.attendanceByIso?.[iso];
          if (!rec) return null;
          return {
            status: rec.status,
            checkIn: rec.checkIn ?? null,
            punches: [],
          };
        },
      ),
    },
    leaveRequestDay: {
      findMany: vi.fn(async ({ where }: { where: { date?: Date | { in: Date[] }; deductionType?: unknown } }) => {
        if (where.date instanceof Date) {
          const iso = where.date.toISOString().slice(0, 10);
          return options?.fullDayLeaveByIso?.[iso] ? [{ id: `day-${iso}` }] : [];
        }
        return [];
      }),
    },
  };

  return new LeaveBridgingService(prisma as never);
}

describe('LeaveBridgingService (Stage 2A V3 Continuity)', () => {
  it('never bridges half-day requests (Sat afternoon, Mon morning, Sat afternoon + Mon morning)', async () => {
    const svc = makeBridgingService({ weeklyOffDays: [0] });

    const satPm = await svc.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-19T00:00:00.000Z'),
      new Date('2026-12-19T00:00:00.000Z'),
      true,
      'SECOND_HALF',
    );
    expect(satPm.hasBridging).toBe(false);
    expect(satPm.bridgedDates.size).toBe(0);

    const monAm = await svc.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-21T00:00:00.000Z'),
      new Date('2026-12-21T00:00:00.000Z'),
      true,
      'FIRST_HALF',
    );
    expect(monAm.hasBridging).toBe(false);
    expect(monAm.bridgedDates.size).toBe(0);
  });

  it('bridges Sunday in Thu-Tue continuous full-day leave', async () => {
    const svc = makeBridgingService({ weeklyOffDays: [0] });
    const res = await svc.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-17T00:00:00.000Z'),
      new Date('2026-12-22T00:00:00.000Z'),
      false,
    );
    expect(res.hasBridging).toBe(true);
    expect(Array.from(res.bridgedDates)).toEqual(['2026-12-20']);
  });

  it('bridges Sunday when Saturday and Monday are both full-day leave', async () => {
    const svc = makeBridgingService({
      weeklyOffDays: [0],
      fullDayLeaveByIso: { '2026-12-21': true },
    });
    const res = await svc.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-19T00:00:00.000Z'),
      new Date('2026-12-19T00:00:00.000Z'),
      false,
    );
    expect(res.hasBridging).toBe(true);
    expect(Array.from(res.bridgedDates)).toEqual(['2026-12-20']);
  });

  it('does not bridge Sunday when Saturday is leave and Monday is present', async () => {
    const svc = makeBridgingService({
      weeklyOffDays: [0],
      attendanceByIso: { '2026-12-21': { status: 'PRESENT' } },
    });
    const res = await svc.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-19T00:00:00.000Z'),
      new Date('2026-12-19T00:00:00.000Z'),
      false,
    );
    expect(res.hasBridging).toBe(false);
    expect(res.bridgedDates.size).toBe(0);
  });

  it('breaks continuity when full-day or half-day attendance exists on an intervening date', async () => {
    const svcHalf = makeBridgingService({
      weeklyOffDays: [0],
      attendanceByIso: { '2026-12-19': { status: 'HALF_DAY' } },
    });
    const resHalf = await svcHalf.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-17T00:00:00.000Z'),
      new Date('2026-12-21T00:00:00.000Z'),
      false,
    );
    expect(resHalf.hasBridging).toBe(false);

    const svcFull = makeBridgingService({
      weeklyOffDays: [0],
      attendanceByIso: { '2026-12-19': { status: 'PRESENT' } },
    });
    const resFull = await svcFull.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-17T00:00:00.000Z'),
      new Date('2026-12-21T00:00:00.000Z'),
      false,
    );
    expect(resFull.hasBridging).toBe(false);
  });

  it('bridges multiple configured non-Sunday holidays inside continuous full-day leave', async () => {
    const svc = makeBridgingService({
      weeklyOffDays: [],
      holidays: ['2026-12-24', '2026-12-25'],
    });
    const res = await svc.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-23T00:00:00.000Z'),
      new Date('2026-12-26T00:00:00.000Z'),
      false,
    );
    expect(res.hasBridging).toBe(true);
    expect(Array.from(res.bridgedDates).sort()).toEqual([
      '2026-12-24',
      '2026-12-25',
    ]);
  });

  it('bridges consecutive boundary holidays (Sat leave + Sun/Mon holidays + Tue leave) and breaks on attendance', async () => {
    const svc = makeBridgingService({
      weeklyOffDays: [0],
      holidays: ['2026-12-21'],
      fullDayLeaveByIso: { '2026-12-22': true },
    });
    const bridged = await svc.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-19T00:00:00.000Z'),
      new Date('2026-12-19T00:00:00.000Z'),
      false,
    );
    expect(bridged.hasBridging).toBe(true);
    expect(Array.from(bridged.bridgedDates).sort()).toEqual([
      '2026-12-20',
      '2026-12-21',
    ]);

    const svcWithAttendance = makeBridgingService({
      weeklyOffDays: [0],
      holidays: ['2026-12-21'],
      fullDayLeaveByIso: { '2026-12-22': true },
      attendanceByIso: { '2026-12-22': { status: 'PRESENT' } },
    });
    const notBridged = await svcWithAttendance.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-19T00:00:00.000Z'),
      new Date('2026-12-19T00:00:00.000Z'),
      false,
    );
    expect(notBridged.hasBridging).toBe(false);
    expect(notBridged.bridgedDates.size).toBe(0);

    const halfDay = await svc.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-19T00:00:00.000Z'),
      new Date('2026-12-19T00:00:00.000Z'),
      true,
      'SECOND_HALF',
    );
    expect(halfDay.hasBridging).toBe(false);
  });

  it('bridges non-Sunday consecutive boundary holidays (Wed/Thu holidays between Tue and Fri leave)', async () => {
    const svc = makeBridgingService({
      weeklyOffDays: [],
      holidays: ['2026-12-23', '2026-12-24'],
      fullDayLeaveByIso: { '2026-12-25': true },
    });
    const res = await svc.detectBridgedDates(
      'emp-1',
      null,
      new Date('2026-12-22T00:00:00.000Z'),
      new Date('2026-12-22T00:00:00.000Z'),
      false,
    );
    expect(res.hasBridging).toBe(true);
    expect(Array.from(res.bridgedDates).sort()).toEqual([
      '2026-12-23',
      '2026-12-24',
    ]);
  });
});
