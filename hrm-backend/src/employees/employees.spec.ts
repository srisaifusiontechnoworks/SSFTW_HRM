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
    role: { findUnique: ReturnType<typeof vi.fn> };
    userRole: { upsert: ReturnType<typeof vi.fn> };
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
    systemSetting: { findUnique: ReturnType<typeof vi.fn> };
    auditLog: { create: ReturnType<typeof vi.fn> };
    employeeGuardian: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    educationConfig: {
      findFirst: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    employeeEducation: {
      findMany: ReturnType<typeof vi.fn>;
      createMany: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    $queryRaw: ReturnType<typeof vi.fn>;
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    let seqCounter = 1000;
    prismaMock = {
      role: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'role-ess',
          code: 'EMPLOYEE_SELF_SERVICE',
        }),
      },
      employeeGuardian: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      userRole: {
        upsert: vi.fn().mockResolvedValue({
          userId: 'user-1',
          roleId: 'role-ess',
        }),
      },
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
      systemSetting: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 'audit-1' }),
      },
      $queryRaw: vi.fn(async () => {
        seqCounter += 1;
        return [{ nextval: BigInt(seqCounter) }];
      }),
      $transaction: vi.fn(async (arg: unknown) => {
        if (Array.isArray(arg)) {
          return Promise.all(arg);
        }
        return (arg as (tx: unknown) => Promise<unknown>)({
          role: prismaMock.role,
          userRole: prismaMock.userRole,
          user: prismaMock.user,
          employee: prismaMock.employee,
          employeeGuardian: prismaMock.employeeGuardian,
          auditLog: prismaMock.auditLog,
          $queryRaw: prismaMock.$queryRaw,
        });
      }),
    };

    employeesService = new EmployeesService(
      prismaMock as unknown as PrismaService,
    );
  });

  it('creates employee with auto-generated EMP-1001 code, EMPLOYEE_SELF_SERVICE role, guardians, and AuditLog', async () => {
    const result = await employeesService.create({
      firstName: ' Arun ',
      lastName: ' Kumar ',
      departmentId: 'dept-prod',
      designationId: 'desig-op',
      hireDate: '2026-12-11',
      baseSalary: 35000,
      guardians: [
        {
          priority: 1,
          fullName: 'Suresh Kumar',
          relationship: 'Father',
          phone: '+91-9876543210',
        },
      ],
    });

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMock.userRole.upsert).toHaveBeenCalledWith({
      where: { userId_roleId: { userId: 'user-1', roleId: 'role-ess' } },
      update: {},
      create: { userId: 'user-1', roleId: 'role-ess' },
    });
    expect(result.account).toEqual({
      id: 'user-1',
      username: 'EMP-1001',
      email: null,
      category: UserCategory.EMPLOYEE,
      status: UserStatus.ACTIVE,
      mustChangePassword: true,
    });
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);
    expect(result.temporaryPassword).toBe('ssftw@123');

    const createdUserArg = prismaMock.user.create.mock.calls[0][0].data;
    expect(verifyPassword(result.temporaryPassword, createdUserArg.passwordHash)).toBe(true);
    expect((result.account as Record<string, unknown>).passwordHash).toBeUndefined();
  });

  it('rejects duplicate email (409), >2 guardians (400), and underage DOB per SystemSetting (400)', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({ id: 'existing' });
    await expect(
      employeesService.create({
        firstName: 'Arun',
        lastName: 'Kumar',
        departmentId: 'dept-prod',
        designationId: 'desig-op',
        hireDate: '2026-12-11',
        baseSalary: 35000,
        email: 'dup@ssftw.local',
      }),
    ).rejects.toThrow(ConflictException);

    await expect(
      employeesService.create({
        firstName: 'Arun',
        lastName: 'Kumar',
        departmentId: 'dept-prod',
        designationId: 'desig-op',
        hireDate: '2026-12-11',
        baseSalary: 35000,
        guardians: [
          { priority: 1, fullName: 'A', relationship: 'Father', phone: '1' },
          { priority: 2, fullName: 'B', relationship: 'Mother', phone: '2' },
          { priority: 1, fullName: 'C', relationship: 'Other', phone: '3' },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    prismaMock.systemSetting.findUnique.mockResolvedValueOnce({
      key: 'hr.min_employment_age',
      value: 18,
    });
    await expect(
      employeesService.create({
        firstName: 'Young',
        lastName: 'Worker',
        departmentId: 'dept-prod',
        designationId: 'desig-op',
        hireDate: '2026-12-11',
        dateOfBirth: '2015-01-01',
        baseSalary: 35000,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects non-existent department with 404', async () => {
    prismaMock.department.findUnique.mockResolvedValueOnce(null);
    await expect(
      employeesService.create({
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

  it('enforces Supervisor department scope on findAll and findOne, and denies unscoped Supervisors', async () => {
    const supervisor = {
      id: 'sup-1',
      username: 'sup1',
      email: null,
      category: UserCategory.SUPERVISOR,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      roles: ['SUPERVISOR'],
      departmentScopeIds: ['dept-prod'],
    };

    (prismaMock as any).employeeSupervisorAssignment = {
      findMany: vi.fn().mockResolvedValue([{ employeeId: 'emp-1' }]),
    };

    await employeesService.findAll({}, supervisor);
    expect(prismaMock.employee.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: ['emp-1'] } }),
      }),
    );

    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-hr',
      departmentId: 'dept-hr',
    });
    (prismaMock as any).employeeSupervisorAssignment = {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
    };
    await expect(
      employeesService.findOne('emp-hr', supervisor),
    ).rejects.toThrow('Access denied outside assigned supervisor scope');

    const unscopedSupervisor = { ...supervisor, departmentScopeIds: [] };
    (prismaMock as any).employeeSupervisorAssignment = {
      findMany: vi.fn().mockResolvedValue([]),
    };
    const emptyRes = await employeesService.findAll({}, unscopedSupervisor);
    expect(emptyRes.data).toEqual([]);
  });

  it('returns Phase 2.2 fields on findOne and omits baseSalary for SUPERVISOR', async () => {
    const supervisor = {
      id: 'sup-1',
      username: 'sup1',
      email: null,
      category: UserCategory.SUPERVISOR,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      roles: ['SUPERVISOR'],
      departmentScopeIds: ['dept-prod'],
    };

    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-1',
      employeeCode: 'EMP0001',
      firstName: 'Arun',
      lastName: 'Kumar',
      dateOfBirth: new Date('1995-05-10'),
      gender: 'MALE',
      maritalStatus: 'SINGLE',
      bloodGroup: 'O_POS',
      phone: '9876543210',
      address: 'Chennai',
      emergencyContactName: 'Suresh',
      emergencyContactPhone: '9876543211',
      designation: 'Operator',
      designationId: 'desig-1',
      departmentId: 'dept-prod',
      employmentType: 'FULL_TIME',
      employmentStatus: 'ACTIVE',
      hireDate: new Date('2024-01-01'),
      baseSalary: '25000.00',
      guardians: [
        {
          id: 'guard-1',
          priority: 1,
          fullName: 'Suresh Kumar',
          relationship: 'Father',
          phone: '9876543211',
          address: 'Chennai',
        },
      ],
    });

    (prismaMock as any).employeeSupervisorAssignment = {
      findFirst: vi.fn().mockResolvedValue({ id: 'assign-1' }),
    };

    const result = await employeesService.findOne('emp-1', supervisor);

    expect(result.dateOfBirth).toEqual(new Date('1995-05-10'));
    expect(result.employmentType).toBe('FULL_TIME');
    expect('guardians' in result).toBe(false);
    expect('baseSalary' in result).toBe(false);
  });

  it('enforces PPC inherited SupervisorPpcAssignment -> EmployeeSupervisorAssignment scope on findAll and findOne', async () => {
    const ppcUser = {
      id: 'u-ppc',
      username: 'ppc1',
      email: null,
      category: UserCategory.PPC,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      roles: ['PPC'],
      departmentScopeIds: [],
    };

    (prismaMock as any).supervisorPpcAssignment = {
      findMany: vi.fn().mockResolvedValue([{ supervisorUserId: 'u-sup-1' }]),
    };
    (prismaMock as any).employeeSupervisorAssignment = {
      findMany: vi.fn().mockResolvedValue([{ employeeId: 'emp-1' }]),
      findFirst: vi
        .fn()
        .mockResolvedValueOnce({ id: 'assign-1' })
        .mockResolvedValueOnce(null),
    };

    await employeesService.findAll({}, ppcUser);
    expect(prismaMock.employee.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: ['emp-1'] } }),
      }),
    );

    prismaMock.employee.findUnique.mockResolvedValue({
      id: 'emp-1',
      employeeCode: '1003',
      firstName: 'Ravi',
      lastName: 'K',
      baseSalary: '25000.00',
      guardians: [{ id: 'g1' }],
    });
    const detail = await employeesService.findOne('emp-1', ppcUser);
    expect('baseSalary' in detail).toBe(false);
    expect('guardians' in detail).toBe(false);

    await expect(employeesService.findOne('emp-other', ppcUser)).rejects.toThrow(
      'Access denied outside inherited PPC scope',
    );
  });

  it('manages guardians: list, create (max 2), duplicate/invalid priority, update, delete, and audit logging', async () => {
    const hrActor = {
      id: 'hr-1',
      username: 'hr_admin',
      email: null,
      category: UserCategory.HR,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      roles: ['HR_EMPLOYEE_ADMIN'],
    };

    prismaMock.employee.findUnique.mockResolvedValue({
      id: 'emp-1',
      userId: 'user-1',
    });

    // List guardians
    prismaMock.employeeGuardian.findMany.mockResolvedValueOnce([
      { id: 'g-1', employeeId: 'emp-1', priority: 1, fullName: 'A', relationship: 'Father', phone: '9999999999', address: null },
    ]);
    const list = await employeesService.getGuardians('emp-1', hrActor);
    expect(list).toHaveLength(1);

    // Create first guardian
    prismaMock.employeeGuardian.findMany.mockResolvedValueOnce([]);
    prismaMock.employeeGuardian.create.mockResolvedValueOnce({
      id: 'g-1',
      employeeId: 'emp-1',
      priority: 1,
      fullName: 'Suresh',
      relationship: 'Father',
      phone: '9876543210',
      address: 'Chennai',
    });
    const created1 = await employeesService.addGuardian(
      'emp-1',
      { priority: 1, fullName: 'Suresh', relationship: 'Father', phone: '9876543210', address: 'Chennai' },
      hrActor,
    );
    expect(created1.priority).toBe(1);
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'GUARDIAN_CREATE',
          resource: 'employee_guardian',
          targetId: 'g-1',
        }),
      }),
    );

    // Reject invalid priority
    await expect(
      employeesService.addGuardian(
        'emp-1',
        { priority: 3, fullName: 'X', relationship: 'Y', phone: '123' },
        hrActor,
      ),
    ).rejects.toThrow('Guardian priority must be 1 or 2');

    // Reject duplicate priority
    prismaMock.employeeGuardian.findMany.mockResolvedValueOnce([
      { id: 'g-1', priority: 1 },
    ]);
    await expect(
      employeesService.addGuardian(
        'emp-1',
        { priority: 1, fullName: 'X', relationship: 'Y', phone: '123' },
        hrActor,
      ),
    ).rejects.toThrow('Guardian 1 already exists for this employee');

    // Reject third guardian
    prismaMock.employeeGuardian.findMany.mockResolvedValueOnce([
      { id: 'g-1', priority: 1 },
      { id: 'g-2', priority: 2 },
    ]);
    await expect(
      employeesService.addGuardian(
        'emp-1',
        { priority: 2, fullName: 'Z', relationship: 'Y', phone: '123' },
        hrActor,
      ),
    ).rejects.toThrow('Employee already has the maximum of 2 guardians');

    // Update guardian & audit changedFields without sensitive values
    prismaMock.employeeGuardian.findUnique.mockResolvedValueOnce({
      id: 'g-1',
      employeeId: 'emp-1',
      priority: 1,
      fullName: 'Suresh',
      relationship: 'Father',
      phone: '9876543210',
      address: 'Chennai',
    });
    prismaMock.employeeGuardian.update.mockResolvedValueOnce({
      id: 'g-1',
      employeeId: 'emp-1',
      priority: 1,
      fullName: 'Suresh K',
      relationship: 'Father',
      phone: '9876543210',
      address: 'Chennai',
    });
    const updated = await employeesService.updateGuardian(
      'emp-1',
      'g-1',
      { fullName: 'Suresh K' },
      hrActor,
    );
    expect(updated.fullName).toBe('Suresh K');
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'GUARDIAN_UPDATE',
          metadata: expect.objectContaining({
            changedFields: ['fullName'],
          }),
        }),
      }),
    );

    // Reject updating another employee's guardian
    prismaMock.employeeGuardian.findUnique.mockResolvedValueOnce({
      id: 'g-other',
      employeeId: 'emp-2',
      priority: 1,
    });
    await expect(
      employeesService.updateGuardian('emp-1', 'g-other', { fullName: 'Test' }, hrActor),
    ).rejects.toThrow('Guardian not found for this employee');

    // Delete guardian
    prismaMock.employeeGuardian.findUnique.mockResolvedValueOnce({
      id: 'g-1',
      employeeId: 'emp-1',
      priority: 1,
    });
    prismaMock.employeeGuardian.delete.mockResolvedValueOnce({ id: 'g-1' });
    const deleted = await employeesService.deleteGuardian('emp-1', 'g-1', hrActor);
    expect(deleted).toEqual({ deleted: true, id: 'g-1' });
  });

  it('blocks Supervisors and unauthorized Employee modifications on guardian endpoints', async () => {
    const supervisor = {
      id: 'sup-1',
      username: 'sup1',
      email: null,
      category: UserCategory.SUPERVISOR,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      roles: ['SUPERVISOR'],
      departmentScopeIds: ['dept-1'],
    };
    const employeeActor = {
      id: 'user-1',
      username: 'EMP0001',
      email: null,
      category: UserCategory.EMPLOYEE,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      roles: ['EMPLOYEE_SELF_SERVICE'],
    };

    await expect(
      employeesService.getGuardians('emp-1', supervisor),
    ).rejects.toThrow('Supervisors are not authorized');

    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-2',
      userId: 'user-2',
    });
    await expect(
      employeesService.getGuardians('emp-2', employeeActor),
    ).rejects.toThrow('Employees can only view their own guardian records');

    await expect(
      employeesService.addGuardian(
        'emp-1',
        { priority: 1, fullName: 'A', relationship: 'Father', phone: '9999999999' },
        employeeActor,
      ),
    ).rejects.toThrow('Employees are not authorized to modify guardian records');
  });

