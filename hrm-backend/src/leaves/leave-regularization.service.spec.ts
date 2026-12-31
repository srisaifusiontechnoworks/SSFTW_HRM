import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { LeaveRegularizationService } from './leave-regularization.service.js';

describe('LeaveRegularizationService', () => {
  it('throws NotFoundException (404) before any writes when employeeId does not exist', async () => {
    const tx = {
      employee: {
        findUnique: vi.fn(async () => null),
      },
      uninformedAbsence: {
        create: vi.fn(),
      },
      auditLog: {
        create: vi.fn(),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    };
    const balanceService = {
      recordLedgerEntry: vi.fn(),
    };

    const svc = new LeaveRegularizationService(
      prisma as never,
      balanceService as never,
    );

    await expect(
      svc.regularizeAbsence(
        {
          employeeId: 'UAT001',
          startDate: '2026-12-23',
          endDate: '2026-12-23',
          investigationReason: 'Test',
          decision: 'MARK_LOP',
          clDays: 0,
          lopDays: 1,
        },
        'hr-user-1',
      ),
    ).rejects.toThrow(NotFoundException);

    expect(tx.uninformedAbsence.create).not.toHaveBeenCalled();
    expect(balanceService.recordLedgerEntry).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('creates UninformedAbsence and AuditLog when valid internal employeeId exists', async () => {
    const tx = {
      employee: {
        findUnique: vi.fn(async () => ({ id: 'emp-cuid-1' })),
      },
      uninformedAbsence: {
        create: vi.fn(async () => ({ id: 'abs-1' })),
      },
      uninformedAbsenceDay: {
        createMany: vi.fn(async () => ({ count: 1 })),
      },
      auditLog: {
        create: vi.fn(async () => ({ id: 'aud-1' })),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    };
    const balanceService = {
      recordLedgerEntry: vi.fn(),
    };

    const svc = new LeaveRegularizationService(
      prisma as never,
      balanceService as never,
    );

    const res = await svc.regularizeAbsence(
      {
        employeeId: 'emp-cuid-1',
        startDate: '2026-12-23',
        endDate: '2026-12-23',
        investigationReason: 'Test',
        decision: 'MARK_LOP',
        clDays: 0,
        lopDays: 1,
      },
      'hr-user-1',
    );

    expect(res).toEqual({ id: 'abs-1' });
    expect(tx.uninformedAbsence.create).toHaveBeenCalledTimes(1);
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('blocks HR and CEO from regularizing their own uninformed absence (403)', async () => {
    const tx = {
      employee: {
        findUnique: vi.fn(async () => ({
          id: 'emp-self',
          userId: 'actor-1',
        })),
      },
      uninformedAbsence: { create: vi.fn() },
      auditLog: { create: vi.fn() },
    };
    const prisma = {
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    };
    const svc = new LeaveRegularizationService(
      prisma as never,
      { recordLedgerEntry: vi.fn() } as never,
    );

    await expect(
      svc.regularizeAbsence(
        {
          employeeId: 'emp-self',
          startDate: '2026-12-01',
          endDate: '2026-12-01',
          investigationReason: 'Self test',
          decision: 'REGULARIZE_CL',
          clDays: 1,
          lopDays: 0,
        },
        'actor-1',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(tx.uninformedAbsence.create).not.toHaveBeenCalled();
  });

  it('rejects missing or empty selectedDates for multi-day MARK_LOP', async () => {
    const svc = new LeaveRegularizationService(
      { $transaction: vi.fn() } as never,
      { recordLedgerEntry: vi.fn() } as never,
    );

    await expect(
      svc.regularizeAbsence(
        {
          employeeId: 'emp-1',
          startDate: '2027-01-30',
          endDate: '2027-02-02',
          investigationReason: 'Multi-day LOP',
          decision: 'MARK_LOP',
          clDays: 0,
          lopDays: 4,
        },
        'actor-1',
      ),
    ).rejects.toThrow('selectedDates are required for multi-day MARK_LOP regularization');

    await expect(
      svc.regularizeAbsence(
        {
          employeeId: 'emp-1',
          startDate: '2027-01-30',
          endDate: '2027-02-02',
          investigationReason: 'Multi-day LOP',
          decision: 'MARK_LOP',
          clDays: 0,
          lopDays: 4,
          selectedDates: [],
        },
        'actor-1',
      ),
    ).rejects.toThrow('selectedDates are required for multi-day MARK_LOP regularization');
  });

  it('rejects duplicate dates, out-of-range dates, invalid LOP amounts, and mismatched totals', async () => {
    const svc = new LeaveRegularizationService(
      { $transaction: vi.fn() } as never,
      { recordLedgerEntry: vi.fn() } as never,
    );

    await expect(
      svc.regularizeAbsence(
        {
          employeeId: 'emp-1',
          startDate: '2027-01-30',
          endDate: '2027-02-02',
          investigationReason: 'Dup',
          decision: 'MARK_LOP',
          clDays: 0,
          lopDays: 2,
          selectedDates: [
            { date: '2027-01-30', lopDays: 1 },
            { date: '2027-01-30', lopDays: 1 },
          ],
        },
        'actor-1',
      ),
    ).rejects.toThrow('Duplicate selected date: 2027-01-30');

    await expect(
      svc.regularizeAbsence(
        {
          employeeId: 'emp-1',
          startDate: '2027-01-30',
          endDate: '2027-02-02',
          investigationReason: 'Range',
          decision: 'MARK_LOP',
          clDays: 0,
          lopDays: 1,
          selectedDates: [{ date: '2027-02-05', lopDays: 1 }],
        },
        'actor-1',
      ),
    ).rejects.toThrow('Selected date 2027-02-05 is outside absence range');

    await expect(
      svc.regularizeAbsence(
        {
          employeeId: 'emp-1',
          startDate: '2027-01-30',
          endDate: '2027-02-02',
          investigationReason: 'Amount',
          decision: 'MARK_LOP',
          clDays: 0,
          lopDays: 2,
          selectedDates: [{ date: '2027-01-30', lopDays: 2 }],
        },
        'actor-1',
      ),
    ).rejects.toThrow('Selected date 2027-01-30 lopDays must be 0.5 or 1');

    await expect(
      svc.regularizeAbsence(
        {
          employeeId: 'emp-1',
          startDate: '2027-01-30',
          endDate: '2027-02-02',
          investigationReason: 'Sum',
          decision: 'MARK_LOP',
          clDays: 0,
          lopDays: 4,
          selectedDates: [
            { date: '2027-01-30', lopDays: 1 },
            { date: '2027-01-31', lopDays: 1 },
          ],
        },
        'actor-1',
      ),
    ).rejects.toThrow('Sum of selectedDates lopDays must equal total lopDays');
  });

  it('rejects duplicate or partially overlapping MARK_LOP dates with ConflictException (409)', async () => {
    const tx = {
      $executeRaw: vi.fn(async () => 1),
      employee: {
        findUnique: vi.fn(async () => ({ id: 'emp-1', userId: 'user-1' })),
      },
      uninformedAbsenceDay: {
        findMany: vi.fn(async () => [
          { date: new Date('2027-01-31T00:00:00.000Z') },
        ]),
        createMany: vi.fn(),
      },
      uninformedAbsence: {
        findMany: vi.fn(async () => []),
        create: vi.fn(),
      },
      auditLog: { create: vi.fn() },
    };
    const prisma = {
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    };
    const svc = new LeaveRegularizationService(
      prisma as never,
      { recordLedgerEntry: vi.fn() } as never,
    );

    await expect(
      svc.regularizeAbsence(
        {
          employeeId: 'emp-1',
          startDate: '2027-01-30',
          endDate: '2027-02-01',
          investigationReason: 'Overlap',
          decision: 'MARK_LOP',
          clDays: 0,
          lopDays: 2,
          selectedDates: [
            { date: '2027-01-30', lopDays: 1 },
            { date: '2027-01-31', lopDays: 1 },
          ],
        },
        'actor-1',
      ),
    ).rejects.toThrow(ConflictException);

    expect(tx.uninformedAbsence.create).not.toHaveBeenCalled();
    expect(tx.uninformedAbsenceDay.createMany).not.toHaveBeenCalled();
  });

  it('detects legacy UninformedAbsence parent records without child dates as 409 Conflict', async () => {
    const tx = {
      $executeRaw: vi.fn(async () => 1),
      employee: {
        findUnique: vi.fn(async () => ({ id: 'emp-1', userId: 'user-1' })),
      },
      uninformedAbsenceDay: {
        findMany: vi.fn(async () => []),
        createMany: vi.fn(),
      },
      uninformedAbsence: {
        findMany: vi.fn(async () => [
          {
            startDate: new Date('2027-01-30T00:00:00.000Z'),
            endDate: new Date('2027-02-01T00:00:00.000Z'),
          },
        ]),
        create: vi.fn(),
      },
      auditLog: { create: vi.fn() },
    };
    const prisma = {
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    };
    const svc = new LeaveRegularizationService(
      prisma as never,
      { recordLedgerEntry: vi.fn() } as never,
    );

    await expect(
      svc.regularizeAbsence(
        {
          employeeId: 'emp-1',
          startDate: '2027-01-31',
          endDate: '2027-01-31',
          investigationReason: 'Legacy overlap',
          decision: 'MARK_LOP',
          clDays: 0,
          lopDays: 1,
          selectedDates: [{ date: '2027-01-31', lopDays: 1 }],
        },
        'actor-1',
      ),
    ).rejects.toThrow('Already regularized LOP for date(s): 2027-01-31');

    expect(tx.uninformedAbsence.create).not.toHaveBeenCalled();
  });
});
