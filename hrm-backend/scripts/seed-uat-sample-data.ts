import 'dotenv/config';
import { randomBytes, scryptSync } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { PrismaPg } from '@prisma/adapter-pg';
import { AppModule } from '../src/app.module.js';
import type { AuthenticatedUser } from '../src/auth/auth.types.js';
import { CATEGORY_DEFAULT_ACTIVE_PERMISSIONS } from '../src/auth/permissions.constants.js';

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}
import { PrismaClient, type UserCategory } from '../src/generated/prisma/client.js';
import { LeaveCalculationService } from '../src/leaves/leave-calculation.service.js';
import { LeavesService } from '../src/leaves/leaves.service.js';
import { WorkflowResolverService } from '../src/workflow/workflow-resolver.service.js';

export const EXPECTED_UAT_DATABASE = 'hrm_leave_e2e_test';

export function assertIsolatedUatDatabase(databaseUrl: string | undefined): void {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not configured');
  }
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL');
  }
  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (dbName !== EXPECTED_UAT_DATABASE) {
    throw new Error(
      `Refusing to run UAT sample seeding against "${dbName || '(empty)'}". Expected "${EXPECTED_UAT_DATABASE}".`,
    );
  }
}

export function assertUatPassword(password: string | undefined): string {
  if (!password || !password.trim()) {
    throw new Error(
      'UAT_PASSWORD (or UAT_DEFAULT_PASSWORD) must be configured and non-empty',
    );
  }
  return password;
}

export interface SampleEmployeeSpec {
  username: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  category: UserCategory;
  departmentName: string;
  designationName: string;
  supervisorUsername: string | null;
}

export const SAMPLE_EMPLOYEES: readonly SampleEmployeeSpec[] = [
  {
    username: 'uat_emp_prod_2',
    employeeCode: 'UAT_EMP_PROD_2',
    firstName: 'UAT',
    lastName: 'Prod Two',
    category: 'EMPLOYEE',
    departmentName: 'Production',
    designationName: 'Operator',
    supervisorUsername: 'uat_sup',
  },
  {
    username: 'uat_emp_prod_3',
    employeeCode: 'UAT_EMP_PROD_3',
    firstName: 'UAT',
    lastName: 'Prod Three',
    category: 'EMPLOYEE',
    departmentName: 'Production',
    designationName: 'Operator',
    supervisorUsername: 'uat_sup',
  },
  {
    username: 'uat_sup_noppc',
    employeeCode: 'UAT_SUP_NOPPC',
    firstName: 'UAT',
    lastName: 'Sup NoPPC',
    category: 'SUPERVISOR',
    departmentName: 'Production',
    designationName: 'Production Engineer / Shift Supervisor',
    supervisorUsername: 'uat_mgr_prod',
  },
  {
    username: 'uat_emp_prod_noppc',
    employeeCode: 'UAT_EMP_PROD_NOPPC',
    firstName: 'UAT',
    lastName: 'Prod NoPPC',
    category: 'EMPLOYEE',
    departmentName: 'Production',
    designationName: 'Operator',
    supervisorUsername: 'uat_sup_noppc',
  },
  {
    username: 'uat_emp_prod_nosup',
    employeeCode: 'UAT_EMP_PROD_NOSUP',
    firstName: 'UAT',
    lastName: 'Prod NoSup',
    category: 'EMPLOYEE',
    departmentName: 'Production',
    designationName: 'Operator',
    supervisorUsername: null,
  },
  {
    username: 'uat_emp_qual',
    employeeCode: 'UAT_EMP_QUAL',
    firstName: 'UAT',
    lastName: 'Quality Emp',
    category: 'EMPLOYEE',
    departmentName: 'Quality',
    designationName: 'QC Engineer',
    supervisorUsername: null,
  },
  {
    username: 'uat_emp_pur',
    employeeCode: 'UAT_EMP_PUR',
    firstName: 'UAT',
    lastName: 'Purchase Emp',
    category: 'EMPLOYEE',
    departmentName: 'Purchase',
    designationName: 'Purchase Engineer',
    supervisorUsername: null,
  },
  {
    username: 'uat_emp_store',
    employeeCode: 'UAT_EMP_STORE',
    firstName: 'UAT',
    lastName: 'Store Emp',
    category: 'EMPLOYEE',
    departmentName: 'Store',
    designationName: 'Store Manager',
    supervisorUsername: null,
  },
  {
    username: 'uat_emp_other',
    employeeCode: 'UAT_EMP_OTHER',
    firstName: 'UAT',
    lastName: 'Other Staff',
    category: 'EMPLOYEE',
    departmentName: 'Other Staff',
    designationName: 'Driver',
    supervisorUsername: null,
  },
];

