import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  UserCategory,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/common/security/password.util.js';

const APPROVED_UAT_DB = 'hrm_leave_e2e_test';

export function assertIsolatedUatDatabase(
  databaseUrl: string | undefined,
): string {
  if (!databaseUrl || !databaseUrl.trim()) {
    throw new Error('DATABASE_URL is missing; aborting UAT provisioning.');
  }
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL is malformed; aborting UAT provisioning.');
  }
  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (dbName !== APPROVED_UAT_DB) {
    throw new Error(
      `Refusing to run UAT provisioning against "${dbName || '<empty>'}". Only "${APPROVED_UAT_DB}" is allowed.`,
    );
  }
  return dbName;
}

export function assertUatPassword(password: string | undefined): string {
  if (!password || !password.trim()) {
    throw new Error(
      'UAT_DEFAULT_PASSWORD is required and must be non-empty; aborting UAT provisioning.',
    );
  }
  return password;
}

interface UatUserSpec {
  username: string;
  email: string;
  category: UserCategory;
}

const UAT_USERS: UatUserSpec[] = [
  {
    username: 'uat_ceo',
    email: 'uat_ceo@ssftw.local',
    category: UserCategory.CEO,
  },
  {
    username: 'uat_hr',
    email: 'uat_hr@ssftw.local',
    category: UserCategory.HR,
  },
  {
    username: 'uat_pm',
    email: 'uat_pm@ssftw.local',
    category: UserCategory.PRODUCTION_MANAGER,
  },
  {
    username: 'uat_emp',
    email: 'uat_emp@ssftw.local',
    category: UserCategory.EMPLOYEE,
  },
];

export async function provisionUat(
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
      const userIds = new Map<string, string>();

      for (const spec of UAT_USERS) {
        const existing = await tx.user.findUnique({
          where: { username: spec.username },
          select: { id: true, category: true },
        });

        if (existing) {
          if (existing.category !== spec.category) {
            throw new Error(
              `Conflicting existing UAT user "${spec.username}": expected category=${spec.category}, found=${existing.category}.`,
            );
          }
          userIds.set(spec.username, existing.id);
        } else {
          const created = await tx.user.create({
            data: {
              username: spec.username,
              email: spec.email,
              passwordHash,
              category: spec.category,
              status: UserStatus.ACTIVE,
              mustChangePassword: false,
            },
            select: { id: true },
          });
          userIds.set(spec.username, created.id);
        }
      }

      const ensureEmployee = async (params: {
        username: string;
        employeeCode: string;
        firstName: string;
        lastName: string;
        designation: string;
        baseSalary: number;
      }) => {
        const userId = userIds.get(params.username)!;
        const existing = await tx.employee.findUnique({
          where: { userId },
          select: { id: true, employeeCode: true },
        });
        if (existing) {
          if (existing.employeeCode !== params.employeeCode) {
            throw new Error(
              `Conflicting employeeCode for "${params.username}": expected=${params.employeeCode}, found=${existing.employeeCode}.`,
            );
          }
          return existing.id;
        }
        const created = await tx.employee.create({
          data: {
            userId,
            employeeCode: params.employeeCode,
            firstName: params.firstName,
            lastName: params.lastName,
            designation: params.designation,
            hireDate: new Date('2025-01-01T00:00:00.000Z'),
            baseSalary: params.baseSalary,
          },
          select: { id: true },
        });
        return created.id;
      };

      const empId = await ensureEmployee({
        username: 'uat_emp',
        employeeCode: 'UAT001',
        firstName: 'UAT',
        lastName: 'Employee',
        designation: 'Operator',
        baseSalary: 25000,
      });

      const pmEmpId = await ensureEmployee({
        username: 'uat_pm',
        employeeCode: 'UAT002',
        firstName: 'UAT',
        lastName: 'Supervisor',
        designation: 'Production Manager',
        baseSalary: 45000,
      });

      const hrEmpId = await ensureEmployee({
        username: 'uat_hr',
        employeeCode: 'UAT003',
        firstName: 'UAT',
        lastName: 'HR',
        designation: 'HR Executive',
        baseSalary: 40000,
      });

      const pmUserId = userIds.get('uat_pm')!;
      const hrUserId = userIds.get('uat_hr')!;
      const existingSup = await tx.employeeSupervisorAssignment.findFirst({
        where: { employeeId: empId, supervisorUserId: pmUserId, isActive: true },
        select: { id: true },
      });
      if (!existingSup) {
        await tx.employeeSupervisorAssignment.create({
          data: {
            employeeId: empId,
            supervisorUserId: pmUserId,
            assignedById: hrUserId,
            isActive: true,
          },
        });
      }

      const now = new Date();
      const year = now.getUTCFullYear();
      const month = now.getUTCMonth() + 1;

      for (const employeeId of [empId, pmEmpId, hrEmpId]) {
        await tx.leaveBalance.upsert({
          where: {
            employeeId_year_month: { employeeId, year, month },
          },
          update: {},
          create: {
            employeeId,
            year,
            month,
            entitledCl: 1,
            consumedCl: 0,
            expiredCl: 0,
            restoredCl: 0,
            adjustedCl: 0,
          },
        });
      }

      const requiredPermissions = [
        {
          code: 'self_leave:create',
          resource: 'self_leave',
          action: 'create',
          description: 'Apply for own leave and request cancellation',
        },
        {
          code: 'self_leave:read',
          resource: 'self_leave',
          action: 'read',
          description: 'View own leave requests, balance, and history',
        },
        {
          code: 'leave:read',
          resource: 'leave',
          action: 'read',
          description: 'View team leave requests and cancellations',
        },
        {
          code: 'leave:approve',
          resource: 'leave',
          action: 'approve',
          description: 'Review and decide leave requests and cancellations',
        },
        {
          code: 'employee:read',
          resource: 'employee',
          action: 'read',
          description: 'View employee directory and profiles',
        },
      ];

      const permissionIds = new Map<string, string>();
      for (const perm of requiredPermissions) {
        const upserted = await tx.permission.upsert({
          where: { code: perm.code },
          update: {},
          create: perm,
          select: { id: true, code: true },
        });
        permissionIds.set(upserted.code, upserted.id);
      }

      const ceoUserId = userIds.get('uat_ceo')!;
      const userPermissionMap: Record<string, string[]> = {
        uat_ceo: ['leave:read', 'leave:approve', 'employee:read'],
        uat_hr: [
          'self_leave:create',
          'self_leave:read',
          'leave:read',
          'leave:approve',
          'employee:read',
        ],
        uat_pm: [
          'self_leave:create',
          'self_leave:read',
          'leave:read',
          'leave:approve',
        ],
        uat_emp: ['self_leave:create', 'self_leave:read'],
      };

      for (const [username, codes] of Object.entries(userPermissionMap)) {
        const userId = userIds.get(username)!;
        for (const code of codes) {
          const permissionId = permissionIds.get(code)!;
          await tx.userPermission.upsert({
            where: {
              userId_permissionId: { userId, permissionId },
            },
            update: {},
            create: {
              userId,
              permissionId,
              assignedById: ceoUserId,
            },
          });
        }
      }
    });

    console.log('UAT provisioning completed for hrm_leave_e2e_test.');
  } finally {
    await prisma.$disconnect();
  }
}

const isCli =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  provisionUat().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
