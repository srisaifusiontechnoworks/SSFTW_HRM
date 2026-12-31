import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '../common/security/password.util.js';
import { EmployeesModule } from '../employees/employees.module.js';
import { UserCategory, UserStatus } from '../generated/prisma/client.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthModule } from './auth.module.js';
import { PermissionEvaluationService } from './services/permission-evaluation.service.js';

interface MockUserRecord {
  id: string;
  username: string;
  email: string | null;
  passwordHash: string;
  category: UserCategory;
  status: UserStatus;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  userRoles: Array<{
    role: {
      code: string;
      rolePermissions: Array<{ permission: { code: string } }>;
    };
  }>;
  userPermissions: Array<{
    granted: boolean;
    permission: { code: string };
  }>;
}

describe('RBAC PermissionEvaluationService & PermissionsGuard', () => {
  let app: INestApplication;
  let permissionEvaluationService: PermissionEvaluationService;
  let usersById: Map<string, MockUserRecord>;
  let usersByUsername: Map<string, MockUserRecord>;

  beforeEach(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-secret-at-least-32-characters-long';
    process.env.JWT_ACCESS_EXPIRES_IN = '15m';

    const roleReader: MockUserRecord = {
      id: 'user-role-reader',
      username: 'reader',
      email: null,
      passwordHash: hashPassword('Pass1234!'),
      category: UserCategory.HR,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      lastLoginAt: null,
      userRoles: [
        {
          role: {
            code: 'HR_ATTENDANCE',
            rolePermissions: [
              { permission: { code: 'employee:read' } },
              { permission: { code: 'attendance:read' } },
            ],
          },
        },
      ],
      userPermissions: [],
    };

    const explicitGrantUser: MockUserRecord = {
      id: 'user-explicit-grant',
      username: 'grantor',
      email: null,
      passwordHash: hashPassword('Pass1234!'),
      category: UserCategory.HR,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      lastLoginAt: null,
      userRoles: [],
      userPermissions: [
        { granted: true, permission: { code: 'employee:manage' } },
      ],
    };

    const explicitDenyUser: MockUserRecord = {
      id: 'user-explicit-deny',
      username: 'denied',
      email: null,
      passwordHash: hashPassword('Pass1234!'),
      category: UserCategory.CEO,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      lastLoginAt: null,
      userRoles: [
        {
          role: {
            code: 'CEO',
            rolePermissions: [{ permission: { code: 'employee:read' } }],
          },
        },
      ],
      userPermissions: [
        { granted: false, permission: { code: 'employee:read' } },
      ],
    };

    const multiRoleUser: MockUserRecord = {
      id: 'user-multi-role',
      username: 'multirole',
      email: null,
      passwordHash: hashPassword('Pass1234!'),
      category: UserCategory.HR,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      lastLoginAt: null,
      userRoles: [
        {
          role: {
            code: 'HR_ATTENDANCE',
            rolePermissions: [{ permission: { code: 'attendance:manage' } }],
          },
        },
        {
          role: {
            code: 'HR_PAYROLL',
            rolePermissions: [{ permission: { code: 'payroll:process' } }],
          },
        },
      ],
      userPermissions: [],
    };

    usersById = new Map([
      [roleReader.id, roleReader],
      [explicitGrantUser.id, explicitGrantUser],
      [explicitDenyUser.id, explicitDenyUser],
      [multiRoleUser.id, multiRoleUser],
    ]);
    usersByUsername = new Map([
      [roleReader.username, roleReader],
      [explicitGrantUser.username, explicitGrantUser],
      [explicitDenyUser.username, explicitDenyUser],
      [multiRoleUser.username, multiRoleUser],
    ]);

    const prismaMock = {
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
        update: vi.fn(({ where, data }: { where: { id: string }; data: Partial<MockUserRecord> }) => {
          const existing = usersById.get(where.id);
          if (!existing) return Promise.resolve(null);
          Object.assign(existing, data);
          return Promise.resolve(existing);
        }),
      },
      employee: {
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
      },
      $transaction: vi.fn((ops: Array<Promise<unknown>>) => Promise.all(ops)),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, AuthModule, EmployeesModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
    permissionEvaluationService = moduleRef.get(PermissionEvaluationService);
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  it('grants permission inherited from an assigned role', async () => {
    await expect(
      permissionEvaluationService.hasAllPermissions('user-role-reader', [
        'employee:read',
      ]),
    ).resolves.toBe(true);
  });

  it('grants permission via explicit UserPermission grant=true', async () => {
    await expect(
      permissionEvaluationService.hasAllPermissions('user-explicit-grant', [
        'employee:manage',
      ]),
    ).resolves.toBe(true);
  });

  it('denies permission when explicit UserPermission grant=false overrides role grant', async () => {
    await expect(
      permissionEvaluationService.hasAllPermissions('user-explicit-deny', [
        'employee:read',
      ]),
    ).resolves.toBe(false);
  });

  it('combines permissions across multiple assigned roles', async () => {
    await expect(
      permissionEvaluationService.hasAllPermissions('user-multi-role', [
        'attendance:manage',
        'payroll:process',
      ]),
    ).resolves.toBe(true);
  });

  it('denies when required permission is missing', async () => {
    await expect(
      permissionEvaluationService.hasAllPermissions('user-role-reader', [
        'payroll:process',
      ]),
    ).resolves.toBe(false);
  });

  it('enforces 401 for unauthenticated and 403/200/201 for authorized requests via PermissionsGuard', async () => {
    // Unauthenticated -> 401
    await request(app.getHttpServer()).get('/employees').expect(401);

    // Login as reader (has employee:read, lacks employee:manage)
    const readerLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'reader', password: 'Pass1234!' })
      .expect(200);
    const readerToken = readerLogin.body.accessToken as string;

    await request(app.getHttpServer())
      .get('/employees')
      .set('Authorization', `Bearer ${readerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/employees')
      .set('Authorization', `Bearer ${readerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch('/employees/emp-1')
      .expect(401);

    await request(app.getHttpServer())
      .patch('/employees/emp-1')
      .set('Authorization', `Bearer ${readerToken}`)
      .send({ firstName: 'Test' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/employees/emp-1/status')
      .send({ status: 'INACTIVE' })
      .expect(401);

    await request(app.getHttpServer())
      .patch('/employees/emp-1/status')
      .set('Authorization', `Bearer ${readerToken}`)
      .send({ status: 'INACTIVE' })
      .expect(403);

    await request(app.getHttpServer()).get('/employees/me').expect(401);
    await request(app.getHttpServer())
      .patch('/employees/me')
      .send({ firstName: 'Test' })
      .expect(401);

    // Login as denied (CEO role has employee:read, but explicit deny blocks it)
    const deniedLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'denied', password: 'Pass1234!' })
      .expect(200);
    const deniedToken = deniedLogin.body.accessToken as string;

    await request(app.getHttpServer())
      .get('/employees')
      .set('Authorization', `Bearer ${deniedToken}`)
      .expect(403);

    // Login as grantor (explicit employee:manage)
    const grantorLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'grantor', password: 'Pass1234!' })
      .expect(200);
    const grantorToken = grantorLogin.body.accessToken as string;

    await request(app.getHttpServer())
      .post('/employees')
      .set('Authorization', `Bearer ${grantorToken}`)
      .expect(400);
  });
});