export interface LeaveScenarioSpec {
  key: string;
  requesterUsername: string;
  date: string;
  advanceActors: Array<{ username: string; remarks: string }>;
}

export const LEAVE_SCENARIOS: readonly LeaveScenarioSpec[] = [
  {
    key: 'PROD_PENDING_SUPERVISOR',
    requesterUsername: 'uat_emp',
    date: '2026-12-21',
    advanceActors: [],
  },
  {
    key: 'PROD_PENDING_PPC',
    requesterUsername: 'uat_emp_prod_2',
    date: '2026-12-22',
    advanceActors: [
      { username: 'uat_sup', remarks: 'UAT Supervisor approved' },
    ],
  },
  {
    key: 'PROD_PENDING_MANAGER',
    requesterUsername: 'uat_emp_prod_3',
    date: '2026-12-23',
    advanceActors: [
      { username: 'uat_sup', remarks: 'UAT Supervisor approved' },
      { username: 'uat_ppc', remarks: 'UAT PPC approved' },
    ],
  },
  {
    key: 'QUALITY_PENDING_MANAGER',
    requesterUsername: 'uat_emp_qual',
    date: '2026-12-24',
    advanceActors: [],
  },
  {
    key: 'PURCHASE_PENDING_MANAGER',
    requesterUsername: 'uat_emp_pur',
    date: '2026-12-28',
    advanceActors: [],
  },
  {
    key: 'STORE_PENDING_MANAGER',
    requesterUsername: 'uat_emp_store',
    date: '2026-12-29',
    advanceActors: [],
  },
  {
    key: 'PROD_HR_EXCEPTION',
    requesterUsername: 'uat_emp_prod_nosup',
    date: '2026-12-30',
    advanceActors: [],
  },
  {
    key: 'PROD_NO_PPC',
    requesterUsername: 'uat_emp_prod_noppc',
    date: '2026-12-31',
    advanceActors: [
      { username: 'uat_sup_noppc', remarks: 'UAT Supervisor (No-PPC) approved' },
    ],
  },
];

export async function validateScenarioDates(
  scenarios: readonly LeaveScenarioSpec[],
  leaveCalcService?: Pick<LeaveCalculationService, 'calculateLeave'>,
  prisma?: PrismaClient,
): Promise<void> {
  const seenDates = new Set<string>();
  for (const s of scenarios) {
    if (seenDates.has(s.date)) {
      throw new Error(`Duplicate scenario date detected: ${s.date}`);
    }
    seenDates.add(s.date);
    if (!s.date.startsWith('2026-12-')) {
      throw new Error(
        `Scenario ${s.key} date ${s.date} is outside entitlement period 2026-12`,
      );
    }
    if (leaveCalcService) {
      const d = new Date(`${s.date}T00:00:00.000Z`);
      const calc = await leaveCalcService.calculateLeave(
        'preflight-check',
        'preflight-dept',
        d,
        d,
        false,
        new Map<string, number>(),
        null,
      );
      if (calc.durationDays !== 1 || Number(calc.bridgedDays ?? 0) > 0) {
        throw new Error(
          `Scenario ${s.key} date ${s.date} is not an eligible 1-day working date (durationDays=${calc.durationDays}, bridgedDays=${calc.bridgedDays})`,
        );
      }
    }
  }
}

