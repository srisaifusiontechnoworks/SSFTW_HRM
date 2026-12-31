import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ShiftResolutionService } from './shift-resolution.service.js';

describe('ShiftResolutionService', () => {
  const mockPrisma = {
    employee: { findUnique: vi.fn() },
    shiftAssignmentRecord: { findMany: vi.fn() },
    shiftDefinition: { findMany: vi.fn() },
  };

  let service: ShiftResolutionService;

  const baseEmployee = {
    id: 'emp-1',
    employeeCode: 'EMP-1001',
    firstName: 'Asha',
    lastName: 'Rao',
    departmentId: 'dept-prod',
  };

  const dayShift = {
    id: 'shift-gen',
    code: 'GEN',
    name: 'General',
    shiftType: 'GENERAL',
    startTime: '09:00',
    endTime: '18:00',
    isOvernight: false,
    paidBreakMinutes: 45,
    isActive: true,
    isDefault: false,
  };

  const nightShift = {
    id: 'shift-night',
    code: 'NIGHT',
    name: 'Night',
    shiftType: 'NIGHT',
    startTime: '18:00',
    endTime: '02:30',
    isOvernight: true,
    paidBreakMinutes: 30,
    isActive: true,
    isDefault: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ShiftResolutionService(mockPrisma as never);
    mockPrisma.employee.findUnique.mockResolvedValue(baseEmployee);
    mockPrisma.shiftAssignmentRecord.findMany.mockResolvedValue([]);
    mockPrisma.shiftDefinition.findMany.mockResolvedValue([]);
  });

  it('1. resolves an individual day-shift assignment and preserves timestamp & break config', async () => {
    const punch = new Date('2026-12-24T09:05:00.000Z');
    mockPrisma.shiftAssignmentRecord.findMany.mockResolvedValue([
      {
        id: 'assign-1',
        effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
        effectiveTo: null,
        shift: dayShift,
      },
    ]);

    const res = await service.resolveForPunch('emp-1', punch);

    expect(res.status).toBe('RESOLVED');
    expect(res.assignmentSource).toBe('INDIVIDUAL');
    expect(res.workDate?.toISOString().slice(0, 10)).toBe('2026-12-24');
    expect(res.originalTimestamp).toBe(punch);
    expect(res.shift?.paidBreakMinutes).toBe(45);
    expect(res.shift?.startTime).toBe('09:00');
    expect(res.shift?.endTime).toBe('18:00');
  });

  it('2. resolves an individual night-shift assignment on its starting work date', async () => {
    const punch = new Date('2026-12-24T18:02:00.000Z');
    mockPrisma.shiftAssignmentRecord.findMany
      .mockResolvedValueOnce([]) // previousDate
      .mockResolvedValueOnce([
        {
          id: 'assign-2',
          effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
          effectiveTo: null,
          shift: nightShift,
        },
      ]);

    const res = await service.resolveForPunch('emp-1', punch);

    expect(res.status).toBe('RESOLVED');
    expect(res.assignmentSource).toBe('INDIVIDUAL');
    expect(res.workDate?.toISOString().slice(0, 10)).toBe('2026-12-24');
    expect(res.shift?.isOvernight).toBe(true);
    expect(res.shift?.paidBreakMinutes).toBe(30);
  });

  it('3. resolves applicable default shift when no individual assignment exists', async () => {
    const punch = new Date('2026-12-24T09:00:00.000Z');
    mockPrisma.shiftDefinition.findMany.mockResolvedValue([
      { ...dayShift, isDefault: true },
    ]);

    const res = await service.resolveForPunch('emp-1', punch);

    expect(res.status).toBe('RESOLVED');
    expect(res.assignmentSource).toBe('DEFAULT');
    expect(res.assignment).toBeNull();
    expect(res.shift?.code).toBe('GEN');
  });

  it('4. associates overnight post-midnight punch with the shift starting work date', async () => {
    const punch = new Date('2026-12-25T02:15:00+05:30');
    mockPrisma.shiftAssignmentRecord.findMany.mockResolvedValueOnce([
      {
        id: 'assign-2',
        effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
        effectiveTo: null,
        shift: nightShift,
      },
    ]);

    const res = await service.resolveForPunch('emp-1', punch);

    expect(res.status).toBe('RESOLVED');
    expect(res.workDate?.toISOString().slice(0, 10)).toBe('2026-12-24');
    expect(res.shift?.code).toBe('NIGHT');
  });

  it('5. returns UNASSIGNED when employee has neither individual nor default shift', async () => {
    const punch = new Date('2026-12-24T09:00:00.000Z');

    const res = await service.resolveForPunch('emp-1', punch);

    expect(res.status).toBe('UNASSIGNED');
    expect(res.shift).toBeNull();
    expect(res.workDate).toBeNull();
  });

  it('6. returns AMBIGUOUS when multiple active assignments exist for the work date', async () => {
    const punch = new Date('2026-12-24T09:00:00.000Z');
    mockPrisma.shiftAssignmentRecord.findMany
      .mockResolvedValueOnce([]) // previousDate
      .mockResolvedValueOnce([
        { id: 'a1', effectiveFrom: new Date('2026-12-01'), effectiveTo: null, shift: dayShift },
        { id: 'a2', effectiveFrom: new Date('2026-12-01'), effectiveTo: null, shift: nightShift },
      ]);

    const res = await service.resolveForPunch('emp-1', punch);

    expect(res.status).toBe('AMBIGUOUS');
    expect(res.shift).toBeNull();
  });

  it('7. throws NotFoundException when employee does not exist', async () => {
    mockPrisma.employee.findUnique.mockResolvedValue(null);
    await expect(
      service.resolveForPunch('missing', new Date('2026-12-24T09:00:00.000Z')),
    ).rejects.toThrow(NotFoundException);
  });
});
