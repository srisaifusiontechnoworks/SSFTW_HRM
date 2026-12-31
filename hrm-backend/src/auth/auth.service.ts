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
import { PermissionEvaluationService } from './services/permission-evaluation.service.js';

// Precomputed dummy scrypt hash so unknown usernames still perform scrypt work
const DUMMY_PASSWORD_HASH =
  'scrypt$00000000000000000000000000000000$' + '00'.repeat(64);
const MIN_PASSWORD_LENGTH = 8;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly permissionEvaluationService: PermissionEvaluationService,
  ) {}

  async login(username: string, password: string) {
    const normalizedUsername = typeof username === 'string' ? username.trim() : '';
    if (!normalizedUsername || typeof password !== 'string' || !password) {
      throw new BadRequestException('Username and password are required');
    }

    const matches = await this.prisma.user.findMany({
      where: {
        OR: [
          { username: { equals: normalizedUsername, mode: 'insensitive' } },
          { email: { equals: normalizedUsername, mode: 'insensitive' } },
          {
            employee: {
              employeeCode: { equals: normalizedUsername, mode: 'insensitive' },
            },
          },
        ],
      },
      take: 2,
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

    const user = matches.length === 1 ? matches[0] : null;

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
    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id, type: 'refresh' },
      {
        secret: process.env.JWT_REFRESH_SECRET || process.env.JWT_ACCESS_SECRET,
        expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || '7d') as never,
      },
    );

    return {
      accessToken,
      refreshToken,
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

  async refresh(refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }
    let decoded: { sub?: string; type?: string };
    try {
      decoded = await this.jwtService.verifyAsync(refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET || process.env.JWT_ACCESS_SECRET,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (decoded?.type !== 'refresh' || !decoded?.sub) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: decoded.sub },
      include: {
        userRoles: { include: { role: true } },
      },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('User account is inactive or not found');
    }

    const payload: JwtPayload = {
      sub: user.id,
      username: user.username,
      category: user.category,
    };
    const accessToken = await this.jwtService.signAsync(payload);
    const nextRefreshToken = await this.jwtService.signAsync(
      { sub: user.id, type: 'refresh' },
      {
        secret: process.env.JWT_REFRESH_SECRET || process.env.JWT_ACCESS_SECRET,
        expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || '7d') as never,
      },
    );

    return {
      accessToken,
      refreshToken: nextRefreshToken,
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

  async getMe(user: AuthenticatedUser) {
    const effectivePermissions =
      await this.permissionEvaluationService.getEffectivePermissions(user.id);

    return {
      id: user.id,
      username: user.username,
      email: user.email,
      category: user.category,
      status: user.status,
      mustChangePassword: user.mustChangePassword,
      roles: user.roles,
      departmentScopeIds: user.departmentScopeIds ?? [],
      effectivePermissions,
    };
  }
}