<<<<<<< HEAD
  it('supports optional permanent/temporary addresses, sameAsPermanentAddress, and education toggle retention', async () => {
    (prismaMock as any).educationConfig = {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'cfg-1', departmentId: 'dept-prod', designationId: 'desig-op', isEnabled: true, fieldsConfig: [{ key: 'qualification', label: 'Qualification', required: false }] }),
      update: vi.fn(),
    };
    (prismaMock as any).employeeEducation = {
      findMany: vi.fn().mockResolvedValue([{ id: 'ed-1', qualification: 'B.Tech' }]),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    };

    // 1. Creation succeeds without optional addresses/education
    await expect(
      employeesService.create({
        firstName: 'Asha',
        lastName: 'Rao',
        departmentId: 'dept-prod',
        designationId: 'desig-op',
        hireDate: '2026-12-28',
        baseSalary: 30000,
      }),
    ).resolves.toBeTruthy();

    // 2. sameAsPermanentAddress mirrors permanent address onto temporary address
    await employeesService.create({
      firstName: 'Ravi',
      lastName: 'Kumar',
      departmentId: 'dept-prod',
      designationId: 'desig-op',
      hireDate: '2026-12-28',
      baseSalary: 30000,
      permanentAddressLine1: '12 Main Rd',
      permanentCity: 'Chennai',
      permanentPinCode: '600001',
      sameAsPermanentAddress: true,
    });
    expect(prismaMock.employee.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          permanentAddressLine1: '12 Main Rd',
          temporaryAddressLine1: '12 Main Rd',
          temporaryCity: 'Chennai',
          temporaryPinCode: '600001',
          sameAsPermanentAddress: true,
        }),
      }),
    );

    // 3. Education config by department/designation (HR allowed)
    const cfg = await employeesService.upsertEducationConfig(
      { id: 'hr-1', category: UserCategory.HR } as any,
      {
        departmentId: 'dept-prod',
        designationId: 'desig-op',
        isEnabled: true,
        fieldsConfig: [{ key: 'qualification', label: 'Qualification', required: false }],
      },
    );
    expect(cfg.id).toBe('cfg-1');

    // 4. Switching educationEnabled OFF retains existing EmployeeEducation rows
    prismaMock.employee.findUnique.mockResolvedValueOnce({ id: 'emp-1', userId: 'u-1' });
    prismaMock.$transaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) => cb(prismaMock));
    const edRes = await employeesService.upsertEmployeeEducation(
      'emp-1',
      { educationEnabled: false },
      { id: 'hr-1', category: UserCategory.HR } as any,
    );
    expect(edRes.educationEnabled).toBe(false);
    expect((prismaMock as any).employeeEducation.deleteMany).not.toHaveBeenCalled();
    expect(edRes.educationRecords).toHaveLength(1);
