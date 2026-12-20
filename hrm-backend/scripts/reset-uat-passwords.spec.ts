import { describe, expect, it, vi, afterEach } from 'vitest';
import { resetUatPasswords } from './reset-uat-passwords.js';

describe('resetUatPasswords', () => {
  const origDbUrl = process.env.DATABASE_URL;
  const origPass = process.env.UAT_DEFAULT_PASSWORD;

  afterEach(() => {
    process.env.DATABASE_URL = origDbUrl;
    process.env.UAT_DEFAULT_PASSWORD = origPass;
  });

  it('rejects non-isolated database before $transaction', async () => {
    process.env.DATABASE_URL = 'postgresql://u:p@localhost:5432/hrm_dev';
    process.env.UAT_DEFAULT_PASSWORD = 'ValidPassword123!';
    const mockPrisma = {
      $transaction: vi.fn(),
      $disconnect: vi.fn(async () => undefined),
    } as unknown as Parameters<typeof resetUatPasswords>[0];

    await expect(resetUatPasswords(mockPrisma)).rejects.toThrow(
      /hrm_leave_e2e_test/,
    );
    expect(mockPrisma!.$transaction).not.toHaveBeenCalled();
  });

  it('updates only passwordHash for all 4 UAT accounts inside tx', async () => {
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
        update: vi.fn(
          async ({
            where,
          }: {
            where: { id: string };
            data: Record<string, unknown>;
          }) => ({
            id: where.id,
          }),
        ),
      },
    };

    const mockPrisma = {
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<void>) => cb(tx)),
      $disconnect: vi.fn(async () => undefined),
    } as unknown as Parameters<typeof resetUatPasswords>[0];

    await resetUatPasswords(mockPrisma);

    expect(mockPrisma!.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.user.update).toHaveBeenCalledTimes(4);
    for (const call of tx.user.update.mock.calls) {
      expect(Object.keys(call[0].data)).toEqual(['passwordHash']);
    }
  });
});
