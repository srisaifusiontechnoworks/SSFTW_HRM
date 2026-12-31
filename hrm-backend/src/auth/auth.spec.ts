import {
  Controller,
  Get,
  type INestApplication,
  UseGuards,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  hashPassword,
  verifyPassword,
} from '../common/security/password.util.js';
import { UserCategory, UserStatus } from '../generated/prisma/client.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthModule } from './auth.module.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';

@Controller('test-business')
class TestBusinessController {
  @Get('protected')
  @UseGuards(JwtAuthGuard)
  protectedRoute() {
    return { ok: true };
  }
}

interface StoredUser {
  id: string;
  username: string;
  email: string | null;
  passwordHash: string;
  category: UserCategory;
  status: UserStatus;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  userRoles: Array<{ role: { code: string } }>;
}

describe('AuthModule (Login, Guard, First-Login Password Change)', () => {
  let app: INestApplication;
  let usersById: Map<string, StoredUser>;
  let usersByUsername: Map<string, StoredUser>;
  let prismaMock: {
    user: {
      findUnique: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    session: {
      updateMany: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-secret-at-least-32-characters-long';
    process.env.JWT_ACCESS_EXPIRES_IN = '15m';

    const activeUser: StoredUser = {
      id: 'user-ceo-1',
      username: 'ceo',
      email: 'ceo@ssftw.local',
      passwordHash: hashPassword('TempPass123!'),
      category: UserCategory.CEO,
      status: UserStatus.ACTIVE,
      mustChangePassword: true,
      lastLoginAt: null,
      userRoles: [{ role: { code: 'CEO' } }],
    };

    const inactiveUser: StoredUser = {
      id: 'user-emp-2',
      username: 'EMP002',
      email: null,
      passwordHash: hashPassword('EmpPass123!'),
      category: UserCategory.EMPLOYEE,
      status: UserStatus.INACTIVE,
      mustChangePassword: false,
      lastLoginAt: null,
      userRoles: [{ role: { code: 'EMPLOYEE_SELF_SERVICE' } }],
    };

    usersById = new Map([
      [activeUser.id, activeUser],
      [inactiveUser.id, inactiveUser],
    ]);
    usersByUsername = new Map([
      [activeUser.username, activeUser],
      [inactiveUser.username, inactiveUser],
    ]);

    prismaMock = {
      user: {
        findMany: vi.fn(({ where }: { where?: { OR?: Array<Record<string, unknown>> } }) => {
          const all = Array.from(usersById.values());
          const clauses = where?.OR ?? [];
          if (clauses.length === 0) return Promise.resolve(all);
          const matched = all.filter((u) =>
            clauses.some((c: any) => {
              if (c.username?.equals) {
                return u.username.toLowerCase() === String(c.username.equals).toLowerCase();
              }
              if (c.email?.equals) {
                return (u.email ?? '').toLowerCase() === String(c.email.equals).toLowerCase();
              }
              return false;
            }),
          );
          return Promise.resolve(matched);
        }),
        findUnique: vi.fn(({ where }: { where: { id?: string; username?: string } }) => {
          if (where.id) return Promise.resolve(usersById.get(where.id) ?? null);
          if (where.username) {
            return Promise.resolve(usersByUsername.get(where.username) ?? null);
          }
          return Promise.resolve(null);
        }),
        update: vi.fn(
          ({
            where,
            data,
          }: {
            where: { id: string };
            data: Partial<StoredUser>;
          }) => {
            const existing = usersById.get(where.id);
            if (!existing) return Promise.resolve(null);
            Object.assign(existing, data);
            return Promise.resolve(existing);
          },
        ),
      },
      session: {
        updateMany: vi.fn(() => Promise.resolve({ count: 0 })),
      },
      $transaction: vi.fn((ops: Array<Promise<unknown>>) => Promise.all(ops)),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, AuthModule],
      controllers: [TestBusinessController],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  it('verifies scrypt$<salt>$<hash> passwords securely', () => {
    const hash = hashPassword('MySecret99!');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(verifyPassword('MySecret99!', hash)).toBe(true);
    expect(verifyPassword('WrongSecret', hash)).toBe(false);
    expect(verifyPassword('MySecret99!', 'invalid-format')).toBe(false);
  });

  it('logs in with valid credentials and omits passwordHash', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'ceo', password: 'TempPass123!' })
      .expect(200);

    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toEqual({
      id: 'user-ceo-1',
      username: 'ceo',
      email: 'ceo@ssftw.local',
      category: UserCategory.CEO,
      status: UserStatus.ACTIVE,
      mustChangePassword: true,
      roles: ['CEO'],
    });
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('rejects incorrect password with 401', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'ceo', password: 'WrongPassword!' })
      .expect(401);
  });

  it('rejects inactive and suspended accounts with 403', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'EMP002', password: 'EmpPass123!' })
      .expect(403);

    const emp = usersByUsername.get('EMP002')!;
    emp.status = UserStatus.SUSPENDED;
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'EMP002', password: 'EmpPass123!' })
      .expect(403);
  });

  it('rejects protected endpoint without token with 401', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
    await request(app.getHttpServer())
      .get('/test-business/protected')
      .expect(401);
  });

  it('blocks normal protected endpoints when mustChangePassword is true, and allows them after changing password', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'ceo', password: 'TempPass123!' })
      .expect(200);

    const token = loginRes.body.accessToken as string;

    // /auth/me works even while mustChangePassword is true
    const meRes = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(meRes.body.mustChangePassword).toBe(true);
    expect(meRes.body.roles).toEqual(['CEO']);

    // Normal business API is blocked until password is changed
    await request(app.getHttpServer())
      .get('/test-business/protected')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    // Change password
    const changeRes = await request(app.getHttpServer())
      .post('/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'TempPass123!',
        newPassword: 'NewStrongPassword123!',
      })
      .expect(200);

    expect(changeRes.body.mustChangePassword).toBe(false);

    // Normal business API is now accessible
    await request(app.getHttpServer())
      .get('/test-business/protected')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    // Old password no longer works, new password works
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'ceo', password: 'TempPass123!' })
      .expect(401);

    const newLoginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'ceo', password: 'NewStrongPassword123!' })
      .expect(200);
    expect(newLoginRes.body.user.mustChangePassword).toBe(false);
  });
});
