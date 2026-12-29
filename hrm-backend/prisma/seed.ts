import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  UserCategory,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/common/security/password.util.js';

type PermissionSeed = {
  code: string;
  resource: string;
  action: string;
  description: string;
};

type RoleSeed = {
  code: string;
  name: string;
  description: string;
  permissions: string[];
};

const PERMISSIONS: PermissionSeed[] = [
  {
    code: 'system_settings:manage',
    resource: 'system_settings',
    action: 'manage',
    description: 'Manage global system settings',
  },
  {
    code: 'users:manage',
    resource: 'users',
    action: 'manage',
    description: 'Create, update, and deactivate users and credentials',
  },
  {
    code: 'roles:manage',
    resource: 'roles',
    action: 'manage',
    description: 'Create/edit roles and assign permissions',
  },
  {
    code: 'company_reports:read',
    resource: 'company_reports',
    action: 'read',
    description: 'Access company-wide executive reports',
  },
  {
    code: 'employee:read',
    resource: 'employee',
    action: 'read',
    description: 'View employee directory and profiles',
  },
  {
    code: 'employee:manage',
    resource: 'employee',
    action: 'manage',
    description: 'Create and update employee records',
  },
  {
    code: 'employee_identity:read',
    resource: 'employee_identity',
    action: 'read',
    description: 'View masked employee identity details',
  },
  {
    code: 'employee_identity:manage',
    resource: 'employee_identity',
    action: 'manage',
    description: 'Create and update employee identity details',
  },
  {
    code: 'employee_identity:read_unmasked',
    resource: 'employee_identity',
    action: 'read_unmasked',
    description: 'View unmasked employee identity numbers (audited)',
  },
  {
    code: 'employee_identity:verify',
    resource: 'employee_identity',
    action: 'verify',
    description: 'Verify or reject employee identity records',
  },
  {
    code: 'employee_document:read',
    resource: 'employee_document',
    action: 'read',
    description: 'View employee document metadata',
  },
  {
    code: 'employee_document:upload',
    resource: 'employee_document',
    action: 'upload',
    description: 'Upload employee documents',
  },
  {
    code: 'employee_document:download',
    resource: 'employee_document',
    action: 'download',
    description: 'Download or preview employee documents',
  },
  {
    code: 'employee_document:manage',
    resource: 'employee_document',
    action: 'manage',
    description: 'Update metadata and delete employee documents',
  },
  {
    code: 'attendance:read',
    resource: 'attendance',
    action: 'read',
    description: 'View employee attendance records',
  },
  {
    code: 'attendance:manage',
    resource: 'attendance',
    action: 'manage',
    description: 'Record, edit, and import attendance',
  },
  {
    code: 'leave:read',
    resource: 'leave',
    action: 'read',
    description: 'View leave requests',
  },
  {
    code: 'leave:approve',
    resource: 'leave',
    action: 'approve',
    description: 'Approve or reject leave requests',
  },
  {
    code: 'payroll:read',
    resource: 'payroll',
    action: 'read',
    description: 'View payroll runs and payslips',
  },
  {
    code: 'payroll:process',
    resource: 'payroll',
    action: 'process',
    description: 'Create, calculate, and approve payroll runs',
  },
  {
    code: 'accounts:read',
    resource: 'accounts',
    action: 'read',
    description: 'View accounts and financial HR entries',
  },
  {
    code: 'accounts:manage',
    resource: 'accounts',
    action: 'manage',
    description: 'Manage accounts-related HR operations',
  },
  {
    code: 'production:read',
    resource: 'production',
    action: 'read',
    description: 'View production operations',
  },
  {
    code: 'production:manage',
    resource: 'production',
    action: 'manage',
    description: 'Manage production-related workflows',
  },
  {
    code: 'department:read',
    resource: 'department',
    action: 'read',
    description: 'View departments',
  },
  {
    code: 'department:manage',
    resource: 'department',
    action: 'manage',
    description: 'Create, update, and delete departments',
  },
  {
    code: 'designation:read',
    resource: 'designation',
    action: 'read',
    description: 'View department designations',
  },
  {
    code: 'designation:manage',
    resource: 'designation',
    action: 'manage',
    description: 'Create, update, and delete department designations',
  },
  {
    code: 'self_profile:read',
    resource: 'self_profile',
    action: 'read',
    description: 'View own employee profile',
  },
  {
    code: 'self_attendance:read',
    resource: 'self_attendance',
    action: 'read',
    description: 'View own attendance history',
  },
  {
    code: 'self_attendance:punch',
    resource: 'self_attendance',
    action: 'punch',
    description: 'Record own personal check-in and check-out',
  },
  {
    code: 'self_leave:create',
    resource: 'self_leave',
    action: 'create',
    description: 'Submit own leave requests',
  },
  {
    code: 'self_leave:read',
    resource: 'self_leave',
    action: 'read',
    description: 'View own leave requests',
  },
  {
    code: 'self_payslip:read',
    resource: 'self_payslip',
    action: 'read',
    description: 'View and download own payslips',
  },
];

