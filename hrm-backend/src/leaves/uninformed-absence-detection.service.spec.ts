import { describe, expect, it, vi } from 'vitest';
import {
  computeShiftMidpointUtc,
  UninformedAbsenceDetectionService,
} from './uninformed-absence-detection.service.js';
import { UserCategory, UserStatus } from '../generated/prisma/client.js';

describe('UninformedAbsenceDetectionService', () => {
  it('computes day and overnight shift midpoints in Asia/Kolkata', () => {
    const dayMid = computeShiftMidpointUtc('2026-12-29', '09:00', '17:00', false);
    expect(dayMid?.toISOString()).toBe('2026-12-29T07:30:00.000Z'); // 13:00 IST

    const nightMid = computeShiftMidpointUtc('2026-12-29', '22:00', '06:00', true);
    expect(nightMid?.toISOString()).toBe('2026-12-29T20:30:00.000Z'); // 02:00 IST next day
  });

  it('creates PENDING absence and routes to valid Assigned HR only', async () => {
    const outboxCreate = vi.fn().mockResolvedValue({ id: 'out-1' });
    const absenceCreate = vi.fn().mockResolvedValue({ id: 'abs-1' });

    const prismaMock: any = {
      employee: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'emp-1',
            employeeCode: 'EMP001',
            firstName: 'Asha',
            lastName: 'R',
            departmentId: 'dept-1',
            assignedHrId: 'hr-1',
            assignedHr: {
              id: 'hr-1',
              category: UserCategory.HR,
              status: UserStatus.ACTIVE,
            },
          },
        ]),
      },
      shiftDefinition: { findFirst: vi.fn().mockResolvedValue(null) },
      shiftAssignmentRecord: {
        findFirst: vi.fn().mockResolvedValue({
          shift: {
            id: 'shift-1',
            startTime: '09:00',
            endTime: '17:00',
            isOvernight: false,
            isActive: true,
          },
        }),
      },
      attendance: { findFirst: vi.fn().mockResolvedValue(null) },
      attendanceRequest: { findFirst: vi.fn().mockResolvedValue(null) },
      leaveRequestDay: { findFirst: vi.fn().mockResolvedValue(null) },
      holidayCalendar: { findFirst: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (fn: any) =>
        fn({
          uninformedAbsence: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: absenceCreate,
          },
          notificationOutbox: { create: outboxCreate },
        }),
      ),
    };

    const service = new UninformedAbsenceDetectionService(prismaMock);
    const res = await service.detectMidpointAbsences(
      new Date('2026-12-29T08:00:00.000Z'), // 13:30 IST > 13:00 IST midpoint
    );

    expect(res.createdCount).toBe(1);
    expect(absenceCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'PENDING',
          routingStatus: 'SENT',
        }),
      }),
    );
    expect(outboxCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          recipientUserId: 'hr-1',
          idempotencyKey: 'UNINFORMED_ABSENCE:abs-1:hr-1',
        }),
      }),
    );
  });

  it('records routingStatus FAILED without broadcasting when Assigned HR is missing', async () => {
    const outboxCreate = vi.fn();
    const absenceCreate = vi.fn().mockResolvedValue({ id: 'abs-2' });

    const prismaMock: any = {
      employee: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'emp-2',
            employeeCode: 'EMP002',
            firstName: 'Bala',
            lastName: 'K',
            departmentId: 'dept-1',
            assignedHrId: null,
            assignedHr: null,
          },
        ]),
      },
      shiftDefinition: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'shift-default',
          startTime: '09:00',
          endTime: '17:00',
          isOvernight: false,
        }),
      },
      shiftAssignmentRecord: { findFirst: vi.fn().mockResolvedValue(null) },
      attendance: { findFirst: vi.fn().mockResolvedValue(null) },
      attendanceRequest: { findFirst: vi.fn().mockResolvedValue(null) },
      leaveRequestDay: { findFirst: vi.fn().mockResolvedValue(null) },
      holidayCalendar: { findFirst: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (fn: any) =>
        fn({
          uninformedAbsence: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: absenceCreate,
          },
          notificationOutbox: { create: outboxCreate },
        }),
      ),
    };

    const service = new UninformedAbsenceDetectionService(prismaMock);
    const res = await service.detectMidpointAbsences(
      new Date('2026-12-29T08:00:00.000Z'),
    );

    expect(res.createdCount).toBe(1);
    expect(absenceCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          routingStatus: 'FAILED',
          routingError: 'No primary Assigned HR configured for employee',
        }),
      }),
    );
    expect(outboxCreate).not.toHaveBeenCalled();
  });
});
