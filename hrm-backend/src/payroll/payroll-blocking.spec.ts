import { describe, expect, it, vi } from 'vitest';
import { PayrollService } from './payroll.service.js';
import { UserCategory, UserStatus } from '../generated/prisma/client.js';

describe('PayrollService Uninformed Absence Blocking', () => {
  const hrUser = {
    id: 'hr-1',
    username: 'hr1',
    email: null,
    category: UserCategory.HR,
    status: UserStatus.ACTIVE,
    mustChangePassword: false,
    roles: ['HR'],
  };

  it('blocks entire payroll run when a PENDING uninformed absence overlaps the period', async () => {
    const payrollRunCreate = vi.fn();
    const prismaMock: any = {
      $transaction: vi.fn(async (fn: any) =>
        fn({
          uninformedAbsence: {
            findMany: vi.fn().mockResolvedValue([
              {
                id: 'abs-1',
                startDate: new Date('2026-12-15T00:00:00.000Z'),
                employee: { employeeCode: 'EMP001' },
              },
            ]),
          },
          payrollRun: { create: payrollRunCreate },
        }),
      ),
    };

    const service = new PayrollService(prismaMock, undefined, undefined);
    await expect(
      service.createPayrollRun(hrUser, {
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      }),
    ).rejects.toThrow('Payroll blocked: 1 unresolved PENDING uninformed absence(s)');
    expect(payrollRunCreate).not.toHaveBeenCalled();
  });

  it('allows payroll run creation when no PENDING uninformed absence overlaps', async () => {
    const payrollRunCreate = vi.fn().mockResolvedValue({ id: 'run-1', status: 'DRAFT' });
    const prismaMock: any = {
      $transaction: vi.fn(async (fn: any) =>
        fn({
          uninformedAbsence: {
            findMany: vi.fn().mockResolvedValue([]),
          },
          payrollRun: { create: payrollRunCreate },
        }),
      ),
    };

    const service = new PayrollService(prismaMock, undefined, undefined);
    const run = await service.createPayrollRun(hrUser, {
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
    });
    expect(run.id).toBe('run-1');
    expect(payrollRunCreate).toHaveBeenCalledTimes(1);
  });
});
