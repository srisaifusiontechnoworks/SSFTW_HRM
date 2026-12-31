import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  UserCategory,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/common/security/password.util.js';
import {
  ACTIVE_PERMISSIONS,
  CATEGORY_DEFAULT_ACTIVE_PERMISSIONS,
} from '../src/auth/permissions.constants.js';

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
  departmentCode: string | null;
  designationName: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
}

const UAT_DEPARTMENTS = [
  { code: 'PROD', name: 'Production' },
  { code: 'PUR', name: 'Purchase' },
  { code: 'QUAL', name: 'Quality' },
  { code: 'STORE', name: 'Store' },
  { code: 'STAFF', name: 'Other Staff' },
  { code: 'INT', name: 'Interns' },
] as const;

const UAT_USERS: UatUserSpec[] = [
  {
    username: 'uat_ceo',
    email: 'uat_ceo@ssftw.local',
    category: UserCategory.CEO,
    departmentCode: null,
    designationName: 'CEO',
    employeeCode: 'UAT_CEO',
    firstName: 'UAT',
    lastName: 'CEO',
  },
  {
    username: 'uat_cio',
    email: 'uat_cio@ssftw.local',
    category: UserCategory.CIO,
    departmentCode: null,
    designationName: 'CIO',
    employeeCode: 'UAT_CIO',
    firstName: 'UAT',
    lastName: 'CIO',
  },
  {
    username: 'uat_hr',
    email: 'uat_hr@ssftw.local',
    category: UserCategory.HR,
    departmentCode: null,
    designationName: 'HR',
    employeeCode: 'UAT_HR',
    firstName: 'UAT',
    lastName: 'HR',
  },
  {
    username: 'uat_mgr_prod',
    email: 'uat_mgr_prod@ssftw.local',
    category: UserCategory.MANAGER,
    departmentCode: 'PROD',
    designationName: 'Production Manager',
    employeeCode: 'UAT_MGR_PROD',
    firstName: 'Production',
    lastName: 'Manager',
  },
  {
    username: 'uat_mgr_qual',
    email: 'uat_mgr_qual@ssftw.local',
    category: UserCategory.MANAGER,
    departmentCode: 'QUAL',
    designationName: 'Quality Manager',
    employeeCode: 'UAT_MGR_QUAL',
    firstName: 'Quality',
    lastName: 'Manager',
  },
  {
    username: 'uat_mgr_pur',
    email: 'uat_mgr_pur@ssftw.local',
    category: UserCategory.MANAGER,
    departmentCode: 'PUR',
    designationName: 'Purchase Manager',
    employeeCode: 'UAT_MGR_PUR',
    firstName: 'Purchase',
    lastName: 'Manager',
  },
  {
    username: 'uat_mgr_store',
    email: 'uat_mgr_store@ssftw.local',
    category: UserCategory.MANAGER,
    departmentCode: 'STORE',
    designationName: 'Store Manager',
    employeeCode: 'UAT_MGR_STORE',
    firstName: 'Store',
    lastName: 'Manager',
  },
  {
    username: 'uat_ppc',
    email: 'uat_ppc@ssftw.local',
    category: UserCategory.PPC,
    departmentCode: 'PROD',
    designationName: 'PPC',
    employeeCode: 'UAT_PPC',
    firstName: 'UAT',
    lastName: 'PPC',
  },
  {
    username: 'uat_sup',
    email: 'uat_sup@ssftw.local',
    category: UserCategory.SUPERVISOR,
    departmentCode: 'PROD',
    designationName: 'Production Engineer / Shift Supervisor',
    employeeCode: 'UAT_SUP',
    firstName: 'Shift',
    lastName: 'Supervisor',
  },
  {
    username: 'uat_emp',
    email: 'uat_emp@ssftw.local',
    category: UserCategory.EMPLOYEE,
    departmentCode: 'PROD',
    designationName: 'Operator',
    employeeCode: 'UAT_EMP',
    firstName: 'UAT',
    lastName: 'Operator',
  },
];

export { UAT_DEPARTMENTS, UAT_USERS };

