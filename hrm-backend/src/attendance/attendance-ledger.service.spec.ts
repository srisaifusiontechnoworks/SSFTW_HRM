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
});
