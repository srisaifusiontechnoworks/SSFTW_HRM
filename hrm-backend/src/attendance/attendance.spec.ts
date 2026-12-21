import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AttendanceStatus,
  PunchSource,
  PunchType,
  UserStatus,
} from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AttendanceIngestionService } from './attendance-ingestion.service.js';
import { AttendanceService } from './attendance.service.js';

describe('AttendanceModule (Ingestion, Service, Audit, CSV)', () => {
  let ingestionService: AttendanceIngestionService;
  let attendanceService: AttendanceService;
  let prismaMock: {
    employee: { findUnique: ReturnType<typeof vi.fn> };
    attendance: {
      findUnique: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    attendancePunch: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
    auditLog: { create: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prismaMock = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'emp-1',
          employeeCode: 'DEV001',
          user: { status: UserStatus.ACTIVE },
        }),
      },
      attendance: {
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 'att-1', ...data }),
        ),
        update: vi.fn(({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
          Promise.resolve({ id: where.id, ...data }),
        ),
      },
      attendancePunch: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 'punch-1', ...data }),
        ),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 'audit-1' }),
      },
      $transaction: vi.fn(async (arg: unknown) => {
        if (Array.isArray(arg)) return Promise.all(arg);
        return (arg as (tx: unknown) => Promise<unknown>)({
          attendance: prismaMock.attendance,
          attendancePunch: prismaMock.attendancePunch,
          auditLog: prismaMock.auditLog,
        });
      }),
    };

    ingestionService = new AttendanceIngestionService(
      prismaMock as unknown as PrismaService,
    );
    attendanceService = new AttendanceService(
      prismaMock as unknown as PrismaService,
      ingestionService,
    );
  });

  it('records check-in and check-out punches', async () => {
    const checkInTime = '2026-12-12T09:00:00.000Z';
    const inRes = await attendanceService.checkIn({
      employeeId: 'emp-1',
      punchTime: checkInTime,
    });
    expect(inRes.punch.punchType).toBe(PunchType.CHECK_IN);
    expect(inRes.punch.source).toBe(PunchSource.MANUAL);

    prismaMock.attendance.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      employeeId: 'emp-1',
      checkIn: new Date(checkInTime),
      checkOut: null,
    });

    const outRes = await attendanceService.checkOut({
      employeeId: 'emp-1',
      punchTime: '2026-12-12T18:00:00.000Z',
    });
    expect(outRes.punch.punchType).toBe(PunchType.CHECK_OUT);
  });

  it('rejects duplicate check-in (409) and check-out without check-in (400)', async () => {
    prismaMock.attendance.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      employeeId: 'emp-1',
      checkIn: new Date('2026-12-12T09:00:00.000Z'),
    });
    await expect(
      attendanceService.checkIn({
        employeeId: 'emp-1',
        punchTime: '2026-12-12T09:30:00.000Z',
      }),
    ).rejects.toThrow(ConflictException);

    prismaMock.attendance.findUnique.mockResolvedValueOnce(null);
    await expect(
      attendanceService.checkOut({
        employeeId: 'emp-1',
        punchTime: '2026-12-12T18:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects missing employee (404) and INACTIVE/SUSPENDED employee (403)', async () => {
    prismaMock.employee.findUnique.mockResolvedValueOnce(null);
    await expect(
      attendanceService.checkIn({ employeeId: 'missing' }),
    ).rejects.toThrow(NotFoundException);

    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-2',
      employeeCode: 'DEV004',
      user: { status: UserStatus.INACTIVE },
    });
    await expect(
      attendanceService.checkIn({ employeeId: 'emp-2' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('creates manual attendance and records AuditLog on correction', async () => {
    const created = await attendanceService.createManual(
      {
        employeeId: 'emp-1',
        date: '2026-12-12',
        status: AttendanceStatus.PRESENT,
      },
      'hr-user-1',
    );
    expect(created.id).toBe('att-1');
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'hr-user-1',
          action: 'ATTENDANCE_MANUAL_CREATE',
        }),
      }),
    );

    prismaMock.attendance.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      checkIn: null,
      checkOut: null,
      status: AttendanceStatus.ABSENT,
      notes: null,
    });
    await attendanceService.correctAttendance(
      'att-1',
      { status: AttendanceStatus.ON_LEAVE, notes: 'Approved leave' },
      'hr-user-1',
    );
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'hr-user-1',
          action: 'ATTENDANCE_CORRECTION',
          targetId: 'att-1',
        }),
      }),
    );
  });

  it('scopes findMyAttendance to the authenticated userId and aggregates department summary', async () => {
    await attendanceService.findMyAttendance('user-1', {});
    expect(prismaMock.employee.findUnique).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      select: { id: true },
    });

    prismaMock.attendance.findMany.mockResolvedValueOnce([
      {
        status: AttendanceStatus.PRESENT,
        employee: { department: { id: 'd1', name: 'Production' } },
      },
      {
        status: AttendanceStatus.ABSENT,
        employee: { department: { id: 'd1', name: 'Production' } },
      },
    ]);
    const summary = await attendanceService.getDailySummary('2026-12-12');
    expect(summary.totalRecords).toBe(2);
    expect(summary.totals.PRESENT).toBe(1);
    expect(summary.departments[0]).toMatchObject({
      departmentName: 'Production',
      total: 2,
      PRESENT: 1,
      ABSENT: 1,
    });
  });

  it('validates CSV rows and skips duplicate punches on re-import', async () => {
    prismaMock.attendancePunch.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'existing-punch' });

    const csv = [
      'employeeCode,punchTime,punchType',
      'DEV001,2026-12-12T09:00:00Z,CHECK_IN',
      'DEV001,2026-12-12T09:00:00Z,CHECK_IN',
      'DEV001,invalid-date,CHECK_IN',
    ].join('\n');

    const result = await attendanceService.importCsv(csv);
    expect(result).toMatchObject({
      totalRows: 3,
      imported: 1,
      skipped: 1,
      failed: 1,
    });
  });

  it('scopes MANAGER findAll, findOne, findByEmployee, and getDailySummary to UserDepartmentScope', async () => {
    (prismaMock as Record<string, unknown>).userDepartmentScope = {
      findMany: vi.fn().mockResolvedValue([{ departmentId: 'dept-prod' }]),
    };
    const mgrUser = { id: 'u-mgr-prod', category: 'MANAGER' } as never;

    await attendanceService.findAll({}, mgrUser);
    expect(prismaMock.attendance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          employee: { departmentId: { in: ['dept-prod'] } },
        }),
      }),
    );

    // Cross-department attendance detail -> ForbiddenException
    prismaMock.attendance.findUnique.mockResolvedValueOnce({
      id: 'att-qual',
      employee: { department: { id: 'dept-qual', name: 'Quality' } },
      punches: [],
    });
    await expect(
      attendanceService.findOne('att-qual', mgrUser),
    ).rejects.toThrow('Access denied outside your assigned department scope');

    // Cross-department findByEmployee -> ForbiddenException
    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-qual',
      departmentId: 'dept-qual',
    });
    await expect(
      attendanceService.findByEmployee('emp-qual', {}, mgrUser),
    ).rejects.toThrow('Access denied outside your assigned department scope');

    // Daily summary filters query by manager department scope
    prismaMock.attendance.findMany.mockResolvedValueOnce([
      {
        status: AttendanceStatus.PRESENT,
        employee: { department: { id: 'dept-prod', name: 'Production' } },
      },
    ]);
    await attendanceService.getDailySummary('2026-12-12', mgrUser);
    expect(prismaMock.attendance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          employee: { departmentId: { in: ['dept-prod'] } },
        }),
      }),
    );

    // Empty department scope -> ForbiddenException
    (
      (prismaMock as Record<string, unknown>).userDepartmentScope as {
        findMany: ReturnType<typeof vi.fn>;
      }
    ).findMany.mockResolvedValueOnce([]);
    await expect(
      attendanceService.getDailySummary('2026-12-12', mgrUser),
    ).rejects.toThrow('Manager has no assigned department scope');
  });
});
