import { describe, expect, it, vi } from 'vitest';
import { LeaveBridgingService } from './leave-bridging.service.js';
import { LeaveCalculationService } from './leave-calculation.service.js';

function makeCalcService(options?: {
  holidays?: string[];
  weeklyOffDays?: number[];
  attendanceByIso?: Record<string, { status: string; checkIn?: Date | null }>;
  fullDayLeaveByIso?: Record<string, boolean>;
}) {
  const holidaySet = new Set(options?.holidays ?? []);
  const weeklyOffSet = new Set(options?.weeklyOffDays ?? [0]);

  const prisma = {
    holidayCalendar: {
      findMany: vi.fn(async ({ where }: { where: { date: Date } }) => {
        const iso = where.date.toISOString().slice(0, 10);
        return holidaySet.has(iso)
          ? [{ scope: 'COMPANY', holidayType: 'PUBLIC', name: 'Holiday' }]
          : [];
      }),
    },
    weeklyOffRule: {
      findMany: vi.fn(async ({ where }: { where: { dayOfWeek: number } }) =>
        weeklyOffSet.has(where.dayOfWeek)
          ? [{ scope: 'COMPANY', shiftCode: null }]
          : [],
      ),
    },
    employeeShiftAssignment: {
      findFirst: vi.fn(async () => null),
    },
    attendance: {
      findUnique: vi.fn(
        async ({ where }: { where: { employeeId_date: { date: Date } } }) => {
          const iso = where.employeeId_date.date.toISOString().slice(0, 10);
          const rec = options?.attendanceByIso?.[iso];
          return rec
            ? { status: rec.status, checkIn: rec.checkIn ?? null, punches: [] }
            : null;
        },
      ),
    },
    leaveRequestDay: {
      findMany: vi.fn(async ({ where }: { where: { date?: Date } }) => {
        if (where.date instanceof Date) {
          const iso = where.date.toISOString().slice(0, 10);
          return options?.fullDayLeaveByIso?.[iso] ? [{ id: `day-${iso}` }] : [];
        }
        return [];
      }),
    },
  };

  const bridging = new LeaveBridgingService(prisma as never);
  return new LeaveCalculationService(prisma as never, bridging);
}

describe('LeaveCalculationService (Stage 2B V3 Rules)', () => {
  it('Thu-Tue continuous full-day leave with Sunday holiday: 6 LOP, 0 CL', async () => {
    const svc = makeCalcService({ weeklyOffDays: [0] });
    const res = await svc.calculateLeave(
      'emp-1',
      null,
      new Date('2026-12-17T00:00:00.000Z'),
      new Date('2026-12-22T00:00:00.000Z'),
      false,
      new Map([['2026-12', 1]]),
    );
    expect(res.clDays).toBe(0);
    expect(res.lopDays).toBe(6);
    expect(res.bridgedDays).toBe(1);
    expect(res.allocations).toEqual([
      { year: 2026, month: 12, clDays: 0, lopDays: 6, bridgedDays: 1 },
    ]);
  });

  it('Sat full-day leave, Sun holiday, Mon present: 1 CL, 0 LOP, 0 bridged', async () => {
    const svc = makeCalcService({
      weeklyOffDays: [0],
      attendanceByIso: { '2026-12-21': { status: 'PRESENT' } },
    });
    const res = await svc.calculateLeave(
      'emp-1',
      null,
      new Date('2026-12-19T00:00:00.000Z'),
      new Date('2026-12-19T00:00:00.000Z'),
      false,
      new Map([['2026-12', 1]]),
    );
    expect(res.clDays).toBe(1);
    expect(res.lopDays).toBe(0);
    expect(res.bridgedDays).toBe(0);
  });

  it('Sun holiday, Mon full-day leave: 1 CL, 0 LOP, 0 bridged', async () => {
    const svc = makeCalcService({ weeklyOffDays: [0] });
    const res = await svc.calculateLeave(
      'emp-1',
      null,
      new Date('2026-12-21T00:00:00.000Z'),
      new Date('2026-12-21T00:00:00.000Z'),
      false,
      new Map([['2026-12', 1]]),
    );
    expect(res.clDays).toBe(1);
    expect(res.lopDays).toBe(0);
    expect(res.bridgedDays).toBe(0);
  });

  it('Half-day Sat afternoon + Mon morning with Sun holiday: 0.5 CL each, 0 bridged', async () => {
    const svc = makeCalcService({ weeklyOffDays: [0] });
    const satPm = await svc.calculateLeave(
      'emp-1',
      null,
      new Date('2026-12-19T00:00:00.000Z'),
      new Date('2026-12-19T00:00:00.000Z'),
      true,
      new Map([['2026-12', 1]]),
      'SECOND_HALF',
    );
    const monAm = await svc.calculateLeave(
      'emp-1',
      null,
      new Date('2026-12-21T00:00:00.000Z'),
      new Date('2026-12-21T00:00:00.000Z'),
      true,
      new Map([['2026-12', 0.5]]),
      'FIRST_HALF',
    );
    expect(satPm.clDays).toBe(0.5);
    expect(satPm.lopDays).toBe(0);
    expect(satPm.bridgedDays).toBe(0);
    expect(monAm.clDays).toBe(0.5);
    expect(monAm.lopDays).toBe(0);
    expect(monAm.bridgedDays).toBe(0);
  });

  it('splits partial CL (0.5 CL + 0.5 LOP) and handles exhausted CL (0 CL + 1 LOP)', async () => {
    const svc = makeCalcService({ weeklyOffDays: [0] });
    const partial = await svc.calculateLeave(
      'emp-1',
      null,
      new Date('2026-12-22T00:00:00.000Z'),
      new Date('2026-12-22T00:00:00.000Z'),
      false,
      new Map([['2026-12', 0.5]]),
    );
    expect(partial.clDays).toBe(0.5);
    expect(partial.lopDays).toBe(0.5);

    const exhausted = await svc.calculateLeave(
      'emp-1',
      null,
      new Date('2026-12-22T00:00:00.000Z'),
      new Date('2026-12-22T00:00:00.000Z'),
      false,
      new Map([['2026-12', 0]]),
    );
    expect(exhausted.clDays).toBe(0);
    expect(exhausted.lopDays).toBe(1);
    expect(exhausted.days.map((d) => d.deductionType)).toEqual(['LOP']);
    expect(exhausted.allocations).toEqual([
      { year: 2026, month: 12, clDays: 0, lopDays: 1, bridgedDays: 0 },
    ]);
  });

  it('allocates cross-month CL and LOP independently across Dec 31 and Jan 1', async () => {
    const svc = makeCalcService({ weeklyOffDays: [] });
    const res = await svc.calculateLeave(
      'emp-1',
      null,
      new Date('2026-12-31T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
      false,
      new Map([
        ['2026-12', 1],
        ['2027-01', 0],
      ]),
    );
    expect(res.clDays).toBe(1);
    expect(res.lopDays).toBe(1);
    expect(res.bridgedDays).toBe(0);
    expect(
      res.days.map((d) => ({
        date: d.date.toISOString().slice(0, 10),
        deductionType: d.deductionType,
      })),
    ).toEqual([
      { date: '2026-12-31', deductionType: 'CL' },
      { date: '2027-01-01', deductionType: 'LOP' },
    ]);
    expect(res.allocations).toEqual([
      { year: 2026, month: 12, clDays: 1, lopDays: 0, bridgedDays: 0 },
      { year: 2027, month: 1, clDays: 0, lopDays: 1, bridgedDays: 0 },
    ]);
  });
});
