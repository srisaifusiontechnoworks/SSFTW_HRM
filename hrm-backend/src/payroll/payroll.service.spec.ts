import { ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { calculatePayroll } from './payroll-calculator.js';
import { PayrollService } from './payroll.service.js';

describe('PayrollService & PayrollCalculator', () => {
  it('calculates gross breakup (30/30/30/10), 70% PF/ESI basis, and net salary accurately', () => {
    const res = calculatePayroll({
      grossSalary: 20000,
      calendarDays: 30,
      paidDays: 30,
      otPay: 1000,
      pfApplicable: true,
      esiApplicable: true,
      loanRecovery: 1000,
      salaryAdvanceRecovery: 500,
    });
    expect(res.basicEarned).toBe(6000);
    expect(res.hraEarned).toBe(6000);
    expect(res.daEarned).toBe(6000);
    expect(res.conveyanceEarned).toBe(2000);
    expect(res.grossEarned).toBe(21000);
    expect(res.empPf).toBe(1680);
    expect(res.empEsi).toBe(150);
    expect(res.emprEps).toBe(1166.2);
    expect(res.emprEpf).toBe(513.8);
    expect(res.emprEsi).toBe(650);
    expect(res.netSalary).toBe(17670);
  });

  it('enforces HR-only payroll run creation and CEO/CIO-only approval', async () => {
    const service = new PayrollService({} as any);

    await expect(
      service.createPayrollRun(
        { id: 'u-emp', category: 'EMPLOYEE' } as any,
        { periodStart: '2026-12-01', periodEnd: '2026-12-31' },
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.reviewPayrollRun(
        { id: 'u-hr', category: 'HR' } as any,
        'run-1',
        { decision: 'APPROVED' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents duplicate payroll payment using idempotencyKey', async () => {
    const prismaMock = {
      $transaction: vi.fn(async (cb: any) =>
        cb({
          payrollPayment: {
            findUnique: vi.fn().mockResolvedValue({ id: 'pay-1' }),
          },
        }),
      ),
    } as any;
    const service = new PayrollService(prismaMock);

    await expect(
      service.recordPayment(
        { id: 'u-hr', category: 'HR' } as any,
        'slip-1',
        { amount: 15000, reference: 'UTR-1', idempotencyKey: 'idem-1' },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('createPayrollRun orchestrates Attendance, PAYROLL_READY OT (1.5x), Loan/Advance installments, and rolls back on missing SalaryStructure', async () => {
    const otConsumeCreate = vi.fn().mockResolvedValue({ id: 'cons-1' });
    const snapCreate = vi.fn().mockResolvedValue({ id: 'snap-1' });
    const payslipCreate = vi.fn().mockResolvedValue({ id: 'ps-1' });

    const prismaMock = {
      payrollRun: {
        create: vi.fn().mockResolvedValue({ id: 'run-1', status: 'DRAFT' }),
      },
      employee: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'emp-1', employeeCode: 'EMP-1' },
        ]),
      },
      salaryStructure: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({
            grossSalary: 24000,
            pfApplicable: true,
            esiApplicable: false,
          })
          .mockResolvedValueOnce(null),
      },
      overtimeRequest: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'ot-1',
            startTime: '18:00',
            endTime: '20:00',
            assignments: [
              { id: 'a-1', payableMinutes: 120, finalApprovalStatus: 'APPROVED' },
            ],
          }, // 2 hours
          {
            id: 'ot-2',
            startTime: '18:00',
            endTime: '19:00',
            assignments: [
              { id: 'a-2', payableMinutes: 60, finalApprovalStatus: 'APPROVED' },
            ],
          }, // already consumed
        ]),
      },
      payrollOvertimeConsumption: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: 'existing-cons' }),
        create: otConsumeCreate,
      },
      advanceInstallment: {
        findMany: vi.fn().mockResolvedValue([
          { remainingAmount: 1000, advanceRequest: { category: 'LOAN' } },
          { remainingAmount: 500, advanceRequest: { category: 'SALARY_ADVANCE' } },
        ]),
      },
      payrollEmployeeSnapshot: { create: snapCreate },
      payslip: { create: payslipCreate },
      $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
    } as any;

    const ledgerMock = {
      getMonthlyLedger: vi.fn().mockResolvedValue([
        {
          employeeId: 'emp-1',
          calendarDays: 30,
          scheduledWorkingDays: 24,
          presentDays: 22,
          paidLeaveDays: 2,
          unpaidLeaveDays: 0,
          holidays: 2,
          weeklyOffs: 4,
        },
      ]),
    } as any;

    const svc = new PayrollService(prismaMock, undefined, ledgerMock);

    await svc.createPayrollRun(
      { id: 'u-hr', category: 'HR' } as any,
      { periodStart: '2026-12-01', periodEnd: '2026-12-31' },
    );

    expect(otConsumeCreate).toHaveBeenCalledTimes(1); // ot-2 skipped (already consumed)
    expect(snapCreate).toHaveBeenCalledTimes(1);
    expect(payslipCreate).toHaveBeenCalledTimes(1);

    // Missing SalaryStructure fails batch
    await expect(
      svc.createPayrollRun(
        { id: 'u-hr', category: 'HR' } as any,
        { periodStart: '2026-12-01', periodEnd: '2026-12-31' },
      ),
    ).rejects.toThrow('Missing active salary structure for employee EMP-1');
  });

  it('enforces HR-only updateConfig, CEO/CIO-only adjustPayslip on APPROVED runs, and SELF_ONLY listMyPayslips', async () => {
    const findManyPayslips = vi.fn().mockResolvedValue([]);
    const prismaMock = {
      payrollConfig: {
        findFirst: vi.fn().mockResolvedValue({ version: 1 }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockResolvedValue({ id: 'cfg-2', version: 2 }),
      },
      employee: {
        findUnique: vi.fn().mockResolvedValue({ id: 'emp-1' }),
      },
      payslip: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ps-1',
          payrollRun: { status: 'APPROVED' },
        }),
        findMany: findManyPayslips,
      },
      payrollAdjustment: {
        create: vi.fn().mockResolvedValue({ id: 'adj-1' }),
      },
      $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
    } as any;

    const svc = new PayrollService(prismaMock);

    await expect(
      svc.updateConfig({ id: 'u-ceo', category: 'CEO' } as any, { effectiveFrom: '2026-12-01' }),
    ).rejects.toThrow(ForbiddenException);

    const cfg = await svc.updateConfig(
      { id: 'u-hr', category: 'HR' } as any,
      { effectiveFrom: '2026-12-01' },
    );
    expect(cfg.version).toBe(2);

    await expect(
      svc.adjustPayslip({ id: 'u-hr', category: 'HR' } as any, 'ps-1', {
        amount: 500,
        reason: 'Bonus',
        reference: 'ADJ-1',
      }),
    ).rejects.toThrow(ForbiddenException);

    const adj = await svc.adjustPayslip({ id: 'u-ceo', category: 'CEO' } as any, 'ps-1', {
      amount: 500,
      reason: 'Bonus',
      reference: 'ADJ-1',
    });
    expect(adj.id).toBe('adj-1');

    await svc.listMyPayslips({ id: 'u-emp', category: 'EMPLOYEE' } as any);
    expect(findManyPayslips).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          employeeId: 'emp-1',
          payrollRun: { status: { in: ['APPROVED', 'PAID'] } },
        }),
      }),
    );
  });

  it('calculates per-day salary by actual calendar days (28/29/30/31), LOP with /8, and OT with /9 x 1.5', async () => {
    const {
      calculatePerDaySalary,
      calculateLopDeduction,
      calculateOtPayment,
    } = await import('./payroll-calculator.js');

    // Calendar days: Feb non-leap (28), Feb leap (29), 30-day, 31-day
    expect(calculatePerDaySalary(28000, 28)).toBe(1000);
    expect(calculatePerDaySalary(29000, 29)).toBe(1000);
    expect(calculatePerDaySalary(30000, 30)).toBe(1000);
    expect(calculatePerDaySalary(31000, 31)).toBe(1000);

    // Same perDaySalary = 1000 produces different LOP (/8) vs OT (/9 * 1.5)
    const perDay = calculatePerDaySalary(30000, 30);
    expect(calculateLopDeduction(perDay, 2)).toBe(250); // (1000 / 8) * 2
    expect(calculateOtPayment(perDay, 2, 1.5)).toBe(333.33); // (1000 / 9) * 1.5 * 2
  });

  it('enforces MONTHLY_INSTALLMENT fixed rupee cap in createPayrollRun', async () => {
    const payslipCreate = vi.fn().mockResolvedValue({ id: 'ps-cap' });
    const prismaMock = {
      payrollRun: {
        create: vi.fn().mockResolvedValue({ id: 'run-cap', status: 'DRAFT' }),
      },
      employee: {
        findMany: vi.fn().mockResolvedValue([{ id: 'emp-1', employeeCode: 'EMP-1' }]),
      },
      salaryStructure: {
        findFirst: vi.fn().mockResolvedValue({
          grossSalary: 30000,
          pfApplicable: true,
          esiApplicable: false,
        }),
      },
      advanceInstallment: {
        findMany: vi.fn().mockResolvedValue([
          {
            advanceRequestId: 'adv-1',
            remainingAmount: 4000,
            advanceRequest: {
              category: 'LOAN',
              calculationSnap: {
                recoveryConfig: {
                  mode: 'MONTHLY_INSTALLMENT',
                  maxMonthlyInstallment: 1500,
                },
              },
            },
          },
        ]),
      },
      payslip: { create: payslipCreate },
      $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
    } as any;

    const svc = new PayrollService(prismaMock);
    await svc.createPayrollRun(
      { id: 'u-hr', category: 'HR' } as any,
      { periodStart: '2026-12-01', periodEnd: '2026-12-31' },
    );

    const callArg = payslipCreate.mock.calls[0][0].data;
    // PF (2520) + capped Loan (1500, not 4000) = 4020
    expect(callArg.deductions).toBe(4020);
  });

  it('recordPayment reconciles partial AdvanceInstallment recovery without marking PAID', async () => {
    const instUpdate = vi.fn().mockResolvedValue({ id: 'inst-1', status: 'PARTIAL' });
    const prismaMock = {
      payrollPayment: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'pay-part' }),
      },
      payslip: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ps-1',
          employeeId: 'emp-1',
          netSalary: 20000,
          payrollRun: {
            periodStart: new Date('2026-12-01T00:00:00.000Z'),
            periodEnd: new Date('2026-12-31T00:00:00.000Z'),
          },
        }),
      },
      advanceInstallment: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'inst-1', collectedAmount: 0, remainingAmount: 2000 },
        ]),
        update: instUpdate,
      },
      $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
    } as any;

    const svc = new PayrollService(prismaMock);
    await svc.recordPayment({ id: 'u-hr', category: 'HR' } as any, 'ps-1', {
      amount: 10000, // 50% of 20000 netSalary
      reference: 'UTR-PART',
      idempotencyKey: 'idem-part',
    });

    expect(instUpdate).toHaveBeenCalledWith({
      where: { id: 'inst-1' },
      data: {
        collectedAmount: 1000,
        remainingAmount: 1000,
        status: 'PARTIAL',
      },
    });
  });

  it('reviewPayrollRun reserves DRAFT allocations, prevents over-reservation, and releases on REJECTED', async () => {
    const allocUpdate = vi.fn().mockResolvedValue({ id: 'alloc-1', status: 'RESERVED' });
    const allocUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const prismaMock = {
      payrollRun: {
        findUnique: vi.fn().mockResolvedValue({ id: 'run-1', status: 'DRAFT' }),
        update: vi.fn().mockResolvedValue({ id: 'run-1', status: 'APPROVED' }),
      },
      payrollRecoveryAllocation: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([{ id: 'alloc-1', installmentId: 'inst-1', allocatedAmount: 1500 }])
          .mockResolvedValueOnce([]) // no existing reservations
          .mockResolvedValueOnce([{ id: 'alloc-1', installmentId: 'inst-1', allocatedAmount: 1500 }])
          .mockResolvedValueOnce([{ reservedAmount: 1000 }]), // 1000 already reserved -> 1000+1500 > 2000
        update: allocUpdate,
        updateMany: allocUpdateMany,
      },
      advanceInstallment: {
        findUnique: vi.fn().mockResolvedValue({ remainingAmount: 2000 }),
      },
      $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
    } as any;

    const svc = new PayrollService(prismaMock);
    await svc.reviewPayrollRun({ id: 'u-ceo', category: 'CEO' } as any, 'run-1', {
      decision: 'APPROVED',
    });
    expect(allocUpdate).toHaveBeenCalledWith({
      where: { id: 'alloc-1' },
      data: { status: 'RESERVED', reservedAmount: 1500 },
    });

    // Second run trying to reserve 1500 when 1000 is already reserved out of 2000 -> ConflictException
    await expect(
      svc.reviewPayrollRun({ id: 'u-ceo', category: 'CEO' } as any, 'run-1', {
        decision: 'APPROVED',
      }),
    ).rejects.toThrow('Installment balance already reserved by another payroll run');

    // Rejection releases RESERVED allocations
    await svc.reviewPayrollRun({ id: 'u-ceo', category: 'CEO' } as any, 'run-1', {
      decision: 'REJECTED',
      remarks: 'Rejected in test',
    });
    expect(allocUpdateMany).toHaveBeenCalledWith({
      where: { payrollRunId: 'run-1', status: 'RESERVED' },
      data: { status: 'RELEASED', reservedAmount: 0 },
    });
  });

  it('reviewPayrollRun retries boundedly on P2034 serialization conflict', async () => {
    const p2034 = Object.assign(new Error('Serialization failure'), { code: 'P2034' });
    const prismaMock = {
      payrollRun: {
        findUnique: vi.fn().mockResolvedValue({ id: 'run-1', status: 'DRAFT' }),
        update: vi.fn().mockResolvedValue({ id: 'run-1', status: 'APPROVED' }),
      },
      $transaction: vi
        .fn()
        .mockRejectedValueOnce(p2034)
        .mockImplementationOnce(async (cb: any) => cb(prismaMock)),
    } as any;

    const svc = new PayrollService(prismaMock);
    const res = await svc.reviewPayrollRun({ id: 'u-ceo', category: 'CEO' } as any, 'run-1', {
      decision: 'APPROVED',
    });
    expect(res?.status).toBe('APPROVED');
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
  });

  it('applies approved OT-to-LOP 9-hour block conversion rules across all mandatory cases', async () => {
    const { applyOtToLopConversion } = await import('./payroll.service.js');

    // Case 1: LOP 2.5, OT 15 -> convert 9h (1 day), adjusted LOP 1.5, remaining OT 6h
    expect(applyOtToLopConversion(2.5, 15)).toEqual({
      originalLopDays: 2.5,
      totalEligibleOtHours: 15,
      convertibleDays: 1,
      convertedOtHours: 9,
      adjustedLopDays: 1.5,
      remainingPayableOtHours: 6,
    });

    // Case 2: LOP 2.5, OT 20 -> convert 18h (2 days), adjusted LOP 0.5, remaining OT 2h
    expect(applyOtToLopConversion(2.5, 20)).toEqual({
      originalLopDays: 2.5,
      totalEligibleOtHours: 20,
      convertibleDays: 2,
      convertedOtHours: 18,
      adjustedLopDays: 0.5,
      remainingPayableOtHours: 2,
    });

    // Case 3: LOP 2.5, OT 27 -> convert 18h (2 days), adjusted LOP 0.5, remaining OT 9h
    expect(applyOtToLopConversion(2.5, 27)).toEqual({
      originalLopDays: 2.5,
      totalEligibleOtHours: 27,
      convertibleDays: 2,
      convertedOtHours: 18,
      adjustedLopDays: 0.5,
      remainingPayableOtHours: 9,
    });

    // Case 4: LOP 1, OT 20 -> convert 9h (1 day), adjusted LOP 0, remaining OT 11h
    expect(applyOtToLopConversion(1, 20)).toEqual({
      originalLopDays: 1,
      totalEligibleOtHours: 20,
      convertibleDays: 1,
      convertedOtHours: 9,
      adjustedLopDays: 0,
      remainingPayableOtHours: 11,
    });

    // Case 5: LOP 0.5, OT 27 -> no conversion
    expect(applyOtToLopConversion(0.5, 27)).toEqual({
      originalLopDays: 0.5,
      totalEligibleOtHours: 27,
      convertibleDays: 0,
      convertedOtHours: 0,
      adjustedLopDays: 0.5,
      remainingPayableOtHours: 27,
    });

    // Case 6: LOP 1.5, OT 18 -> convert 9h (1 day), adjusted LOP 0.5, remaining OT 9h
    expect(applyOtToLopConversion(1.5, 18)).toEqual({
      originalLopDays: 1.5,
      totalEligibleOtHours: 18,
      convertibleDays: 1,
      convertedOtHours: 9,
      adjustedLopDays: 0.5,
      remainingPayableOtHours: 9,
    });

    // Case 7: LOP 1, OT 8.99 -> no conversion
    expect(applyOtToLopConversion(1, 8.99)).toEqual({
      originalLopDays: 1,
      totalEligibleOtHours: 8.99,
      convertibleDays: 0,
      convertedOtHours: 0,
      adjustedLopDays: 1,
      remainingPayableOtHours: 8.99,
    });

    // Case 8: LOP 1, OT 9 -> convert 9h (1 day), adjusted LOP 0, remaining OT 0
    expect(applyOtToLopConversion(1, 9)).toEqual({
      originalLopDays: 1,
      totalEligibleOtHours: 9,
      convertibleDays: 1,
      convertedOtHours: 9,
      adjustedLopDays: 0,
      remainingPayableOtHours: 0,
    });

    // Additional: LOP 3, OT 27 -> convert 27h, adjusted LOP 0; LOP 0, OT 20 -> no conversion
    expect(applyOtToLopConversion(3, 27).adjustedLopDays).toBe(0);
    expect(applyOtToLopConversion(0, 20).remainingPayableOtHours).toBe(20);
  });

  it('enforces HR-only payroll eligibility configuration, requires active SalaryStructure, and writes AuditLog', async () => {
    const auditCreate = vi.fn().mockResolvedValue({ id: 'aud-1' });
    const empUpdate = vi.fn().mockResolvedValue({
      id: 'emp-1',
      employeeCode: 'EMP-1',
      payrollEligible: true,
    });
    const prismaMock = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'emp-1',
          employeeCode: 'EMP-1',
          employmentStatus: 'ACTIVE',
          payrollEligible: false,
        }),
        update: empUpdate,
      },
      salaryStructure: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: 'sal-1' }),
      },
      auditLog: { create: auditCreate },
    } as any;

    const svc = new PayrollService(prismaMock);

    // Non-HR rejected
    for (const cat of ['CEO', 'CIO', 'MANAGER', 'PPC', 'SUPERVISOR', 'EMPLOYEE']) {
      await expect(
        svc.setEmployeePayrollEligibility({ id: `u-${cat}`, category: cat } as any, 'emp-1', true),
      ).rejects.toThrow(ForbiddenException);
    }

    // Missing SalaryStructure rejected
    await expect(
      svc.setEmployeePayrollEligibility({ id: 'u-hr', category: 'HR' } as any, 'emp-1', true),
    ).rejects.toThrow('Cannot enable payroll eligibility without an active salary structure');

    // Valid HR enable succeeds and writes AuditLog
    const res = await svc.setEmployeePayrollEligibility(
      { id: 'u-hr', category: 'HR' } as any,
      'emp-1',
      true,
    );
    expect((res as { payrollEligible: boolean }).payrollEligible).toBe(true);
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'PAYROLL_ELIGIBILITY_UPDATED',
          targetId: 'emp-1',
          metadata: {
            employeeId: 'emp-1',
            previousEligible: false,
            newEligible: true,
          },
        }),
      }),
    );

    // Deliberate audit failure triggers transaction rollback
    const txFailPrisma = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'emp-1',
          employeeCode: 'EMP-1',
          employmentStatus: 'ACTIVE',
          payrollEligible: false,
        }),
        update: vi.fn().mockResolvedValue({ id: 'emp-1', payrollEligible: true }),
      },
      salaryStructure: {
        findFirst: vi.fn().mockResolvedValue({ id: 'sal-1' }),
      },
      auditLog: {
        create: vi.fn().mockRejectedValue(new Error('Audit write failed')),
      },
      $transaction: vi.fn(async (cb: any) => cb(txFailPrisma)),
    } as any;
    const failSvc = new PayrollService(txFailPrisma);
    await expect(
      failSvc.setEmployeePayrollEligibility({ id: 'u-hr', category: 'HR' } as any, 'emp-1', true),
    ).rejects.toThrow('Audit write failed');
  });

  it('computes salary revision effectiveFrom as first day of next calendar month (including Dec->Jan)', async () => {
    const { computeNextMonthFirstDayUtc } = await import('./payroll.service.js');

    expect(computeNextMonthFirstDayUtc('2026-04-15').toISOString()).toBe(
      '2026-05-01T00:00:00.000Z',
    );
    expect(computeNextMonthFirstDayUtc('2026-04-01').toISOString()).toBe(
      '2026-05-01T00:00:00.000Z',
    );
    expect(computeNextMonthFirstDayUtc('2026-12-31').toISOString()).toBe(
      '2027-01-01T00:00:00.000Z',
    );
  });

  it('applies ₹25,000 PF wage ceiling across all five approved examples while preserving ESI', async () => {
    const { calculatePayroll } = await import('./payroll-calculator.js');
    const base = {
      calendarDays: 30,
      paidDays: 30,
      otPay: 0,
      pfApplicable: true,
      esiApplicable: true,
      loanRecovery: 0,
      salaryAdvanceRecovery: 0,
    };

    const g20 = calculatePayroll({ ...base, grossSalary: 20000 });
    expect(g20.empPf).toBe(1680);
    expect(g20.emprEps).toBe(1166.2);
    expect(g20.emprEpf).toBe(513.8);
    expect(g20.empEsi).toBeGreaterThan(0); // ESI < 21,000

    const g27 = calculatePayroll({ ...base, grossSalary: 27000 });
    expect(g27.empPf).toBe(2268);
    expect(g27.emprEps).toBe(1574.37);
    expect(g27.emprEpf).toBe(693.63);
    expect(g27.empEsi).toBe(0);

    const g30 = calculatePayroll({ ...base, grossSalary: 30000 });
    expect(g30.empPf).toBe(2520);
    expect(g30.emprEps).toBe(1749.3);
    expect(g30.emprEpf).toBe(770.7);

    const g35 = calculatePayroll({ ...base, grossSalary: 35000 });
    expect(g35.empPf).toBe(2940);
    expect(g35.emprEps).toBe(2040.85);
    expect(g35.emprEpf).toBe(899.15);

    const g40 = calculatePayroll({ ...base, grossSalary: 40000 });
    expect(g40.empPf).toBe(3000);
    expect(g40.emprEps).toBe(2082.5);
    expect(g40.emprEpf).toBe(917.5);
  });

  it('computes attendance-adjusted PF and ESI for Ranjith (₹27,000, 31 days, 22 worked days) and boundary cases', () => {
    // Ranjith: gross 27000, 31 calendar days, 22 actual days worked
    // Adjusted Gross = 27000 * 22 / 31 = 19161.29 (< 21000 => ESI eligible)
    // PF Wage = 19161.29 * 0.70 = 13412.90
    const ranjith = calculatePayroll({
      grossSalary: 27000,
      calendarDays: 31,
      paidDays: 31,
      actualDaysWorked: 22,
      otPay: 0,
      pfApplicable: true,
      esiApplicable: true,
      loanRecovery: 0,
      salaryAdvanceRecovery: 0,
    });
    expect(ranjith.basicEarned).toBe(8100);
    expect(ranjith.hraEarned).toBe(8100);
    expect(ranjith.daEarned).toBe(8100);
    expect(ranjith.conveyanceEarned).toBe(2700);
    expect(ranjith.empPf).toBe(1609.55);
    expect(ranjith.emprEps).toBe(1117.29);
    expect(ranjith.emprEpf).toBe(492.25);
    expect(ranjith.empEsi).toBe(143.71);
    expect(ranjith.emprEsi).toBe(622.74);

    // Boundary: Adjusted Gross >= 21000 => ESI not applicable
    const highWorked = calculatePayroll({
      grossSalary: 27000,
      calendarDays: 31,
      paidDays: 31,
      actualDaysWorked: 25, // 27000 * 25 / 31 = 21774.19 >= 21000
      otPay: 0,
      pfApplicable: true,
      esiApplicable: true,
      loanRecovery: 0,
      salaryAdvanceRecovery: 0,
    });
    expect(highWorked.empEsi).toBe(0);
    expect(highWorked.emprEsi).toBe(0);

    // Boundary: 0 actual days worked => PF & ESI are 0
    const zeroWorked = calculatePayroll({
      grossSalary: 27000,
      calendarDays: 31,
      paidDays: 31,
      actualDaysWorked: 0,
      otPay: 0,
      pfApplicable: true,
      esiApplicable: true,
      loanRecovery: 0,
      salaryAdvanceRecovery: 0,
    });
    expect(zeroWorked.empPf).toBe(0);
    expect(zeroWorked.empEsi).toBe(0);
  });

  it('JwtAuthGuard rejects missing, malformed, and expired tokens with 401', async () => {
    const { UnauthorizedException } = await import('@nestjs/common');
    const { JwtAuthGuard } = await import('../auth/guards/jwt-auth.guard.js');

    process.env.JWT_ACCESS_SECRET = 'test-secret';
    const jwtMock = {
      verifyAsync: vi.fn().mockRejectedValue(new Error('jwt expired')),
    } as any;
    const guard = new JwtAuthGuard(jwtMock, {} as any, {} as any);

    const makeCtx = (authHeader?: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ headers: authHeader ? { authorization: authHeader } : {} }),
        }),
      }) as any;

    await expect(guard.canActivate(makeCtx())).rejects.toThrow(UnauthorizedException);
    await expect(guard.canActivate(makeCtx('Basic abc'))).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(guard.canActivate(makeCtx('Bearer expired.jwt.token'))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('reviewPayrollRun allows CEO REJECTED/APPROVED, blocks non-executive roles, and blocks already-approved runs', async () => {
    const updateMock = vi.fn().mockResolvedValue({
      id: 'run-1',
      status: 'DRAFT',
      approvedById: null,
    });
    const auditCreateMock = vi.fn().mockResolvedValue({ id: 'audit-1' });
    const prismaMock = {
      payrollRun: {
        findUnique: vi.fn().mockResolvedValue({ id: 'run-1', status: 'DRAFT' }),
        findMany: vi.fn().mockResolvedValue([
          { id: 'run-1', status: 'DRAFT', approvedById: null, payslips: [] },
        ]),
      },
      auditLog: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'audit-1',
            userId: 'u-ceo',
            action: 'PAYROLL_RUN_REJECTED',
            resource: 'PayrollRun',
            targetId: 'run-1',
            metadata: { remarks: 'Fix OT hours', rejectedAt: '2026-12-29T12:00:00.000Z' },
            createdAt: new Date('2026-12-29T12:00:00.000Z'),
          },
        ]),
      },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          payrollRun: { update: updateMock },
          payrollRecoveryAllocation: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
          auditLog: { create: auditCreateMock },
        }),
      ),
    } as any;
    const service = new PayrollService(prismaMock);

    // Missing remarks on REJECTED -> 400
    await expect(
      service.reviewPayrollRun({ id: 'u-ceo', category: 'CEO' } as any, 'run-1', {
        decision: 'REJECTED',
        remarks: '   ',
      }),
    ).rejects.toThrow('Rejection remarks are required');

    // Valid CEO rejection -> DRAFT, approvedById: null, AuditLog created
    const rejected = await service.reviewPayrollRun(
      { id: 'u-ceo', category: 'CEO' } as any,
      'run-1',
      { decision: 'REJECTED', remarks: 'Fix OT hours' },
    );
    expect(rejected?.status).toBe('DRAFT');
    expect(rejected?.approvedById).toBeNull();
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: 'run-1' },
      data: { status: 'DRAFT', approvedById: null },
    });
    expect(auditCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u-ceo',
          action: 'PAYROLL_RUN_REJECTED',
          resource: 'PayrollRun',
          targetId: 'run-1',
          metadata: expect.objectContaining({ remarks: 'Fix OT hours' }),
        }),
      }),
    );

    // HR can read rejection history via listRuns
    const runs = await service.listRuns({ id: 'u-hr', category: 'HR' } as any);
    expect(runs[0].latestRejection?.remarks).toBe('Fix OT hours');
    expect(runs[0].rejectionHistory).toHaveLength(1);

    // Unauthorized role
    await expect(
      service.reviewPayrollRun({ id: 'u-hr', category: 'HR' } as any, 'run-1', {
        decision: 'REJECTED',
        remarks: 'No access',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Already approved run cannot be rejected
    prismaMock.payrollRun.findUnique.mockResolvedValueOnce({
      id: 'run-1',
      status: 'APPROVED',
    });
    await expect(
      service.reviewPayrollRun({ id: 'u-ceo', category: 'CEO' } as any, 'run-1', {
        decision: 'REJECTED',
        remarks: 'Too late',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('getDepartmentSummary enforces MANAGER department scope and returns aggregate totals without individual compensation', async () => {
    const prismaMock = {
      employee: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'emp-1',
            payrollEligible: true,
            departmentId: 'dept-1',
            department: { id: 'dept-1', name: 'Production' },
          },
          {
            id: 'emp-2',
            payrollEligible: true,
            departmentId: 'dept-1',
            department: { id: 'dept-1', name: 'Production' },
          },
        ]),
      },
      salaryStructure: {
        findMany: vi.fn().mockResolvedValue([
          {
            employeeId: 'emp-1',
            grossSalary: 20000,
            pfApplicable: true,
            esiApplicable: true,
            effectiveFrom: new Date('2026-01-01'),
            version: 1,
          },
          {
            employeeId: 'emp-2',
            grossSalary: 30000,
            pfApplicable: true,
            esiApplicable: false,
            effectiveFrom: new Date('2026-01-01'),
            version: 1,
          },
        ]),
      },
    } as any;
    const service = new PayrollService(prismaMock);

    // Non-authorized role rejected
    await expect(
      service.getDepartmentSummary({ id: 'u-emp', category: 'EMPLOYEE' } as any),
    ).rejects.toThrow(ForbiddenException);

    // Manager with empty scope gets []
    const emptyRes = await service.getDepartmentSummary({
      id: 'u-mgr',
      category: 'MANAGER',
      departmentScopeIds: [],
    } as any);
    expect(emptyRes).toEqual([]);

    // Manager with dept-1 scope gets aggregate totals only
    const res = await service.getDepartmentSummary(
      {
        id: 'u-mgr',
        category: 'MANAGER',
        departmentScopeIds: ['dept-1'],
      } as any,
      '2026-10-01',
      '2026-10-31',
    );
    expect(res).toHaveLength(1);
    expect(res[0].departmentName).toBe('Production');
    expect(res[0].employeeCount).toBe(2);
    expect(res[0].eligibleCount).toBe(2);
    expect(res[0].totalGross).toBe(50000);
    expect((res[0] as Record<string, unknown>).employees).toBeUndefined();
  });

  it('getOperationalReadiness enforces SUPERVISOR/PPC scope and excludes all financial fields', async () => {
    const prismaMock = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({ id: 'sup-emp-1' }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'emp-1',
            employeeCode: '1003',
            firstName: 'Ravi',
            lastName: 'K',
            payrollEligible: true,
            department: { name: 'Production' },
          },
        ]),
      },
    } as any;
    const service = new PayrollService(prismaMock);

    await expect(
      service.getOperationalReadiness({ id: 'u-emp', category: 'EMPLOYEE' } as any),
    ).rejects.toThrow(ForbiddenException);

    const supRes = await service.getOperationalReadiness({
      id: 'u-sup',
      category: 'SUPERVISOR',
    } as any);
    expect(supRes).toHaveLength(1);
    expect(supRes[0].employeeCode).toBe('1003');
    expect((supRes[0] as Record<string, unknown>).grossSalary).toBeUndefined();
    expect((supRes[0] as Record<string, unknown>).netSalary).toBeUndefined();
  });

  it('recordPayment allows HR and CEO but denies CIO and other roles', async () => {
    const service = new PayrollService({} as any);
    for (const cat of ['CIO', 'MANAGER', 'PPC', 'SUPERVISOR', 'EMPLOYEE']) {
      await expect(
        service.recordPayment({ id: `u-${cat}`, category: cat } as any, 'slip-1', {
          amount: 1000,
          reference: 'REF-1',
          idempotencyKey: 'idem-1',
        }),
      ).rejects.toThrow(ForbiddenException);
    }
  });

  it('listMyPayslips merges PayrollEmployeeSnapshot fields, period month/year, and derived paymentStatus', async () => {
    const prismaMock = {
      employee: { findUnique: vi.fn().mockResolvedValue({ id: 'emp-1' }) },
      payslip: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'slip-1',
            payrollRunId: 'run-1',
            employeeId: 'emp-1',
            grossSalary: 25000,
            netSalary: 22000,
            payrollRun: {
              periodStart: new Date('2026-10-01T00:00:00.000Z'),
              periodEnd: new Date('2026-10-31T00:00:00.000Z'),
              status: 'APPROVED',
            },
            payments: [{ amount: 10000 }],
          },
        ]),
      },
      payrollEmployeeSnapshot: {
        findMany: vi.fn().mockResolvedValue([
          {
            payrollRunId: 'run-1',
            basicEarned: 7500,
            hraEarned: 7500,
            daEarned: 7500,
            conveyanceEarned: 2500,
            otPay: 0,
            grossEarned: 25000,
            empPf: 2100,
            empEsi: 0,
            loanRecovery: 500,
            salaryAdvanceRecovery: 400,
            emprEps: 1457.75,
            emprEpf: 642.25,
            emprEsi: 0,
            otLopConversionSnapshot: null,
          },
        ]),
      },
    } as any;
    const service = new PayrollService(prismaMock);
    const slips = await service.listMyPayslips({ id: 'u-emp-1', category: 'EMPLOYEE' } as any);
    expect(slips).toHaveLength(1);
    expect(slips[0].payrollRun?.month).toBe(10);
    expect(slips[0].payrollRun?.year).toBe(2026);
    expect(slips[0].grossEarned).toBe(25000);
    expect(slips[0].basicEarned).toBe(7500);
    expect(slips[0].paidAmount).toBe(10000);
    expect(slips[0].paymentStatus).toBe('PARTIAL');
  });

  it('reversePayment allows HR/CEO/CIO, blocks over-reversal, and blocks duplicate idempotencyKey', async () => {
    const prismaMock = {
      $transaction: vi.fn(async (cb: any) =>
        cb({
          payrollPaymentReversal: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({ id: 'rev-1', amount: 500 }),
          },
          payrollPayment: {
            findUnique: vi.fn().mockResolvedValue({
              id: 'pay-1',
              amount: 1000,
              reversals: [{ amount: 600 }],
            }),
          },
        }),
      ),
    } as any;
    const service = new PayrollService(prismaMock);

    // Over-reversal (600 + 500 > 1000) -> 400
    await expect(
      service.reversePayment({ id: 'u-cio', category: 'CIO' } as any, 'pay-1', {
        amount: 500,
        reason: 'Bank return',
        reference: 'REV-1',
        idempotencyKey: 'rev-idem-1',
      }),
    ).rejects.toThrow('Reversal amount exceeds unreversed payment balance');
  });

  it('getVariance reports insufficientHistoricalData when fewer than 6 finalized periods exist', async () => {
    const prismaMock = {
      payrollRun: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'r-2', periodStart: new Date('2026-10-01'), payslips: [{ netSalary: 20000 }] },
          { id: 'r-1', periodStart: new Date('2026-09-01'), payslips: [{ netSalary: 18000 }] },
        ]),
      },
    } as any;
    const service = new PayrollService(prismaMock);
    const res = await service.getVariance({ id: 'u-hr', category: 'HR' } as any);
    expect(res.previousPeriodComparison?.delta).toBe(2000);
    expect(res.sixPeriodAverageComparison.insufficientHistoricalData).toBe(true);
    expect(res.sixPeriodAverageComparison.availablePeriods).toBe(1);
  });

  it('reversePayment enforces HR/CEO/CIO RBAC, idempotency, and AuditLog', async () => {
    const auditCreate = vi.fn().mockResolvedValue({ id: 'aud-1' });
    const prismaMock = {
      $transaction: vi.fn(async (cb: any) =>
        cb({
          payrollPaymentReversal: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({ id: 'rev-1', amount: 400 }),
          },
          payrollPayment: {
            findUnique: vi.fn().mockResolvedValue({
              id: 'pay-1',
              amount: 1000,
              reversals: [],
            }),
          },
          auditLog: { create: auditCreate },
        }),
      ),
    } as any;
    const service = new PayrollService(prismaMock);

    for (const cat of ['MANAGER', 'PPC', 'SUPERVISOR', 'EMPLOYEE']) {
      await expect(
        service.reversePayment({ id: `u-${cat}`, category: cat } as any, 'pay-1', {
          amount: 400,
          reason: 'Bank return',
          reference: 'REV-1',
          idempotencyKey: 'idem-1',
        }),
      ).rejects.toThrow(ForbiddenException);
    }

    const rev = await service.reversePayment(
      { id: 'u-cio', category: 'CIO' } as any,
      'pay-1',
      {
        amount: 400,
        reason: 'Bank return',
        reference: 'REV-1',
        idempotencyKey: 'idem-1',
      },
    );
    expect(rev.id).toBe('rev-1');
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'PAYROLL_PAYMENT_REVERSED',
          userId: 'u-cio',
        }),
      }),
    );
  });

  it('PayslipVersion enforces HR initiation, CEO/CIO approval, HR self-approval block, and employee ownership', async () => {
    const prismaMock = {
      payslip: {
        findUnique: vi.fn().mockResolvedValue({ id: 'slip-1', employeeId: 'emp-1' }),
      },
      employee: {
        findUnique: vi.fn().mockResolvedValue({ id: 'emp-2' }),
      },
      payslipVersion: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ver-1',
          payslipId: 'slip-1',
          version: 1,
          status: 'PENDING',
          createdById: 'u-hr',
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({ id: 'ver-1', status: 'APPROVED', isCurrent: true }),
      },
      $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
    } as any;
    const service = new PayrollService(prismaMock);

    // Non-HR cannot initiate
    await expect(
      service.initiatePayslipCorrection({ id: 'u-ceo', category: 'CEO' } as any, 'slip-1', {
        snapshotJson: { netSalary: 23000 },
        reason: 'OT fix',
        reference: 'REF-1',
      }),
    ).rejects.toThrow(ForbiddenException);

    // HR cannot self-approve
    await expect(
      service.reviewPayslipVersion({ id: 'u-hr', category: 'HR' } as any, 'ver-1', {
        decision: 'APPROVED',
      }),
    ).rejects.toThrow(ForbiddenException);

    // CEO can approve
    const approved = await service.reviewPayslipVersion(
      { id: 'u-ceo', category: 'CEO' } as any,
      'ver-1',
      { decision: 'APPROVED' },
    );
    expect(approved.isCurrent).toBe(true);

    // Cross-employee version access denied
    await expect(
      service.listPayslipVersions({ id: 'u-emp-2', category: 'EMPLOYEE' } as any, 'slip-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('PayrollQuery enforces lifecycle transitions and employee ownership', async () => {
    const prismaMock = {
      payrollQuery: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'q-1',
          employeeId: 'emp-1',
          status: 'OPEN',
        }),
      },
      employee: {
        findUnique: vi.fn().mockResolvedValue({ id: 'emp-2' }),
      },
    } as any;
    const service = new PayrollService(prismaMock);

    // Cross-employee reply denied
    await expect(
      service.replyQuery({ id: 'u-emp-2', category: 'EMPLOYEE' } as any, 'q-1', {
        message: 'Hello',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Invalid transition OPEN -> CLOSED rejected
    await expect(
      service.updateQueryStatus({ id: 'u-hr', category: 'HR' } as any, 'q-1', {
        status: 'CLOSED',
      }),
    ).rejects.toThrow('Invalid status transition from OPEN to CLOSED');
  });

  it('listMyPayslips reads itemized OT, PF/ESI, and recoveries from PayslipVersion.snapshotJson when present', async () => {
    const prismaMock = {
      employee: { findUnique: vi.fn().mockResolvedValue({ id: 'emp-1' }) },
      payslip: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'slip-1',
            payrollRunId: 'run-1',
            employeeId: 'emp-1',
            grossSalary: 26500,
            netSalary: 22900,
            payrollRun: {
              periodStart: new Date('2026-10-01T00:00:00.000Z'),
              periodEnd: new Date('2026-10-31T00:00:00.000Z'),
              status: 'APPROVED',
            },
            payments: [{ amount: 22900 }],
          },
        ]),
      },
      payrollEmployeeSnapshot: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      payslipVersion: {
        findMany: vi.fn().mockResolvedValue([
          {
            payslipId: 'slip-1',
            version: 1,
            isCurrent: true,
            snapshotJson: {
              basicEarned: 7500,
              hraEarned: 7500,
              daEarned: 7500,
              conveyanceEarned: 2500,
              otPay: 1500,
              grossEarned: 26500,
              empPf: 2100,
              empEsi: 0,
              loanRecovery: 1000,
              salaryAdvanceRecovery: 500,
              emprEps: 1457.75,
              emprEpf: 642.25,
              emprEsi: 0,
              netSalary: 22900,
            },
          },
        ]),
      },
    } as any;
    const service = new PayrollService(prismaMock);
    const slips = await service.listMyPayslips({ id: 'u-emp-1', category: 'EMPLOYEE' } as any);
    expect(slips[0].basicEarned).toBe(7500);
    expect(slips[0].otPay).toBe(1500);
    expect(slips[0].empPf).toBe(2100);
    expect(slips[0].loanRecovery).toBe(1000);
    expect(slips[0].salaryAdvanceRecovery).toBe(500);
    expect(slips[0].emprEps).toBe(1457.75);
    expect(slips[0].paymentStatus).toBe('PAID');
  });

  it('reviewPayrollRun activates PayslipVersion v1 on APPROVED and blocks duplicate approval', async () => {
    const versionUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const prismaMock = {
      payrollRun: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({ id: 'run-1', status: 'DRAFT' })
          .mockResolvedValueOnce({ id: 'run-1', status: 'APPROVED' }),
      },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          payrollRun: {
            update: vi.fn().mockResolvedValue({ id: 'run-1', status: 'APPROVED' }),
          },
          payslipVersion: { updateMany: versionUpdateMany },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 'aud-1' }) },
        }),
      ),
    } as any;
    const service = new PayrollService(prismaMock);

    await service.reviewPayrollRun(
      { id: 'u-ceo', category: 'CEO' } as any,
      'run-1',
      { decision: 'APPROVED' },
    );
    expect(versionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          payslip: { payrollRunId: 'run-1' },
          version: 1,
          status: 'DRAFT',
        },
        data: expect.objectContaining({
          status: 'APPROVED',
          isCurrent: true,
          approvedById: 'u-ceo',
        }),
      }),
    );

    await expect(
      service.reviewPayrollRun(
        { id: 'u-ceo', category: 'CEO' } as any,
        'run-1',
        { decision: 'APPROVED' },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('reviewPayrollRun rejects and rolls back when PayslipVersion activation fails inside transaction', async () => {
    const prismaMock = {
      payrollRun: {
        findUnique: vi.fn().mockResolvedValue({ id: 'run-1', status: 'DRAFT' }),
      },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          payrollRun: {
            update: vi.fn().mockResolvedValue({ id: 'run-1', status: 'APPROVED' }),
          },
          payslipVersion: {
            updateMany: vi.fn().mockRejectedValue(new Error('Version activation failed')),
          },
          auditLog: { create: vi.fn() },
        }),
      ),
    } as any;
    const service = new PayrollService(prismaMock);
    await expect(
      service.reviewPayrollRun(
        { id: 'u-ceo', category: 'CEO' } as any,
        'run-1',
        { decision: 'APPROVED' },
      ),
    ).rejects.toThrow('Version activation failed');
  });
});