export async function validateWorkflowChainsPreflight(
  prisma: Pick<PrismaClient, 'user'>,
  workflowResolver: Pick<WorkflowResolverService, 'resolveChain'>,
  scenarios: readonly LeaveScenarioSpec[],
): Promise<void> {
  for (const scenario of scenarios) {
    const requester = await prisma.user.findUnique({
      where: { username: scenario.requesterUsername },
      select: { id: true },
    });
    if (!requester) continue;

    const chain = await workflowResolver.resolveChain(requester.id);
    if (
      scenario.key === 'PROD_NO_PPC' &&
      chain.steps.some((s) => s.stageType === 'PPC' && s.status !== 'SKIPPED')
    ) {
      throw new Error(
        `Preflight failed: expected PROD_NO_PPC chain to skip PPC, but active PPC stage was resolved`,
      );
    }
    if (
      scenario.key === 'PROD_HR_EXCEPTION' &&
      !chain.steps.some(
        (s) => s.stageType === 'HR' && s.snapshot?.isExceptionRoute === true,
      )
    ) {
      throw new Error(
        `Preflight failed: expected PROD_HR_EXCEPTION chain to include HR exception route`,
      );
    }
    if (
      (scenario.key === 'QUALITY_PENDING_MANAGER' ||
        scenario.key === 'PURCHASE_PENDING_MANAGER' ||
        scenario.key === 'STORE_PENDING_MANAGER') &&
      !chain.steps.some((s) => s.stageType === 'DEPARTMENT_MANAGER')
    ) {
      throw new Error(
        `Preflight failed: expected ${scenario.key} chain to include DEPARTMENT_MANAGER`,
      );
    }
  }
}

