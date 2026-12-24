import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  AttendanceRequestStatus,
  AttendanceRequestType,
  AttendanceStatus,
  PunchType,
  UserCategory,
} from '../generated/prisma/enums.js';
import { AttendanceRequestService } from './attendance-request.service.js';

function createMockPrisma() {
  const tx = {
    attendanceRequest: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    attendance: {
      update: vi.fn(),
      create: vi.fn(),
    },
    attendancePunch: {
      update: vi.fn(),
      create: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
  };
  return {
    tx,
    user: { findMany: vi.fn().mockResolvedValue([]) },
    inAppNotification: {
      findMany: vi.fn().mockResolvedValue([]),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    employee: { findFirst: vi.fn() },
    attendance: { findUnique: vi.fn() },
    attendancePunch: { findUnique: vi.fn() },
    attendanceRequest: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
}

describe('AttendanceRequestService', () => {
  const empActor = {
    id: 'user-emp-1',
    username: 'emp1',
    email: 'emp1@ssftw.local',
    status: 'ACTIVE' as const,
    mustChangePassword: false,
    category: UserCategory.EMPLOYEE,
    roles: ['EMPLOYEE'],
    permissions: ['self_attendance:read'],
    departmentScopeIds: [],
  };

  const hrActor = {
    id: 'user-hr-1',
    username: 'hr',
    email: 'hr@ssftw.local',
    status: 'ACTIVE' as const,
    mustChangePassword: false,
    category: UserCategory.HR,
    roles: ['HR'],
    permissions: ['attendance:read'],
    departmentScopeIds: [],
  };

  const ceoActor = {
    id: 'user-ceo-1',
    username: 'ceo',
    email: 'ceo@ssftw.local',
    status: 'ACTIVE' as const,
    mustChangePassword: false,
    category: UserCategory.CEO,
    roles: ['CEO'],
    permissions: ['attendance:read', 'attendance:manage'],
    departmentScopeIds: [],
  };

  it('creates a MISSING_CHECK_IN request for authenticated employee', async () => {
    const prisma = createMockPrisma();
    prisma.employee.findFirst.mockResolvedValue({
      id: 'emp-1',
      employeeCode: 'E001',
      firstName: 'Test',
      lastName: 'Emp',
    });
    prisma.attendance.findUnique.mockResolvedValue(null);
    prisma.attendanceRequest.findFirst.mockResolvedValue(null);
    prisma.attendanceRequest.create.mockResolvedValue({
      id: 'req-1',
      status: AttendanceRequestStatus.PENDING,
      requestType: AttendanceRequestType.MISSING_CHECK_IN,
    });

    const service = new AttendanceRequestService(prisma as never);
    const res = await service.createMyRequest(empActor, {
      date: '2026-12-17',
      requestType: AttendanceRequestType.MISSING_CHECK_IN,
      requestedCheckIn: '2026-12-17T03:30:00.000Z',
      reason: 'Forgot to punch in',
    });

    expect(res.status).toBe(AttendanceRequestStatus.PENDING);
    expect(prisma.attendanceRequest.create).toHaveBeenCalledTimes(1);
  });

  it('blocks INCORRECT_PUNCH if punch belongs to another employee', async () => {
    const prisma = createMockPrisma();
    prisma.employee.findFirst.mockResolvedValue({ id: 'emp-1' });
    prisma.attendance.findUnique.mockResolvedValue({ id: 'att-1' });
    prisma.attendancePunch.findUnique.mockResolvedValue({
      id: 'punch-other',
      attendance: {
        id: 'att-other',
        employeeId: 'emp-2',
        date: new Date('2026-12-17T00:00:00.000Z'),
      },
    });

    const service = new AttendanceRequestService(prisma as never);
    await expect(
      service.createMyRequest(empActor, {
        date: '2026-12-17',
        requestType: AttendanceRequestType.INCORRECT_PUNCH,
        punchId: 'punch-other',
        reason: 'Wrong punch',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents duplicate active request for same employee/date/type', async () => {
    const prisma = createMockPrisma();
    prisma.employee.findFirst.mockResolvedValue({ id: 'emp-1' });
    prisma.attendance.findUnique.mockResolvedValue(null);
    prisma.attendanceRequest.findFirst.mockResolvedValue({ id: 'existing-1' });

    const service = new AttendanceRequestService(prisma as never);
    await expect(
      service.createMyRequest(empActor, {
        date: '2026-12-17',
        requestType: AttendanceRequestType.MISSING_CHECK_OUT,
        reason: 'Forgot to punch out',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('allows HR to propose correction with mandatory reason without modifying attendance', async () => {
    const prisma = createMockPrisma();
    prisma.attendanceRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      status: AttendanceRequestStatus.PENDING,
      requestedCheckIn: new Date('2026-12-17T03:30:00.000Z'),
      requestedCheckOut: null,
    });
    prisma.attendanceRequest.update.mockResolvedValue({
      id: 'req-1',
      date: new Date('2026-12-17T00:00:00.000Z'),
      requestType: AttendanceRequestType.MISSING_CHECK_IN,
      status: AttendanceRequestStatus.HR_PROPOSED,
      hrReason: 'Verified with gate register',
      employee: {
        id: 'emp-1',
        employeeCode: 'E001',
        firstName: 'Test',
        lastName: 'Emp',
      },
    });

    const service = new AttendanceRequestService(prisma as never);
    const res = await service.proposeCorrection(hrActor, 'req-1', {
      proposedCheckIn: '2026-12-17T03:35:00.000Z',
      proposedStatus: AttendanceStatus.PRESENT,
      hrReason: 'Verified with gate register',
    });

    expect(res.status).toBe(AttendanceRequestStatus.HR_PROPOSED);
    expect(prisma.tx.attendance.update).not.toHaveBeenCalled();
  });

  it('blocks HR from approving its own proposal (CEO only)', async () => {
    const prisma = createMockPrisma();
    const service = new AttendanceRequestService(prisma as never);
    await expect(
      service.approveRequest(hrActor, 'req-1', {}),
    ).rejects.toThrow(ForbiddenException);
  });

  it('CEO approval updates Attendance, AttendancePunch, AttendanceRequest, and AuditLog in a transaction', async () => {
    const prisma = createMockPrisma();
    prisma.tx.attendanceRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      employeeId: 'emp-1',
      attendanceId: 'att-1',
      punchId: 'punch-1',
      date: new Date('2026-12-17T00:00:00.000Z'),
      requestType: AttendanceRequestType.INCORRECT_PUNCH,
      status: AttendanceRequestStatus.HR_PROPOSED,
      reason: 'Wrong time',
      hrReviewedById: 'user-hr-1',
      hrReason: 'Verified',
      proposedCheckIn: new Date('2026-12-17T03:35:00.000Z'),
      proposedCheckOut: null,
      proposedStatus: AttendanceStatus.PRESENT,
      attendance: {
        id: 'att-1',
        checkIn: new Date('2026-12-17T04:00:00.000Z'),
        checkOut: null,
        status: AttendanceStatus.PRESENT,
        notes: null,
      },
      punch: {
        id: 'punch-1',
        punchType: PunchType.CHECK_IN,
        notes: null,
      },
    });
    prisma.tx.attendance.update.mockResolvedValue({
      id: 'att-1',
      checkIn: new Date('2026-12-17T03:35:00.000Z'),
      checkOut: null,
      status: AttendanceStatus.PRESENT,
      notes: null,
    });
    prisma.tx.attendanceRequest.update.mockResolvedValue({
      id: 'req-1',
      status: AttendanceRequestStatus.APPROVED,
    });

    const service = new AttendanceRequestService(prisma as never);
    const res = await service.approveRequest(ceoActor, 'req-1', {
      decisionReason: 'Approved',
    });

    expect(res.status).toBe(AttendanceRequestStatus.APPROVED);
    expect(prisma.tx.attendance.update).toHaveBeenCalledTimes(1);
    expect(prisma.tx.attendancePunch.update).toHaveBeenCalledTimes(1);
    expect(prisma.tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'ATTENDANCE_CORRECTION',
          resource: 'attendance',
          targetId: 'att-1',
        }),
      }),
    );
  });

  it('CEO rejection requires reason and leaves Attendance unchanged', async () => {
    const prisma = createMockPrisma();
    const service = new AttendanceRequestService(prisma as never);
    await expect(
      service.rejectRequest(ceoActor, 'req-1', { decisionReason: '   ' }),
    ).rejects.toThrow(BadRequestException);

    prisma.attendanceRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      status: AttendanceRequestStatus.HR_PROPOSED,
    });
    prisma.attendanceRequest.update.mockResolvedValue({
      id: 'req-1',
      status: AttendanceRequestStatus.REJECTED,
    });

    const res = await service.rejectRequest(ceoActor, 'req-1', {
      decisionReason: 'Insufficient evidence',
    });
    expect(res.status).toBe(AttendanceRequestStatus.REJECTED);
    expect(prisma.tx.attendance.update).not.toHaveBeenCalled();
  });
});
