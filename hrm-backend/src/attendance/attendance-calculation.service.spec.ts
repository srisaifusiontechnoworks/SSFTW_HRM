import { describe, expect, it } from 'vitest';
import { AttendanceCalculationService } from './attendance-calculation.service.js';
import { PunchInterpretationService } from './punch-interpretation.service.js';
import type { ResolvedShiftContext } from './shift-resolution.service.js';

describe('AttendanceCalculationService (Step C)', () => {
  const interp = new PunchInterpretationService();
  const mockPrisma = {
    shiftAuditLog: { findMany: () => [], findUnique: () => null, create: () => ({}) },
  };
  const calc = new AttendanceCalculationService(mockPrisma as never);

  const dayShiftCtx: ResolvedShiftContext = {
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

  const nightShiftCtx: ResolvedShiftContext = {
    ...dayShiftCtx,
    shift: {
      id: 's2',
      code: 'NIGHT',
      name: 'Night',
      shiftType: 'NIGHT',
      startTime: '18:00',
      endTime: '02:30',
      isOvernight: true,
      paidBreakMinutes: 30,
    },
  };

  it('1. calculates normal complete attendance with scheduled & working duration', () => {
    const stepB = interp.interpretPunchesForShift(dayShiftCtx, [
      { id: 'p1', punchTimestamp: new Date('2026-12-24T09:00:00.000Z') },
      { id: 'p2', punchTimestamp: new Date('2026-12-24T18:00:00.000Z') },
    ]);
    const res = calc.calculate(dayShiftCtx, stepB);

    expect(res.status).toBe('PRESENT');
    expect(res.scheduledDurationMinutes).toBe(540);
    expect(res.configuredBreakMinutes).toBe(45);
    expect(res.actualBreakMinutes).toBeNull();
    expect(res.actualWorkingMinutes).toBe(540);
    expect(res.lateCheckInMinutes).toBe(0);
    expect(res.earlyCheckOutMinutes).toBe(0);
    expect(res.gracePeriodStatus).toBe('NOT_CONFIGURED');
  });

  it('2. calculates overnight shift attendance accurately', () => {
    const stepB = interp.interpretPunchesForShift(nightShiftCtx, [
      { id: 'p1', punchTimestamp: new Date('2026-12-24T18:00:00.000Z') },
      { id: 'p2', punchTimestamp: new Date('2026-12-25T02:30:00.000Z') },
    ]);
    const res = calc.calculate(nightShiftCtx, stepB);

    expect(res.status).toBe('PRESENT');
    expect(res.scheduledDurationMinutes).toBe(510);
    expect(res.actualWorkingMinutes).toBe(510);
  });

  it('3. calculates late check-in and early check-out minutes and flags HR review', () => {
    const stepB = interp.interpretPunchesForShift(dayShiftCtx, [
      { id: 'p1', punchTimestamp: new Date('2026-12-24T09:20:00.000Z') },
      { id: 'p2', punchTimestamp: new Date('2026-12-24T17:30:00.000Z') },
    ]);
    const res = calc.calculate(dayShiftCtx, stepB);

    expect(res.lateCheckInMinutes).toBe(20);
    expect(res.earlyCheckOutMinutes).toBe(30);
    expect(res.needsHrReview).toBe(true);
    expect(res.exceptions).toContain('LATE_CHECK_IN');
    expect(res.exceptions).toContain('EARLY_CHECK_OUT_HR_REVIEW');
  });

  it('4. calculates actual break duration when paired break punches exist', () => {
    const stepB = interp.interpretPunchesForShift(dayShiftCtx, [
      { id: 'p1', punchTimestamp: new Date('2026-12-24T09:00:00.000Z') },
      { id: 'p2', punchTimestamp: new Date('2026-12-24T13:00:00.000Z') },
      { id: 'p3', punchTimestamp: new Date('2026-12-24T13:30:00.000Z') },
      { id: 'p4', punchTimestamp: new Date('2026-12-24T18:00:00.000Z') },
    ]);
    const res = calc.calculate(dayShiftCtx, stepB);

    expect(res.actualBreakMinutes).toBe(30);
    expect(res.grossElapsedMinutes).toBe(540);
    expect(res.actualWorkingMinutes).toBe(540);
  });

  it('5. marks missing check-out as INCOMPLETE', () => {
    const stepB = interp.interpretPunchesForShift(dayShiftCtx, [
      { id: 'p1', punchTimestamp: new Date('2026-12-24T09:00:00.000Z') },
    ]);
    const res = calc.calculate(dayShiftCtx, stepB);

    expect(res.status).toBe('INCOMPLETE');
    expect(res.actualWorkingMinutes).toBeNull();
    expect(res.needsHrReview).toBe(true);
  });

  it('6. marks no valid punches as MISSING_PUNCH and NEVER automatically ABSENT', () => {
    const stepB = interp.interpretPunchesForShift(dayShiftCtx, []);
    const res = calc.calculate(dayShiftCtx, stepB);

    expect(res.status).toBe('MISSING_PUNCH');
    expect(res.status).not.toBe('ABSENT');
    expect(res.needsHrReview).toBe(true);
  });
});
