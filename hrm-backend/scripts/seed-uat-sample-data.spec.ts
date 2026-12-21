import { describe, expect, it, vi } from 'vitest';
import {
  assertIsolatedUatDatabase,
  assertUatPassword,
  LEAVE_SCENARIOS,
  SAMPLE_EMPLOYEES,
  seedUatSampleData,
  validateScenarioDates,
  validateWorkflowChainsPreflight,
} from './seed-uat-sample-data.js';

describe('seedUatSampleData', () => {
  it('accepts exact hrm_leave_e2e_test database URL', () => {
    expect(() =>
      assertIsolatedUatDatabase(
        'postgresql://user:pass@localhost:5432/hrm_leave_e2e_test',
      ),
    ).not.toThrow();
  });

  it('rejects missing, malformed, or non-isolated database URLs', () => {
    expect(() => assertIsolatedUatDatabase(undefined)).toThrow();
    expect(() => assertIsolatedUatDatabase('not-a-url')).toThrow();
    expect(() =>
      assertIsolatedUatDatabase('postgresql://u:p@localhost:5432/hrm_dev'),
    ).toThrow();
  });

  it('rejects missing or empty UAT password', () => {
    expect(() => assertUatPassword(undefined)).toThrow();
    expect(() => assertUatPassword('   ')).toThrow();
    expect(assertUatPassword('ValidPass123!')).toBe('ValidPass123!');
  });

  it('defines all 9 additional UAT accounts and 8 workflow scenarios', () => {
    expect(SAMPLE_EMPLOYEES).toHaveLength(9);
    expect(LEAVE_SCENARIOS).toHaveLength(8);
  });

  it('preserves existing passwords/balances and skips duplicate applyLeave on re-run', async () => {
    process.env.DATABASE_URL =
      'postgresql://u:p@localhost:5432/hrm_leave_e2e_test';
    process.env.UAT_PASSWORD = 'ValidPassword123!';

    const txMock = {
      department: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'd-prod', name: 'Production' },
          { id: 'd-qual', name: 'Quality' },
          { id: 'd-pur', name: 'Purchase' },
          { id: 'd-store', name: 'Store' },
          { id: 'd-other', name: 'Other Staff' },
        ]),
      },
      designation: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'des-op', name: 'Operator', departmentId: 'd-prod' },
          { id: 'des-sup', name: 'Production Engineer / Shift Supervisor', departmentId: 'd-prod' },
          { id: 'des-qc', name: 'QC Engineer', departmentId: 'd-qual' },
          { id: 'des-pur', name: 'Purchase Engineer', departmentId: 'd-pur' },
          { id: 'des-store', name: 'Store Manager', departmentId: 'd-store' },
          { id: 'des-drv', name: 'Driver', departmentId: 'd-other' },
        ]),
        create: vi.fn(),
      },
      permission: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'p-1', code: 'self_leave:create' },
          { id: 'p-2', code: 'self_leave:read' },
          { id: 'p-3', code: 'self_attendance:read' },
        ]),
      },
      user: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'u-sup', username: 'uat_sup', employee: { id: 'e-sup' } },
          { id: 'u-mgr', username: 'uat_mgr_prod', employee: { id: 'e-mgr' } },
        ]),
        upsert: vi.fn(async ({ create }) => ({
          id: `id-${create.username}`,
          username: create.username,
        })),
      },
      employee: {
        upsert: vi.fn(async ({ create }) => ({
          id: `emp-${create.employeeCode}`,
        })),
      },
      userPermission: { upsert: vi.fn() },
      leaveBalance: {
        findUnique: vi.fn().mockResolvedValue({ id: 'existing-bal' }),
        create: vi.fn(),
      },
      employeeSupervisorAssignment: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
      },
    };

    const prismaMock = {
      calendarDay: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<void>) =>
        cb(txMock),
      ),
      user: {
        findUnique: vi.fn(async ({ where }) => ({
          id: `u-${where.username}`,
          username: where.username,
          category: 'EMPLOYEE',
          status: 'ACTIVE',
          employee: { id: `emp-${where.username}` },
        })),
      },
      leaveRequest: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      workflowInstance: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'wf-1',
          currentStepOrder: 1,
          steps: [{ stepOrder: 1, assignedUserId: 'other-user', status: 'PENDING' }],
        }),
      },
    } as any;

    const applyLeave = vi.fn().mockResolvedValue({ id: 'lr-new' });
    const actOnAssignedWorkflowStep = vi.fn();

    await seedUatSampleData(prismaMock, {
      applyLeave,
      actOnAssignedWorkflowStep,
    });

    // Existing balances are preserved
    expect(txMock.leaveBalance.create).not.toHaveBeenCalled();
    // Missing assignments are created (4 employees have supervisorUsername)
    expect(txMock.employeeSupervisorAssignment.create).toHaveBeenCalledTimes(4);
    // New requests are created when none exist
    expect(applyLeave).toHaveBeenCalledTimes(8);
  });

  it('rejects duplicate scenario dates, out-of-period dates, and non-working calendar days', async () => {
    await expect(
      validateScenarioDates([
        { key: 'A', requesterUsername: 'u1', date: '2026-12-21', advanceActors: [] },
        { key: 'B', requesterUsername: 'u2', date: '2026-12-21', advanceActors: [] },
      ]),
    ).rejects.toThrow('Duplicate scenario date');

    await expect(
      validateScenarioDates([
        { key: 'A', requesterUsername: 'u1', date: '2027-01-05', advanceActors: [] },
      ]),
    ).rejects.toThrow('outside entitlement period 2026-12');

    await expect(
      validateScenarioDates(
        [{ key: 'A', requesterUsername: 'u1', date: '2026-12-25', advanceActors: [] }],
        {
          calculateLeave: vi.fn().mockResolvedValue({ durationDays: 0, bridgedDays: 0 }),
        } as any,
      ),
    ).rejects.toThrow('not an eligible 1-day working date');
  });

  it('prevents any database writes when workflow-chain preflight fails', async () => {
    process.env.DATABASE_URL =
      'postgresql://u:p@localhost:5432/hrm_leave_e2e_test';
    process.env.UAT_PASSWORD = 'ValidPassword123!';

    const $transaction = vi.fn();
    const applyLeave = vi.fn();
    const prismaMock = {
      $transaction,
      user: {
        findUnique: vi.fn().mockResolvedValue({ id: 'u-1' }),
      },
    } as any;

    await expect(
      seedUatSampleData(
        prismaMock,
        { applyLeave, actOnAssignedWorkflowStep: vi.fn() },
        {
          workflowResolver: {
            resolveChain: vi.fn().mockResolvedValue({
              steps: [{ stageType: 'PPC', status: 'PENDING', snapshot: {} }],
            }),
          },
        },
      ),
    ).rejects.toThrow('Preflight failed');

    expect($transaction).not.toHaveBeenCalled();
    expect(applyLeave).not.toHaveBeenCalled();
  });
});
