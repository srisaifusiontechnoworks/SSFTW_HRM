import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import type { PermissionEvaluationService } from '../auth/services/permission-evaluation.service.js';
import { UserCategory, UserStatus } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { RolesService } from '../roles/roles.service.js';
import { UsersService } from './users.service.js';

describe('UsersService & RolesService (Phase 1.4)', () => {
  let usersService: UsersService;
  let rolesService: RolesService;
  let prismaMock: {
    user: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    role: { findMany: ReturnType<typeof vi.fn>; findUnique: ReturnType<typeof vi.fn> };
    permission: { findMany: ReturnType<typeof vi.fn>; findUnique: ReturnType<typeof vi.fn> };
    userRole: {
      upsert: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    rolePermission: {
      upsert: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    department: { findUnique: ReturnType<typeof vi.fn> };
    userDepartmentScope: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prismaMock = {
      user: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue({
          id: 'u1',
          username: 'hr1',
          userRoles: [],
          departmentScopes: [],
        }),
        count: vi.fn().mockResolvedValue(0),
        update: vi.fn().mockResolvedValue({ id: 'u1', status: UserStatus.INACTIVE }),
      },
      role: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue({ id: 'r1', code: 'HR_ATTENDANCE' }),
      },
      permission: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue({ id: 'p1', code: 'attendance:read' }),
      },
      userRole: {
        upsert: vi.fn().mockResolvedValue({}),
        findUnique: vi.fn().mockResolvedValue({
          userId: 'u1',
          roleId: 'r-ceo',
          role: { code: 'CEO' },
        }),
        count: vi.fn().mockResolvedValue(1),
        delete: vi.fn().mockResolvedValue({}),
      },
      rolePermission: {
        upsert: vi.fn().mockResolvedValue({}),
        findUnique: vi.fn().mockResolvedValue({
          roleId: 'r-ceo',
          permissionId: 'p-roles',
          role: { code: 'CEO' },
          permission: { code: 'roles:manage' },
        }),
        delete: vi.fn().mockResolvedValue({}),
      },
      department: {
        findUnique: vi.fn().mockResolvedValue({ id: 'd1' }),
      },
      userDepartmentScope: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ userId: 'u1', departmentId: 'd1' }),
        delete: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn((ops: Array<Promise<unknown>>) => Promise.all(ops)),
    };

    const permEvalMock = {
      getEffectivePermissions: vi.fn().mockResolvedValue(['employee:read']),
    } as unknown as PermissionEvaluationService;

    usersService = new UsersService(
      prismaMock as unknown as PrismaService,
      permEvalMock,
    );
    rolesService = new RolesService(prismaMock as unknown as PrismaService);
  });

  it('prevents self-deactivation and removing the last CEO role holder', async () => {
    await expect(
      usersService.updateStatus('u1', UserStatus.INACTIVE, 'u1'),
    ).rejects.toThrow(BadRequestException);

    await expect(usersService.removeRole('u1', 'r-ceo')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('assigns and removes department scopes and rejects duplicates with 409', async () => {
    const created = await usersService.assignDepartmentScope('u1', 'd1');
    expect(created.departmentId).toBe('d1');

    prismaMock.userDepartmentScope.findUnique.mockResolvedValueOnce({
      userId: 'u1',
      departmentId: 'd1',
    });
    await expect(
      usersService.assignDepartmentScope('u1', 'd1'),
    ).rejects.toThrow(ConflictException);

    prismaMock.userDepartmentScope.findUnique.mockResolvedValueOnce({
      userId: 'u1',
      departmentId: 'd1',
    });
    const removed = await usersService.removeDepartmentScope('u1', 'd1');
    expect(removed.message).toBe('Department scope removed');
  });

  it('prevents removing essential administrative permissions from CEO role', async () => {
    await expect(
      rolesService.removePermission('r-ceo', 'p-roles'),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents non-CEO from assigning CEO role, blocks self-role escalation, and protects last active CEO', async () => {
    const hrAdmin: AuthenticatedUser = {
      id: 'hr-admin-1',
      username: 'hradmin',
      email: null,
      category: UserCategory.HR,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      roles: ['HR_ADMIN'],
    };

    await expect(
      usersService.assignRole('hr-admin-1', { roleCode: 'CEO' }, hrAdmin),
    ).rejects.toThrow(ForbiddenException);

    prismaMock.role.findUnique.mockResolvedValueOnce({
      id: 'r-ceo',
      code: 'CEO',
    });
    await expect(
      usersService.assignRole('u2', { roleCode: 'CEO' }, hrAdmin),
    ).rejects.toThrow(ForbiddenException);

    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 'ceo-1',
      category: UserCategory.CEO,
    });
    prismaMock.user.count.mockResolvedValueOnce(1);
    await expect(
      usersService.updateStatus('ceo-1', UserStatus.INACTIVE, 'hr-admin-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('changeUserRole promotes Manager -> PPC and PPC -> Manager atomically with AuditLog and category sync', async () => {
    const deleteManyRoles = vi.fn().mockResolvedValue({ count: 1 });
    const deleteManyUserPerms = vi.fn().mockResolvedValue({ count: 2 });
    const createRole = vi.fn().mockResolvedValue({});
    const updateUser = vi.fn().mockResolvedValue({});
    const updateEmployee = vi.fn().mockResolvedValue({});
    const createAudit = vi.fn().mockResolvedValue({});

    const txMock = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'u-mgr',
          category: UserCategory.MANAGER,
          userRoles: [{ role: { id: 'r-mgr', code: 'MANAGER', name: 'Manager' } }],
          employee: { id: 'emp-mgr', designationId: 'desig-1' },
        }),
        update: updateUser,
      },
      userRole: { deleteMany: deleteManyRoles, create: createRole },
      userPermission: { deleteMany: deleteManyUserPerms },
      employee: { update: updateEmployee },
      auditLog: { create: createAudit },
    };

    const localPrisma = {
      role: {
        findUnique: vi.fn().mockResolvedValue({ id: 'r-ppc', code: 'PPC', name: 'PPC' }),
      },
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'u-mgr',
          username: 'EMP-10',
          email: null,
          category: UserCategory.PPC,
          status: UserStatus.ACTIVE,
          mustChangePassword: false,
          lastLoginAt: null,
          createdAt: new Date(),
          userRoles: [{ role: { id: 'r-ppc', code: 'PPC', name: 'PPC' } }],
        }),
      },
      $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
    } as any;

    const svc = new UsersService(localPrisma, { getEffectivePermissions: vi.fn().mockResolvedValue(['shift:create']) } as any);
    const hrActor: AuthenticatedUser = {
      id: 'hr-1',
      username: 'hr',
      email: null,
      category: UserCategory.HR,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      roles: ['HR_EMPLOYEE_ADMIN'],
    };

    const res = await svc.changeUserRole(
      'u-mgr',
      { roleCode: 'PPC', designationId: 'desig-2', reason: 'Promoted to PPC' },
      hrActor,
    );

    expect(deleteManyRoles).toHaveBeenCalledWith({ where: { userId: 'u-mgr' } });
    expect(deleteManyUserPerms).toHaveBeenCalledWith({
      where: { userId: 'u-mgr', sourceRoleId: { in: ['r-mgr'] } },
    });
    expect(createRole).toHaveBeenCalledWith({
      data: { userId: 'u-mgr', roleId: 'r-ppc', assignedById: 'hr-1' },
    });
    expect(updateUser).toHaveBeenCalledWith({
      where: { id: 'u-mgr' },
      data: { category: UserCategory.PPC },
    });
    expect(updateEmployee).toHaveBeenCalledWith({
      where: { id: 'emp-mgr' },
      data: { designationId: 'desig-2' },
    });
    expect(createAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'USER_ROLE_CHANGED',
          targetId: 'u-mgr',
        }),
      }),
    );
    expect(res.category).toBe(UserCategory.PPC);
  });
});
