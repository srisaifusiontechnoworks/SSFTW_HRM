import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { calculateEarnedSalary } from './earned-salary-calculator.js';
import { AdvanceService } from './advance.service.js';

describe('AdvanceService & EarnedSalaryCalculator', () => {
  it('calculates earned salary using scheduled working days, half-days (0.5), and leave deduction', () => {
    const res = calculateEarnedSalary({
      monthlySalaryBasis: 30000,
      scheduledWorkingDays: 25,
      fullDaysPresent: 10,
      halfDaysPresent: 2,
      approvedLeaveDays: 1,
      salaryComponent: 'BASIC',
      applicationDate: '2026-12-22',
    });
    expect(res.eligibleEarnedDays).toBe(10);
    expect(res.earnedSalary).toBe(12000);
  });

  it('rejects non-HR policy creation and non-executive policy approval', async () => {
    const prismaMock = {} as any;
    const service = new AdvanceService(prismaMock);

    await expect(
      service.createPolicy(
        { id: 'u-emp', category: 'EMPLOYEE' } as any,
        {
          category: 'SALARY_ADVANCE',
          salaryComponent: 'BASIC',
          maxConcurrentAdvances: 1,
          maxMonthlyDeduction: 5000,
          repaymentStartMonthsAfter: 1,
          effectiveFrom: '2027-01-01',
        },
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.reviewPolicy(
        { id: 'u-hr', category: 'HR' } as any,
        'pol-1',
        { decision: 'APPROVED' },
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.createPolicy(
        { id: 'u-hr', category: 'HR' } as any,
        {
          category: 'SALARY_ADVANCE',
          salaryComponent: 'HII',
          maxConcurrentAdvances: 1,
          maxMonthlyDeduction: 5000,
          repaymentStartMonthsAfter: 1,
          effectiveFrom: '2027-01-01',
        },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('requires mandatory reason for above-ceiling executive approval', async () => {
    const prismaMock = {
      advanceRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'adv-1',
          requesterUserId: 'u-emp',
          status: 'PENDING_APPROVAL',
          isAboveCeiling: true,
          requestedAmount: 20000,
          tenureMonths: 2,
        }),
      },
    } as any;
    const service = new AdvanceService(prismaMock);

    await expect(
      service.reviewRequest(
        { id: 'u-ceo', category: 'CEO' } as any,
        'adv-1',
        { decision: 'APPROVED', aboveCeilingReason: '' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents duplicate disbursement and overpayment beyond outstanding principal', async () => {
    const findUnique = vi
      .fn()
      .mockResolvedValueOnce({ id: 'adv-1', status: 'DISBURSED' })
      .mockResolvedValueOnce({
        id: 'adv-1',
        status: 'DISBURSED',
        outstandingPrincipal: 5000,
        repayments: [],
      });
    const prismaMock = {
      $transaction: vi.fn(async (cb: any) =>
        cb({ advanceRequest: { findUnique } }),
      ),
    } as any;
    const service = new AdvanceService(prismaMock);

    await expect(
      service.disburseRequest(
        { id: 'u-hr', category: 'HR' } as any,
        'adv-1',
        { reference: 'TXN-1' },
      ),
    ).rejects.toThrow(ConflictException);

    await expect(
      service.recordRepayment(
        { id: 'u-hr', category: 'HR' } as any,
        'adv-1',
        { amount: 6000, method: 'MANUAL_BANK', reference: 'REC-1' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('reverses repayment auditable and blocks duplicate reversal', async () => {
    const createReversal = vi.fn().mockResolvedValue({ id: 'rev-1', reversedAmount: 2000 });
    const updateReq = vi.fn().mockResolvedValue({});
    const findRep = vi
      .fn()
      .mockResolvedValueOnce({
        id: 'rep-1',
        advanceRequestId: 'adv-1',
        amount: 2000,
        reversal: null,
        advanceRequest: { outstandingPrincipal: 3000 },
      })
      .mockResolvedValueOnce({
        id: 'rep-1',
        advanceRequestId: 'adv-1',
        amount: 2000,
        reversal: { id: 'rev-1' },
        advanceRequest: { outstandingPrincipal: 5000 },
      });
    const prismaMock = {
      $transaction: vi.fn(async (cb: any) =>
        cb({
          advanceRepayment: { findUnique: findRep },
          advanceRepaymentReversal: { create: createReversal },
          advanceRequest: { update: updateReq },
        }),
      ),
    } as any;
    const service = new AdvanceService(prismaMock);

    const rev = await service.reverseRepayment(
      { id: 'u-hr', category: 'HR' } as any,
      'rep-1',
      { reason: 'Bounced cheque', reference: 'REV-001' },
    );
    expect(rev.reversedAmount).toBe(2000);
    expect(updateReq).toHaveBeenCalledWith({
      where: { id: 'adv-1' },
      data: { outstandingPrincipal: 5000, status: 'REPAYING' },
    });

    await expect(
      service.reverseRepayment(
        { id: 'u-hr', category: 'HR' } as any,
        'rep-1',
        { reason: 'Retry', reference: 'REV-002' },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('enforces concurrent advance limit and blocks HR self-review', async () => {
    const prismaMock = {
      employee: { findUnique: vi.fn().mockResolvedValue({ id: 'emp-hr' }) },
      advancePolicy: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'pol-1',
          category: 'SALARY_ADVANCE',
          maxConcurrentAdvances: 1,
          salaryComponent: 'BASIC',
        }),
      },
      advanceRequest: {
        count: vi.fn().mockResolvedValue(1),
        findUnique: vi.fn().mockResolvedValue({
          id: 'adv-hr',
          requesterUserId: 'u-hr',
          status: 'PENDING_APPROVAL',
        }),
      },
    } as any;
    const service = new AdvanceService(prismaMock);

    await expect(
      service.applyAdvance(
        { id: 'u-hr', category: 'HR' } as any,
        {
          category: 'SALARY_ADVANCE',
          requestedAmount: 5000,
          tenureMonths: 1,
          reason: 'Emergency',
        },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.reviewRequest(
        { id: 'u-hr', category: 'HR' } as any,
        'adv-hr',
        { decision: 'APPROVED' },
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.getRequestFinancialContext(
        { id: 'u-emp', category: 'EMPLOYEE' } as any,
        'adv-hr',
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.getExecutiveSummary({ id: 'u-hr', category: 'HR' } as any),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allocates partial repayment across installments without marking partial installment PAID', async () => {
    const instUpdate = vi.fn().mockResolvedValue({});
    const prismaMock = {
      $transaction: vi.fn(async (cb: any) =>
        cb({
          advanceRequest: {
            findUnique: vi.fn().mockResolvedValue({
              id: 'adv-1',
              status: 'DISBURSED',
              outstandingPrincipal: 10000,
              repayments: [],
            }),
            update: vi.fn().mockResolvedValue({}),
          },
          advanceRepayment: {
            create: vi.fn().mockResolvedValue({ id: 'rep-1', amount: 3000 }),
          },
          advanceInstallment: {
            findMany: vi.fn().mockResolvedValue([
              { id: 'inst-1', installmentNumber: 1, collectedAmount: 0, remainingAmount: 5000 },
            ]),
            update: instUpdate,
          },
        }),
      ),
    } as any;
    const service = new AdvanceService(prismaMock);

    await service.recordRepayment(
      { id: 'u-hr', category: 'HR' } as any,
      'adv-1',
      { amount: 3000, method: 'MANUAL_BANK', reference: 'REC-3000' },
    );
    expect(instUpdate).toHaveBeenCalledWith({
      where: { id: 'inst-1' },
      data: { collectedAmount: 3000, remainingAmount: 2000, status: 'PARTIAL' },
    });
  });

  it('allocates repayment across multiple installments and restores all affected installments on reversal', async () => {
    const instUpdate = vi.fn().mockResolvedValue({});
    const allocCreate = vi.fn().mockResolvedValue({});
    const prismaMock = {
      $transaction: vi.fn(async (cb: any) =>
        cb({
          advanceRequest: {
            findUnique: vi.fn().mockResolvedValue({
              id: 'adv-1',
              status: 'DISBURSED',
              outstandingPrincipal: 10000,
              repayments: [],
            }),
            update: vi.fn().mockResolvedValue({}),
          },
          advanceRepayment: {
            create: vi.fn().mockResolvedValue({ id: 'rep-multi', amount: 7000 }),
            findUnique: vi.fn().mockResolvedValue({
              id: 'rep-multi',
              advanceRequestId: 'adv-1',
              amount: 7000,
              reversal: null,
              advanceRequest: { outstandingPrincipal: 3000 },
              allocations: [
                { allocatedAmount: 5000, installment: { id: 'inst-1', collectedAmount: 5000, remainingAmount: 0 } },
                { allocatedAmount: 2000, installment: { id: 'inst-2', collectedAmount: 2000, remainingAmount: 3000 } },
              ],
            }),
          },
          advanceInstallment: {
            findMany: vi.fn().mockResolvedValue([
              { id: 'inst-1', installmentNumber: 1, collectedAmount: 0, remainingAmount: 5000 },
              { id: 'inst-2', installmentNumber: 2, collectedAmount: 0, remainingAmount: 5000 },
            ]),
            update: instUpdate,
          },
          advanceRepaymentAllocation: { create: allocCreate },
          advanceRepaymentReversal: { create: vi.fn().mockResolvedValue({ id: 'rev-multi' }) },
        }),
      ),
    } as any;
    const service = new AdvanceService(prismaMock);

    await service.recordRepayment(
      { id: 'u-hr', category: 'HR' } as any,
      'adv-1',
      { amount: 7000, method: 'MANUAL_BANK', reference: 'REC-7000' },
    );
    expect(allocCreate).toHaveBeenCalledTimes(2);
    expect(instUpdate).toHaveBeenCalledWith({
      where: { id: 'inst-1' },
      data: { collectedAmount: 5000, remainingAmount: 0, status: 'PAID' },
    });
    expect(instUpdate).toHaveBeenCalledWith({
      where: { id: 'inst-2' },
      data: { collectedAmount: 2000, remainingAmount: 3000, status: 'PARTIAL' },
    });

    await service.reverseRepayment(
      { id: 'u-hr', category: 'HR' } as any,
      'rep-multi',
      { reason: 'Reversal test', reference: 'REV-7000' },
    );
    expect(instUpdate).toHaveBeenCalledWith({
      where: { id: 'inst-1' },
      data: { collectedAmount: 0, remainingAmount: 5000, status: 'PENDING' },
    });
    expect(instUpdate).toHaveBeenCalledWith({
      where: { id: 'inst-2' },
      data: { collectedAmount: 0, remainingAmount: 5000, status: 'PENDING' },
    });
  });
});
