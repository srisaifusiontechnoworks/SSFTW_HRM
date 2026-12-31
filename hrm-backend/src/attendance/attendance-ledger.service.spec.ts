import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AttendanceLedgerService } from './attendance-ledger.service.js';

describe('AttendanceLedgerService', () => {
  const mockPrisma = {
    attendance: { findMany: vi.fn() },
    holidayCalendar: { findFirst: vi.fn(), findMany: vi.fn() },
    leaveRequest: { findMany: vi.fn() },
    employee: { findMany: vi.fn() },
  };
  const mockSundayWork = {
    isSundayWorkApprovedForEmployee: vi.fn(),
  };

  let service: AttendanceLedgerService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AttendanceLedgerService(
      mockPrisma as never,
      mockSundayWork as never,
    );
    mockPrisma.holidayCalendar.findFirst.mockResolvedValue(null);
    mockPrisma.holidayCalendar.findMany.mockResolvedValue([]);
    mockPrisma.leaveRequest.findMany.mockResolvedValue([]);
    mockSundayWork.isSundayWorkApprovedForEmployee.mockResolvedValue(false);
  });

  it('1. builds Daily Ledger with working minutes, leave context, and verification status', async () => {
    mockPrisma.attendance.findMany.mockResolvedValue([
      {
        employeeId: 'emp-1',
        status: 'PRESENT',
        checkIn: new Date('2026-12-24T09:00:00.000Z'),
        checkOut: new Date('2026-12-24T18:00:00.000Z'),
        employee: {
          id: 'emp-1',
          employeeCode: 'EMP-1001',
          firstName: 'Asha',
          lastName: 'Rao',
          departmentId: 'dept-prod',
          department: { name: 'Production' },
          designation: 'Operator',
        },
        punches: [{ id: 'p1' }, { id: 'p2' }],
      },
    ]);

    const rows = await service.getDailyLedger({ date: '2026-12-24' });
    expect(rows).toHaveLength(1);
    expect(rows[0].actualWorkingMinutes).toBe(540);
    expect(rows[0].verificationStatus).toBe('VERIFIED');
    expect(rows[0].lockStatus).toBe('UNLOCKED');
    expect(rows[0].sourcePunchCount).toBe(2);
  });

  it('2. aggregates Monthly Ledger with accurate calendar days, holidays, weekly offs, and paid/unpaid leave', async () => {
    mockPrisma.employee.findMany.mockResolvedValue([
      {
        id: 'emp-1',
        employeeCode: 'EMP-1001',
        firstName: 'Asha',
        lastName: 'Rao',
        departmentId: 'dept-prod',
        department: { name: 'Production' },
        designation: 'Operator',
      },
    ]);
    mockPrisma.attendance.findMany.mockResolvedValue([
      {
        employeeId: 'emp-1',
        status: 'PRESENT',
        checkIn: new Date('2024-02-01T09:00:00.000Z'),
        checkOut: new Date('2024-02-01T18:00:00.000Z'),
      },
    ]);
    mockPrisma.leaveRequest.findMany.mockResolvedValue([
      { employeeId: 'emp-1', leaveType: 'CL', durationDays: 1, clDays: 1, lopDays: 0, isHalfDay: false },
      { employeeId: 'emp-1', leaveType: 'LWP', durationDays: 0.5, clDays: 0, lopDays: 0.5, isHalfDay: true },
    ]);

    // 2024-02 is a leap year (29 days)
    const rows = await service.getMonthlyLedger({ month: '2024-02' });
    expect(rows).toHaveLength(1);
    expect(rows[0].calendarDays).toBe(29);
    expect(rows[0].presentDays).toBe(1);
    expect(rows[0].paidLeaveDays).toBe(1);
    expect(rows[0].unpaidLeaveDays).toBe(0.5);
    expect(rows[0].totalActualWorkingMinutes).toBe(540);
    expect(mockPrisma.leaveRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          durationDays: true,
          clDays: true,
          lopDays: true,
          isHalfDay: true,
        }),
      }),
    );
    const leaveSelect = mockPrisma.leaveRequest.findMany.mock.calls[0][0].select;
    expect(leaveSelect).not.toHaveProperty('totalDays');
  });

  it('getEmployeePeriodSummary includes missing attendance in scheduledWorkingDays, excludes holidays/unapproved Sundays, and includes approved Sunday work', async () => {
    // 2026-12-20 is Sunday, 2026-12-21 Mon (PRESENT), 2026-12-22 Tue (HALF_DAY),
    // 2026-12-23 Wed (Holiday), 2026-12-24 Thu (no Attendance row -> scheduled, 0 earned)
    const prisma = {
      attendance: {
        findMany: vi.fn().mockResolvedValue([
          { date: new Date('2026-12-21T00:00:00.000Z'), status: 'PRESENT' },
          { date: new Date('2026-12-22T00:00:00.000Z'), status: 'HALF_DAY' },
        ]),
      },
      holidayCalendar: {
        findMany: vi.fn().mockResolvedValue([
          { date: new Date('2026-12-23T00:00:00.000Z') },
        ]),
      },
      sundayWorkProposal: {
        findMany: vi.fn().mockResolvedValue([
          { date: new Date('2026-12-20T00:00:00.000Z') },
        ]),
      },
    } as any;

    const service = new AttendanceLedgerService(prisma, {} as any);
    const summary = await service.getEmployeePeriodSummary({
      employeeId: 'emp-1',
      from: new Date('2026-12-20T00:00:00.000Z'),
      to: new Date('2026-12-24T00:00:00.000Z'),
    });

    // 5 days total: 1 Holiday excluded, 1 Approved Sunday + 3 weekdays = 4 scheduledWorkingDays
    expect(summary.holidays).toBe(1);
    expect(summary.weeklyOffs).toBe(0);
    expect(summary.scheduledWorkingDays).toBe(4);
    expect(summary.fullDaysPresent).toBe(1);
    expect(summary.halfDaysPresent).toBe(1);
    expect(summary.cutoffDate).toBe('2026-12-24');
  });

  it('allocates cross-month Dec 2026 - Jan 2027 leave using day-level LeaveRequestDay records without double-counting', async () => {
    const mockPrisma = {
      employee: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'emp-1', employeeCode: 'E001', firstName: 'A', lastName: 'B', department: null, designation: null },
        ]),
      },
      attendance: { findMany: vi.fn().mockResolvedValue([]) },
      holidayCalendar: { findMany: vi.fn().mockResolvedValue([]) },
      leaveRequest: {
        findMany: vi
          .fn()
          // Dec 2026: 1 CL day + 1 LOP day
          .mockResolvedValueOnce([
            {
              employeeId: 'emp-1',
              leaveType: 'CL',
              durationDays: 4,
              clDays: 2,
              lopDays: 2,
              isHalfDay: false,
              days: [
                { year: 2026, month: 12, date: new Date('2026-12-30T00:00:00.000Z'), deductionType: 'CL', quantity: 1 },
                { year: 2026, month: 12, date: new Date('2026-12-31T00:00:00.000Z'), deductionType: 'LOP', quantity: 1 },
                { year: 2027, month: 1, date: new Date('2027-01-01T00:00:00.000Z'), deductionType: 'CL', quantity: 1 },
                { year: 2027, month: 1, date: new Date('2027-01-02T00:00:00.000Z'), deductionType: 'LOP', quantity: 1 },
              ],
            },
          ])
          // Jan 2027: 1 CL day + 1 LOP day
          .mockResolvedValueOnce([
            {
              employeeId: 'emp-1',
              leaveType: 'CL',
              durationDays: 4,
              clDays: 2,
              lopDays: 2,
              isHalfDay: false,
              days: [
                { year: 2026, month: 12, date: new Date('2026-12-30T00:00:00.000Z'), deductionType: 'CL', quantity: 1 },
                { year: 2026, month: 12, date: new Date('2026-12-31T00:00:00.000Z'), deductionType: 'LOP', quantity: 1 },
                { year: 2027, month: 1, date: new Date('2027-01-01T00:00:00.000Z'), deductionType: 'CL', quantity: 1 },
                { year: 2027, month: 1, date: new Date('2027-01-02T00:00:00.000Z'), deductionType: 'LOP', quantity: 1 },
              ],
            },
          ]),
      },
    } as any;

    const service = new AttendanceLedgerService(mockPrisma, {} as any);
    const dec = await service.getMonthlyLedger({ month: '2026-12' });
    const jan = await service.getMonthlyLedger({ month: '2027-01' });

    expect(dec[0].paidLeaveDays).toBe(1);
    expect(dec[0].unpaidLeaveDays).toBe(1);
    expect(jan[0].paidLeaveDays).toBe(1);
    expect(jan[0].unpaidLeaveDays).toBe(1);
  });

  it('throws BadRequestException for cross-month leave missing LeaveRequestDay records instead of silently returning zero', async () => {
    const mockPrisma = {
      employee: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'emp-1', employeeCode: 'E001', firstName: 'A', lastName: 'B', department: null, designation: null },
        ]),
      },
      attendance: { findMany: vi.fn().mockResolvedValue([]) },
      holidayCalendar: { findMany: vi.fn().mockResolvedValue([]) },
      leaveRequest: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'lr-cross-1',
            employeeId: 'emp-1',
            leaveType: 'CL',
            startDate: new Date('2026-12-30T00:00:00.000Z'),
            endDate: new Date('2027-01-02T00:00:00.000Z'),
            durationDays: 4,
            clDays: 2,
            lopDays: 2,
            isHalfDay: false,
            days: [],
          },
        ]),
      },
    } as any;

    const service = new AttendanceLedgerService(mockPrisma, {} as any);
    await expect(service.getMonthlyLedger({ month: '2026-12' })).rejects.toThrow(
      'Incomplete day-level leave allocation for cross-month approved LeaveRequest lr-cross-1 (employee E001, month 2026-12).',
    );
  });

  it('throws BadRequestException when LeaveRequestDay records are partially missing compared to clDays/lopDays', async () => {
    const mockPrisma = {
      employee: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'emp-1', employeeCode: 'E001', firstName: 'A', lastName: 'B', department: null, designation: null },
        ]),
      },
      attendance: { findMany: vi.fn().mockResolvedValue([]) },
      holidayCalendar: { findMany: vi.fn().mockResolvedValue([]) },
      leaveRequest: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'lr-partial-1',
            employeeId: 'emp-1',
            leaveType: 'CL',
            startDate: new Date('2026-12-30T00:00:00.000Z'),
            endDate: new Date('2027-01-02T00:00:00.000Z'),
            durationDays: 4,
            clDays: 2,
            lopDays: 2,
            isHalfDay: false,
            days: [
              { year: 2026, month: 12, date: new Date('2026-12-30T00:00:00.000Z'), deductionType: 'CL', quantity: 1 },
              { year: 2026, month: 12, date: new Date('2026-12-31T00:00:00.000Z'), deductionType: 'LOP', quantity: 1 },
              // Missing Jan 2027 records!
            ],
          },
        ]),
      },
    } as any;

    const service = new AttendanceLedgerService(mockPrisma, {} as any);
    await expect(service.getMonthlyLedger({ month: '2026-12' })).rejects.toThrow(
      'Partially incomplete day-level leave allocation for LeaveRequest lr-partial-1 (employee E001, month 2026-12).',
    );
  });

  it('3. excludes CANCELLED provisional records from absentDays while counting genuine ABSENT records', async () => {
    mockPrisma.employee.findMany.mockResolvedValue([
      {
        id: 'emp-1',
        employeeCode: 'EMP-1001',
        firstName: 'Asha',
        lastName: 'Rao',
        departmentId: 'dept-prod',
        department: { name: 'Production' },
        designation: 'Operator',
      },
    ]);
    mockPrisma.attendance.findMany.mockResolvedValue([
      {
        employeeId: 'emp-1',
        status: 'CANCELLED',
        checkIn: null,
        checkOut: null,
      },
      {
        employeeId: 'emp-1',
        status: 'ABSENT',
        checkIn: null,
        checkOut: null,
      },
    ]);

    const rows = await service.getMonthlyLedger({ month: '2026-12' });
    expect(rows).toHaveLength(1);
    expect(rows[0].absentDays).toBe(1);
  });

  it('4. populates shiftCode, scheduledStart, and lateCheckInMinutes in Daily Ledger using shared calculation', async () => {
    const mockShiftResolution = {
      resolveShiftForTimestamp: vi.fn().mockResolvedValue({
        kind: 'RESOLVED',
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
      }),
    };
    const mockAttendanceCalc = {
      computeDisplayLateForRecord: vi
        .fn()
        .mockResolvedValueOnce({
          shiftCode: 'GEN',
          shiftName: 'General',
          scheduledStart: '09:00',
          scheduledMinutes: 495,
          lateCheckInMinutes: 0,
        })
        .mockResolvedValueOnce({
          shiftCode: 'GEN',
          shiftName: 'General',
          scheduledStart: '09:00',
          scheduledMinutes: 495,
          lateCheckInMinutes: 16,
        })
        .mockResolvedValueOnce({
          shiftCode: null,
          shiftName: null,
          scheduledStart: null,
          scheduledMinutes: null,
          lateCheckInMinutes: null,
        }),
    };

    const ledgerWithCalc = new AttendanceLedgerService(
      mockPrisma as never,
      mockSundayWork as never,
      mockShiftResolution as never,
      mockAttendanceCalc as never,
    );

    mockPrisma.attendance.findMany.mockResolvedValue([
      {
        employeeId: 'emp-1',
        status: 'PRESENT',
        checkIn: new Date('2026-12-28T09:10:00+05:30'),
        checkOut: null,
        notes: null,
        employee: {
          id: 'emp-1',
          employeeCode: 'EMP-1001',
          firstName: 'Asha',
          lastName: 'Rao',
          departmentId: 'dept-prod',
          department: { name: 'Production' },
          designation: 'Operator',
        },
        punches: [{ id: 'p1' }],
      },
      {
        employeeId: 'emp-2',
        status: 'LATE',
        checkIn: new Date('2026-12-28T09:16:00+05:30'),
        checkOut: null,
        notes: null,
        employee: {
          id: 'emp-2',
          employeeCode: 'EMP-1002',
          firstName: 'Ravi',
          lastName: 'Kumar',
          departmentId: 'dept-prod',
          department: { name: 'Production' },
          designation: 'Operator',
        },
        punches: [{ id: 'p2' }],
      },
      {
        employeeId: 'emp-3',
        status: 'PRESENT',
        checkIn: new Date('2026-12-28T09:20:00+05:30'),
        checkOut: null,
        notes: '[SHIFT_NOT_ASSIGNED]',
        employee: {
          id: 'emp-3',
          employeeCode: 'EMP-1003',
          firstName: 'Meera',
          lastName: 'Nair',
          departmentId: 'dept-prod',
          department: { name: 'Production' },
          designation: 'Operator',
        },
        punches: [{ id: 'p3' }],
      },
    ]);

    const rows = await ledgerWithCalc.getDailyLedger({ date: '2026-12-28' });
    expect(rows).toHaveLength(3);
    expect(rows[0].shiftCode).toBe('GEN');
    expect(rows[0].scheduledStart).toBe('09:00');
    expect(rows[0].lateCheckInMinutes).toBe(0);
    expect(rows[1].lateCheckInMinutes).toBe(16);
    expect(rows[2].shiftCode).toBeNull();
    expect(rows[2].lateCheckInMinutes).toBeNull();
  });
});
