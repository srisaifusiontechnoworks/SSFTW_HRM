import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttendanceCalculationResult } from './attendance-calculation.service.js';
import { CalendarAndLeaveEvaluationService } from './calendar-leave-evaluation.service.js';
import type { ResolvedShiftContext } from './shift-resolution.service.js';

describe('CalendarAndLeaveEvaluationService (Step D)', () => {
  const mockPrisma = {
    holidayCalendar: { findFirst: vi.fn() },
    leaveRequest: { findFirst: vi.fn() },
  };
  const mockSundayWork = {
    isSundayWorkApprovedForEmployee: vi.fn(),
  };

  let service: CalendarAndLeaveEvaluationService;

  const baseShiftCtx = (dateStr: string): ResolvedShiftContext => ({
    status: 'RESOLVED',
    employee: {
      id: 'emp-1',
      employeeCode: 'EMP-1001',
      firstName: 'Asha',
      lastName: 'Rao',
      departmentId: 'dept-prod',
    },
    originalTimestamp: new Date(`${dateStr}T09:00:00.000Z`),
    workDate: new Date(`${dateStr}T00:00:00.000Z`),
    assignmentSource: 'INDIVIDUAL',
    assignment: { id: 'a1', effectiveFrom: new Date('2026-12-01'), effectiveTo: null },
    shift: {
      id: 's1',
      code: 'GEN',
      name: 'General',
      shiftType: 'GENERAL',
      startTime: '09:00',
      endTime: '18:00',
      isOvernight: false,
      paidBreakMinutes: 45,
    },
  });

  const baseCalc = (withPunches = false): AttendanceCalculationResult => ({
    status: withPunches ? 'PRESENT' : 'MISSING_PUNCH',
    workDate: '2026-12-24',
    shiftCode: 'GEN',
    actualCheckIn: withPunches ? '2026-12-24T09:00:00.000Z' : null,
    actualCheckOut: withPunches ? '2026-12-24T18:00:00.000Z' : null,
    scheduledDurationMinutes: 540,
    configuredBreakMinutes: 45,
    gracePeriodMinutes: 15,
    actualBreakMinutes: null,
    grossElapsedMinutes: withPunches ? 540 : null,
    actualWorkingMinutes: withPunches ? 540 : null,
    lateCheckInMinutes: 0,
    earlyCheckOutMinutes: 0,
    gracePeriodStatus: 'NOT_CONFIGURED',
    needsHrReview: !withPunches,
    exceptions: [],
  });

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CalendarAndLeaveEvaluationService(
      mockPrisma as never,
      mockSundayWork as never,
    );
    mockPrisma.holidayCalendar.findFirst.mockResolvedValue(null);
    mockPrisma.leaveRequest.findFirst.mockResolvedValue(null);
    mockSundayWork.isSundayWorkApprovedForEmployee.mockResolvedValue(false);
  });

  it('1. evaluates approved company holiday as HOLIDAY', async () => {
    mockPrisma.holidayCalendar.findFirst.mockResolvedValue({
      id: 'hol-1',
      name: 'Christmas',
      holidayType: 'PUBLIC',
    });

    const res = await service.evaluate(baseShiftCtx('2026-12-25'), baseCalc(false));
    expect(res.calendarDayType).toBe('HOLIDAY');
    expect(res.effectiveOutcome).toBe('HOLIDAY');
    expect(res.flags).toContain('APPROVED_COMPANY_HOLIDAY');
  });

  it('2. recognizes Sunday as default WEEKLY_OFF when no Sunday-work declaration is approved', async () => {
    // 2026-12-27 is a Sunday
    const res = await service.evaluate(baseShiftCtx('2026-12-27'), baseCalc(false));
    expect(res.calendarDayType).toBe('WEEKLY_OFF');
    expect(res.effectiveOutcome).toBe('WEEKLY_OFF');
    expect(res.overtimeEligible).toBe(false);
  });

  it('3. activates APPROVED_SUNDAY_WORK when Sunday-work declaration is approved for employee scope', async () => {
    mockSundayWork.isSundayWorkApprovedForEmployee.mockResolvedValue(true);
    const res = await service.evaluate(baseShiftCtx('2026-12-27'), baseCalc(true));
    expect(res.calendarDayType).toBe('APPROVED_SUNDAY_WORK');
    expect(res.effectiveOutcome).toBe('WORKING_DAY_ATTENDANCE');
    expect(res.overtimeEligible).toBe(true);
  });

  it('4. integrates approved full-day leave and flags conflict if punches exist', async () => {
    mockPrisma.leaveRequest.findFirst.mockResolvedValue({
      id: 'lv-1',
      isHalfDay: false,
      halfDaySession: null,
      leaveType: 'CL',
    });

    const res = await service.evaluate(baseShiftCtx('2026-12-24'), baseCalc(true));
    expect(res.effectiveOutcome).toBe('ON_LEAVE');
    expect(res.flags).toContain('LEAVE_PUNCH_CONFLICT_HR_REVIEW');
    expect(res.needsHrReview).toBe(true);
  });

  it('5. integrates approved half-day leave with session info', async () => {
    mockPrisma.leaveRequest.findFirst.mockResolvedValue({
      id: 'lv-2',
      isHalfDay: true,
      halfDaySession: 'FIRST_HALF',
      leaveType: 'CL',
    });

    const res = await service.evaluate(baseShiftCtx('2026-12-24'), baseCalc(true));
    expect(res.effectiveOutcome).toBe('HALF_DAY_LEAVE');
    expect(res.leave?.halfDaySession).toBe('FIRST_HALF');
  });
});
