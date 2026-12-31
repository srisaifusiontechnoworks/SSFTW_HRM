import { ForbiddenException, NotFoundException } from '@nestjs/common';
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
    const res = await service.getMyShifts(empActor, new Date('2026-12-24T22:00:00+05:30'));
    expect(res.todayShift?.id).toBe('a-night-1');
    expect(res.shiftHistory).toHaveLength(0);
  });

  it('4. single-day overnight shift after midnight (before 02:30 IST) remains in todayShift', async () => {
    mockPrisma.shiftAssignmentRecord.findMany.mockResolvedValue([singleDayNight]);
    const res = await service.getMyShifts(empActor, new Date('2026-12-25T01:30:00+05:30'));
    expect(res.todayShift?.id).toBe('a-night-1');
    expect(res.shiftHistory).toHaveLength(0);
  });

  it('5. single-day overnight shift at exact end boundary (02:30 IST) and after moves to shiftHistory', async () => {
    mockPrisma.shiftAssignmentRecord.findMany.mockResolvedValue([singleDayNight]);
    const atEnd = await service.getMyShifts(empActor, new Date('2026-12-25T02:30:00+05:30'));
    expect(atEnd.todayShift).toBeNull();
    expect(atEnd.shiftHistory.map((h) => h.id)).toEqual(['a-night-1']);
  });

  it('6. excludes deactivated shifts, strips CEO/approval notes from ESS response, and blocks EMPLOYEE from listAssignments', async () => {
    mockPrisma.employee.findUnique.mockResolvedValue({ id: 'emp-1', departmentId: 'dept-1' });
    const today = new Date().toISOString().slice(0, 10);
    mockPrisma.shiftAssignmentRecord.findMany.mockResolvedValue([
      {
        id: 'a-ceo-approved',
        employeeId: 'emp-1',
        effectiveFrom: new Date(`${today}T00:00:00.000Z`),
        effectiveTo: null,
        isActive: true,
        assignedByRole: 'PPC',
        notes: 'Approved by CEO: secret internal note',
        assignedBy: {
          username: 'CEO-001',
          category: 'CEO',
          employee: { firstName: 'Boss', lastName: 'CEO' },
        },
        shift: {
          id: 's1',
          code: 'GEN',
          name: 'General',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          isDefault: false,
          isActive: true,
        },
      },
      {
        id: 'a-deactivated',
        employeeId: 'emp-1',
        effectiveFrom: new Date(`${today}T00:00:00.000Z`),
        effectiveTo: null,
        isActive: true,
        assignedByRole: 'PPC',
        assignedBy: { username: 'ppc_user', category: 'PPC', employee: null },
        shift: {
          id: 's-off',
          code: 'OLD',
          name: 'Old Shift',
          startTime: '08:00',
          endTime: '17:00',
          isOvernight: false,
          isDefault: false,
          isActive: false,
        },
      },
    ]);

    const res = await service.getMyShifts(empActor);
    expect(res.todayShift?.id).toBe('a-ceo-approved');
    expect(res.todayShift?.assignedByName).toBe('PPC');
    expect((res.todayShift as Record<string, unknown>)?.notes).toBeUndefined();
    expect((res.todayShift as Record<string, unknown>)?.assignedBy).toBeUndefined();
    expect((res.todayShift as Record<string, unknown>)?.employeeId).toBeUndefined();
    expect(res.assignments.map((a) => a.id)).toEqual(['a-ceo-approved']);

    await expect(service.listAssignments({}, empActor)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('normalizes PostgreSQL IST-midnight DATE values (18:30:00.000Z) to IST YYYY-MM-DD for todayShift and upcomingShifts', async () => {
    const dec29IstNow = new Date('2026-12-29T10:00:00+05:30');
    mockPrisma.shiftAssignmentRecord.findMany.mockResolvedValue([
      {
        id: 'a-pg-today',
        effectiveFrom: new Date('2026-12-28T18:30:00.000Z'), // 2026-12-29 IST
        effectiveTo: new Date('2026-12-28T18:30:00.000Z'),   // 2026-12-29 IST
        isActive: true,
        assignedByRole: 'PPC',
        assignedBy: { username: 'ppc', category: 'PPC', employee: null },
        shift: {
          id: 'sh-1',
          code: 'SSW009',
          name: 'ppc9',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          isDefault: false,
          isActive: true,
        },
      },
      {
        id: 'a-pg-upcoming',
        effectiveFrom: new Date('2026-12-29T18:30:00.000Z'), // 2026-12-30 IST
        effectiveTo: new Date('2026-12-29T18:30:00.000Z'),   // 2026-12-30 IST
        isActive: true,
        assignedByRole: 'PPC',
        assignedBy: { username: 'ppc', category: 'PPC', employee: null },
        shift: {
          id: 'sh-2',
          code: 'SSW010',
          name: 'ppc10',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          isDefault: false,
          isActive: true,
        },
      },
      {
        id: 'a-pg-past',
        effectiveFrom: new Date('2026-12-27T18:30:00.000Z'), // 2026-12-28 IST
        effectiveTo: new Date('2026-12-27T18:30:00.000Z'),   // 2026-12-28 IST
        isActive: true,
        assignedByRole: 'PPC',
        assignedBy: { username: 'ppc', category: 'PPC', employee: null },
        shift: {
          id: 'sh-3',
          code: 'SSW007',
          name: 'ppc7',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          isDefault: false,
          isActive: true,
        },
      },
    ]);

    const res = await service.getMyShifts(empActor, dec29IstNow);
    expect(res.todayShift?.id).toBe('a-pg-today');
    expect(res.todayShift?.effectiveFrom).toBe('2026-12-29');
    expect(res.todayShift?.effectiveTo).toBe('2026-12-29');
    expect(res.upcomingShifts.map((u) => u.id)).toEqual(['a-pg-upcoming']);
    expect(res.upcomingShifts[0].effectiveFrom).toBe('2026-12-30');
    expect(res.shiftHistory.map((h) => h.id)).toEqual(['a-pg-past']);
    expect(res.shiftHistory[0].effectiveFrom).toBe('2026-12-28');
  });
});
