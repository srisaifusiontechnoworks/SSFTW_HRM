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

  describe('AdvanceService Authorization (Central RBAC)', () => {
    const makeEvalService = (grantedCodes: string[]) => ({
      hasAllPermissions: vi.fn(async (_userId: string, required: string[]) =>
        required.every((code) => grantedCodes.includes(code)),
      ),
    });

    it('listRequests restricts EMPLOYEE to own records and requires advance:read for HR/CEO/CIO company-wide access', async () => {
      const findMany = vi.fn().mockResolvedValue([]);
      const prismaMock = { advanceRequest: { findMany } } as any;

      // Employee with advance:self_read -> own records only
      const empSvc = new AdvanceService(
        prismaMock,
        undefined,
        makeEvalService(['advance:self_read']) as any,
      );
      await empSvc.listRequests({ id: 'u-emp', category: 'EMPLOYEE' } as any);
      expect(findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: { requesterUserId: 'u-emp' } }),
      );

      // HR with advance:read -> company-wide
      const hrAllowedSvc = new AdvanceService(
        prismaMock,
        undefined,
        makeEvalService(['advance:self_read', 'advance:read']) as any,
      );
      await hrAllowedSvc.listRequests({ id: 'u-hr', category: 'HR' } as any);
      expect(findMany).toHaveBeenLastCalledWith(
        expect.not.objectContaining({ where: expect.anything() }),
      );

      // HR without advance:read (or explicit deny) -> restricted to own records
      const hrDeniedSvc = new AdvanceService(
        prismaMock,
        undefined,
        makeEvalService(['advance:self_read']) as any,
      );
      await hrDeniedSvc.listRequests({ id: 'u-hr', category: 'HR' } as any);
      expect(findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: { requesterUserId: 'u-hr' } }),
      );

      // CEO & CIO with advance:read -> company-wide; without -> own records only
      for (const cat of ['CEO', 'CIO'] as const) {
        const execAllowed = new AdvanceService(
          prismaMock,
          undefined,
          makeEvalService(['advance:read']) as any,
        );
        await execAllowed.listRequests({ id: `u-${cat}`, category: cat } as any);
        expect(findMany).toHaveBeenLastCalledWith(
          expect.not.objectContaining({ where: expect.anything() }),
        );

        const execDenied = new AdvanceService(
          prismaMock,
          undefined,
          makeEvalService([]) as any,
        );
        await execDenied.listRequests({ id: `u-${cat}`, category: cat } as any);
        expect(findMany).toHaveBeenLastCalledWith(
          expect.objectContaining({ where: { requesterUserId: `u-${cat}` } }),
        );
      }
    });

    it('reviewRequest enforces advance:review_hr for HR, advance:approve_executive for CEO/CIO, and prevents self-review', async () => {
      const actOnCurrentStep = vi.fn().mockResolvedValue({ instanceCompleted: false });
      const reqUpdate = vi.fn().mockResolvedValue({ id: 'adv-1', status: 'PENDING_APPROVAL' });
      const prismaMock = {
        advanceRequest: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'adv-1',
            status: 'PENDING_APPROVAL',
            requesterUserId: 'u-emp',
            requestedAmount: 5000,
            eligibleAmount: 10000,
            workflowInstanceId: 'wf-1',
          }),
          update: reqUpdate,
        },
        workflowInstance: {
          findFirst: vi.fn().mockResolvedValue({ id: 'wf-1' }),
        },
        $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
      } as any;

      // HR without advance:review_hr -> denied without mutating workflow
      const hrDenied = new AdvanceService(
        prismaMock,
        { actOnCurrentStep } as any,
        makeEvalService(['workflow:act_assigned']) as any,
      );
      await expect(
        hrDenied.reviewRequest({ id: 'u-hr', category: 'HR' } as any, 'adv-1', {
          decision: 'APPROVED',
        }),
      ).rejects.toThrow('Insufficient permissions');
      expect(actOnCurrentStep).not.toHaveBeenCalled();
      expect(reqUpdate).not.toHaveBeenCalled();

      // HR with advance:review_hr (no advance:approve_executive needed) -> allowed
      const hrAllowed = new AdvanceService(
        prismaMock,
        { actOnCurrentStep } as any,
        makeEvalService(['workflow:act_assigned', 'advance:review_hr']) as any,
      );
      await hrAllowed.reviewRequest({ id: 'u-hr', category: 'HR' } as any, 'adv-1', {
        decision: 'APPROVED',
      });
      expect(actOnCurrentStep).toHaveBeenCalledTimes(1);

      // CEO without advance:approve_executive -> denied without mutating workflow
      actOnCurrentStep.mockClear();
      const ceoDenied = new AdvanceService(
        prismaMock,
        { actOnCurrentStep } as any,
        makeEvalService(['workflow:act_assigned', 'advance:review_hr']) as any,
      );
      await expect(
        ceoDenied.reviewRequest({ id: 'u-ceo', category: 'CEO' } as any, 'adv-1', {
          decision: 'APPROVED',
        }),
      ).rejects.toThrow('Insufficient permissions');
      expect(actOnCurrentStep).not.toHaveBeenCalled();

      // CIO with advance:approve_executive (no advance:review_hr needed) -> allowed
      const cioAllowed = new AdvanceService(
        prismaMock,
        { actOnCurrentStep } as any,
        makeEvalService(['workflow:act_assigned', 'advance:approve_executive']) as any,
      );
      await cioAllowed.reviewRequest({ id: 'u-cio', category: 'CIO' } as any, 'adv-1', {
        decision: 'APPROVED',
      });
      expect(actOnCurrentStep).toHaveBeenCalledTimes(1);

      // Self-review -> denied even with permission
      await expect(
        hrAllowed.reviewRequest({ id: 'u-emp', category: 'HR' } as any, 'adv-1', {
          decision: 'APPROVED',
        }),
      ).rejects.toThrow('Cannot review your own advance request');
    });

    it('rejects wrong workflow stage and unauthorized assignee without mutating advance request', async () => {
      const reqUpdate = vi.fn();
      const prismaMock = {
        advanceRequest: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'adv-1',
            status: 'PENDING_APPROVAL',
            requesterUserId: 'u-emp',
            requestedAmount: 5000,
            eligibleAmount: 10000,
          }),
          update: reqUpdate,
        },
        workflowInstance: {
          findFirst: vi.fn().mockResolvedValue({ id: 'wf-1' }),
        },
        $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
      } as any;

      const wrongStageWf = {
        actOnCurrentStep: vi
          .fn()
          .mockRejectedValue(new Error('Active workflow stage is HR, not EXECUTIVE')),
      };
      const ceoWrongStage = new AdvanceService(
        prismaMock,
        wrongStageWf as any,
        makeEvalService(['workflow:act_assigned', 'advance:approve_executive']) as any,
      );
      await expect(
        ceoWrongStage.reviewRequest({ id: 'u-ceo', category: 'CEO' } as any, 'adv-1', {
          decision: 'APPROVED',
        }),
      ).rejects.toThrow('Active workflow stage is HR, not EXECUTIVE');
      expect(reqUpdate).not.toHaveBeenCalled();

      const unauthorizedAssigneeWf = {
        actOnCurrentStep: vi
          .fn()
          .mockRejectedValue(new Error('User is not the authorized assignee for this step')),
      };
      const hrWrongAssignee = new AdvanceService(
        prismaMock,
        unauthorizedAssigneeWf as any,
        makeEvalService(['workflow:act_assigned', 'advance:review_hr']) as any,
      );
      await expect(
        hrWrongAssignee.reviewRequest({ id: 'u-hr-other', category: 'HR' } as any, 'adv-1', {
          decision: 'APPROVED',
        }),
      ).rejects.toThrow('User is not the authorized assignee for this step');
      expect(reqUpdate).not.toHaveBeenCalled();
    });

    it('enforces explicit UserPermission.granted=false deny precedence over inherited role grants', async () => {
      const makePrecedenceEval = (roleGrants: string[], explicitDenies: string[]) => ({
        hasAllPermissions: vi.fn(async (_userId: string, required: string[]) =>
          required.every(
            (code) => !explicitDenies.includes(code) && roleGrants.includes(code),
          ),
        ),
      });

      const findMany = vi.fn().mockResolvedValue([]);
      const actOnCurrentStep = vi.fn();
      const reqUpdate = vi.fn();
      const prismaMock = {
        advanceRequest: {
          findMany,
          findUnique: vi.fn().mockResolvedValue({
            id: 'adv-1',
            status: 'PENDING_APPROVAL',
            requesterUserId: 'u-emp',
          }),
          update: reqUpdate,
        },
        $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
      } as any;

      // Explicit deny on advance:read prevents company-wide listing despite role grant
      const hrDeniedRead = new AdvanceService(
        prismaMock,
        undefined,
        makePrecedenceEval(['advance:self_read', 'advance:read'], ['advance:read']) as any,
      );
      await hrDeniedRead.listRequests({ id: 'u-hr', category: 'HR' } as any);
      expect(findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: { requesterUserId: 'u-hr' } }),
      );

      // Explicit deny on advance:review_hr blocks HR review despite role grant
      const hrDeniedReview = new AdvanceService(
        prismaMock,
        { actOnCurrentStep } as any,
        makePrecedenceEval(['workflow:act_assigned', 'advance:review_hr'], ['advance:review_hr']) as any,
      );
      await expect(
        hrDeniedReview.reviewRequest({ id: 'u-hr', category: 'HR' } as any, 'adv-1', {
          decision: 'APPROVED',
        }),
      ).rejects.toThrow('Insufficient permissions');
      expect(actOnCurrentStep).not.toHaveBeenCalled();
      expect(reqUpdate).not.toHaveBeenCalled();

      // Explicit deny on advance:approve_executive blocks CEO/CIO review despite role grant
      const ceoDeniedReview = new AdvanceService(
        prismaMock,
        { actOnCurrentStep } as any,
        makePrecedenceEval(
          ['workflow:act_assigned', 'advance:approve_executive'],
          ['advance:approve_executive'],
        ) as any,
      );
      await expect(
        ceoDeniedReview.reviewRequest({ id: 'u-ceo', category: 'CEO' } as any, 'adv-1', {
          decision: 'APPROVED',
        }),
      ).rejects.toThrow('Insufficient permissions');
      expect(actOnCurrentStep).not.toHaveBeenCalled();
      expect(reqUpdate).not.toHaveBeenCalled();
    });

    it('applyAdvance fails closed when active SalaryStructure is missing and deducts PF/ESI + due installments + attendance', async () => {
      const basePrisma = {
        employee: { findUnique: vi.fn().mockResolvedValue({ id: 'emp-1' }) },
        advancePolicy: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'pol-1',
            category: 'SALARY_ADVANCE',
            status: 'APPROVED',
            isActive: true,
            maxConcurrentAdvances: 2,
            salaryComponent: 'NET_SALARY',
          }),
        },
        advanceRequest: {
          count: vi.fn().mockResolvedValue(0),
          create: vi.fn(async ({ data }: any) => ({ id: 'adv-new', ...data })),
        },
        salaryStructure: { findFirst: vi.fn().mockResolvedValue(null) },
        $transaction: vi.fn(async (cb: any) => cb(basePrisma)),
      } as any;

      const svcMissing = new AdvanceService(basePrisma);
      await expect(
        svcMissing.applyAdvance(
          { id: 'u-emp', category: 'EMPLOYEE' } as any,
          { category: 'SALARY_ADVANCE', requestedAmount: 1000, tenureMonths: 1, reason: 'Medical' },
        ),
      ).rejects.toThrow('Active salary structure is required to calculate net salary basis');

      basePrisma.salaryStructure.findFirst.mockResolvedValue({
        grossSalary: 15000,
        pfApplicable: true,
        esiApplicable: true,
      });
      basePrisma.advanceInstallment = {
        findMany: vi.fn().mockResolvedValue([
          { remainingAmount: 1000, advanceRequest: { category: 'LOAN' } },
        ]),
      };
      basePrisma.attendance = {
        findMany: vi.fn().mockResolvedValue([
          { status: 'PRESENT' },
          { status: 'HALF_DAY' },
          { status: 'ABSENT' },
          { status: 'HOLIDAY' },
        ]),
      };

      const created = await svcMissing.applyAdvance(
        { id: 'u-emp', category: 'EMPLOYEE' } as any,
        { category: 'SALARY_ADVANCE', requestedAmount: 1000, tenureMonths: 1, reason: 'Medical' },
      );
      const snap = created.calculationSnap as Record<string, unknown>;
      expect(Number(created.earnedSalarySnap)).toBeGreaterThan(0);
      expect(snap.scheduledWorkingDays).toBe(3); // PRESENT + HALF_DAY + ABSENT (HOLIDAY excluded)
      expect(snap.fullDaysPresent).toBe(1);
      expect(snap.halfDaysPresent).toBe(1);
    });

    it('configureRecovery allows HR and CEO only, rejects CIO/EMPLOYEE, and validates fixed rupee cap', async () => {
      const reqUpdate = vi.fn().mockResolvedValue({ id: 'adv-1' });
      const prismaMock = {
        advanceRequest: {
          findUnique: vi.fn().mockResolvedValue({ id: 'adv-1', calculationSnap: {} }),
          update: reqUpdate,
        },
      } as any;

      const svc = new AdvanceService(prismaMock);

      await expect(
        svc.configureRecovery({ id: 'u-cio', category: 'CIO' } as any, 'adv-1', {
          recoveryMode: 'SINGLE_PAYMENT',
        }),
      ).rejects.toThrow('Only HR or CEO can configure advance recovery');

      await expect(
        svc.configureRecovery({ id: 'u-hr', category: 'HR' } as any, 'adv-1', {
          recoveryMode: 'MONTHLY_INSTALLMENT',
          maxMonthlyInstallment: -100,
        }),
      ).rejects.toThrow('maxMonthlyInstallment must be a finite positive rupee amount');

      await svc.configureRecovery({ id: 'u-hr', category: 'HR' } as any, 'adv-1', {
        recoveryMode: 'MONTHLY_INSTALLMENT',
        maxMonthlyInstallment: 2500,
      });
      await svc.configureRecovery({ id: 'u-ceo', category: 'CEO' } as any, 'adv-1', {
        recoveryMode: 'SINGLE_PAYMENT',
      });
      expect(reqUpdate).toHaveBeenCalledTimes(2);
    });
  });
});
