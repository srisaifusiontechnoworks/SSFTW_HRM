import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  assertIsolatedUatDatabase,
  assertUatPassword,
  provisionUat,
} from './provision-uat.js';

describe('assertIsolatedUatDatabase', () => {
  it('accepts exact hrm_leave_e2e_test database URL', () => {
    expect(
      assertIsolatedUatDatabase(
        'postgresql://user:pass@localhost:5432/hrm_leave_e2e_test?schema=public',
      ),
    ).toBe('hrm_leave_e2e_test');
  });

  it('rejects missing, malformed, or non-isolated database URLs', () => {
    expect(() => assertIsolatedUatDatabase(undefined)).toThrow();
    expect(() => assertIsolatedUatDatabase('')).toThrow();
    expect(() => assertIsolatedUatDatabase('not-a-url')).toThrow();
    expect(() =>
      assertIsolatedUatDatabase(
        'postgresql://user:pass@localhost:5432/hrm_dev?schema=public',
      ),
    ).toThrow();
    expect(() =>
      assertIsolatedUatDatabase(
        'postgresql://user:pass@localhost:5432/hrm_leave_e2e_test_copy',
      ),
    ).toThrow();
  });
});

describe('assertUatPassword', () => {
  it('rejects missing, empty, or whitespace-only passwords', () => {
    expect(() => assertUatPassword(undefined)).toThrow();
    expect(() => assertUatPassword('')).toThrow();
    expect(() => assertUatPassword('   \t\n  ')).toThrow();
  });

  it('accepts an explicit non-empty password', () => {
    expect(assertUatPassword('StrongUatPass!99')).toBe('StrongUatPass!99');
  });
});

describe('provisionUat (mocked Prisma)', () => {
  const origDbUrl = process.env.DATABASE_URL;
  const origPass = process.env.UAT_DEFAULT_PASSWORD;

  afterEach(() => {
    process.env.DATABASE_URL = origDbUrl;
    process.env.UAT_DEFAULT_PASSWORD = origPass;
  });

  it('validates database target and password before calling $transaction', async () => {
    process.env.DATABASE_URL = 'postgresql://u:p@localhost:5432/hrm_dev';
    process.env.UAT_DEFAULT_PASSWORD = 'ValidPassword123!';
    const mockPrisma = {
      $transaction: vi.fn(),
      $disconnect: vi.fn(),
    } as unknown as Parameters<typeof provisionUat>[0];

    await expect(provisionUat(mockPrisma)).rejects.toThrow(/hrm_leave_e2e_test/);
    expect(mockPrisma!.$transaction).not.toHaveBeenCalled();
  });

  it('does not overwrite existing user passwords and uses tx for all writes', async () => {
    process.env.DATABASE_URL =
      'postgresql://u:p@localhost:5432/hrm_leave_e2e_test';
    process.env.UAT_DEFAULT_PASSWORD = 'ValidPassword123!';

    const tx = {
      user: {
        findUnique: vi.fn(async ({ where }: { where: { username: string } }) => {
          if (where.username === 'uat_ceo')
            return { id: 'u-ceo', category: 'CEO' };
          if (where.username === 'uat_hr')
            return { id: 'u-hr', category: 'HR' };
          if (where.username === 'uat_pm')
            return { id: 'u-pm', category: 'PRODUCTION_MANAGER' };
          return { id: 'u-emp', category: 'EMPLOYEE' };
        }),
        create: vi.fn(),
        update: vi.fn(),
      },
      employee: {
        findUnique: vi.fn(async ({ where }: { where: { userId: string } }) => {
          if (where.userId === 'u-emp')
            return { id: 'e-emp', employeeCode: 'UAT001' };
          if (where.userId === 'u-pm')
            return { id: 'e-pm', employeeCode: 'UAT002' };
          return { id: 'e-hr', employeeCode: 'UAT003' };
        }),
        create: vi.fn(),
      },
      employeeSupervisorAssignment: {
        findFirst: vi.fn(async () => ({ id: 'sup-1' })),
        create: vi.fn(),
      },
      leaveBalance: {
        upsert: vi.fn(async () => ({})),
      },
      permission: {
        upsert: vi.fn(async ({ where }: { where: { code: string } }) => ({
          id: `perm-${where.code}`,
          code: where.code,
        })),
      },
      userPermission: {
        upsert: vi.fn(async () => ({})),
      },
    };

    const mockPrisma = {
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<void>) => cb(tx)),
      $disconnect: vi.fn(async () => undefined),
    } as unknown as Parameters<typeof provisionUat>[0];

    await provisionUat(mockPrisma);

    expect(mockPrisma!.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.leaveBalance.upsert).toHaveBeenCalledTimes(3);
    expect(tx.permission.upsert).toHaveBeenCalledTimes(5);
    expect(tx.userPermission.upsert).toHaveBeenCalledTimes(14);

    const grantedByUser: Record<string, string[]> = {};
    for (const call of tx.userPermission.upsert.mock.calls as unknown as Array<
      [{ where: { userId_permissionId: { userId: string; permissionId: string } } }]
    >) {
      const { userId, permissionId } = call[0].where.userId_permissionId;
      grantedByUser[userId] = grantedByUser[userId] ?? [];
      grantedByUser[userId].push(permissionId);
    }

    expect(grantedByUser['u-ceo']).toEqual([
      'perm-leave:read',
      'perm-leave:approve',
      'perm-employee:read',
    ]);
    expect(grantedByUser['u-hr']).toEqual([
      'perm-self_leave:create',
      'perm-self_leave:read',
      'perm-leave:read',
      'perm-leave:approve',
      'perm-employee:read',
    ]);
    expect(grantedByUser['u-pm']).toEqual([
      'perm-self_leave:create',
      'perm-self_leave:read',
      'perm-leave:read',
      'perm-leave:approve',
    ]);
    expect(grantedByUser['u-emp']).toEqual([
      'perm-self_leave:create',
      'perm-self_leave:read',
    ]);
  });

  it('propagates transaction failures without fallback cleanup', async () => {
    process.env.DATABASE_URL =
      'postgresql://u:p@localhost:5432/hrm_leave_e2e_test';
    process.env.UAT_DEFAULT_PASSWORD = 'ValidPassword123!';

    const mockPrisma = {
      $transaction: vi.fn(async () => {
        throw new Error('Simulated tx failure');
      }),
      $disconnect: vi.fn(async () => undefined),
    } as unknown as Parameters<typeof provisionUat>[0];

    await expect(provisionUat(mockPrisma)).rejects.toThrow(
      'Simulated tx failure',
    );
    expect(mockPrisma!.$disconnect).toHaveBeenCalledTimes(1);
  });
});