=======
  describe('Primary Assigned HR', () => {
    const makeActor = (category: UserCategory) => ({
      id: `actor-${category.toLowerCase()}`,
      username: category.toLowerCase(),
      email: null,
      category,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      roles: [category],
    });

    it('allows CEO and CIO to assign, clear, and audit assignedHrId', async () => {
      for (const category of [UserCategory.CEO, UserCategory.CIO]) {
        const actor = makeActor(category);
        prismaMock.employee.findUnique.mockResolvedValueOnce({
          id: 'emp-1',
          departmentId: 'dept-1',
          designationId: 'desig-1',
          assignedHrId: null,
          userId: 'user-1',
        });
        prismaMock.user.findUnique.mockResolvedValueOnce({
          id: 'hr-1',
          category: UserCategory.HR,
          status: UserStatus.ACTIVE,
        });
        prismaMock.employee.update.mockResolvedValueOnce({
          id: 'emp-1',
          assignedHrId: 'hr-1',
        });

        const res = await employeesService.update(
          'emp-1',
          { assignedHrId: 'hr-1' },
          actor,
        );
        expect(res.assignedHrId).toBe('hr-1');
        expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              userId: actor.id,
              action: 'EMPLOYEE_ASSIGNED_HR_UPDATED',
              targetId: 'emp-1',
              metadata: {
                employeeId: 'emp-1',
                previousAssignedHrId: null,
                newAssignedHrId: 'hr-1',
              },
            }),
          }),
        );
      }

      // Clearing assignment
      const ceo = makeActor(UserCategory.CEO);
      prismaMock.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-1',
        departmentId: 'dept-1',
        designationId: 'desig-1',
        assignedHrId: 'hr-1',
        userId: 'user-1',
      });
      prismaMock.employee.update.mockResolvedValueOnce({
        id: 'emp-1',
        assignedHrId: null,
      });
      const cleared = await employeesService.update(
        'emp-1',
        { assignedHrId: null },
        ceo,
      );
      expect(cleared.assignedHrId).toBeNull();
    });

    it('rejects non-executive categories (HR, MANAGER, PPC, SUPERVISOR, EMPLOYEE) from modifying assignedHrId', async () => {
      for (const category of [
        UserCategory.HR,
        UserCategory.MANAGER,
        UserCategory.PPC,
        UserCategory.SUPERVISOR,
        UserCategory.EMPLOYEE,
      ]) {
        prismaMock.employee.findUnique.mockResolvedValueOnce({
          id: 'emp-1',
          departmentId: 'dept-1',
          designationId: 'desig-1',
          assignedHrId: null,
          userId: 'user-1',
        });
        await expect(
          employeesService.update(
            'emp-1',
            { assignedHrId: 'hr-1' },
            makeActor(category),
          ),
        ).rejects.toThrow('Only CEO or CIO can assign or change primary HR');
      }
    });

    it('rejects nonexistent, non-HR, or inactive HR users', async () => {
      const ceo = makeActor(UserCategory.CEO);
      prismaMock.employee.findUnique.mockResolvedValue({
        id: 'emp-1',
        departmentId: 'dept-1',
        designationId: 'desig-1',
        assignedHrId: null,
        userId: 'user-1',
      });

      prismaMock.user.findUnique.mockResolvedValueOnce(null);
      await expect(
        employeesService.update('emp-1', { assignedHrId: 'missing' }, ceo),
      ).rejects.toThrow('Assigned HR user not found');

      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'mgr-1',
        category: UserCategory.MANAGER,
        status: UserStatus.ACTIVE,
      });
      await expect(
        employeesService.update('emp-1', { assignedHrId: 'mgr-1' }, ceo),
      ).rejects.toThrow('Assigned HR user must have HR category');

      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'hr-inactive',
        category: UserCategory.HR,
        status: UserStatus.INACTIVE,
      });
      await expect(
        employeesService.update('emp-1', { assignedHrId: 'hr-inactive' }, ceo),
      ).rejects.toThrow('Assigned HR user must be active');
    });

    it('preserves assignedHrId when unrelated fields (e.g. firstName) are updated', async () => {
      prismaMock.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-1',
        departmentId: 'dept-1',
        designationId: 'desig-1',
        assignedHrId: 'hr-1',
        userId: 'user-1',
      });
      prismaMock.employee.update.mockResolvedValueOnce({
        id: 'emp-1',
        firstName: 'Updated',
        assignedHrId: 'hr-1',
      });

      const res = await employeesService.update(
        'emp-1',
        { firstName: 'Updated' },
        makeActor(UserCategory.HR),
      );
      expect(res.assignedHrId).toBe('hr-1');
    });
  });

  describe('Soft Delete / Archive', () => {
    it('allows CEO to archive an employee with a valid reason and writes AuditLog', async () => {
      const txMock = {
        employee: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'emp-1',
            employeeCode: 'E001',
            userId: 'user-1',
            deletedAt: null,
          }),
          update: vi.fn().mockResolvedValue({
            id: 'emp-1',
            employeeCode: 'E001',
            deletedAt: new Date('2026-12-30T10:00:00Z'),
            deletedById: 'ceo-1',
          }),
        },
        user: {
          update: vi.fn().mockResolvedValue({ id: 'user-1', status: 'INACTIVE' }),
        },
        auditLog: {
          create: vi.fn().mockResolvedValue({ id: 'audit-1' }),
        },
      };
      prismaMock.employee.findUnique.mockResolvedValue({
        id: 'emp-1',
        employeeCode: 'E001',
        userId: 'user-1',
        deletedAt: null,
      });
      prismaMock.$transaction.mockImplementation((cb: any) => cb(txMock));

      const result = await employeesService.archive(
        'emp-1',
        'Resigned and offboarded',
        { id: 'ceo-1', category: UserCategory.CEO } as any,
      );

      expect(result.deletedById).toBe('ceo-1');
      expect(txMock.employee.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'emp-1' },
          data: expect.objectContaining({
            deletedById: 'ceo-1',
            deletedAt: expect.any(Date),
          }),
        }),
      );
      expect(txMock.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-1' },
          data: { status: 'INACTIVE' },
        }),
      );
      expect(txMock.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'EMPLOYEE_ARCHIVED',
            targetId: 'emp-1',
            userId: 'ceo-1',
          }),
        }),
      );
    });

    it('rejects non-CEO users from archiving an employee', async () => {
      await expect(
        employeesService.archive(
          'emp-1',
          'Valid reason',
          { id: 'hr-1', category: UserCategory.HR } as any,
        ),
      ).rejects.toThrow('Only CEO can archive employees');
    });

    it('rejects archive when reason is empty or whitespace', async () => {
      await expect(
        employeesService.archive(
          'emp-1',
          '   ',
          { id: 'ceo-1', category: UserCategory.CEO } as any,
        ),
      ).rejects.toThrow('Deletion reason is required');
    });

    it('excludes deletedAt !== null in findAll by default and allows includeArchived for CEO', async () => {
      prismaMock.$transaction.mockResolvedValue([[], 0]);

      await employeesService.findAll(
        {},
        { id: 'hr-1', category: UserCategory.HR } as any,
      );
      expect(prismaMock.employee.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ deletedAt: null }),
        }),
      );

      prismaMock.employee.findMany.mockClear();
      await employeesService.findAll(
        { includeArchived: true } as any,
        { id: 'ceo-1', category: UserCategory.CEO } as any,
      );
      const ceoWhere = prismaMock.employee.findMany.mock.calls[0][0].where;
      expect(ceoWhere.deletedAt).toBeUndefined();
    });

    it('rejects EmployeesService.update() when department/designation change invalidates existing reporting authority', async () => {
      prismaMock.employee.findUnique
        .mockResolvedValueOnce({
          id: 'emp-1',
          userId: 'user-1',
          departmentId: 'dept-1',
          designationId: 'desig-1',
          assignedHrId: 'hr-1',
        })
        .mockResolvedValueOnce({
          id: 'mgr-1',
          departmentId: 'dept-1',
          designationId: 'desig-mgr',
          deletedAt: null,
        });
      prismaMock.designation.findUnique.mockResolvedValueOnce({
        id: 'desig-2',
        departmentId: 'dept-1',
        name: 'New Role',
      });
      (prismaMock as any).employeeReportingAssignment = {
        findFirst: vi.fn().mockResolvedValue({
          id: 'assign-1',
          managerEmployeeId: 'mgr-1',
          reportsToHr: false,
        }),
      };
      (prismaMock as any).designationReportingRule = {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'rule-new',
            departmentId: 'dept-1',
            childDesignationId: 'desig-2',
            parentDesignationId: 'desig-other-mgr',
            reportsToHr: false,
            isActive: true,
          },
        ]),
      };

      await expect(
        employeesService.update(
          'emp-1',
          { designationId: 'desig-2' },
          { id: 'ceo-1', category: UserCategory.CEO } as any,
        ),
      ).rejects.toThrow(
        'Existing reporting authority is invalid for the updated department/designation',
      );
      expect(prismaMock.employee.update).not.toHaveBeenCalled();
    });

    it('falls back to employeeCode when Username is blank/whitespace', async () => {
      prismaMock.department.findUnique.mockResolvedValueOnce({ id: 'dept-1' });
      prismaMock.designation.findUnique.mockResolvedValueOnce({
        id: 'desig-1',
        departmentId: 'dept-1',
        name: 'Engineer',
      });
      prismaMock.role.findUnique.mockResolvedValueOnce({
        id: 'role-1',
        code: 'EMPLOYEE_SELF_SERVICE',
      });

      const res = await employeesService.create(
        {
          firstName: 'Asha',
          lastName: 'Rao',
          departmentId: 'dept-1',
          designationId: 'desig-1',
          hireDate: '2026-01-01',
          baseSalary: 30000,
          username: '   ',
        } as any,
        { id: 'hr-1', category: UserCategory.HR } as any,
      );
      expect(res.account.username).toBe('EMP-1001');
    });

    it('persists exact manual employeeCode (SSFTW001) and hashes ssftw@123', async () => {
      prismaMock.department.findUnique.mockResolvedValueOnce({ id: 'dept-1' });
      prismaMock.designation.findUnique.mockResolvedValueOnce({
        id: 'desig-1',
        departmentId: 'dept-1',
        name: 'Engineer',
      });
      prismaMock.role.findUnique.mockResolvedValueOnce({
        id: 'role-1',
        code: 'EMPLOYEE_SELF_SERVICE',
      });
      (prismaMock.employee as any).findFirst = vi.fn().mockResolvedValueOnce(null);

      const res = await employeesService.create(
        {
          firstName: 'Asha',
          lastName: 'Rao',
          departmentId: 'dept-1',
          designationId: 'desig-1',
          hireDate: '2026-01-01',
          baseSalary: 30000,
          employeeCode: 'SSFTW001',
        } as any,
        { id: 'hr-1', category: UserCategory.HR } as any,
      );
      expect(res.employee.employeeCode).toBe('SSFTW001');
      expect(res.account.username).toBe('SSFTW001');
      expect(res.temporaryPassword).toBe('ssftw@123');
    });
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
  });
});
