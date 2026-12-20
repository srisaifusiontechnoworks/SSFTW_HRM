import { describe, expect, it, vi } from 'vitest';
import { LeaveBalanceService } from './leave-balance.service.js';

describe('LeaveBalanceService.getMonthlyLeaveSummary', () => {
  it('computes normal LOP, bridged LOP (without double-counting), and prorated cross-month regularized LOP', async () => {
    const prisma = {
      leaveBalance: {
        findUnique: vi.fn(async () => ({ consumedCl: 0.5 })),
      },
      leaveRequestAllocation: {
        aggregate: vi.fn(async () => ({
          _sum: { lopDays: 3, bridgedDays: 1 },
        })),
      },
      uninformedAbsence: {
        findMany: vi.fn(async () => [
          {
            startDate: new Date('2026-12-30T00:00:00.000Z'),
            endDate: new Date('2027-01-02T00:00:00.000Z'),
            lopDays: 2,
            days: [
              { date: new Date('2026-12-30T00:00:00.000Z'), lopDays: 1 },
              { date: new Date('2027-01-02T00:00:00.000Z'), lopDays: 1 },
            ],
          },
          {
            startDate: new Date('2026-12-10T00:00:00.000Z'),
            endDate: new Date('2026-12-10T00:00:00.000Z'),
            lopDays: 0.5,
            days: [],
          },
          {
            // Legacy multi-day without child days: not fabricated
            startDate: new Date('2026-12-01T00:00:00.000Z'),
            endDate: new Date('2026-12-03T00:00:00.000Z'),
            lopDays: 2,
            days: [],
          },
        ]),
      },
    };

    const svc = new LeaveBalanceService(prisma as never);
    const summary = await svc.getMonthlyLeaveSummary('emp-1', 2026, 12);

    expect(summary).toEqual({
      employeeId: 'emp-1',
      year: 2026,
      month: 12,
      clConsumed: 0.5,
      normalLeaveLop: 3,
      bridgedLop: 1,
      regularizedLop: 1.5,
      overallNetLop: 4.5,
      unallocatedLegacyLop: 2,
      unallocatedLegacyCount: 1,
    });
  });

  it('allocates cross-month selectedDates into their respective months without fabrication', async () => {
    const crossMonthAbsences = [
      {
        startDate: new Date('2027-01-30T00:00:00.000Z'),
        endDate: new Date('2027-02-02T00:00:00.000Z'),
        lopDays: 4,
        days: [
          { date: new Date('2027-01-30T00:00:00.000Z'), lopDays: 1 },
          { date: new Date('2027-01-31T00:00:00.000Z'), lopDays: 1 },
          { date: new Date('2027-02-01T00:00:00.000Z'), lopDays: 1 },
          { date: new Date('2027-02-02T00:00:00.000Z'), lopDays: 1 },
        ],
      },
    ];
    const prisma = {
      leaveBalance: { findUnique: vi.fn(async () => ({ consumedCl: 0 })) },
      leaveRequestAllocation: {
        aggregate: vi.fn(async () => ({
          _sum: { lopDays: 0, bridgedDays: 0 },
        })),
      },
      uninformedAbsence: { findMany: vi.fn(async () => crossMonthAbsences) },
    };

    const svc = new LeaveBalanceService(prisma as never);
    const jan = await svc.getMonthlyLeaveSummary('emp-1', 2027, 1);
    const feb = await svc.getMonthlyLeaveSummary('emp-1', 2027, 2);

    expect(jan.regularizedLop).toBe(2);
    expect(jan.unallocatedLegacyLop).toBe(0);
    expect(feb.regularizedLop).toBe(2);
    expect(feb.unallocatedLegacyLop).toBe(0);
  });

  it('computes net consumedCl = max(0, grossConsumedCl - restoredCl) across approvals, cancellations, and getMonthlyBalance', async () => {
    const cases = [
      { consumedCl: 1.0, restoredCl: 0, expected: 1.0 },
      { consumedCl: 1.0, restoredCl: 1.0, expected: 0 },
      { consumedCl: 1.5, restoredCl: 1.0, expected: 0.5 },
      { consumedCl: 0.5, restoredCl: 0.5, expected: 0 },
      { consumedCl: 0, restoredCl: 0, expected: 0 },
      { consumedCl: 0.5, restoredCl: 1.0, expected: 0 },
    ];

    for (const c of cases) {
      const prisma = {
        leaveBalance: {
          findUnique: vi.fn(async () => ({
            entitledCl: 1,
            consumedCl: c.consumedCl,
            expiredCl: 0,
            restoredCl: c.restoredCl,
            adjustedCl: 0,
          })),
        },
        leaveRequestAllocation: {
          aggregate: vi.fn(async () => ({
            _sum: { clDays: 0.5, lopDays: 0, bridgedDays: 0 },
          })),
        },
        uninformedAbsence: { findMany: vi.fn(async () => []) },
        leaveRequest: {
          aggregate: vi.fn(async () => ({
            _sum: { clDays: 0.5, totalDays: 0 },
          })),
        },
      };

      const svc = new LeaveBalanceService(prisma as never);
      const summary = await svc.getMonthlyLeaveSummary('emp-1', 2027, 1);
      const bal = await svc.getEmployeeBalance('emp-1', 2027, 1);

      expect(summary.clConsumed).toBe(c.expected);
      expect(bal.consumedCl).toBe(c.expected);
      expect(bal.reservedCl).toBe(0.5);
    }
  });
});
