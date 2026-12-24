import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

const PROTECTED_CEO_PERMISSIONS = new Set(['roles:manage', 'users:manage']);

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.role.findMany({
      orderBy: { code: 'asc' },
      include: {
        _count: {
          select: { rolePermissions: true, userRoles: true },
        },
      },
    });
  }

  findAllPermissions() {
    return this.prisma.permission.findMany({
      orderBy: [{ resource: 'asc' }, { action: 'asc' }],
    });
  }

  async findOne(id: string) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: {
        rolePermissions: {
          include: {
            permission: true,
          },
        },
      },
    });
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    return role;
  }

  async assignPermission(
    roleId: string,
    input: { permissionId?: string; permissionCode?: string },
  ) {
    const role = await this.prisma.role.findUnique({
      where: { id: roleId },
      select: { id: true },
    });
    if (!role) {
      throw new NotFoundException('Role not found');
    }

    const permission = await this.prisma.permission.findUnique({
      where: input.permissionId
        ? { id: input.permissionId }
        : { code: input.permissionCode ?? '' },
    });
    if (!permission) {
      throw new NotFoundException('Permission not found');
    }

    await this.prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: { roleId, permissionId: permission.id },
      },
      update: {},
      create: { roleId, permissionId: permission.id },
    });

    return this.findOne(roleId);
  }

  async removePermission(roleId: string, permissionId: string) {
    const rolePerm = await this.prisma.rolePermission.findUnique({
      where: { roleId_permissionId: { roleId, permissionId } },
      include: { role: true, permission: true },
    });
    if (!rolePerm) {
      throw new NotFoundException('Role permission assignment not found');
    }

    if (
      rolePerm.role.code === 'CEO' &&
      PROTECTED_CEO_PERMISSIONS.has(rolePerm.permission.code)
    ) {
      throw new BadRequestException(
        `Cannot remove essential administrative permission ${rolePerm.permission.code} from CEO role`,
      );
    }

    await this.prisma.rolePermission.delete({
      where: { roleId_permissionId: { roleId, permissionId } },
    });

    return this.findOne(roleId);
  }
}
