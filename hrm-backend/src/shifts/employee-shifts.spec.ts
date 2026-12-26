import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ShiftsService } from './shifts.service.js';

describe('ShiftsService.getMyShifts (Employee Shift Page)', () => {
  const mockPrisma = {
    employee: { findUnique: vi.fn() },
    shiftAssignmentRecord: { findMany: vi.fn() },
    employeeShiftRotation: { findMany: vi.fn() },
    shiftDefinition: { findFirst: vi.fn() },
  };

  let service: ShiftsService;

  const empActor = { id: 'user-emp-1', username: 'EMP-1001', category: 'EMPLOYEE' } as never;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ShiftsService(mockPrisma as never);
    mockPrisma.employeeShiftRotation.findMany.mockResolvedValue([]);
    mockPrisma.shiftDefinition.findFirst.mockResolvedValue(null);
  });

  it('1. classifies todayShift, upcomingShifts, and shiftHistory with actual assigner name', async () => {
    mockPrisma.employee.findUnique.mockResolvedValue({ id: 'emp-1', departmentId: 'dept-1' });
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    mockPrisma.shiftAssignmentRecord.findMany.mockResolvedValue([
      {
        id: 'a-today',
        effectiveFrom: new Date(`${today}T00:00:00.000Z`),
        effectiveTo: null,
        isActive: true,
        assignedByRole: 'PPC',
        assignedBy: { username: 'ppc_user', employee: { firstName: 'Kiran', lastName: 'PPC' } },
        shift: { id: 's1', code: 'GEN', name: 'General', startTime: '09:00', endTime: '18:00', isOvernight: false },
      },
      {
        id: 'a-upcoming',
        effectiveFrom: new Date(`${tomorrow}T00:00:00.000Z`),
        effectiveTo: null,
        isActive: true,
        assignedByRole: 'SUPERVISOR',
        assignedBy: { username: 'sup_user', employee: { firstName: 'Ravi', lastName: 'Sup' } },
        shift: { id: 's2', code: 'NIGHT', name: 'Night', startTime: '18:00', endTime: '02:30', isOvernight: true },
      },
      {
        id: 'a-past',
        effectiveFrom: new Date(`${yesterday}T00:00:00.000Z`),
        effectiveTo: new Date(`${yesterday}T00:00:00.000Z`),
        isActive: false,
        assignedByRole: 'PPC',
        assignedBy: { username: 'ppc_user', employee: { firstName: 'Kiran', lastName: 'PPC' } },
        shift: { id: 's1', code: 'GEN', name: 'General', startTime: '09:00', endTime: '18:00', isOvernight: false },
      },
    ]);

    const res = await service.getMyShifts(empActor);

    expect(mockPrisma.employee.findUnique).toHaveBeenCalledWith({
      where: { userId: 'user-emp-1' },
      select: { id: true, departmentId: true },
    });
    expect(res.todayShift?.id).toBe('a-today');
    expect(res.todayShift?.assignedByName).toBe('Kiran PPC');
    expect(res.upcomingShifts).toHaveLength(1);
    expect(res.upcomingShifts[0].assignedByName).toBe('Ravi Sup');
    expect(res.shiftHistory).toHaveLength(1);
    expect(res.shiftHistory[0].id).toBe('a-past');
  });

  it('2. throws NotFoundException if authenticated user has no linked employee profile', async () => {
    mockPrisma.employee.findUnique.mockResolvedValue(null);
    await expect(service.getMyShifts(empActor)).rejects.toThrow(NotFoundException);
  });
});

describe('ShiftsService.getMyShifts — Overnight Spillover Regression Tests', () => {
  const mockPrisma = {
    employee: { findUnique: vi.fn() },
    shiftAssignmentRecord: { findMany: vi.fn() },
    employeeShiftRotation: { findMany: vi.fn() },
    shiftDefinition: { findFirst: vi.fn() },
  };
  const service = new ShiftsService(mockPrisma as never);
  const empActor = { id: 'user-emp-1', username: 'EMP-1001', category: 'EMPLOYEE' } as never;

  const singleDayNight = {
    id: 'a-night-1',
    effectiveFrom: new Date('2026-12-24T00:00:00.000Z'),
    effectiveTo: new Date('2026-12-24T00:00:00.000Z'),
    isActive: true,
    assignedByRole: 'PPC',
    assignedBy: { username: 'ppc', employee: { firstName: 'Kiran', lastName: 'PPC' } },
    shift: { id: 's2', code: 'NIGHT', name: 'Night', startTime: '18:00', endTime: '02:30', isOvernight: true },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.employee.findUnique.mockResolvedValue({ id: 'emp-1', departmentId: 'dept-1' });
    mockPrisma.employeeShiftRotation.findMany.mockResolvedValue([]);
    mockPrisma.shiftDefinition.findFirst.mockResolvedValue(null);
  });

  it('3. single-day overnight shift before midnight stays in todayShift', async () => {
    mockPrisma.shiftAssignmentRecord.findMany.mockResolvedValue([singleDayNight]);
    const res = await service.getMyShifts(empActor, new Date('2026-12-24T22:00:00.000Z'));
    expect(res.todayShift?.id).toBe('a-night-1');
    expect(res.shiftHistory).toHaveLength(0);
  });

  it('4. single-day overnight shift after midnight (before 02:30) remains in todayShift', async () => {
    mockPrisma.shiftAssignmentRecord.findMany.mockResolvedValue([singleDayNight]);
    const res = await service.getMyShifts(empActor, new Date('2026-12-25T01:30:00.000Z'));
    expect(res.todayShift?.id).toBe('a-night-1');
    expect(res.shiftHistory).toHaveLength(0);
  });

  it('5. single-day overnight shift at exact end boundary (02:30) and after moves to shiftHistory', async () => {
    mockPrisma.shiftAssignmentRecord.findMany.mockResolvedValue([singleDayNight]);
    const atEnd = await service.getMyShifts(empActor, new Date('2026-12-25T02:30:00.000Z'));
    expect(atEnd.todayShift).toBeNull();
    expect(atEnd.shiftHistory.map((h) => h.id)).toEqual(['a-night-1']);
  });
});
