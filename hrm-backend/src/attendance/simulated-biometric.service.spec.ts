import { ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulatedBiometricService } from './simulated-biometric.service.js';

describe('SimulatedBiometricService', () => {
  const mockPrisma = {
    employee: { findUnique: vi.fn() },
    shiftAuditLog: { create: vi.fn(), findMany: vi.fn() },
  };
  const mockShiftResolution = {
    resolveForPunch: vi.fn(),
  };
  const mockPunchInterpretation = {
    interpretPunchesForShift: vi.fn(),
  };
  const mockAttendanceCalculation = {
    calculate: vi.fn(),
  };
  const mockCalendarLeave = {
    evaluate: vi.fn(),
  };
  const mockOvertimeEligibility = {
    prepareOvertimeInput: vi.fn(),
  };

  let service: SimulatedBiometricService;

  const hrActor = {
    id: 'user-hr',
    username: 'hr_admin',
    category: 'HR',
  } as never;

  const supActor = {
    id: 'user-sup',
    username: 'sup_prod',
    category: 'SUPERVISOR',
  } as never;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new SimulatedBiometricService(
      mockPrisma as never,
      mockShiftResolution as never,
      mockPunchInterpretation as never,
      mockAttendanceCalculation as never,
      mockCalendarLeave as never,
      mockOvertimeEligibility as never,
    );
  });

  it('rejects non-HR users from submitting simulated punches', async () => {
    await expect(
      service.submitSimulatedPunch(supActor, {
        employeeId: 'emp-1',
        punchTimestamp: '2026-12-24T09:00:00.000Z',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('stores raw simulated punch, preserves timestamp, records HR actor, and invokes Step A Shift Resolution', async () => {
    mockPrisma.employee.findUnique.mockResolvedValue({
      id: 'emp-1',
      employeeCode: 'EMP-1001',
      firstName: 'Asha',
      lastName: 'Rao',
    });
    mockShiftResolution.resolveForPunch.mockResolvedValue({
      status: 'RESOLVED',
      employee: {
        id: 'emp-1',
        employeeCode: 'EMP-1001',
        firstName: 'Asha',
        lastName: 'Rao',
        departmentId: 'dept-prod',
      },
      originalTimestamp: new Date('2026-12-24T09:05:00.000Z'),
      workDate: new Date('2026-12-24T00:00:00.000Z'),
      assignmentSource: 'INDIVIDUAL',
      assignment: { id: 'assign-1', effectiveFrom: new Date('2026-12-01'), effectiveTo: null },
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
    });
    mockPrisma.shiftAuditLog.findMany.mockResolvedValue([]);
    mockPrisma.shiftAuditLog.create.mockResolvedValue({
      id: 'audit-1',
      createdAt: new Date('2026-12-24T09:06:00.000Z'),
    });

    const result = await service.submitSimulatedPunch(hrActor, {
      employeeId: 'emp-1',
      biometricPin: 'PIN-1001',
      punchTimestamp: '2026-12-24T09:05:00.000Z',
      verificationMode: 'MANUAL_SIMULATION',
      reference: 'Sim test',
    });

    expect(result.source).toBe('SIMULATED_DEVICE');
    expect(result.enteredById).toBe('user-hr');
    expect(result.punchTimestamp).toBe('2026-12-24T09:05:00.000Z');
    expect(result.processingStatus).toBe('SHIFT_RESOLVED');
    expect(mockShiftResolution.resolveForPunch).toHaveBeenCalledWith(
      'emp-1',
      new Date('2026-12-24T09:05:00.000Z'),
    );
  });
});
