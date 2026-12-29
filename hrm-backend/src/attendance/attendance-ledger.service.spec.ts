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
      { employeeId: 'emp-1', leaveType: 'CL', totalDays: 1 },
      { employeeId: 'emp-1', leaveType: 'LWP', totalDays: 0.5 },
    ]);

    // 2024-02 is a leap year (29 days)
    const rows = await service.getMonthlyLedger({ month: '2024-02' });
    expect(rows).toHaveLength(1);
    expect(rows[0].calendarDays).toBe(29);
    expect(rows[0].presentDays).toBe(1);
    expect(rows[0].paidLeaveDays).toBe(1);
    expect(rows[0].unpaidLeaveDays).toBe(0.5);
    expect(rows[0].totalActualWorkingMinutes).toBe(540);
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