const ROLES: RoleSeed[] = [
  {
    code: 'CEO',
    name: 'Chief Executive Officer',
    description:
      'Full system administration, RBAC management, company-wide reports, and authorized HRM operations',
    permissions: [
      'system_settings:manage',
      'users:manage',
      'roles:manage',
      'company_reports:read',
      'employee:read',
      'employee:manage',
      'employee_identity:read',
      'employee_identity:manage',
      'employee_identity:read_unmasked',
      'employee_identity:verify',
      'employee_document:read',
      'employee_document:upload',
      'employee_document:download',
      'employee_document:manage',
      'attendance:read',
      'attendance:manage',
      'self_attendance:read',
      'self_attendance:punch',
      'leave:read',
      'leave:approve',
      'payroll:read',
      'payroll:process',
      'accounts:read',
      'accounts:manage',
      'production:read',
      'production:manage',
      'department:read',
      'department:manage',
      'designation:read',
      'designation:manage',
    ],
  },
  {
    code: 'HR_EMPLOYEE_ADMIN',
    name: 'HR Employee Administration',
    description: 'Manage employee records and leave administration',
    permissions: [
      'employee:read',
      'employee:manage',
      'employee_identity:read',
      'employee_identity:manage',
      'employee_identity:read_unmasked',
      'employee_identity:verify',
      'employee_document:read',
      'employee_document:upload',
      'employee_document:download',
      'employee_document:manage',
      'leave:read',
      'leave:approve',
      'attendance:read',
      'attendance:manage',
      'department:read',
      'designation:read',
      'self_attendance:read',
      'self_attendance:punch',
    ],
  },
  {
    code: 'HR_ATTENDANCE',
    name: 'HR Attendance Operator',
    description: 'Manage employee attendance records',
    permissions: ['attendance:read', 'attendance:manage', 'employee:read'],
  },
  {
    code: 'HR_PAYROLL',
    name: 'HR Payroll Staff',
    description: 'Process and review employee payroll',
    permissions: ['payroll:read', 'payroll:process', 'employee:read'],
  },
  {
    code: 'HR_ACCOUNTS',
    name: 'HR Accounts Staff',
    description: 'Manage accounts-related HR operations',
    permissions: ['accounts:read', 'accounts:manage', 'payroll:read'],
  },
  {
    code: 'PRODUCTION_MANAGER',
    name: 'Production Manager',
    description:
      'Manage production operations and view department-scoped employee and attendance data',
    permissions: [
      'production:read',
      'production:manage',
      'employee:read',
      'attendance:read',
    ],
  },
  {
    code: 'SUPERVISOR',
    name: 'Supervisor',
    description:
      'Read assigned team employees, team attendance, and authorized department information',
    permissions: [
      'employee:read',
      'attendance:read',
      'department:read',
      'self_attendance:read',
      'self_attendance:punch',
    ],
  },
  {
    code: 'EMPLOYEE_SELF_SERVICE',
    name: 'Employee Self-Service',
    description: 'Access own profile, attendance, leave requests, and payslips',
    permissions: [
      'self_profile:read',
      'self_attendance:read',
      'self_attendance:punch',
      'self_leave:create',
      'self_leave:read',
      'self_payslip:read',
    ],
  },
];

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured');
  }

  const ceoUsername = process.env.CEO_USERNAME?.trim();
  const ceoPassword = process.env.CEO_PASSWORD;
  const ceoEmail = process.env.CEO_EMAIL?.trim() || null;

  if (!ceoUsername || !ceoPassword) {
    throw new Error(
      'CEO_USERNAME and CEO_PASSWORD environment variables are required to run the seed.',
    );
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    // 1. Upsert all built-in permissions
    const permissionIdByCode = new Map<string, string>();
    for (const perm of PERMISSIONS) {
      const record = await prisma.permission.upsert({
        where: { code: perm.code },
        update: {
          resource: perm.resource,
          action: perm.action,
          description: perm.description,
        },
        create: {
          code: perm.code,
          resource: perm.resource,
          action: perm.action,
          description: perm.description,
        },
      });
      permissionIdByCode.set(record.code, record.id);
    }

    // 2. Upsert all built-in roles and their RolePermission mappings
    let ceoRoleId: string | null = null;
    let employeeSelfServiceRoleId: string | null = null;
    for (const role of ROLES) {
      const roleRecord = await prisma.role.upsert({
        where: { code: role.code },
        update: {
          name: role.name,
          description: role.description,
          isSystem: true,
        },
        create: {
          code: role.code,
          name: role.name,
          description: role.description,
          isSystem: true,
        },
      });

      if (role.code === 'CEO') {
        ceoRoleId = roleRecord.id;
      }
      if (role.code === 'EMPLOYEE_SELF_SERVICE') {
        employeeSelfServiceRoleId = roleRecord.id;
      }

      for (const permCode of role.permissions) {
        const permissionId = permissionIdByCode.get(permCode);
        if (!permissionId) {
          throw new Error(`Missing permission definition for code: ${permCode}`);
        }

        await prisma.rolePermission.upsert({
          where: {
            roleId_permissionId: {
              roleId: roleRecord.id,
              permissionId,
            },
          },
          update: {},
          create: {
            roleId: roleRecord.id,
            permissionId,
          },
        });
      }
    }

    if (!ceoRoleId) {
      throw new Error('Built-in CEO role was not created');
    }

    // 3. Create initial CEO user only if no CEO account exists yet
    let ceoUser = await prisma.user.findFirst({
      where: { category: UserCategory.CEO },
    });

    if (!ceoUser) {
      ceoUser = await prisma.user.create({
        data: {
          username: ceoUsername,
          email: ceoEmail,
          passwordHash: hashPassword(ceoPassword),
          category: UserCategory.CEO,
          status: UserStatus.ACTIVE,
          mustChangePassword: true,
        },
      });
    }

    // Ensure the CEO user holds the CEO role
    await prisma.userRole.upsert({
      where: {
        userId_roleId: {
          userId: ceoUser.id,
          roleId: ceoRoleId,
        },
      },
      update: {},
      create: {
        userId: ceoUser.id,
        roleId: ceoRoleId,
      },
    });

    // 3b. Backfill EMPLOYEE_SELF_SERVICE role for existing EMPLOYEE users
    let employeeBackfillCount = 0;
    if (employeeSelfServiceRoleId) {
      const employeeUsers = await prisma.user.findMany({
        where: { category: UserCategory.EMPLOYEE },
        select: { id: true },
      });

      for (const empUser of employeeUsers) {
        const existingRole = await prisma.userRole.findUnique({
          where: {
            userId_roleId: {
              userId: empUser.id,
              roleId: employeeSelfServiceRoleId,
            },
          },
        });
        if (!existingRole) {
          await prisma.userRole.create({
            data: {
              userId: empUser.id,
              roleId: employeeSelfServiceRoleId,
            },
          });
          employeeBackfillCount += 1;
        }
      }
    }

    // 4. Upsert initial departments idempotently
    const initialDepartments = [
      { code: 'HR', name: 'HR', description: 'Human Resources Department' },
      {
        code: 'PRODUCTION',
        name: 'Production',
        description: 'Production Department',
      },
      {
        code: 'ACCOUNTS',
        name: 'Accounts',
        description: 'Accounts Department',
      },
      {
        code: 'QUALITY',
        name: 'Quality',
        description: 'Quality Assurance Department',
      },
    ];

    for (const dept of initialDepartments) {
      await prisma.department.upsert({
        where: { code: dept.code },
        update: {
          name: dept.name,
          description: dept.description,
        },
        create: dept,
      });
    }

    const [roleCount, permissionCount, mappingCount, ceoCount, deptCount] =
      await Promise.all([
        prisma.role.count(),
        prisma.permission.count(),
        prisma.rolePermission.count(),
        prisma.user.count({ where: { category: UserCategory.CEO } }),
        prisma.department.count(),
      ]);

    console.log(
      `Seed completed: roles=${roleCount}, permissions=${permissionCount}, rolePermissions=${mappingCount}, ceoUsers=${ceoCount}, departments=${deptCount}, employeeBackfilled=${employeeBackfillCount}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Database seed failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
