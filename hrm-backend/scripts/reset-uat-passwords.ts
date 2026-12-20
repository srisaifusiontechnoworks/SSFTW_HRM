import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, UserCategory } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/common/security/password.util.js';
import {
  assertIsolatedUatDatabase,
  assertUatPassword,
} from './provision-uat.js';

const AUTHORIZED_UAT_ACCOUNTS: ReadonlyArray<{
  username: string;
  category: UserCategory;
}> = [
  { username: 'uat_ceo', category: UserCategory.CEO },
  { username: 'uat_hr', category: UserCategory.HR },
  { username: 'uat_pm', category: UserCategory.PRODUCTION_MANAGER },
  { username: 'uat_emp', category: UserCategory.EMPLOYEE },
];

export async function resetUatPasswords(
  prismaOverride?: PrismaClient,
): Promise<void> {
  assertIsolatedUatDatabase(process.env.DATABASE_URL);
  const rawPassword = assertUatPassword(process.env.UAT_DEFAULT_PASSWORD);

  const prisma =
    prismaOverride ??
    new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
    });

  try {
    const passwordHash = await hashPassword(rawPassword);

    await prisma.$transaction(async (tx) => {
      const targets: Array<{ id: string; username: string }> = [];

      for (const spec of AUTHORIZED_UAT_ACCOUNTS) {
        const found = await tx.user.findUnique({
          where: { username: spec.username },
          select: { id: true, category: true },
        });
        if (!found) {
          throw new Error(
            `Required UAT account "${spec.username}" does not exist; aborting reset.`,
          );
        }
        if (found.category !== spec.category) {
          throw new Error(
            `Conflicting category for "${spec.username}": expected=${spec.category}, found=${found.category}.`,
          );
        }
        targets.push({ id: found.id, username: spec.username });
      }

      for (const target of targets) {
        await tx.user.update({
          where: { id: target.id },
          data: { passwordHash },
          select: { id: true },
        });
      }
    });

    console.log(
      'UAT passwords reset successfully for 4 accounts in hrm_leave_e2e_test.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

const isCli =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  resetUatPasswords().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
