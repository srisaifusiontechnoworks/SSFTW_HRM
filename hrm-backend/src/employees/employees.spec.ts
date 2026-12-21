import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyPassword } from '../common/security/password.util.js';
import { UserCategory, UserStatus } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { EmployeesService } from './employees.service.js';

describe('EmployeesService (Phase 6.1 Provisioning)', () => {
  let employeesService: EmployeesService;
  let prismaMock: {
    employee: {
      findUnique: ReturnType<typeof vi.fn>;
      findUniqueOrThrow: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    user: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    department: { findUnique: ReturnType<typeof vi.fn> };
    designation: { findUnique: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prismaMock = {
      employee: {
        findUnique: vi.fn().mockResolvedValue(null),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: 'emp-1',
          employeeCode: 'EMP001',
          user: {
            id: 'user-1',
            username: 'EMP001',
            status: UserStatus.ACTIVE,
          },
        }),
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 'emp-1', ...data }),
        ),
        update: vi.fn(({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
          Promise.resolve({
            id: where.id,
            employeeCode: 'EMP001',
            firstName: data.firstName ?? 'Arun',
            lastName: data.lastName ?? 'Kumar',
            departmentId: data.departmentId ?? 'dept-prod',
            designationId: data.designationId ?? 'desig-op',
            designation: data.designation ?? 'Operator',
            user: {
              id: 'user-1',
              username: 'EMP001',
              email: null,
              category: UserCategory.EMPLOYEE,
              status: UserStatus.ACTIVE,
              mustChangePassword: true,
            },
          }),
        ),
      },
      user: {
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({
            id: 'user-1',
            username: data.username,
            email: data.email,
            category: data.category,
            status: data.status,
            mustChangePassword: data.mustChangePassword,
          }),
        ),
        update: vi.fn().mockResolvedValue({ id: 'user-1' }),
      },
      department: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'dept-prod',
          code: 'PRODUCTION',
          name: 'Production',
        }),
      },
      designation: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'desig-op',
          departmentId: 'dept-prod',
          name: 'Operator',
        }),
      },
      $transaction: vi.fn(async (arg: unknown) => {
        if (Array.isArray(arg)) {
          return Promise.all(arg);
        }
        return (arg as (tx: unknown) => Promise<unknown>)({
          user: prismaMock.user,
          employee: prismaMock.employee,
        });
      }),
    };

    employeesService = new EmployeesService(
      prismaMock as unknown as PrismaService,
    );
  });

  it('creates employee and EMPLOYEE user account in a single transaction', async () => {
    const result = await employeesService.create({
      employeeCode: '  EMP001 ',
      firstName: ' Arun ',
      lastName: ' Kumar ',
      departmentId: 'dept-prod',
      designationId: 'desig-op',
      hireDate: '2026-12-11',
      baseSalary: 35000,
    });

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(result.account).toEqual({
      id: 'user-1',
      username: 'EMP001',
      email: null,
      category: UserCategory.EMPLOYEE,
      status: UserStatus.ACTIVE,
      mustChangePassword: true,
    });
    expect(result.temporaryPassword).toEqual(expect.any(String));
    expect(result.temporaryPassword.length).toBeGreaterThanOrEqual(10);

    const createdUserArg = prismaMock.user.create.mock.calls[0][0].data;
    expect(verifyPassword(result.temporaryPassword, createdUserArg.passwordHash)).toBe(true);
    expect((result.account as Record<string, unknown>).passwordHash).toBeUndefined();
  });

  it('rejects duplicate employeeCode with 409', async () => {
    prismaMock.employee.findUnique.mockResolvedValueOnce({ id: 'existing' });
    await expect(
      employeesService.create({
        employeeCode: 'EMP001',
        firstName: 'Arun',
        lastName: 'Kumar',
        departmentId: 'dept-prod',
        designationId: 'desig-op',
        hireDate: '2026-12-11',
        baseSalary: 35000,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects non-existent department with 404', async () => {
    prismaMock.department.findUnique.mockResolvedValueOnce(null);
    await expect(
      employeesService.create({
        employeeCode: 'EMP001',
        firstName: 'Arun',
        lastName: 'Kumar',
        departmentId: 'dept-missing',
        designationId: 'desig-op',
        hireDate: '2026-12-11',
        baseSalary: 35000,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects designation belonging to a different department with 400', async () => {
    prismaMock.designation.findUnique.mockResolvedValueOnce({
      id: 'desig-hr',
      departmentId: 'dept-hr',
      name: 'HR Executive',
    });
    await expect(
      employeesService.create({
        employeeCode: 'EMP001',
        firstName: 'Arun',
        lastName: 'Kumar',
        departmentId: 'dept-prod',
        designationId: 'desig-hr',
        hireDate: '2026-12-11',
        baseSalary: 35000,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('propagates transaction failure without partial commit', async () => {
    prismaMock.employee.create.mockRejectedValueOnce(new Error('DB failure'));
    await expect(
      employeesService.create({
        employeeCode: 'EMP001',
        firstName: 'Arun',
        lastName: 'Kumar',
        departmentId: 'dept-prod',
        designationId: 'desig-op',
        hireDate: '2026-12-11',
        baseSalary: 35000,
      }),
    ).rejects.toThrow('DB failure');
  });

  it('lists employees with pagination, search, and combined filters without exposing passwordHash', async () => {
    const sampleEmp = {
      id: 'emp-1',
      employeeCode: 'EMP001',
      firstName: 'Arun',
      lastName: 'Kumar',
      department: { id: 'dept-prod', code: 'PRODUCTION', name: 'Production' },
      designationRef: { id: 'desig-op', name: 'Operator' },
      user: {
        id: 'user-1',
        username: 'EMP001',
        email: null,
        category: UserCategory.EMPLOYEE,
        status: UserStatus.ACTIVE,
        mustChangePassword: true,
      },
    };
    prismaMock.employee.findMany.mockResolvedValueOnce([sampleEmp]);
    prismaMock.employee.count.mockResolvedValueOnce(25);

    const res = await employeesService.findAll({
      page: '2',
      limit: '10',
      search: 'EMP001',
      departmentId: 'dept-prod',
      designationId: 'desig-op',
      employmentStatus: 'ACTIVE',
    });

    expect(res.meta).toEqual({
      total: 25,
      page: 2,
      limit: 10,
      totalPages: 3,
    });
    expect(res.data).toHaveLength(1);
    expect((res.data[0].user as Record<string, unknown>).passwordHash).toBeUndefined();

    const findManyArg = prismaMock.employee.findMany.mock.calls[0][0];
    expect(findManyArg.skip).toBe(10);
    expect(findManyArg.take).toBe(10);
    expect(findManyArg.where.departmentId).toBe('dept-prod');
    expect(findManyArg.where.designationId).toBe('desig-op');
    expect(findManyArg.where.employmentStatus).toBe('ACTIVE');
    expect(findManyArg.where.OR).toHaveLength(3);
  });

  it('rejects invalid pagination or employmentStatus query parameters with 400', async () => {
    await expect(employeesService.findAll({ page: '0' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(employeesService.findAll({ limit: '101' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      employeesService.findAll({ employmentStatus: 'INVALID_STATUS' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns employee details by ID and throws 404 when not found', async () => {
    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-1',
      employeeCode: 'EMP001',
      user: { id: 'user-1', username: 'EMP001' },
    });
    const found = await employeesService.findOne('emp-1');
    expect(found.employeeCode).toBe('EMP001');

    prismaMock.employee.findUnique.mockResolvedValueOnce(null);
    await expect(employeesService.findOne('emp-missing')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('updates basic employee details and email without exposing sensitive fields', async () => {
    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-1',
      departmentId: 'dept-prod',
      designationId: 'desig-op',
      userId: 'user-1',
    });

    const updated = await employeesService.update('emp-1', {
      firstName: '  Vikram ',
      phone: ' +91-9999999999 ',
      email: 'vikram@ssftw.local',
    });

    expect(updated.firstName).toBe('Vikram');
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { email: 'vikram@ssftw.local' },
    });
    expect((updated.user as Record<string, unknown>).passwordHash).toBeUndefined();
    expect(updated.employeeCode).toBe('EMP001');
  });

  it('updates department and compatible designation, and rejects incompatible department/designation', async () => {
    prismaMock.employee.findUnique.mockResolvedValue({
      id: 'emp-1',
      departmentId: 'dept-prod',
      designationId: 'desig-op',
      userId: 'user-1',
    });
    prismaMock.department.findUnique.mockResolvedValue({
      id: 'dept-qual',
      code: 'QUALITY',
      name: 'Quality',
    });
    prismaMock.designation.findUnique.mockResolvedValueOnce({
      id: 'desig-insp',
      departmentId: 'dept-qual',
      name: 'Inspector',
    });

    const updated = await employeesService.update('emp-1', {
      departmentId: 'dept-qual',
      designationId: 'desig-insp',
    });
    expect(updated.departmentId).toBe('dept-qual');
    expect(updated.designationId).toBe('desig-insp');

    // Department change without designationId when existing designation belongs to old dept -> 400
    prismaMock.designation.findUnique.mockResolvedValueOnce({
      id: 'desig-op',
      departmentId: 'dept-prod',
      name: 'Operator',
    });
    await expect(
      employeesService.update('emp-1', { departmentId: 'dept-qual' }),
    ).rejects.toThrow(BadRequestException);

    // Designation from another department -> 400
    prismaMock.designation.findUnique.mockResolvedValueOnce({
      id: 'desig-op',
      departmentId: 'dept-prod',
      name: 'Operator',
    });
    await expect(
      employeesService.update('emp-1', {
        departmentId: 'dept-qual',
        designationId: 'desig-op',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects duplicate email (409), non-existent employee (404), invalid date/salary (400), and empty update (400)', async () => {
    await expect(employeesService.update('emp-1', {})).rejects.toThrow(
      BadRequestException,
    );

    prismaMock.employee.findUnique.mockResolvedValueOnce(null);
    await expect(
      employeesService.update('emp-missing', { firstName: 'A' }),
    ).rejects.toThrow(NotFoundException);

    prismaMock.employee.findUnique.mockResolvedValue({
      id: 'emp-1',
      departmentId: 'dept-prod',
      designationId: 'desig-op',
      userId: 'user-1',
    });

    prismaMock.user.findFirst.mockResolvedValueOnce({ id: 'other-user' });
    await expect(
      employeesService.update('emp-1', { email: 'taken@ssftw.local' }),
    ).rejects.toThrow(ConflictException);

    await expect(
      employeesService.update('emp-1', { hireDate: 'invalid-date' }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      employeesService.update('emp-1', { baseSalary: -500 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('transitions employee account status between ACTIVE, INACTIVE, and SUSPENDED', async () => {
    const transitions: Array<[UserStatus, UserStatus]> = [
      [UserStatus.ACTIVE, UserStatus.INACTIVE],
      [UserStatus.ACTIVE, UserStatus.SUSPENDED],
      [UserStatus.INACTIVE, UserStatus.ACTIVE],
      [UserStatus.SUSPENDED, UserStatus.ACTIVE],
    ];

    for (const [fromStatus, toStatus] of transitions) {
      prismaMock.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-1',
        userId: 'user-1',
        user: { status: fromStatus },
      });
      prismaMock.employee.findUniqueOrThrow.mockResolvedValueOnce({
        id: 'emp-1',
        employeeCode: 'EMP001',
        user: {
          id: 'user-1',
          username: 'EMP001',
          status: toStatus,
        },
      });

      const res = await employeesService.updateStatus('emp-1', {
        status: toStatus,
      });
      expect(res.user.status).toBe(toStatus);
      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { status: toStatus },
      });
    }
  });

  it('skips DB update when status is already set, and rejects invalid status (400) or missing employee (404)', async () => {
    prismaMock.employee.findUnique
      .mockResolvedValueOnce({
        id: 'emp-1',
        userId: 'user-1',
        user: { status: UserStatus.ACTIVE },
      })
      .mockResolvedValueOnce({
        id: 'emp-1',
        employeeCode: 'EMP001',
        user: { id: 'user-1', username: 'EMP001', status: UserStatus.ACTIVE },
      });

    const unchanged = await employeesService.updateStatus('emp-1', {
      status: UserStatus.ACTIVE,
    });
    expect(unchanged.user.status).toBe(UserStatus.ACTIVE);
    expect(prismaMock.user.update).not.toHaveBeenCalled();

    await expect(
      employeesService.updateStatus('emp-1', {
        status: 'DELETED' as UserStatus,
      }),
    ).rejects.toThrow(BadRequestException);

    prismaMock.employee.findUnique.mockResolvedValueOnce(null);
    await expect(
      employeesService.updateStatus('emp-missing', {
        status: UserStatus.INACTIVE,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('retrieves own employee profile via findMe and throws 404 when no Employee record is linked', async () => {
    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-1',
      employeeCode: 'EMP001',
      firstName: 'Arun',
      lastName: 'Kumar',
      user: {
        id: 'user-1',
        username: 'EMP001',
        email: null,
        category: UserCategory.EMPLOYEE,
        status: UserStatus.ACTIVE,
        mustChangePassword: false,
      },
    });

    const profile = await employeesService.findMe('user-1');
    expect(prismaMock.employee.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1' } }),
    );
    expect(profile.employeeCode).toBe('EMP001');
    expect((profile.user as Record<string, unknown>).passwordHash).toBeUndefined();

    prismaMock.employee.findUnique.mockResolvedValueOnce(null);
    await expect(employeesService.findMe('ceo-no-emp')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('updates own firstName, lastName, phone, and email via updateMe, and rejects restricted/empty/duplicate-email requests', async () => {
    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-1',
      userId: 'user-1',
    });

    const updated = await employeesService.updateMe('user-1', {
      firstName: '  Arunachalam ',
      phone: ' +91-9000000000 ',
      email: 'arun.new@ssftw.local',
    });

    expect(updated.firstName).toBe('Arunachalam');
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { email: 'arun.new@ssftw.local' },
    });
    expect((updated.user as Record<string, unknown>).passwordHash).toBeUndefined();

    // Empty update -> 400
    await expect(employeesService.updateMe('user-1', {})).rejects.toThrow(
      BadRequestException,
    );

    // Restricted fields -> 400
    await expect(
      employeesService.updateMe('user-1', {
        firstName: 'Arun',
        baseSalary: 999999,
      }),
    ).rejects.toThrow(BadRequestException);

    // Duplicate email -> 409
    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-1',
      userId: 'user-1',
    });
    prismaMock.user.findFirst.mockResolvedValueOnce({ id: 'other-user' });
    await expect(
      employeesService.updateMe('user-1', { email: 'taken@ssftw.local' }),
    ).rejects.toThrow(ConflictException);
  });

  it('scopes MANAGER findAll and findOne to UserDepartmentScope and denies empty or cross-department access', async () => {
    (prismaMock as Record<string, unknown>).userDepartmentScope = {
      findMany: vi.fn().mockResolvedValue([{ departmentId: 'dept-prod' }]),
    };
    const mgrUser = { id: 'u-mgr-prod', category: 'MANAGER' } as never;

    await employeesService.findAll({}, mgrUser);
    expect(prismaMock.employee.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          departmentId: { in: ['dept-prod'] },
        }),
      }),
    );

    // Cross-department filter in findAll -> ForbiddenException
    await expect(
      employeesService.findAll({ departmentId: 'dept-qual' }, mgrUser),
    ).rejects.toThrow('Access denied outside your assigned department scope');

    // Cross-department detail in findOne -> ForbiddenException
    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-qual-1',
      departmentId: 'dept-qual',
    });
    await expect(
      employeesService.findOne('emp-qual-1', mgrUser),
    ).rejects.toThrow('Access denied outside your assigned department scope');

    // Empty department scope -> ForbiddenException
    (
      (prismaMock as Record<string, unknown>).userDepartmentScope as {
        findMany: ReturnType<typeof vi.fn>;
      }
    ).findMany.mockResolvedValueOnce([]);
    await expect(employeesService.findAll({}, mgrUser)).rejects.toThrow(
      'Manager has no assigned department scope',
    );
  });
});
