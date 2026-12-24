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
    expect(res.empEsi).toBe(105);
    expect(res.emprEps).toBe(1166.2);
    expect(res.emprEpf).toBe(513.8);
    expect(res.emprEsi).toBe(455);
    expect(res.netSalary).toBe(17715);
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
});
