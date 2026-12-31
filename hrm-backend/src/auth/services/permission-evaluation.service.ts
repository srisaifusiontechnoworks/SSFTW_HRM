import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class PermissionEvaluationService {
  constructor(private readonly prisma: PrismaService) {}

  async getEffectivePermissions(userId: string): Promise<string[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        userRoles: {
          select: {
            role: {
              select: {
                rolePermissions: {
                  select: {
                    permission: {
                      select: {
                        code: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        userPermissions: {
          select: {
            granted: true,
            permission: {
              select: {
                code: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      return [];
    }

    const deniedCodes = new Set<string>();
    const effective = new Set<string>();

    for (const userRole of user.userRoles ?? []) {
      for (const rolePerm of userRole.role?.rolePermissions ?? []) {
        effective.add(rolePerm.permission.code);
      }
    }

    for (const override of user.userPermissions ?? []) {
      if (override.granted) {
        effective.add(override.permission.code);
      } else {
        deniedCodes.add(override.permission.code);
      }
    }

    for (const denied of deniedCodes) {
      effective.delete(denied);
    }

    return Array.from(effective).sort();
  }

  /**
   * Evaluates whether `userId` holds every permission in `requiredPermissions`.
   *
   * Priority per permission:
   * 1. Explicit `UserPermission` with `granted = false` -> DENY
   * 2. Explicit `UserPermission` with `granted = true` -> GRANT
   * 3. Inherited via any assigned `UserRole` -> `RolePermission` -> GRANT
   * 4. Otherwise -> DENY
   */
  async hasAllPermissions(
    userId: string,
    requiredPermissions: string[],
  ): Promise<boolean> {
    if (requiredPermissions.length === 0) {
      return true;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        userRoles: {
          select: {
            role: {
              select: {
                rolePermissions: {
                  select: {
                    permission: {
                      select: {
                        code: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        userPermissions: {
          select: {
            granted: true,
            permission: {
              select: {
                code: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      return false;
    }

    const deniedCodes = new Set<string>();
    const grantedCodes = new Set<string>();
    const roleCodes = new Set<string>();

    for (const override of user.userPermissions) {
      if (override.granted) {
        grantedCodes.add(override.permission.code);
      } else {
        deniedCodes.add(override.permission.code);
      }
    }

    for (const userRole of user.userRoles) {
      for (const rolePerm of userRole.role.rolePermissions) {
        roleCodes.add(rolePerm.permission.code);
      }
    }

    return requiredPermissions.every((code) => {
      if (deniedCodes.has(code)) {
        return false;
      }
      if (grantedCodes.has(code)) {
        return true;
      }
      return roleCodes.has(code);
    });
  }
}
