import { describe, expect, it } from 'vitest';
import { PunchInterpretationService } from './punch-interpretation.service.js';
import type { ResolvedShiftContext } from './shift-resolution.service.js';

describe('PunchInterpretationService (Step B)', () => {
  const service = new PunchInterpretationService();

  const resolvedDayContext: ResolvedShiftContext = {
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
    assignment: {
      id: 'assign-1',
      effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
      effectiveTo: null,
    },
    shift: {
      id: 'shift-gen',
      code: 'GEN',
      name: 'General',
      shiftType: 'GENERAL',
      startTime: '09:00',
      endTime: '18:00',
      isOvernight: false,
      paidBreakMinutes: 45,
    },
  };

  it('1. interprets first punch as CHECK_IN, final as CHECK_OUT, and middle as BREAK_PUNCH', () => {
    const p1 = new Date('2026-12-24T08:50:00+05:30');
    const p2 = new Date('2026-12-24T13:00:00+05:30');
    const p3 = new Date('2026-12-24T18:05:00+05:30');
    const res = service.interpretPunchesForShift(resolvedDayContext, [
      { id: 'p1', punchTimestamp: p1 }, // early check-in
      { id: 'p2', punchTimestamp: p2 }, // break
      { id: 'p3', punchTimestamp: p3 }, // check-out
    ]);

    expect(res.status).toBe('INTERPRETED');
    expect(res.checkInTimestamp).toBe(p1.toISOString());
    expect(res.checkOutTimestamp).toBe(p3.toISOString());
    expect(res.breakPunches).toEqual([p2.toISOString()]);
    expect(res.flags).toContain('EARLY_CHECK_IN');
    expect(res.missingCheckIn).toBe(false);
    expect(res.missingCheckOut).toBe(false);
  });

  it('2. flags early check-out for HR review and late check-in', () => {
    const res = service.interpretPunchesForShift(resolvedDayContext, [
      { id: 'p1', punchTimestamp: new Date('2026-12-24T09:20:00+05:30') }, // late check-in
      { id: 'p2', punchTimestamp: new Date('2026-12-24T17:15:00+05:30') }, // early check-out
    ]);

    expect(res.flags).toContain('LATE_CHECK_IN');
    expect(res.flags).toContain('EARLY_CHECK_OUT_HR_REVIEW');
    expect(res.needsHrReview).toBe(true);
  });

  it('3. flags duplicate rapid punches within 2 minutes', () => {
    const res = service.interpretPunchesForShift(resolvedDayContext, [
      { id: 'p1', punchTimestamp: new Date('2026-12-24T09:00:00.000Z') },
      { id: 'p2', punchTimestamp: new Date('2026-12-24T09:01:00.000Z') }, // duplicate
      { id: 'p3', punchTimestamp: new Date('2026-12-24T18:00:00.000Z') },
    ]);

    expect(res.duplicateOrUnexplainedPunches).toEqual(['2026-12-24T09:01:00.000Z']);
    expect(res.flags).toContain('HAS_DUPLICATE_OR_UNEXPLAINED_PUNCHES');
    expect(res.needsHrReview).toBe(true);
  });

  it('4. identifies missing check-out when only one punch exists', () => {
    const res = service.interpretPunchesForShift(resolvedDayContext, [
      { id: 'p1', punchTimestamp: new Date('2026-12-24T09:00:00.000Z') },
    ]);

    expect(res.missingCheckIn).toBe(false);
    expect(res.missingCheckOut).toBe(true);
    expect(res.flags).toContain('MISSING_CHECK_OUT');
    expect(res.needsHrReview).toBe(true);
  });

  it('5. returns NO_PUNCHES without marking Absent when no punches exist', () => {
    const res = service.interpretPunchesForShift(resolvedDayContext, []);

    expect(res.status).toBe('NO_PUNCHES');
    expect(res.missingCheckIn).toBe(true);
    expect(res.missingCheckOut).toBe(true);
    expect(res.flags).toContain('NO_VALID_PUNCHES');
  });
});
