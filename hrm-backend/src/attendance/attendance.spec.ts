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
  UserCategory,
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
    auditLog: {
      create: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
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
        findMany: vi.fn().mockResolvedValue([]),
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

  it('records self check-in and self check-out punches', async () => {
    const inRes = await attendanceService.selfCheckIn('user-1');
    expect(inRes.punch.punchType).toBe(PunchType.CHECK_IN);
    expect(inRes.punch.source).toBe(PunchSource.MANUAL);

    prismaMock.attendance.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      employeeId: 'emp-1',
      checkIn: new Date(),
      checkOut: null,
    });

    const outRes = await attendanceService.selfCheckOut('user-1');
    expect(outRes.punch.punchType).toBe(PunchType.CHECK_OUT);
  });

  it('rejects duplicate self check-in (409) and self check-out without check-in (400)', async () => {
    prismaMock.attendance.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      employeeId: 'emp-1',
      checkIn: new Date(),
    });
    await expect(attendanceService.selfCheckIn('user-1')).rejects.toThrow(
      ConflictException,
    );

    prismaMock.attendance.findUnique.mockResolvedValueOnce(null);
    await expect(attendanceService.selfCheckOut('user-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects missing employee (404) and INACTIVE/SUSPENDED employee (403) on self check-in', async () => {
    prismaMock.employee.findUnique.mockResolvedValueOnce(null);
    await expect(attendanceService.selfCheckIn('missing')).rejects.toThrow(
      NotFoundException,
    );

    prismaMock.employee.findUnique.mockResolvedValue({
      id: 'emp-2',
      employeeCode: 'DEV004',
      user: { status: UserStatus.INACTIVE },
    });
    await expect(attendanceService.selfCheckIn('user-2')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('blocks generic checkIn, checkOut, and createManual on behalf of others (403) and records AuditLog on correction', async () => {
    await expect(
      attendanceService.checkIn({ employeeId: 'emp-1' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      attendanceService.checkOut({ employeeId: 'emp-1' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      attendanceService.createManual(
        {
          employeeId: 'emp-1',
          date: '2026-12-12',
          status: AttendanceStatus.PRESENT,
        },
        'hr-user-1',
      ),
    ).rejects.toThrow(ForbiddenException);

    prismaMock.attendance.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      employeeId: 'emp-1',
      status: AttendanceStatus.ABSENT,
      notes: null,
      employee: { departmentId: 'dept-1' },
    });
    const updated = await attendanceService.correctAttendance(
      'att-1',
      { status: AttendanceStatus.PRESENT, notes: 'Verified' },
      'hr-user-1',
    );
    expect(updated.id).toBe('att-1');
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'hr-user-1',
          action: 'ATTENDANCE_CORRECTION',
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

  it('enforces Supervisor department scope on attendance list, detail, manual create, and correction', async () => {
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

    await attendanceService.findAll({}, supervisor);
    expect(prismaMock.attendance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          employee: { departmentId: { in: ['dept-prod'] } },
        }),
      }),
    );

    prismaMock.attendance.findUnique.mockResolvedValueOnce({
      id: 'att-hr',
      employee: { departmentId: 'dept-hr' },
    });
    await expect(
      attendanceService.findOne('att-hr', supervisor),
    ).rejects.toThrow(ForbiddenException);

    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-hr',
      departmentId: 'dept-hr',
      user: { status: UserStatus.ACTIVE },
    });
    await expect(
      attendanceService.createManual(
        { employeeId: 'emp-hr', date: '2026-12-16' },
        supervisor.id,
        supervisor,
      ),
    ).rejects.toThrow(ForbiddenException);

    prismaMock.attendance.findUnique.mockResolvedValueOnce({
      id: 'att-hr',
      employee: { departmentId: 'dept-hr' },
    });
    await expect(
      attendanceService.correctAttendance(
        'att-hr',
        { status: AttendanceStatus.PRESENT },
        supervisor.id,
        supervisor,
      ),
    ).rejects.toThrow(ForbiddenException);

    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-hr',
      employeeCode: 'HR001',
      departmentId: 'dept-hr',
      user: { status: UserStatus.ACTIVE },
    });
    await expect(
      attendanceService.checkIn({ employeeId: 'emp-hr' }, supervisor),
    ).rejects.toThrow(ForbiddenException);

    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-hr',
      employeeCode: 'HR001',
      departmentId: 'dept-hr',
      user: { status: UserStatus.ACTIVE },
    });
    await expect(
      attendanceService.checkOut({ employeeId: 'emp-hr' }, supervisor),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows authorized HR user to record manual check-in and check-out with MANUAL source and AuditLog', async () => {
    const hrActor = {
      id: 'user-hr-1',
      username: 'EMP-HR-1',
      category: UserCategory.HR,
    } as never;
    const empActor = {
      id: 'user-emp-1',
      username: 'EMP-1001',
      category: UserCategory.EMPLOYEE,
    } as never;

    await expect(
      attendanceService.checkIn(
        { employeeId: 'emp-1', punchTime: '2026-12-26T09:05:00.000Z' },
        empActor,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      attendanceService.checkIn(
        { employeeId: 'emp-1', punchTime: 'not-a-date' },
        hrActor,
      ),
    ).rejects.toThrow(BadRequestException);

    const checkInRes = await attendanceService.checkIn(
      {
        employeeId: 'emp-1',
        punchTime: '2026-12-26T09:05:00.000Z',
        notes: 'HR manual entry',
      },
      hrActor,
    );
    expect(checkInRes.punch.punchType).toBe(PunchType.CHECK_IN);
    expect(checkInRes.punch.source).toBe(PunchSource.MANUAL);
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user-hr-1',
          action: 'HR_MANUAL_PUNCH',
        }),
      }),
    );

    prismaMock.attendance.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      employeeId: 'emp-1',
      checkIn: new Date('2026-12-26T09:05:00.000Z'),
      checkOut: null,
    });
    const checkOutRes = await attendanceService.checkOut(
      {
        employeeId: 'emp-1',
        punchTime: '2026-12-26T18:05:00.000Z',
      },
      hrActor,
    );
    expect(checkOutRes.punch.punchType).toBe(PunchType.CHECK_OUT);
    expect(checkOutRes.punch.source).toBe(PunchSource.MANUAL);
  });
});