export async function provisionUat(
  prismaOverride?: PrismaClient,
): Promise<void> {
  assertIsolatedUatDatabase(process.env.DATABASE_URL);
  const rawPassword = assertUatPassword(
    process.env.UAT_PASSWORD ?? process.env.UAT_DEFAULT_PASSWORD,
  );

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
        departmentId: string | null;
        designationId: string | null;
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
            departmentId: params.departmentId,
            designationId: params.designationId,
            hireDate: new Date('2025-01-01T00:00:00.000Z'),
            baseSalary: params.baseSalary,
          },
          select: { id: true },
        });
        return created.id;
      };

      const deptIds = new Map<string, string>();
      for (const dept of UAT_DEPARTMENTS) {
        const d = await tx.department.upsert({
          where: { code: dept.code },
          update: {},
          create: { code: dept.code, name: dept.name },
          select: { id: true },
        });
        deptIds.set(dept.code, d.id);
      }

      const desigIds = new Map<string, string>();
      for (const spec of UAT_USERS) {
        if (!spec.departmentCode) continue;
        const departmentId = deptIds.get(spec.departmentCode)!;
        const key = `${spec.departmentCode}:${spec.designationName}`;
        if (!desigIds.has(key)) {
          const existingDesig = await tx.designation.findFirst({
            where: { departmentId, name: spec.designationName },
            select: { id: true },
          });
          const desig =
            existingDesig ??
            (await tx.designation.create({
              data: { departmentId, name: spec.designationName },
              select: { id: true },
            }));
          desigIds.set(key, desig.id);
        }
      }

      const empIds = new Map<string, string>();
      for (const spec of UAT_USERS) {
        const departmentId = spec.departmentCode
          ? (deptIds.get(spec.departmentCode) ?? null)
          : null;
        const designationId = spec.departmentCode
          ? (desigIds.get(`${spec.departmentCode}:${spec.designationName}`) ??
            null)
          : null;
        const empId = await ensureEmployee({
          username: spec.username,
          employeeCode: spec.employeeCode,
          firstName: spec.firstName,
          lastName: spec.lastName,
          designation: spec.designationName,
          baseSalary: 30000,
          departmentId,
          designationId,
        });
        empIds.set(spec.username, empId);
      }

      const hrUserId = userIds.get('uat_hr')!;
      const ceoUserId = userIds.get('uat_ceo')!;

      const ensureSupervisorLink = async (
        employeeUsername: string,
        supervisorUsername: string,
      ) => {
        const employeeId = empIds.get(employeeUsername)!;
        const supervisorUserId = userIds.get(supervisorUsername)!;
        const existingSup = await tx.employeeSupervisorAssignment.findFirst({
          where: { employeeId, supervisorUserId, isActive: true },
          select: { id: true },
        });
        if (!existingSup) {
          await tx.employeeSupervisorAssignment.create({
            data: {
              employeeId,
              supervisorUserId,
              assignedById: hrUserId,
              isActive: true,
            },
          });
        }
      };

      await ensureSupervisorLink('uat_emp', 'uat_sup');
      await ensureSupervisorLink('uat_sup', 'uat_ppc');
      await ensureSupervisorLink('uat_ppc', 'uat_mgr_prod');

      for (const mgrUsername of [
        'uat_mgr_prod',
        'uat_mgr_qual',
        'uat_mgr_pur',
        'uat_mgr_store',
      ]) {
        const spec = UAT_USERS.find((u) => u.username === mgrUsername)!;
        const departmentId = deptIds.get(spec.departmentCode!)!;
        const userId = userIds.get(mgrUsername)!;
        const existingScope = await tx.userDepartmentScope.findFirst({
          where: { userId, departmentId },
          select: { id: true },
        });
        if (!existingScope) {
          await tx.userDepartmentScope.create({
            data: { userId, departmentId },
          });
        }
      }

      for (const mgrUsername of [
        'uat_mgr_qual',
        'uat_mgr_pur',
        'uat_mgr_store',
      ]) {
        const spec = UAT_USERS.find((u) => u.username === mgrUsername)!;
        const departmentId = deptIds.get(spec.departmentCode!)!;
        const userId = userIds.get(mgrUsername)!;
        const existingAuth = await tx.departmentApprovalAuthority.findFirst({
          where: { departmentId, isActive: true },
          select: { id: true },
        });
        if (!existingAuth) {
          await tx.departmentApprovalAuthority.create({
            data: {
              departmentId,
              userId,
              assignedById: ceoUserId,
              isActive: true,
            },
          });
        }
      }

      const now = new Date();
      const year = now.getUTCFullYear();
      const month = now.getUTCMonth() + 1;

      for (const employeeId of empIds.values()) {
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

      const permissionIds = new Map<string, string>();
      for (const perm of ACTIVE_PERMISSIONS) {
        const upserted = await tx.permission.upsert({
          where: { code: perm.code },
          update: {},
          create: {
            code: perm.code,
            resource: perm.resource,
            action: perm.action,
            description: perm.description,
          },
          select: { id: true, code: true },
        });
        permissionIds.set(upserted.code, upserted.id);
      }

      for (const spec of UAT_USERS) {
        const userId = userIds.get(spec.username)!;
        const codes = CATEGORY_DEFAULT_ACTIVE_PERMISSIONS[spec.category];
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
