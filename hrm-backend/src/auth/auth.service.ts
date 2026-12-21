import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  hashPassword,
  verifyPassword,
} from '../common/security/password.util.js';
import { UserStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthenticatedUser, JwtPayload } from './auth.types.js';

// Precomputed dummy scrypt hash so unknown usernames still perform scrypt work
const DUMMY_PASSWORD_HASH =
  'scrypt$00000000000000000000000000000000$' + '00'.repeat(64);
const MIN_PASSWORD_LENGTH = 8;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(username: string, password: string) {
    const normalizedUsername = typeof username === 'string' ? username.trim() : '';
    if (!normalizedUsername || typeof password !== 'string' || !password) {
      throw new BadRequestException('Username and password are required');
    }

    const user = await this.prisma.user.findUnique({
      where: { username: normalizedUsername },
      select: {
        id: true,
        username: true,
        email: true,
        passwordHash: true,
        category: true,
        status: true,
        mustChangePassword: true,
        userRoles: {
          select: {
            role: {
              select: {
                code: true,
              },
            },
          },
        },
      },
    });

    const isPasswordValid = verifyPassword(
      password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );

    if (!user || !isPasswordValid) {
      throw new UnauthorizedException('Invalid username or password');
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Account is inactive or suspended');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const payload: JwtPayload = {
      sub: user.id,
      username: user.username,
      category: user.category,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        category: user.category,
        status: user.status,
        mustChangePassword: user.mustChangePassword,
        roles: user.userRoles.map((ur) => ur.role.code),
      },
    };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    if (
      typeof currentPassword !== 'string' ||
      !currentPassword ||
      typeof newPassword !== 'string' ||
      !newPassword
    ) {
      throw new BadRequestException(
        'Current password and new password are required',
      );
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      throw new BadRequestException(
        `New password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
      );
    }

    if (newPassword === currentPassword) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        passwordHash: true,
        status: true,
      },
    });

    if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Account is inactive or suspended');
    }

    const newPasswordHash = hashPassword(newPassword);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          passwordHash: newPasswordHash,
          mustChangePassword: false,
        },
      }),
      this.prisma.session.updateMany({
        where: {
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      }),
    ]);

    return {
      message: 'Password changed successfully',
      mustChangePassword: false,
    };
  }

  async getMe(
    user: AuthenticatedUser,
  ): Promise<AuthenticatedUser & { effectivePermissions: string[] }> {
    const dbUser = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        userPermissions: {
          select: {
            granted: true,
            permission: { select: { code: true } },
          },
        },
        userRoles: {
          select: {
            role: {
              select: {
                rolePermissions: {
                  select: { permission: { select: { code: true } } },
                },
              },
            },
          },
        },
      },
    });

    const granted = new Set<string>();
    const denied = new Set<string>();
    for (const ur of dbUser?.userRoles ?? []) {
      for (const rp of ur.role?.rolePermissions ?? []) {
        granted.add(rp.permission.code);
      }
    }
    for (const up of dbUser?.userPermissions ?? []) {
      if (up.granted) {
        granted.add(up.permission.code);
      } else {
        denied.add(up.permission.code);
      }
    }
    for (const code of denied) {
      granted.delete(code);
    }

    return {
      ...user,
      effectivePermissions: Array.from(granted).sort(),
    };
  }
}
