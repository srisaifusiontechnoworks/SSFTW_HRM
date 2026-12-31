import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AttendanceStatus, PunchSource, PunchType, UserCategory, UserStatus } from '../generated/prisma/client.js';
import { AttendanceCalculationService } from './attendance-calculation.service.js';
import { AttendanceIngestionService } from './attendance-ingestion.service.js';
import { CalendarAndLeaveEvaluationService } from './calendar-leave-evaluation.service.js';
import { OvertimeEligibilityService } from './overtime-eligibility.service.js';
import { PunchInterpretationService } from './punch-interpretation.service.js';
import { ShiftResolutionService } from './shift-resolution.service.js';

describe('AttendanceIngestionService — Fix 2 Biometric-Ready Pipeline', () => {
  const prismaMock = {
    employee: { findUnique: vi.fn() },
    shiftAssignmentRecord: { findMany: vi.fn() },
    shiftDefinition: { findMany: vi.fn() },
    attendance: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    attendancePunch: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
    systemSetting: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  };

  const mockCalLeave = {
    evaluate: vi.fn().mockResolvedValue({
      workDate: '2026-12-27',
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
      workDate: '2026-12-27',
      isOvertimeEligible: true,
    }),
  };

  let service: AttendanceIngestionService;

  const hrActor = { id: 'u-hr', username: 'HR-1', category: UserCategory.HR } as never;

  beforeEach(() => {
    vi.clearAllMocks();
    const shiftRes = new ShiftResolutionService(prismaMock as never);
    const punchInterp = new PunchInterpretationService();
    const calc = new AttendanceCalculationService(prismaMock as never);
    service = new AttendanceIngestionService(
      prismaMock as never,
      shiftRes,
      punchInterp,
      calc,
      mockCalLeave as unknown as CalendarAndLeaveEvaluationService,
      mockOvertime as unknown as OvertimeEligibilityService,
    );
    prismaMock.$transaction.mockImplementation(async (cb) => cb(prismaMock));
    prismaMock.employee.findUnique.mockResolvedValue({
      id: 'emp-1',
      employeeCode: 'EMP-1001',
      departmentId: 'dept-1',
      user: { status: UserStatus.ACTIVE },
    });
    prismaMock.attendancePunch.findUnique.mockResolvedValue(null);
    prismaMock.attendancePunch.findFirst.mockResolvedValue(null);
    prismaMock.attendancePunch.findMany.mockResolvedValue([]);
    prismaMock.systemSetting.findUnique.mockResolvedValue(null);
    prismaMock.attendance.findUnique.mockResolvedValue(null);
    prismaMock.attendance.create.mockImplementation(async ({ data }) => ({
      id: 'att-1',
      ...data,
    }));
    prismaMock.attendance.update.mockImplementation(async ({ data }) => ({
      id: 'att-1',
      ...data,
    }));
    prismaMock.attendancePunch.create.mockImplementation(async ({ data }) => ({
      id: 'punch-1',
      ...data,
    }));
  });

  it('1. preserves raw punch and flags SHIFT_NOT_ASSIGNED when no shift is assigned', async () => {
    prismaMock.shiftAssignmentRecord.findMany.mockResolvedValue([]);
    prismaMock.shiftDefinition.findMany.mockResolvedValue([]);

    const ts = new Date('2026-12-27T09:05:00+05:30');
    const res = await service.ingestRawPunch(
      {
        employeeId: 'emp-1',
        punchTimestamp: ts,
        source: PunchSource.MANUAL,
        punchType: PunchType.CHECK_IN,
      },
      hrActor,
    );

    expect(res.exception).toBe('SHIFT_NOT_ASSIGNED');
    expect(res.attendanceCalculation).toBeNull();
    expect(res.punch.punchTime.toISOString()).toBe(ts.toISOString());
    expect((res.attendance as { notes: string }).notes).toContain('[SHIFT_NOT_ASSIGNED]');
  });

  it('2. processes assigned-shift biometric punch without punchType through full pipeline', async () => {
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

    const ts = new Date('2026-12-27T09:15:00+05:30');
    const res = await service.ingestRawPunch({
      employeeId: 'emp-1',
      punchTimestamp: ts,
      source: PunchSource.BIOMETRIC,
      deviceId: 'ZK-01',
      externalEventId: 'evt-100',
    });

    expect(res.exception).toBeNull();
    expect(res.punch.punchType).toBe(PunchType.CHECK_IN);
    expect(res.punch.source).toBe(PunchSource.BIOMETRIC);
    expect(res.attendanceCalculation?.lateCheckInMinutes).toBe(15);
    expect(mockCalLeave.evaluate).toHaveBeenCalledTimes(1);
    expect(mockOvertime.prepareOvertimeInput).toHaveBeenCalledTimes(1);
    expect(res.calendarLeaveEvaluation?.effectiveOutcome).toBe('ATTENDANCE');
    expect(res.overtimeIntegration).toBeTruthy();
  });

  it('3. flags AMBIGUOUS_SHIFT when multiple active shifts exist and rejects duplicates', async () => {
    prismaMock.shiftAssignmentRecord.findMany.mockResolvedValue([
      { id: 'a1', shift: { isActive: true } },
      { id: 'a2', shift: { isActive: true } },
    ]);

    const ts = new Date('2026-12-27T09:00:00+05:30');
    const res = await service.ingestRawPunch(
      { employeeId: 'emp-1', punchTimestamp: ts, source: PunchSource.MANUAL, punchType: PunchType.CHECK_IN },
      hrActor,
    );
    expect(res.exception).toBe('AMBIGUOUS_SHIFT');

    prismaMock.attendancePunch.findUnique.mockResolvedValueOnce({ id: 'existing' });
    await expect(
      service.ingestRawPunch(
        { employeeId: 'emp-1', punchTimestamp: ts, source: PunchSource.MANUAL, punchType: PunchType.CHECK_IN },
        hrActor,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('4. HR manual check-in uses saved 15-min SystemSetting grace period (09:10/09:15 On Time, 09:16/09:30 Late)', async () => {
    prismaMock.systemSetting.findUnique.mockResolvedValue({
      key: 'ATTENDANCE_COMPANY_GRACE_PERIOD',
      value: { gracePeriodMinutes: 15 },
    });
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

    const cases = [
      { hhmm: '09:10', expectedStatus: AttendanceStatus.PRESENT, expectedLate: 0 },
      { hhmm: '09:15', expectedStatus: AttendanceStatus.PRESENT, expectedLate: 0 },
      { hhmm: '09:16', expectedStatus: AttendanceStatus.LATE, expectedLate: 16 },
      { hhmm: '09:30', expectedStatus: AttendanceStatus.LATE, expectedLate: 30 },
    ];

    for (const c of cases) {
      const res = await service.ingestRawPunch(
        {
          employeeId: 'emp-1',
          punchTimestamp: new Date(`2026-12-28T${c.hhmm}:00+05:30`),
          source: PunchSource.MANUAL,
          punchType: PunchType.CHECK_IN,
        },
        hrActor,
      );
      expect((res.attendance as { status: AttendanceStatus }).status).toBe(c.expectedStatus);
      expect(res.attendanceCalculation?.lateCheckInMinutes).toBe(c.expectedLate);
    }
  });

  it('5. Four consecutive HR manual CHECK_IN submissions (09:00, 10:00, 11:00, 12:00) persist 4 raw CHECK_IN punches without biometric inference or fabricated checkOut', async () => {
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

    const interpretSpy = vi.spyOn(
      PunchInterpretationService.prototype,
      'interpretPunchesForShift',
    );
    const savedPunches: Array<{ id: string; punchTime: Date; punchType: PunchType; source: PunchSource }> = [];
    prismaMock.attendancePunch.create.mockImplementation(async ({ data }) => {
      const rec = { id: `p-${savedPunches.length + 1}`, ...data };
      savedPunches.push(rec);
      return rec;
    });

    const times = ['09:00', '10:00', '11:00', '12:00'].map(
      (hhmm) => new Date(`2026-12-28T${hhmm}:00+05:30`),
    );

    let lastRes;
    for (const ts of times) {
      prismaMock.attendancePunch.findMany.mockResolvedValueOnce([...savedPunches]);
      lastRes = await service.ingestRawPunch(
        {
          employeeId: 'emp-1',
          punchTimestamp: ts,
          source: PunchSource.MANUAL,
          punchType: PunchType.CHECK_IN,
        },
        hrActor,
      );
    }

    expect(savedPunches).toHaveLength(4);
    expect(savedPunches.every((p) => p.punchType === PunchType.CHECK_IN)).toBe(true);
    expect(savedPunches.every((p) => p.source === PunchSource.MANUAL)).toBe(true);
    expect((lastRes?.attendance as { checkIn: Date | null }).checkIn).toEqual(times[0]);
    expect((lastRes?.attendance as { checkOut: Date | null }).checkOut).toBeNull();
    expect(interpretSpy).not.toHaveBeenCalled();
    interpretSpy.mockRestore();
  });

  it('6. Three consecutive HR manual CHECK_OUT submissions (17:00, 17:30, 18:00) persist 3 raw CHECK_OUT punches without fabricated checkIn', async () => {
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

    const interpretSpy = vi.spyOn(
      PunchInterpretationService.prototype,
      'interpretPunchesForShift',
    );
    const savedPunches: Array<{ id: string; punchTime: Date; punchType: PunchType; source: PunchSource }> = [];
    prismaMock.attendancePunch.create.mockImplementation(async ({ data }) => {
      const rec = { id: `p-${savedPunches.length + 1}`, ...data };
      savedPunches.push(rec);
      return rec;
    });

    const times = ['17:00', '17:30', '18:00'].map(
      (hhmm) => new Date(`2026-12-28T${hhmm}:00+05:30`),
    );

    let lastRes;
    for (const ts of times) {
      prismaMock.attendancePunch.findMany.mockResolvedValueOnce([...savedPunches]);
      lastRes = await service.ingestRawPunch(
        {
          employeeId: 'emp-1',
          punchTimestamp: ts,
          source: PunchSource.MANUAL,
          punchType: PunchType.CHECK_OUT,
        },
        hrActor,
      );
    }

    expect(savedPunches).toHaveLength(3);
    expect(savedPunches.every((p) => p.punchType === PunchType.CHECK_OUT)).toBe(true);
    expect(savedPunches.every((p) => p.source === PunchSource.MANUAL)).toBe(true);
    expect((lastRes?.attendance as { checkIn: Date | null }).checkIn).toBeNull();
    expect((lastRes?.attendance as { checkOut: Date | null }).checkOut).toEqual(times[2]);
    expect(interpretSpy).not.toHaveBeenCalled();
    interpretSpy.mockRestore();
  });

  it('7. Switching HR manual selection (09:00 CHECK_IN then 18:00 CHECK_OUT) preserves each raw punch type', async () => {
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

    const interpretSpy = vi.spyOn(
      PunchInterpretationService.prototype,
      'interpretPunchesForShift',
    );
    const savedPunches: Array<{ id: string; punchTime: Date; punchType: PunchType; source: PunchSource }> = [];
    prismaMock.attendancePunch.create.mockImplementation(async ({ data }) => {
      const rec = { id: `p-${savedPunches.length + 1}`, ...data };
      savedPunches.push(rec);
      return rec;
    });

    const inTs = new Date('2026-12-28T09:00:00+05:30');
    const outTs = new Date('2026-12-28T18:00:00+05:30');

    prismaMock.attendancePunch.findMany.mockResolvedValueOnce([]);
    await service.ingestRawPunch(
      {
        employeeId: 'emp-1',
        punchTimestamp: inTs,
        source: PunchSource.MANUAL,
        punchType: PunchType.CHECK_IN,
      },
      hrActor,
    );

    prismaMock.attendancePunch.findMany.mockResolvedValueOnce([...savedPunches]);
    const resOut = await service.ingestRawPunch(
      {
        employeeId: 'emp-1',
        punchTimestamp: outTs,
        source: PunchSource.MANUAL,
        punchType: PunchType.CHECK_OUT,
      },
      hrActor,
    );

    expect(savedPunches).toHaveLength(2);
    expect(savedPunches[0].punchType).toBe(PunchType.CHECK_IN);
    expect(savedPunches[1].punchType).toBe(PunchType.CHECK_OUT);
    expect((resOut.attendance as { checkIn: Date | null }).checkIn).toEqual(inTs);
    expect((resOut.attendance as { checkOut: Date | null }).checkOut).toEqual(outTs);
    expect(interpretSpy).not.toHaveBeenCalled();
    interpretSpy.mockRestore();
  });

  it('8. Biometric Simulation punches continue using automatic earliest CHECK_IN / latest CHECK_OUT interpretation', async () => {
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

    const interpretSpy = vi.spyOn(
      PunchInterpretationService.prototype,
      'interpretPunchesForShift',
    );
    const bioIn = new Date('2026-12-28T09:05:00+05:30');
    const bioOut = new Date('2026-12-28T18:05:00+05:30');
    prismaMock.attendancePunch.findMany.mockResolvedValueOnce([
      { id: 'p1', punchTime: bioIn, punchType: PunchType.CHECK_IN, source: PunchSource.BIOMETRIC },
      { id: 'p2', punchTime: bioOut, punchType: PunchType.CHECK_OUT, source: PunchSource.BIOMETRIC },
    ]);

    const res = await service.ingestRawPunch(
      {
        employeeId: 'emp-1',
        punchTimestamp: bioOut,
        source: PunchSource.BIOMETRIC,
        deviceId: 'BIO-DEV-1',
      },
      hrActor,
    );
    expect(interpretSpy).toHaveBeenCalledTimes(1);
    expect(res.punch.punchType).toBe(PunchType.CHECK_OUT);
    expect((res.attendance as { checkIn: Date | null }).checkIn).toEqual(bioIn);
    expect((res.attendance as { checkOut: Date | null }).checkOut).toEqual(bioOut);
    interpretSpy.mockRestore();
  });
});