export async function seedUatSampleData(
  prisma: PrismaClient,
  leavesService: Pick<
    LeavesService,
    'applyLeave' | 'actOnAssignedWorkflowStep'
  >,
  options?: {
    leaveCalcService?: Pick<LeaveCalculationService, 'calculateLeave'>;
    workflowResolver?: Pick<WorkflowResolverService, 'resolveChain'>;
  },
): Promise<void> {
  assertIsolatedUatDatabase(process.env.DATABASE_URL);
  const password = assertUatPassword(
    process.env.UAT_PASSWORD ?? process.env.UAT_DEFAULT_PASSWORD,
  );
  const passwordHash = hashPassword(password);

  await validateScenarioDates(
    LEAVE_SCENARIOS,
    options?.leaveCalcService,
    prisma,
  );
  if (options?.workflowResolver) {
    await validateWorkflowChainsPreflight(
      prisma,
      options.workflowResolver,
      LEAVE_SCENARIOS,
    );
  }

  await prisma.$transaction(async (tx) => {
    const departments = await tx.department.findMany({
      select: { id: true, name: true },
    });
    const deptByName = new Map(departments.map((d) => [d.name, d.id]));

    const designations = await tx.designation.findMany({
      select: { id: true, name: true, departmentId: true },
    });
    const desigByName = new Map(designations.map((d) => [d.name, d]));

    const requiredDesignations: Array<{ name: string; departmentName: string }> = [
      { name: 'QC Engineer', departmentName: 'Quality' },
      { name: 'Purchase Engineer', departmentName: 'Purchase' },
      { name: 'Driver', departmentName: 'Other Staff' },
    ];
    for (const reqDesig of requiredDesignations) {
      const deptId = deptByName.get(reqDesig.departmentName);
      if (!deptId) {
        throw new Error(`Department "${reqDesig.departmentName}" not found`);
      }
      const existing = desigByName.get(reqDesig.name);
      if (existing) {
        if (existing.departmentId !== deptId) {
          throw new Error(
            `Designation "${reqDesig.name}" belongs to wrong department (${existing.departmentId}, expected ${deptId})`,
          );
        }
      } else {
        const created = await tx.designation.create({
          data: { name: reqDesig.name, departmentId: deptId },
          select: { id: true, name: true, departmentId: true },
        });
        desigByName.set(created.name, created);
      }
    }

    const permissions = await tx.permission.findMany({
      select: { id: true, code: true },
    });
    const permByCode = new Map(permissions.map((p) => [p.code, p.id]));

    const userIdByUsername = new Map<string, string>();
    const employeeIdByUsername = new Map<string, string>();

    const existingUsers = await tx.user.findMany({
      select: {
        id: true,
        username: true,
        employee: { select: { id: true } },
      },
    });
    for (const u of existingUsers) {
      userIdByUsername.set(u.username, u.id);
      if (u.employee) {
        employeeIdByUsername.set(u.username, u.employee.id);
      }
    }

    for (const spec of SAMPLE_EMPLOYEES) {
      const departmentId = deptByName.get(spec.departmentName);
      if (!departmentId) {
        throw new Error(`Department "${spec.departmentName}" not found`);
      }
      const designationId = desigByName.get(spec.designationName)?.id;
      if (!designationId) {
        throw new Error(`Designation "${spec.designationName}" not found`);
      }

      const user = await tx.user.upsert({
        where: { username: spec.username },
        update: {},
        create: {
          username: spec.username,
          passwordHash,
          mustChangePassword: false,
          category: spec.category,
          status: 'ACTIVE',
        },
      });
      userIdByUsername.set(spec.username, user.id);

      const employee = await tx.employee.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          employeeCode: spec.employeeCode,
          firstName: spec.firstName,
          lastName: spec.lastName,
          departmentId,
          designationId,
          designation: spec.designationName,
          employmentStatus: 'ACTIVE',
          baseSalary: 0,
          hireDate: new Date('2025-01-01T00:00:00.000Z'),
        },
      });
      employeeIdByUsername.set(spec.username, employee.id);

      const codes = CATEGORY_DEFAULT_ACTIVE_PERMISSIONS[spec.category];
      for (const code of codes) {
        const permissionId = permByCode.get(code);
        if (!permissionId) continue;
        await tx.userPermission.upsert({
          where: {
            userId_permissionId: { userId: user.id, permissionId },
          },
          update: {},
          create: {
            userId: user.id,
            permissionId,
            granted: true,
          },
        });
      }

      const existingBalance = await tx.leaveBalance.findUnique({
        where: {
          employeeId_year_month: {
            employeeId: employee.id,
            year: 2026,
            month: 12,
          },
        },
      });
      if (!existingBalance) {
        await tx.leaveBalance.create({
          data: {
            employeeId: employee.id,
            year: 2026,
            month: 12,
            entitledCl: 1,
            consumedCl: 0,
            expiredCl: 0,
            restoredCl: 0,
            adjustedCl: 0,
          },
        });
      }
    }

    for (const spec of SAMPLE_EMPLOYEES) {
      const employeeId = employeeIdByUsername.get(spec.username);
      if (!employeeId) {
        throw new Error(`Missing employee ID for ${spec.username}`);
      }
      const activeAssigns = await tx.employeeSupervisorAssignment.findMany({
        where: { employeeId, isActive: true },
        select: { id: true, supervisorUserId: true },
      });

      if (!spec.supervisorUsername) {
        if (activeAssigns.length > 0) {
          throw new Error(
            `Unexpected active supervisor assignment for no-supervisor account ${spec.username}`,
          );
        }
        continue;
      }

      const supervisorUserId = userIdByUsername.get(spec.supervisorUsername);
      if (!supervisorUserId) {
        throw new Error(
          `Missing assignment target for ${spec.username} -> ${spec.supervisorUsername}`,
        );
      }

      if (activeAssigns.length > 1) {
        throw new Error(
          `Multiple active supervisor assignments found for ${spec.username}`,
        );
      }
      if (activeAssigns.length === 1) {
        if (activeAssigns[0].supervisorUserId !== supervisorUserId) {
          throw new Error(
            `Conflicting active supervisor assignment for ${spec.username}: expected ${supervisorUserId}, found ${activeAssigns[0].supervisorUserId}`,
          );
        }
        continue;
      }

      await tx.employeeSupervisorAssignment.create({
        data: {
          employeeId,
          supervisorUserId,
          assignedById: supervisorUserId,
          isActive: true,
        },
      });
    }
  });

  for (const scenario of LEAVE_SCENARIOS) {
    const marker = `[UAT-SCENARIO:${scenario.key}]`;
    const requester = await prisma.user.findUnique({
      where: { username: scenario.requesterUsername },
      select: { id: true, username: true, category: true, employee: { select: { id: true } } },
    });
    if (!requester?.employee) {
      throw new Error(`Requester ${scenario.requesterUsername} not found`);
    }

    if (options?.workflowResolver) {
      const chain = await options.workflowResolver.resolveChain(requester.id);
      if (
        scenario.key === 'PROD_NO_PPC' &&
        chain.steps.some((s) => s.stageType === 'PPC' && s.status !== 'SKIPPED')
      ) {
        throw new Error(
          `Expected PROD_NO_PPC chain to skip PPC, but active PPC stage was resolved`,
        );
      }
      if (
        scenario.key === 'PROD_HR_EXCEPTION' &&
        !chain.steps.some(
          (s) =>
            s.stageType === 'HR' &&
            s.snapshot?.isExceptionRoute === true,
        )
      ) {
        throw new Error(
          `Expected PROD_HR_EXCEPTION chain to include HR exception route`,
        );
      }
    }

    const existingReqs = await prisma.leaveRequest.findMany({
      where: { employeeId: requester.employee.id },
      select: { id: true, status: true, startDate: true, endDate: true, reason: true },
    });
    const markerMatch = existingReqs.find((r) => r.reason?.startsWith(marker));
    if (markerMatch) {
      const startIso = markerMatch.startDate.toISOString().slice(0, 10);
      if (startIso !== scenario.date) {
        throw new Error(
          `Scenario ${scenario.key} marker found on conflicting date ${startIso} (expected ${scenario.date})`,
        );
      }
    } else {
      const targetDate = new Date(`${scenario.date}T00:00:00.000Z`);
      const overlapping = existingReqs.find(
        (r) =>
          r.status !== 'REJECTED' &&
          r.status !== 'CANCELLED' &&
          r.startDate <= targetDate &&
          r.endDate >= targetDate,
      );
      if (overlapping) {
        throw new Error(
          `Unrelated overlapping LeaveRequest (${overlapping.id}) exists for ${scenario.requesterUsername} on ${scenario.date}`,
        );
      }
    }
    const existingReq = markerMatch;

    let leaveRequestId = existingReq?.id;
    if (!leaveRequestId) {
      const created = await leavesService.applyLeave(
        {
          id: requester.id,
          username: requester.username,
          category: requester.category,
        } as AuthenticatedUser,
        {
          startDate: scenario.date,
          endDate: scenario.date,
          reason: `${marker} UAT workflow sample`,
        },
      );
      leaveRequestId = created.id;
    }

    for (const actorSpec of scenario.advanceActors) {
      const actor = await prisma.user.findUnique({
        where: { username: actorSpec.username },
        select: { id: true, username: true, category: true, status: true },
      });
      if (!actor || actor.status !== 'ACTIVE') {
        throw new Error(`Active actor ${actorSpec.username} not found`);
      }
      if (actor.id === requester.id) {
        throw new Error(`Self-approval is not permitted for ${scenario.key}`);
      }

      const wf = await prisma.workflowInstance.findFirst({
        where: { moduleType: 'LEAVE', entityId: leaveRequestId },
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
      });
      if (!wf) {
        throw new Error(`WorkflowInstance not found for ${scenario.key}`);
      }
      const currentStep = wf.steps.find(
        (s) => s.stepOrder === wf.currentStepOrder,
      );
      if (currentStep && currentStep.assignedUserId === actor.id && currentStep.status === 'PENDING') {
        await leavesService.actOnAssignedWorkflowStep(
          {
            id: actor.id,
            username: actor.username,
            category: actor.category,
          } as AuthenticatedUser,
          leaveRequestId,
          { decision: 'APPROVED', remarks: actorSpec.remarks },
        );
      }
    }
  }
}

async function main() {
  assertIsolatedUatDatabase(process.env.DATABASE_URL);
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const leavesService = app.get(LeavesService);
    const leaveCalcService = app.get(LeaveCalculationService);
    const workflowResolver = app.get(WorkflowResolverService);
    await seedUatSampleData(prisma, leavesService, {
      leaveCalcService,
      workflowResolver,
    });
    console.log(`UAT sample data seeded for ${EXPECTED_UAT_DATABASE}.`);
  } finally {
    await app.close();
    await prisma.$disconnect();
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('seed-uat-sample-data.js');

if (isDirectExecution) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
