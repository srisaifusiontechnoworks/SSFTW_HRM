import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { ACTIVE_PERMISSIONS } from '../src/auth/permissions.constants.js';
import { PrismaClient, UserCategory } from '../src/generated/prisma/client.js';

const APPROVED_ROLE_CODES: readonly UserCategory[] = [
  UserCategory.CEO,
  UserCategory.CIO,
  UserCategory.HR,
  UserCategory.MANAGER,
  UserCategory.PPC,
  UserCategory.SUPERVISOR,
  UserCategory.EMPLOYEE,
];

const ROLE_PERMISSIONS: Record<UserCategory, readonly string[]> = {
  CEO: [
    'self_leave:create',
    'self_leave:read',
    'self_attendance:read',
    'self_payslip:read',
    'advance:self_read',
    'advance:self_apply',
    'employee:read',
    'employee:manage',
    'department:read',
    'department:manage',
    'designation:read',
    'designation:manage',
    'leave:read',
    'leave:approve',
    'attendance:read',
    'workflow:read_assigned',
    'workflow:act_assigned',
    'overtime:read',
    'overtime:approve',
    'overtime:rate_read',
    'overtime:rate_approve',
    'overtime:cancel',
    'advance:read',
    'advance:financial_read',
    'advance:approve_executive',
    'advance:executive_read',
    'payroll:read',
    'payroll:approve_executive',
    'payroll:pay',
  ],
  CIO: [
    'self_leave:create',
    'self_leave:read',
    'self_attendance:read',
    'self_payslip:read',
    'advance:self_read',
    'advance:self_apply',
    'employee:read',
    'employee:manage',
    'department:read',
    'department:manage',
    'designation:read',
    'designation:manage',
    'leave:read',
    'leave:approve',
    'attendance:read',
    'workflow:read_assigned',
    'workflow:act_assigned',
    'overtime:read',
    'overtime:approve',
    'overtime:rate_read',
    'overtime:rate_approve',
    'overtime:cancel',
    'advance:read',
    'advance:financial_read',
    'advance:approve_executive',
    'advance:executive_read',
    'payroll:read',
    'payroll:approve_executive',
    'payroll:pay',
  ],
  HR: [
    'self_leave:create',
    'self_leave:read',
    'self_attendance:read',
    'self_payslip:read',
    'advance:self_read',
    'advance:self_apply',
    'employee:read',
    'employee:manage',
    'department:read',
    'department:manage',
    'designation:read',
    'designation:manage',
    'leave:read',
    'leave:approve',
    'attendance:read',
    'attendance:manage',
    'workflow:read_assigned',
    'workflow:act_assigned',
    'overtime:read',
    'overtime:approve',
    'overtime:verify_attendance',
    'overtime:cancel',
    'overtime:eligibility_read',
    'overtime:eligibility_manage',
    'overtime:rate_read',
    'overtime:rate_manage',
    'advance:salary_component_read',
    'advance:read',
    'advance:policy_manage',
    'advance:review_hr',
    'advance:financial_read',
    'payroll:read',
    'payroll:process',
    'payroll:pay',
    'payroll:structure_manage',
  ],
  MANAGER: [
    'self_leave:create',
    'self_leave:read',
    'self_attendance:read',
    'self_payslip:read',
    'advance:self_read',
    'advance:self_apply',
    'employee:read',
    'department:read',
    'designation:read',
    'leave:read',
    'leave:approve',
    'attendance:read',
    'workflow:read_assigned',
    'workflow:act_assigned',
    'overtime:lookup',
    'overtime:read',
    'overtime:assign_employees',
    'overtime:approve',
    'overtime:cancel',
  ],
  PPC: [
    'self_leave:create',
    'self_leave:read',
    'self_attendance:read',
    'self_payslip:read',
    'advance:self_read',
    'advance:self_apply',
    'employee:read',
    'department:read',
    'designation:read',
    'workflow:read_assigned',
    'workflow:act_assigned',
    'overtime:lookup',
    'overtime:read',
    'overtime:create_planned',
    'overtime:assign_employees',
    'overtime:approve',
    'overtime:cancel',
  ],
  SUPERVISOR: [
    'self_leave:create',
    'self_leave:read',
    'self_attendance:read',
    'self_payslip:read',
    'advance:self_read',
    'advance:self_apply',
    'employee:read',
    'department:read',
    'designation:read',
    'leave:read',
    'leave:approve',
    'attendance:read',
    'workflow:read_assigned',
    'workflow:act_assigned',
    'overtime:lookup',
    'overtime:read',
    'overtime:create_emergency',
    'overtime:assign_employees',
    'overtime:cancel',
  ],
  EMPLOYEE: [
    'self_leave:create',
    'self_leave:read',
    'self_attendance:read',
    'self_attendance:punch',
    'self_shift:read',
    'self_payslip:read',
    'advance:self_read',
    'advance:self_apply',
    'overtime:read',
  ],
};

async function main() {
  const apply = process.argv.includes('--apply');
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        category: true,
        status: true,
        userRoles: { select: { role: { select: { code: true } } } },
      },
      orderBy: { username: 'asc' },
    });

    const summary = {
      mode: apply ? 'APPLY' : 'DRY_RUN',
      totalUsers: users.length,
      alreadyAssigned: 0,
      toAssign: [] as Array<{ userId: string; username: string; roleCode: string }>,
      unresolved: [] as Array<{ userId: string; username: string; category: string }>,
    };

    for (const u of users) {
      if (!APPROVED_ROLE_CODES.includes(u.category)) {
        summary.unresolved.push({
          userId: u.id,
          username: u.username,
          category: String(u.category),
        });
        continue;
      }

      const hasDefaultRole = u.userRoles.some((ur) => ur.role.code === u.category);
      if (hasDefaultRole) {
        summary.alreadyAssigned++;
      } else {
        summary.toAssign.push({
          userId: u.id,
          username: u.username,
          roleCode: u.category,
        });
      }
    }

    if (apply) {
      await prisma.$transaction(async (tx) => {
        for (const perm of ACTIVE_PERMISSIONS) {
          await tx.permission.upsert({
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
        }

        const roleMap = new Map<string, string>();
        for (const code of APPROVED_ROLE_CODES) {
          const role = await tx.role.upsert({
            where: { code },
            update: { name: code },
            create: { code, name: code, isSystem: true },
            select: { id: true, code: true },
          });
          roleMap.set(role.code, role.id);

          for (const permCode of ROLE_PERMISSIONS[code]) {
            const perm = await tx.permission.findUnique({
              where: { code: permCode },
              select: { id: true },
            });
            if (perm) {
              await tx.rolePermission.upsert({
                where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
                update: {},
                create: { roleId: role.id, permissionId: perm.id },
              });
            }
          }
        }

        for (const item of summary.toAssign) {
          const roleId = roleMap.get(item.roleCode);
          if (!roleId) continue;
          await tx.userRole.upsert({
            where: { userId_roleId: { userId: item.userId, roleId } },
            update: {},
            create: { userId: item.userId, roleId },
          });
        }
      });
    }

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
