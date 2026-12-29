import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AttendanceCalculationService } from './attendance-calculation.service.js';
import { PunchInterpretationService } from './punch-interpretation.service.js';
import type { ResolvedShiftContext } from './shift-resolution.service.js';

describe('AttendanceCalculationService (Step C)', () => {
  const interp = new PunchInterpretationService();
  const mockPrisma = {
    shiftAuditLog: { findMany: () => [], findUnique: () => null, create: () => ({}) },
    systemSetting: { findUnique: vi.fn(), upsert: vi.fn() },
    auditLog: { create: vi.fn() },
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
      { id: 'p1', punchTimestamp: new Date('2026-12-24T09:00:00+05:30') },
      { id: 'p2', punchTimestamp: new Date('2026-12-24T18:00:00+05:30') },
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
      { id: 'p1', punchTimestamp: new Date('2026-12-24T09:20:00+05:30') },
      { id: 'p2', punchTimestamp: new Date('2026-12-24T17:30:00+05:30') },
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

  it('7. company-wide grace period: defaults to 0, validates 0..240, logs AuditLog, and blocks non-HR', async () => {
    mockPrisma.systemSetting.findUnique.mockResolvedValueOnce(null);
    expect(await calc.getCompanyGracePeriodMinutes()).toBe(0);

    const hrActor = { id: 'u-hr', username: 'HR-1', category: 'HR' } as never;
    const empActor = { id: 'u-emp', username: 'EMP-1', category: 'EMPLOYEE' } as never;

    await expect(calc.updateCompanyGracePeriod(empActor, 15)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(calc.updateCompanyGracePeriod(hrActor, -1)).rejects.toThrow(
      BadRequestException,
    );
    await expect(calc.updateCompanyGracePeriod(hrActor, 15.5)).rejects.toThrow(
      BadRequestException,
    );
    await expect(calc.updateCompanyGracePeriod(hrActor, 241)).rejects.toThrow(
      BadRequestException,
    );

    mockPrisma.systemSetting.findUnique.mockResolvedValueOnce({
      key: 'ATTENDANCE_COMPANY_GRACE_PERIOD',
      value: { gracePeriodMinutes: 0 },
      updatedAt: new Date(),
      updatedById: 'u-hr',
    });
    mockPrisma.systemSetting.upsert.mockResolvedValueOnce({
      key: 'ATTENDANCE_COMPANY_GRACE_PERIOD',
      value: { gracePeriodMinutes: 240 },
      updatedAt: new Date('2026-12-28T05:00:00.000Z'),
      updatedById: 'u-hr',
    });

    const saved = await calc.updateCompanyGracePeriod(hrActor, 240);
    expect(saved.gracePeriodMinutes).toBe(240);
    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u-hr',
          action: 'ATTENDANCE_GRACE_PERIOD_UPDATED',
          metadata: {
            previousValue: { gracePeriodMinutes: 0 },
            newValue: { gracePeriodMinutes: 240 },
          },
        }),
      }),
    );
  });

  it('8. applies 15-min grace boundary consistently across day, custom, and overnight shifts with late minutes from scheduled start', () => {
    // 09:00 shift: 09:15 is On Time (0 late), 09:16 is Late (16 min from 09:00)
    const onTimeB = interp.interpretPunchesForShift(
      dayShiftCtx,
      [
        { id: 'p1', punchTimestamp: new Date('2026-12-24T09:15:00+05:30') },
        { id: 'p2', punchTimestamp: new Date('2026-12-24T18:00:00+05:30') },
      ],
      15,
    );
    expect(onTimeB.flags).not.toContain('LATE_CHECK_IN');
    const onTimeC = calc.calculate(dayShiftCtx, onTimeB, 15);
    expect(onTimeC.lateCheckInMinutes).toBe(0);
    expect(onTimeC.exceptions).not.toContain('LATE_CHECK_IN');

    const lateB = interp.interpretPunchesForShift(
      dayShiftCtx,
      [
        { id: 'p1', punchTimestamp: new Date('2026-12-24T09:16:00+05:30') },
        { id: 'p2', punchTimestamp: new Date('2026-12-24T18:00:00+05:30') },
      ],
      15,
    );
    expect(lateB.flags).toContain('LATE_CHECK_IN');
    const lateC = calc.calculate(dayShiftCtx, lateB, 15);
    expect(lateC.lateCheckInMinutes).toBe(16);

    // Overnight 18:00 shift: 18:15 is On Time, 18:16 is Late (16 min)
    const nightOnTimeB = interp.interpretPunchesForShift(
      nightShiftCtx,
      [
        { id: 'p1', punchTimestamp: new Date('2026-12-24T18:15:00+05:30') },
        { id: 'p2', punchTimestamp: new Date('2026-12-25T02:30:00+05:30') },
      ],
      15,
    );
    const nightOnTimeC = calc.calculate(nightShiftCtx, nightOnTimeB, 15);
    expect(nightOnTimeC.lateCheckInMinutes).toBe(0);

    const nightLateB = interp.interpretPunchesForShift(
      nightShiftCtx,
      [
        { id: 'p1', punchTimestamp: new Date('2026-12-24T18:16:00+05:30') },
        { id: 'p2', punchTimestamp: new Date('2026-12-25T02:30:00+05:30') },
      ],
      15,
    );
    const nightLateC = calc.calculate(nightShiftCtx, nightLateB, 15);
    expect(nightLateC.lateCheckInMinutes).toBe(16);
  });
});
