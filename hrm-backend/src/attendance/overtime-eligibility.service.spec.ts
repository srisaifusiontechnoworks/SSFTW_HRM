import { describe, expect, it } from 'vitest';
import type { AttendanceCalculationResult } from './attendance-calculation.service.js';
import type { CalendarLeaveEvaluationResult } from './calendar-leave-evaluation.service.js';
import { OvertimeEligibilityService } from './overtime-eligibility.service.js';
import type { ResolvedShiftContext } from './shift-resolution.service.js';

describe('OvertimeEligibilityService (Step E)', () => {
  const service = new OvertimeEligibilityService();

  const shiftCtx: ResolvedShiftContext = {
    status: 'RESOLVED',
    employee: {
      id: 'emp-1',
      employeeCode: 'EMP-1001',
      firstName: 'Asha',
      lastName: 'Rao',
      departmentId: 'dept-prod',
    },
    originalTimestamp: new Date('2026-12-24T09:00:00.000Z'),
    workDate: new Date('2026-12-24T00:00:00.000Z'),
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
  };

  const completeCalc: AttendanceCalculationResult = {
    status: 'PRESENT',
    workDate: '2026-12-24',
    shiftCode: 'GEN',
    actualCheckIn: '2026-12-24T09:00:00.000Z',
    actualCheckOut: '2026-12-24T19:30:00.000Z',
    scheduledDurationMinutes: 540,
    configuredBreakMinutes: 45,
    gracePeriodMinutes: 15,
    actualBreakMinutes: null,
    grossElapsedMinutes: 630,
    actualWorkingMinutes: 630,
    lateCheckInMinutes: 0,
    earlyCheckOutMinutes: 0,
    gracePeriodStatus: 'NOT_CONFIGURED',
    needsHrReview: false,
    exceptions: [],
  };

  const workingDayEval: CalendarLeaveEvaluationResult = {
    workDate: '2026-12-24',
    calendarDayType: 'WORKING_DAY',
    holiday: null,
    sundayWorkApproved: false,
    overtimeEligible: false,
    leave: null,
    effectiveOutcome: 'WORKING_DAY_ATTENDANCE',
    needsHrReview: false,
    flags: [],
  };

  it('1. marks complete working-day attendance as eligible OT input', () => {
    const res = service.prepareOvertimeInput(shiftCtx, completeCalc, workingDayEval);
    expect(res.isOvertimeEligibleInput).toBe(true);
    expect(res.ineligibilityReasons).toEqual([]);
    expect(res.actualWorkingMinutes).toBe(630);
  });

  it('2. marks approved Sunday working with complete attendance as eligible OT input', () => {
    const res = service.prepareOvertimeInput(shiftCtx, completeCalc, {
      ...workingDayEval,
      calendarDayType: 'APPROVED_SUNDAY_WORK',
      sundayWorkApproved: true,
      overtimeEligible: true,
    });
    expect(res.isOvertimeEligibleInput).toBe(true);
    expect(res.sundayWorkApproved).toBe(true);
  });

  it('3. excludes Sunday weekly off without approved declaration', () => {
    const res = service.prepareOvertimeInput(shiftCtx, completeCalc, {
      ...workingDayEval,
      calendarDayType: 'WEEKLY_OFF',
      effectiveOutcome: 'WEEKLY_OFF',
    });
    expect(res.isOvertimeEligibleInput).toBe(false);
    expect(res.ineligibilityReasons).toContain('SUNDAY_WEEKLY_OFF_NOT_DECLARED_WORKING');
  });

  it('4. excludes incomplete or missing-punch attendance', () => {
    const res = service.prepareOvertimeInput(
      shiftCtx,
      { ...completeCalc, status: 'INCOMPLETE', actualCheckOut: null, actualWorkingMinutes: null },
      workingDayEval,
    );
    expect(res.isOvertimeEligibleInput).toBe(false);
    expect(res.ineligibilityReasons).toContain('ATTENDANCE_STATUS_INCOMPLETE');
    expect(res.ineligibilityReasons).toContain('MISSING_CHECK_IN_OR_CHECK_OUT');
  });
});
