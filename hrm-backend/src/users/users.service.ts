import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { PermissionEvaluationService } from '../auth/services/permission-evaluation.service.js';
import {
  type Prisma,
  UserCategory,
  UserStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ListUsersQueryDto {
  page?: string | number;
  limit?: string | number;
  category?: string;
  status?: string;
  search?: string;
}

const USER_SAFE_SELECT = {
  id: true,
  username: true,
  email: true,
  category: true,
  status: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  userRoles: {
    select: {
      role: {
        select: { id: true, code: true, name: true },
      },
    },
  },
  departmentScopes: {
    select: {
      department: {
        select: { id: true, code: true, name: true },
      },
    },
  },
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissionEvaluationService: PermissionEvaluationService,
  ) {}

  async findAll(query: ListUsersQueryDto) {
    const page = query?.page !== undefined ? Number(query.page) : 1;
    const limit = query?.limit !== undefined ? Number(query.limit) : 20;

    if (!Number.isInteger(page) || page < 1) {
      throw new BadRequestException('page must be a positive integer');
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new BadRequestException('limit must be between 1 and 100');
    }

    let categoryFilter: UserCategory | undefined;
    if (query?.category) {
      if (
        !Object.values(UserCategory).includes(query.category as UserCategory)
      ) {
        throw new BadRequestException('Invalid user category');
      }
      categoryFilter = query.category as UserCategory;
    }

    let statusFilter: UserStatus | undefined;
    if (query?.status) {
      if (!Object.values(UserStatus).includes(query.status as UserStatus)) {
        throw new BadRequestException('Invalid user status');
      }
      statusFilter = query.status as UserStatus;
    }

    const search =
      typeof query?.search === 'string' ? query.search.trim() : '';

    const where: Prisma.UserWhereInput = {
      ...(categoryFilter ? { category: categoryFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(search
        ? {
            OR: [
              { username: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (page - 1) * limit;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: USER_SAFE_SELECT,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: USER_SAFE_SELECT,
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const effectivePermissions =
      await this.permissionEvaluationService.getEffectivePermissions(id);

    return {
      ...user,
      effectivePermissions,
    };
  }

  async updateStatus(id: string, status: UserStatus, actorUserId: string) {
    if (!status || !Object.values(UserStatus).includes(status)) {
      throw new BadRequestException('Invalid user status');
    }
    if (id === actorUserId && status !== UserStatus.ACTIVE) {
      throw new BadRequestException('Cannot deactivate your own account');
    }

    const existing = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, category: true },
    });
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    if (
      existing.category === UserCategory.CEO &&
      status !== UserStatus.ACTIVE
    ) {
      const activeCeos = await this.prisma.user.count({
        where: { category: UserCategory.CEO, status: UserStatus.ACTIVE },
      });
      if (activeCeos <= 1) {
        throw new BadRequestException('Cannot deactivate the last active CEO');
      }
    }

    return this.prisma.user.update({
      where: { id },
      data: { status },
      select: USER_SAFE_SELECT,
    });
  }

  async assignRole(
    userId: string,
    roleIdOrCode: { roleId?: string; roleCode?: string },
    actor: AuthenticatedUser,
  ) {
    if (userId === actor.id) {
      throw new ForbiddenException(
        'Administrators cannot modify their own role assignments',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const role = await this.prisma.role.findUnique({
      where: roleIdOrCode.roleId
        ? { id: roleIdOrCode.roleId }
        : { code: roleIdOrCode.roleCode ?? '' },
    });
    if (!role) {
      throw new NotFoundException('Role not found');
    }

    if (role.code === 'CEO' && actor.category !== UserCategory.CEO) {
      throw new ForbiddenException('Only a CEO can assign the CEO role');
    }

    await this.prisma.userRole.upsert({
      where: { userId_roleId: { userId, roleId: role.id } },
      update: {},
      create: { userId, roleId: role.id, assignedById: actor.id },
    });

    return this.findOne(userId);
  }

  async removeRole(userId: string, roleId: string) {
    const userRole = await this.prisma.userRole.findUnique({
      where: { userId_roleId: { userId, roleId } },
      include: { role: true },
    });
    if (!userRole) {
      throw new NotFoundException('Role assignment not found');
    }

    if (userRole.role.code === 'CEO') {
      const ceoRoleHolders = await this.prisma.userRole.count({
        where: { roleId },
      });
      if (ceoRoleHolders <= 1) {
        throw new BadRequestException(
          'Cannot remove CEO role from the last CEO administrator',
        );
      }
    }

    await this.prisma.userRole.delete({
      where: { userId_roleId: { userId, roleId } },
    });

    return this.findOne(userId);
  }

  async getDepartmentScopes(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.prisma.userDepartmentScope.findMany({
      where: { userId },
      include: {
        department: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async assignDepartmentScope(userId: string, departmentId: string) {
    if (!departmentId?.trim()) {
      throw new BadRequestException('departmentId is required');
    }

    const [user, department] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
      this.prisma.department.findUnique({
        where: { id: departmentId.trim() },
        select: { id: true },
      }),
    ]);
    if (!user) throw new NotFoundException('User not found');
    if (!department) throw new NotFoundException('Department not found');

    const existing = await this.prisma.userDepartmentScope.findUnique({
      where: {
        userId_departmentId: { userId, departmentId: department.id },
      },
    });
    if (existing) {
      throw new ConflictException('Department scope already assigned to user');
    }

    return this.prisma.userDepartmentScope.create({
      data: { userId, departmentId: department.id },
      include: {
        department: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async removeDepartmentScope(userId: string, departmentId: string) {
    const existing = await this.prisma.userDepartmentScope.findUnique({
      where: { userId_departmentId: { userId, departmentId } },
    });
    if (!existing) {
      throw new NotFoundException('Department scope assignment not found');
    }

    await this.prisma.userDepartmentScope.delete({
      where: { userId_departmentId: { userId, departmentId } },
    });

    return { message: 'Department scope removed' };
  }
}
