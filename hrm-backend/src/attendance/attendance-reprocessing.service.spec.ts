import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AttendanceStatus } from '../generated/prisma/client.js';
import { AttendanceCalculationService } from './attendance-calculation.service.js';
import { AttendanceReprocessingService } from './attendance-reprocessing.service.js';
import { CalendarAndLeaveEvaluationService } from './calendar-leave-evaluation.service.js';
import { OvertimeEligibilityService } from './overtime-eligibility.service.js';
import { PunchInterpretationService } from './punch-interpretation.service.js';
import { ShiftResolutionService } from './shift-resolution.service.js';

describe('AttendanceReprocessingService — Fix 3 Automatic Reprocessing', () => {
  const prismaMock = {
    employee: { findUnique: vi.fn() },
    shiftAssignmentRecord: { findMany: vi.fn() },
    shiftDefinition: { findMany: vi.fn() },
    attendancePunch: { findMany: vi.fn(), updateMany: vi.fn(), count: vi.fn() },
    attendance: { findMany: vi.fn(), upsert: vi.fn(), update: vi.fn() },
    auditLog: { findFirst: vi.fn() },
    shiftAuditLog: { create: vi.fn() },
  };

  const mockCalLeave = {
    evaluate: vi.fn().mockResolvedValue({
      workDate: '2026-12-26',
      calendarContext: 'WORKING_DAY',
      holiday: null,
      sundayDeclaration: null,
      approvedLeave: null,
      effectiveOutcome: 'ATTENDANCE',
    }),
  };
  const mockOvertime = {
    prepareOvertimeInput: vi.fn().mockReturnValue({
      employeeId: 'emp-1',
      workDate: '2026-12-26',
      isOvertimeEligible: true,
    }),
  };

  let service: AttendanceReprocessingService;

  beforeEach(() => {
    vi.clearAllMocks();
    const shiftRes = new ShiftResolutionService(prismaMock as never);
    const punchInterp = new PunchInterpretationService();
    const calc = new AttendanceCalculationService(prismaMock as never);
    service = new AttendanceReprocessingService(
      prismaMock as never,
      shiftRes,
      punchInterp,
      calc,
      mockCalLeave as unknown as CalendarAndLeaveEvaluationService,
      mockOvertime as unknown as OvertimeEligibilityService,
    );
    prismaMock.employee.findUnique.mockResolvedValue({
      id: 'emp-1',
      employeeCode: 'EMP-1001',
      firstName: 'Test',
      lastName: 'User',
      departmentId: 'dept-1',
    });
    prismaMock.auditLog.findFirst.mockResolvedValue(null);
    prismaMock.attendancePunch.count.mockResolvedValue(0);
    prismaMock.attendance.upsert.mockImplementation(async ({ create }) => ({
      id: 'att-1',
      ...create,
    }));
  });

  it('1. reprocesses previously unassigned General and Overnight punches without altering raw timestamps', async () => {
    const nightShift = {
      id: 's-night',
      code: 'NIGHT',
      name: 'Night Shift',
      shiftType: 'NIGHT',
      startTime: '22:00',
      endTime: '02:00',
      isOvernight: true,
      paidBreakMinutes: 30,
      isActive: true,
    };
    prismaMock.shiftAssignmentRecord.findMany.mockResolvedValue([
      {
        id: 'asg-1',
        effectiveFrom: new Date('2026-12-25T00:00:00.000Z'),
        effectiveTo: new Date('2026-12-31T00:00:00.000Z'),
        shift: nightShift,
      },
    ]);

    const pIn = new Date('2026-12-26T22:10:00+05:30');
    const pOut = new Date('2026-12-27T02:00:00+05:30');
    prismaMock.attendancePunch.findMany.mockResolvedValue([
      { id: 'p1', employeeId: 'emp-1', punchTime: pIn },
      { id: 'p2', employeeId: 'emp-1', punchTime: pOut },
    ]);
    prismaMock.attendance.findMany.mockResolvedValue([
      {
        id: 'att-1',
        employeeId: 'emp-1',
        date: new Date('2026-12-26T00:00:00.000Z'),
        status: AttendanceStatus.PRESENT,
        checkIn: pIn,
        checkOut: pOut,
        notes: '[SHIFT_NOT_ASSIGNED] Shift Not Assigned',
      },
    ]);

    const res = await service.reprocessConfirmedAssignments({
      trigger: 'CONFIRMED_SHIFT_ASSIGNED:asg-1',
      actorUserId: 'u-ppc',
      targets: [
        {
          employeeId: 'emp-1',
          effectiveFrom: new Date('2026-12-25T00:00:00.000Z'),
          effectiveTo: new Date('2026-12-31T00:00:00.000Z'),
        },
      ],
    });

    expect(res.processedCount).toBe(1);
    expect(res.failedCount).toBe(0);
    expect(mockCalLeave.evaluate).toHaveBeenCalledTimes(1);
    expect(mockOvertime.prepareOvertimeInput).toHaveBeenCalledTimes(1);
    expect(prismaMock.attendance.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          checkIn: pIn,
          checkOut: pOut,
          status: AttendanceStatus.LATE,
        }),
      }),
    );
  });

  it('2. preserves manually corrected attendance records and skips overwriting them', async () => {
    prismaMock.shiftAssignmentRecord.findMany.mockResolvedValue([
      {
        id: 'asg-1',
        effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
        effectiveTo: null,
        shift: {
          id: 's1',
          code: 'GEN',
          name: 'General',
          shiftType: 'GENERAL',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          paidBreakMinutes: 45,
          isActive: true,
        },
      },
    ]);
    prismaMock.attendancePunch.findMany.mockResolvedValue([
      { id: 'p1', employeeId: 'emp-1', punchTime: new Date('2026-12-26T09:00:00+05:30') },
    ]);
    prismaMock.attendance.findMany.mockResolvedValue([
      {
        id: 'att-manual',
        employeeId: 'emp-1',
        date: new Date('2026-12-26T00:00:00.000Z'),
        status: AttendanceStatus.PRESENT,
      },
    ]);
    prismaMock.auditLog.findFirst.mockResolvedValueOnce({ id: 'audit-corr-1' });

    const res = await service.reprocessConfirmedAssignments({
      trigger: 'CEO_FINAL_APPROVAL:req-1',
      targets: [
        {
          employeeId: 'emp-1',
          effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
          effectiveTo: null,
        },
      ],
    });

    expect(res.skippedManualCorrectionCount).toBe(1);
    expect(res.processedCount).toBe(0);
    expect(prismaMock.attendance.upsert).not.toHaveBeenCalled();
  });

  it('3. isolates failures so one failed target does not block remaining employees/dates', async () => {
    prismaMock.shiftAssignmentRecord.findMany.mockResolvedValue([
      {
        id: 'asg-1',
        effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
        effectiveTo: null,
        shift: {
          id: 's1',
          code: 'GEN',
          name: 'General',
          shiftType: 'GENERAL',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          paidBreakMinutes: 45,
          isActive: true,
        },
      },
    ]);
    prismaMock.attendancePunch.findMany
      .mockResolvedValueOnce([
        { id: 'p-fail', employeeId: 'emp-fail', punchTime: new Date('2026-12-26T09:00:00+05:30') },
      ])
      .mockResolvedValueOnce([
        { id: 'p-ok', employeeId: 'emp-ok', punchTime: new Date('2026-12-26T09:00:00+05:30') },
      ]);
    prismaMock.attendance.findMany.mockResolvedValue([]);
    prismaMock.attendance.upsert
      .mockRejectedValueOnce(new Error('DB transient failure'))
      .mockResolvedValueOnce({ id: 'att-ok' });

    const res = await service.reprocessConfirmedAssignments({
      trigger: 'CEO_FINAL_APPROVAL:req-bulk',
      targets: [
        { employeeId: 'emp-fail', effectiveFrom: new Date('2026-12-26T00:00:00.000Z'), effectiveTo: null },
        { employeeId: 'emp-ok', effectiveFrom: new Date('2026-12-26T00:00:00.000Z'), effectiveTo: null },
      ],
    });

    expect(res.failedCount).toBe(1);
    expect(res.processedCount).toBe(1);
  });

  it('4. Fix 5 Option 2: reassociates Dec 27 01:30 IST punch to Dec 26 Night Shift and marks empty Dec 27 provisional row Cancelled', async () => {
    const nightShift = {
      id: 's-night',
      code: 'NIGHT',
      name: 'Night Shift',
      shiftType: 'NIGHT',
      startTime: '22:00',
      endTime: '02:00',
      isOvernight: true,
      paidBreakMinutes: 30,
      isActive: true,
    };
    prismaMock.shiftAssignmentRecord.findMany.mockResolvedValue([
      {
        id: 'asg-night',
        effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
        effectiveTo: new Date('2026-12-26T00:00:00.000Z'),
        shift: nightShift,
      },
    ]);
    const postMidnightPunch = new Date('2026-12-27T01:30:00+05:30');
    prismaMock.attendancePunch.findMany.mockResolvedValue([
      {
        id: 'p-midnight',
        employeeId: 'emp-1',
        attendanceId: 'att-dec27-prov',
        punchTime: postMidnightPunch,
      },
    ]);
    prismaMock.attendance.findMany.mockResolvedValue([
      {
        id: 'att-dec27-prov',
        employeeId: 'emp-1',
        date: new Date('2026-12-27T00:00:00.000Z'),
        status: AttendanceStatus.PRESENT,
        checkIn: postMidnightPunch,
        checkOut: null,
        notes: '[SHIFT_NOT_ASSIGNED] Shift Not Assigned',
      },
    ]);
    prismaMock.attendance.upsert.mockResolvedValueOnce({
      id: 'att-dec26',
      status: AttendanceStatus.PRESENT,
      checkIn: postMidnightPunch,
      checkOut: null,
      notes: 'Reprocessed (INCOMPLETE)',
    });
    prismaMock.attendancePunch.count.mockResolvedValueOnce(0);

    await service.reprocessConfirmedAssignments({
      trigger: 'CONFIRMED_SHIFT_ASSIGNED:asg-night',
      actorUserId: 'u-ppc',
      targets: [
        {
          employeeId: 'emp-1',
          effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
          effectiveTo: new Date('2026-12-26T00:00:00.000Z'),
        },
      ],
    });

    expect(prismaMock.attendancePunch.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['p-midnight'] } },
      data: { attendanceId: 'att-dec26' },
    });
    expect(prismaMock.attendance.update).toHaveBeenCalledWith({
      where: { id: 'att-dec27-prov' },
      data: expect.objectContaining({
        status: AttendanceStatus.CANCELLED,
        checkIn: null,
        checkOut: null,
        notes: expect.stringContaining('[PROVISIONAL_CANCELLED]'),
      }),
    });
    expect(prismaMock.shiftAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entityId: 'att-dec27-prov',
          action: 'PROVISIONAL_ATTENDANCE_CANCELLED',
        }),
      }),
    );
  });

  it('5. Fix 5 Option 2: retry-safe and does NOT cancel records that are already cancelled, have remaining punches, or have manual corrections', async () => {
    prismaMock.shiftAssignmentRecord.findMany.mockResolvedValue([]);
    prismaMock.shiftDefinition.findMany.mockResolvedValue([]);
    prismaMock.attendancePunch.findMany.mockResolvedValue([]);
    prismaMock.attendance.findMany.mockResolvedValue([
      {
        id: 'att-already-cancelled',
        employeeId: 'emp-1',
        date: new Date('2026-12-27T00:00:00.000Z'),
        status: AttendanceStatus.CANCELLED,
        notes: '[PROVISIONAL_CANCELLED] Provisional attendance cancelled/removed',
      },
      {
        id: 'att-has-punches',
        employeeId: 'emp-1',
        date: new Date('2026-12-28T00:00:00.000Z'),
        status: AttendanceStatus.PRESENT,
        notes: '[SHIFT_NOT_ASSIGNED]',
      },
      {
        id: 'att-manual-corr',
        employeeId: 'emp-1',
        date: new Date('2026-12-29T00:00:00.000Z'),
        status: AttendanceStatus.PRESENT,
        notes: 'Manually corrected',
      },
    ]);
    prismaMock.attendancePunch.count
      .mockResolvedValueOnce(1) // att-has-punches still has 1 punch
      .mockResolvedValueOnce(0); // att-manual-corr has 0 punches
    prismaMock.auditLog.findFirst.mockResolvedValueOnce({ id: 'corr-1' }); // att-manual-corr is protected

    await service.reprocessConfirmedAssignments({
      trigger: 'RETRY_CHECK',
      targets: [
        {
          employeeId: 'emp-1',
          effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
          effectiveTo: new Date('2026-12-29T00:00:00.000Z'),
        },
      ],
    });

    expect(prismaMock.attendance.update).not.toHaveBeenCalled();
    expect(prismaMock.shiftAuditLog.create).not.toHaveBeenCalled();
  });

  it('6. Option A: preserves Dec 20 0-grace LATE despite unrelated Dec 22 updatedAt bump and Dec 21 grace=15 update (and across retries)', async () => {
    prismaMock.shiftAssignmentRecord.findMany.mockResolvedValue([
      {
        id: 'asg-1',
        effectiveFrom: new Date('2026-12-20T00:00:00.000Z'),
        effectiveTo: null,
        shift: {
          id: 's1',
          code: 'GEN',
          name: 'General',
          shiftType: 'GENERAL',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          paidBreakMinutes: 45,
          isActive: true,
        },
      },
    ]);
    prismaMock.attendancePunch.findMany.mockResolvedValue([
      { id: 'p1', employeeId: 'emp-1', punchTime: new Date('2026-12-20T09:10:00+05:30') },
    ]);
    prismaMock.attendance.findMany.mockResolvedValue([
      {
        id: 'att-hist',
        employeeId: 'emp-1',
        date: new Date('2026-12-20T00:00:00.000Z'),
        status: AttendanceStatus.LATE,
        checkIn: new Date('2026-12-20T09:10:00+05:30'),
        notes: 'Processed (PRESENT) | LATE_CHECK_IN',
        createdAt: new Date('2026-12-20T09:10:00+05:30'),
        updatedAt: new Date('2026-12-22T12:00:00+05:30'), // bumped AFTER Dec 21 grace update
      },
    ]);
    // 1st findFirst: manual correction -> null; 2nd: lte createdAt -> null; 3rd: gt createdAt -> previousValue 0
    prismaMock.auditLog.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        metadata: { previousValue: { gracePeriodMinutes: 0 }, newValue: { gracePeriodMinutes: 15 } },
      })
      // Retry run
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        metadata: { previousValue: { gracePeriodMinutes: 0 }, newValue: { gracePeriodMinutes: 15 } },
      });

    const res1 = await service.reprocessConfirmedAssignments({
      trigger: 'CONFIRMED_SHIFT_ASSIGNED:asg-1',
      targets: [{ employeeId: 'emp-1', effectiveFrom: new Date('2026-12-20T00:00:00.000Z'), effectiveTo: null }],
    });
    const res2 = await service.reprocessConfirmedAssignments({
      trigger: 'RETRY_RUN',
      targets: [{ employeeId: 'emp-1', effectiveFrom: new Date('2026-12-20T00:00:00.000Z'), effectiveTo: null }],
    });

    expect(res1.processedCount).toBe(1);
    expect(res2.processedCount).toBe(1);
    expect(prismaMock.attendance.upsert).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        update: expect.objectContaining({ status: AttendanceStatus.LATE }),
      }),
    );
    expect(prismaMock.attendance.upsert).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        update: expect.objectContaining({ status: AttendanceStatus.LATE }),
      }),
    );
  });

  it('7. Option A: multiple grace updates (0 -> 10 -> 20) selects latest at/before createdAt; missing history defaults to 0; provisional SHIFT_NOT_ASSIGNED uses current', async () => {
    prismaMock.shiftAssignmentRecord.findMany.mockResolvedValue([
      {
        id: 'asg-10am',
        effectiveFrom: new Date('2026-12-20T00:00:00.000Z'),
        effectiveTo: null,
        shift: {
          id: 's-10',
          code: 'S10',
          name: 'Ten AM',
          shiftType: 'CUSTOM',
          startTime: '10:00',
          endTime: '19:00',
          isOvernight: false,
          paidBreakMinutes: 30,
          isActive: true,
        },
      },
    ]);

    // Case A: finalized with atOrBefore = 10 min grace, check-in at 10:09 -> PRESENT
    prismaMock.attendancePunch.findMany.mockResolvedValueOnce([
      { id: 'p1', employeeId: 'emp-1', punchTime: new Date('2026-12-20T10:09:00+05:30') },
    ]);
    prismaMock.attendance.findMany.mockResolvedValueOnce([
      {
        id: 'att-a',
        employeeId: 'emp-1',
        date: new Date('2026-12-20T00:00:00.000Z'),
        status: AttendanceStatus.LATE,
        notes: 'Processed (PRESENT)',
        createdAt: new Date('2026-12-20T10:09:00+05:30'),
      },
    ]);
    prismaMock.auditLog.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        metadata: { previousValue: { gracePeriodMinutes: 0 }, newValue: { gracePeriodMinutes: 10 } },
      });
    await service.reprocessConfirmedAssignments({
      trigger: 'SHIFT_UPDATED',
      targets: [{ employeeId: 'emp-1', effectiveFrom: new Date('2026-12-20T00:00:00.000Z'), effectiveTo: null }],
    });
    expect(prismaMock.attendance.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ status: AttendanceStatus.PRESENT }),
      }),
    );

    // Case B: missing audit history -> defaults to 0 (10:05 is LATE)
    prismaMock.attendancePunch.findMany.mockResolvedValueOnce([
      { id: 'p2', employeeId: 'emp-1', punchTime: new Date('2026-12-21T10:05:00+05:30') },
    ]);
    prismaMock.attendance.findMany.mockResolvedValueOnce([
      {
        id: 'att-b',
        employeeId: 'emp-1',
        date: new Date('2026-12-21T00:00:00.000Z'),
        status: AttendanceStatus.PRESENT,
        notes: 'Processed (PRESENT)',
        createdAt: new Date('2026-12-21T10:05:00+05:30'),
      },
    ]);
    prismaMock.auditLog.findFirst.mockResolvedValue(null);
    await service.reprocessConfirmedAssignments({
      trigger: 'NO_AUDIT',
      targets: [{ employeeId: 'emp-1', effectiveFrom: new Date('2026-12-21T00:00:00.000Z'), effectiveTo: null }],
    });
    expect(prismaMock.attendance.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ status: AttendanceStatus.LATE }),
      }),
    );

    // Case C: provisional [SHIFT_NOT_ASSIGNED] uses current grace (0 from calc mock -> 10:05 is LATE)
    prismaMock.attendancePunch.findMany.mockResolvedValueOnce([
      { id: 'p3', employeeId: 'emp-1', punchTime: new Date('2026-12-22T10:05:00+05:30') },
    ]);
    prismaMock.attendance.findMany.mockResolvedValueOnce([
      {
        id: 'att-c',
        employeeId: 'emp-1',
        date: new Date('2026-12-22T00:00:00.000Z'),
        status: AttendanceStatus.PRESENT,
        notes: '[SHIFT_NOT_ASSIGNED]',
        createdAt: new Date('2026-12-22T10:05:00+05:30'),
      },
    ]);
    await service.reprocessConfirmedAssignments({
      trigger: 'PROVISIONAL',
      targets: [{ employeeId: 'emp-1', effectiveFrom: new Date('2026-12-22T00:00:00.000Z'), effectiveTo: null }],
    });
    expect(prismaMock.attendance.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ status: AttendanceStatus.LATE }),
      }),
    );
  });

  it('8. Reprocessing explicit HR manual CHECK_IN punches does NOT convert later CHECK_INs into CHECK_OUT', async () => {
    const manualTimes = ['09:00', '10:00', '11:00', '12:00'].map(
      (hhmm) => new Date(`2026-12-28T${hhmm}:00+05:30`),
    );
    prismaMock.attendancePunch.findMany.mockResolvedValueOnce(
      manualTimes.map((t, i) => ({
        id: `pm-${i + 1}`,
        employeeId: 'emp-1',
        punchTime: t,
        punchType: 'CHECK_IN',
        source: 'MANUAL',
      })),
    );
    prismaMock.attendance.findMany.mockResolvedValueOnce([]);
    prismaMock.shiftAssignmentRecord.findMany.mockResolvedValueOnce([
      {
        id: 'asg-1',
        effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
        effectiveTo: null,
        shift: {
          id: 's1',
          code: 'GEN',
          name: 'General',
          shiftType: 'GENERAL',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          paidBreakMinutes: 45,
          isActive: true,
        },
      },
    ]);

    await service.reprocessConfirmedAssignments({
      trigger: 'MANUAL_PUNCH_REPROCESS',
      targets: [
        {
          employeeId: 'emp-1',
          effectiveFrom: new Date('2026-12-28T00:00:00.000Z'),
          effectiveTo: null,
        },
      ],
    });

    expect(prismaMock.attendance.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          checkIn: manualTimes[0],
          checkOut: null,
        }),
        update: expect.objectContaining({
          checkIn: manualTimes[0],
          checkOut: null,
        }),
      }),
    );
  });
});
