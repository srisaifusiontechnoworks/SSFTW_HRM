import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  ShiftChangeStatus,
  ShiftChangeWorkflowKind,
  ShiftType,
  SundayWorkScope,
  SundayWorkStatus,
  UserCategory,
} from '../generated/prisma/client.js';
import { ShiftsService } from './shifts.service.js';

describe('ShiftsService', () => {
  it('allows PPC to create General/Night/Custom shifts and blocks Supervisor', async () => {
    const createShift = vi.fn().mockResolvedValue({
      id: 'sh-1',
      code: 'NIGHT',
      name: 'Night Shift',
      shiftType: ShiftType.NIGHT,
      startTime: '18:00',
      endTime: '02:30',
      isOvernight: true,
      paidBreakMinutes: 30,
      isActive: true,
      isDefault: false,
    });
    const logAudit = vi.fn().mockResolvedValue({});
    const prismaMock = {
      shiftDefinition: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          shiftDefinition: { updateMany: vi.fn(), create: createShift },
          shiftAuditLog: { create: logAudit },
        }),
      ),
    } as any;

    const svc = new ShiftsService(prismaMock);

    await expect(
      svc.createShift({ id: 'u-sup', category: UserCategory.SUPERVISOR } as any, {
        code: 'NIGHT',
        name: 'Night Shift',
        startTime: '18:00',
        endTime: '02:30',
      }),
    ).rejects.toThrow(ForbiddenException);

    const res = await svc.createShift(
      { id: 'u-ppc', category: UserCategory.PPC } as any,
      {
        code: 'NIGHT',
        name: 'Night Shift',
        shiftType: ShiftType.NIGHT,
        startTime: '18:00',
        endTime: '02:30',
        isOvernight: true,
        paidBreakMinutes: 30,
      },
    );
    expect(res.code).toBe('NIGHT');
    expect(res.isOvernight).toBe(true);
    expect(logAudit).toHaveBeenCalledTimes(1);
  });

  it('allows Supervisor initial assignment but blocks direct modification of existing assignment', async () => {
    const createAssignment = vi.fn().mockResolvedValue({
      id: 'asg-1',
      employeeId: 'emp-1',
      shiftId: 'sh-1',
      isActive: true,
    });
    const prismaMock = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({ id: 'emp-1', departmentId: 'dept-1' }),
      },
      shiftDefinition: { findUnique: vi.fn().mockResolvedValue({ id: 'sh-1', isActive: true }) },
      shiftAssignmentRecord: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: 'asg-1', isActive: true }),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          shiftAssignmentRecord: { update: vi.fn(), create: createAssignment },
          shiftMissingAssignmentAlert: { deleteMany: vi.fn() },
          shiftAuditLog: { create: vi.fn() },
        }),
      ),
    } as any;

    const svc = new ShiftsService(prismaMock);
    const sup = {
      id: 'u-sup',
      category: UserCategory.SUPERVISOR,
      departmentScopeIds: ['dept-1'],
    } as any;

    const initial = await svc.assignEmployeeShift(sup, {
      employeeId: 'emp-1',
      shiftId: 'sh-1',
      effectiveFrom: '2026-12-28',
    });
    expect(initial.id).toBe('asg-1');

    await expect(
      svc.assignEmployeeShift(sup, {
        employeeId: 'emp-1',
        shiftId: 'sh-1',
        effectiveFrom: '2026-12-29',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('routes Supervisor change request to PPC and Manager change request through HR -> CEO/CIO with notifications', async () => {
    const createNotif = vi.fn().mockResolvedValue({ count: 2 });
    const createAssign = vi.fn().mockResolvedValue({ id: 'asg-new' });
    const updateReq = vi.fn().mockResolvedValue({
      id: 'req-2',
      status: ShiftChangeStatus.APPROVED,
    });
    const prismaMock = {
      shiftChangeRequest: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: 'req-1',
            workflowKind: ShiftChangeWorkflowKind.SUPERVISOR_TO_PPC,
            status: ShiftChangeStatus.PENDING_PPC,
            employeeId: 'emp-1',
            requestedShiftId: 'sh-2',
            effectiveFrom: new Date('2026-12-28T00:00:00Z'),
            effectiveTo: null,
            reason: 'Line change',
          })
          .mockResolvedValueOnce({
            id: 'req-2',
            workflowKind: ShiftChangeWorkflowKind.MANAGER_TO_HR_EXEC,
            status: ShiftChangeStatus.PENDING_HR,
            employeeId: 'emp-1',
            requestedShiftId: 'sh-2',
            effectiveFrom: new Date('2026-12-28T00:00:00Z'),
            effectiveTo: null,
            reason: 'Dept schedule change',
          })
          .mockResolvedValueOnce({
            id: 'req-2',
            workflowKind: ShiftChangeWorkflowKind.MANAGER_TO_HR_EXEC,
            status: ShiftChangeStatus.PENDING_EXECUTIVE,
            employeeId: 'emp-1',
            requestedShiftId: 'sh-2',
            effectiveFrom: new Date('2026-12-28T00:00:00Z'),
            effectiveTo: null,
            reason: 'Dept schedule change',
          }),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          shiftAssignmentRecord: { updateMany: vi.fn(), create: createAssign },
          shiftChangeRequest: { update: updateReq },
          shiftAuditLog: { create: vi.fn() },
          user: { findMany: vi.fn().mockResolvedValue([{ id: 'u-ppc' }, { id: 'u-sup' }]) },
          notificationOutbox: { createMany: createNotif },
        }),
      ),
    } as any;

    const svc = new ShiftsService(prismaMock);

    await svc.ppcReviewChangeRequest(
      { id: 'u-ppc', category: UserCategory.PPC } as any,
      'req-1',
      'APPROVED',
    );
    expect(createAssign).toHaveBeenCalledTimes(1);

    await svc.hrReviewManagerChangeRequest(
      { id: 'u-hr', category: UserCategory.HR } as any,
      'req-2',
      'APPROVED',
    );

    await svc.executiveReviewManagerChangeRequest(
      { id: 'u-cio', category: UserCategory.CIO } as any,
      'req-2',
      'APPROVED',
    );
    expect(createNotif).toHaveBeenCalledTimes(1);
  });

  it('enforces advance-only Sunday declarations by HR and CEO approval', async () => {
    const svc = new ShiftsService({} as any);
    const hr = { id: 'u-hr', category: UserCategory.HR } as any;

    await expect(
      svc.declareSundayWork(hr, {
        date: '2026-12-20', // past Sunday
        scope: SundayWorkScope.ALL_EMPLOYEES,
        reason: 'Retrospective test',
      }),
    ).rejects.toThrow(BadRequestException);

    const prismaMock = {
      shiftSundayDeclaration: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'sd-1',
          date: new Date('2027-01-03T00:00:00Z'),
          reason: 'Advance dispatch',
          status: SundayWorkStatus.PENDING,
        }),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          shiftSundayDeclaration: {
            update: vi.fn().mockResolvedValue({
              id: 'sd-1',
              status: SundayWorkStatus.APPROVED,
            }),
          },
          shiftAuditLog: { create: vi.fn() },
        }),
      ),
    } as any;

    const svc2 = new ShiftsService(prismaMock);
    const approved = await svc2.reviewSundayDeclaration(
      { id: 'u-ceo', category: UserCategory.CEO } as any,
      'sd-1',
      'APPROVED',
    );
    expect(approved.status).toBe(SundayWorkStatus.APPROVED);
  });

  it('H2: allows authorized updateShift and blocks Supervisor/Employee', async () => {
    const updateFn = vi.fn().mockResolvedValue({
      id: 'sh-1',
      name: 'General Updated',
      startTime: '08:30',
      endTime: '17:30',
      isOvernight: false,
      paidBreakMinutes: 45,
    });
    const svc = new ShiftsService({
      shiftDefinition: { findUnique: vi.fn().mockResolvedValue({ id: 'sh-1', name: 'General' }) },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          shiftDefinition: { updateMany: vi.fn(), update: updateFn },
          shiftAuditLog: { create: vi.fn() },
        }),
      ),
    } as any);

    await expect(
      svc.updateShift({ id: 'u-sup', category: UserCategory.SUPERVISOR } as any, 'sh-1', {
        name: 'Nope',
      }),
    ).rejects.toThrow(ForbiddenException);

    const updated = await svc.updateShift(
      { id: 'u-ppc', category: UserCategory.PPC } as any,
      'sh-1',
      { name: 'General Updated', startTime: '08:30', endTime: '17:30', paidBreakMinutes: 45 },
    );
    expect(updated.name).toBe('General Updated');
    expect(updated.paidBreakMinutes).toBe(45);
  });

  it('H3: creates multi-step rotation pattern preserving step ordering', async () => {
    const createRot = vi.fn().mockImplementation(async ({ data }) => ({
      id: 'rot-1',
      ...data,
    }));
    const svc = new ShiftsService({
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          shiftRotationPattern: { create: createRot },
          shiftAuditLog: { create: vi.fn() },
        }),
      ),
    } as any);

    const res = await svc.createRotationPattern(
      { id: 'u-ppc', category: UserCategory.PPC } as any,
      {
        name: '2-Shift Weekly Rotation',
        steps: [
          { stepOrder: 1, shiftId: 'sh-gen', durationDays: 7 },
          { stepOrder: 2, shiftId: 'sh-night', durationDays: 7 },
        ],
      },
    );
    expect(res.name).toBe('2-Shift Weekly Rotation');
    expect(createRot).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          steps: {
            create: [
              { stepOrder: 1, shiftId: 'sh-gen', durationDays: 7 },
              { stepOrder: 2, shiftId: 'sh-night', durationDays: 7 },
            ],
          },
        }),
      }),
    );
  });

  it('H4: enforces departmentScopeIds for Supervisor and Manager across assign, bulk, and change requests', async () => {
    const createAssign = vi.fn().mockResolvedValue({ id: 'asg-ok' });
    const prismaMock = {
      employee: {
        findUnique: vi.fn().mockImplementation(async ({ where }) =>
          where.id === 'emp-in'
            ? { id: 'emp-in', departmentId: 'dept-1' }
            : { id: 'emp-out', departmentId: 'dept-2' },
        ),
        findMany: vi.fn().mockResolvedValue([
          { id: 'emp-in', departmentId: 'dept-1' },
          { id: 'emp-out', departmentId: 'dept-2' },
        ]),
      },
      shiftDefinition: { findUnique: vi.fn().mockResolvedValue({ id: 'sh-1', isActive: true }) },
      shiftAssignmentRecord: { findFirst: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          shiftAssignmentRecord: { update: vi.fn(), create: createAssign },
          shiftMissingAssignmentAlert: { deleteMany: vi.fn() },
          shiftAuditLog: { create: vi.fn() },
        }),
      ),
    } as any;

    const svc = new ShiftsService(prismaMock);
    const supInScope = { id: 'u-sup', category: UserCategory.SUPERVISOR, departmentScopeIds: ['dept-1'] } as any;
    const mgrInScope = { id: 'u-mgr', category: UserCategory.MANAGER, departmentScopeIds: ['dept-1'] } as any;
    const supNoScope = { id: 'u-sup0', category: UserCategory.SUPERVISOR, departmentScopeIds: [] } as any;
    const ppcUser = { id: 'u-ppc', category: UserCategory.PPC } as any;

    // Supervisor within scope -> PASS
    await expect(
      svc.assignEmployeeShift(supInScope, { employeeId: 'emp-in', shiftId: 'sh-1', effectiveFrom: '2026-12-28' }),
    ).resolves.toMatchObject({ id: 'asg-ok' });

    // Supervisor outside scope -> DENIED
    await expect(
      svc.assignEmployeeShift(supInScope, { employeeId: 'emp-out', shiftId: 'sh-1', effectiveFrom: '2026-12-28' }),
    ).rejects.toThrow(ForbiddenException);

    // Manager direct assign -> DENIED (must use change request workflow)
    await expect(
      svc.assignEmployeeShift(mgrInScope, { employeeId: 'emp-in', shiftId: 'sh-1', effectiveFrom: '2026-12-28' }),
    ).rejects.toThrow(ForbiddenException);

    // Manager outside scope -> DENIED
    await expect(
      svc.assignEmployeeShift(mgrInScope, { employeeId: 'emp-out', shiftId: 'sh-1', effectiveFrom: '2026-12-28' }),
    ).rejects.toThrow(ForbiddenException);

    // Bulk containing an unauthorized employee -> DENIED safely before writes
    const callsBefore = createAssign.mock.calls.length;
    await expect(
      svc.bulkAssignShifts(supInScope, {
        employeeIds: ['emp-in', 'emp-out'],
        shiftId: 'sh-1',
        effectiveFrom: '2026-12-28',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(createAssign.mock.calls.length).toBe(callsBefore);

    // Cross-department change request -> DENIED
    await expect(
      svc.createChangeRequest(mgrInScope, {
        employeeId: 'emp-out',
        requestedShiftId: 'sh-1',
        effectiveFrom: '2026-12-28',
        reason: 'Cross dept',
      }),
    ).rejects.toThrow(ForbiddenException);

    // User with no department scope -> DENIED
    await expect(
      svc.assignEmployeeShift(supNoScope, { employeeId: 'emp-in', shiftId: 'sh-1', effectiveFrom: '2026-12-28' }),
    ).rejects.toThrow(ForbiddenException);

    // PPC remains unrestricted
    await expect(
      svc.assignEmployeeShift(ppcUser, { employeeId: 'emp-out', shiftId: 'sh-1', effectiveFrom: '2026-12-28' }),
    ).resolves.toMatchObject({ id: 'asg-ok' });
  });

  it('Correction 4: enforces 409 confirmation when active current/future assignments exist, counts distinct employees, preserves assignments, and allows confirmed deactivation', async () => {
    const ppcUser = { id: 'u-ppc', category: UserCategory.PPC } as any;
    const supUser = { id: 'u-sup', category: UserCategory.SUPERVISOR } as any;
    const shiftRow = { id: 'sh-a', code: 'SH-A', name: 'Shift A', isActive: true };

    const updateShiftMock = vi.fn().mockResolvedValue({ ...shiftRow, isActive: false });
    const logAuditMock = vi.fn().mockResolvedValue({});
    const assignUpdateManyMock = vi.fn();

    // Case 1: zero current/future assignments -> succeeds without confirmation
    const findAssignmentsZero = vi.fn().mockResolvedValue([]);
    const svcZero = new ShiftsService({
      shiftDefinition: { findUnique: vi.fn().mockResolvedValue(shiftRow) },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          shiftAssignmentRecord: { findMany: findAssignmentsZero, updateMany: assignUpdateManyMock },
          shiftDefinition: { updateMany: vi.fn(), update: updateShiftMock },
          shiftAuditLog: { create: logAuditMock },
        }),
      ),
    } as any);

    const resZero = await svcZero.updateShift(ppcUser, 'sh-a', { isActive: false });
    expect(resZero.isActive).toBe(false);
    expect(updateShiftMock).toHaveBeenCalledTimes(1);
    expect(logAuditMock).toHaveBeenCalledTimes(1);
    expect(assignUpdateManyMock).not.toHaveBeenCalled();

    // Case 2: 2 assignment rows for emp-1 (1 current, 1 future) + 1 current for emp-2 => 2 distinct employees, 2 current, 1 future
    updateShiftMock.mockClear();
    logAuditMock.mockClear();
    const todayIso = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const futureDate = new Date(Date.now() + 5 * 86400000);
    const affectedRows = [
      { employeeId: 'emp-1', effectiveFrom: new Date(`${todayIso}T00:00:00.000Z`) },
      { employeeId: 'emp-1', effectiveFrom: futureDate },
      { employeeId: 'emp-2', effectiveFrom: new Date(`${todayIso}T00:00:00.000Z`) },
    ];
    const svcBlocked = new ShiftsService({
      shiftDefinition: { findUnique: vi.fn().mockResolvedValue(shiftRow) },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          shiftAssignmentRecord: { findMany: vi.fn().mockResolvedValue(affectedRows) },
          shiftDefinition: { updateMany: vi.fn(), update: updateShiftMock },
          shiftAuditLog: { create: logAuditMock },
        }),
      ),
    } as any);

    // Unauthorized role blocked even with confirmDeactivation: true
    await expect(
      svcBlocked.updateShift(supUser, 'sh-a', { isActive: false, confirmDeactivation: true }),
    ).rejects.toThrow(ForbiddenException);

    // Unconfirmed -> 409 Conflict with structured payload, no DB update or audit log
    try {
      await svcBlocked.updateShift(ppcUser, 'sh-a', { isActive: false });
      expect.unreachable('Expected ConflictException');
    } catch (err) {
      expect(err).toBeInstanceOf(ConflictException);
      const resp = (err as ConflictException).getResponse() as Record<string, unknown>;
      expect(resp.code).toBe('SHIFT_DEACTIVATION_CONFIRMATION_REQUIRED');
      expect(resp.shiftId).toBe('sh-a');
      expect(resp.shiftCode).toBe('SH-A');
      expect(resp.affectedEmployeeCount).toBe(2);
      expect(resp.currentCount).toBe(2);
      expect(resp.futureCount).toBe(1);
    }
    expect(updateShiftMock).not.toHaveBeenCalled();
    expect(logAuditMock).not.toHaveBeenCalled();

    // Confirmed -> succeeds and logs SHIFT_UPDATED without altering assignments
    const resConfirmed = await svcBlocked.updateShift(ppcUser, 'sh-a', {
      isActive: false,
      confirmDeactivation: true,
    });
    expect(resConfirmed.isActive).toBe(false);
    expect(updateShiftMock).toHaveBeenCalledTimes(1);
    expect(logAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'SHIFT_UPDATED' }),
      }),
    );
  });

  it('Correction 4: keeps employees on deactivated shifts AVAILABLE for reassignment by PPC and authorized Supervisors while blocking deactivated target shifts', async () => {
    const ppcUser = { id: 'u-ppc', category: UserCategory.PPC } as any;
    const supUser = {
      id: 'u-sup',
      category: UserCategory.SUPERVISOR,
      departmentScopeIds: ['dept-1'],
    } as any;

    const inactiveShiftA = {
      id: 'sh-a',
      code: 'SH-A',
      name: 'Deactivated A',
      startTime: '09:00',
      endTime: '18:00',
      isOvernight: false,
      isActive: false,
    };
    const activeShiftB = {
      id: 'sh-b',
      code: 'SH-B',
      name: 'Active B',
      startTime: '09:00',
      endTime: '18:00',
      isOvernight: false,
      isActive: true,
    };

    const existingOldAsg = {
      id: 'asg-old',
      employeeId: 'emp-1',
      shiftId: 'sh-a',
      effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
      effectiveTo: null,
      isActive: true,
      assignedByRole: 'PPC',
      shift: inactiveShiftA,
    };

    const updateAsgMock = vi.fn().mockResolvedValue({ ...existingOldAsg, isActive: false });
    const createAsgMock = vi.fn().mockResolvedValue({ id: 'asg-new', shiftId: 'sh-b', shift: activeShiftB });

    const prismaMock = {
      employee: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'emp-1',
            employeeCode: 'EMP-1',
            firstName: 'Asha',
            lastName: 'Rao',
            departmentId: 'dept-1',
            department: { id: 'dept-1', name: 'Prod', code: 'PRD' },
          },
        ]),
        findUnique: vi.fn().mockResolvedValue({ id: 'emp-1', departmentId: 'dept-1' }),
      },
      shiftDefinition: {
        findUnique: vi.fn().mockImplementation(async ({ where }: { where: { id: string } }) =>
          where.id === 'sh-a' ? inactiveShiftA : activeShiftB,
        ),
      },
      shiftAssignmentRecord: {
        findMany: vi.fn().mockResolvedValue([existingOldAsg]),
        findFirst: vi.fn().mockResolvedValue(existingOldAsg),
        count: vi.fn().mockResolvedValue(0),
      },
      shiftAuditLog: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          shiftAssignmentRecord: { update: updateAsgMock, create: createAsgMock },
          shiftMissingAssignmentAlert: { deleteMany: vi.fn() },
          shiftAuditLog: { create: vi.fn() },
        }),
      ),
    } as any;

    const svc = new ShiftsService(prismaMock);

    // Employee on deactivated Shift A must be AVAILABLE for active Shift B
    const selectable = await svc.listAssignableEmployees(ppcUser, {
      shiftId: 'sh-b',
      effectiveFrom: '2026-12-28',
    });
    expect(selectable[0]).toMatchObject({ id: 'emp-1', eligibilityStatus: 'AVAILABLE' });

    // Deactivated Shift A cannot be selected as target
    await expect(
      svc.assignEmployeeShift(ppcUser, {
        employeeId: 'emp-1',
        shiftId: 'sh-a',
        effectiveFrom: '2026-12-28',
      }),
    ).rejects.toThrow(BadRequestException);

    // Authorized Supervisor can assign emp-1 to active Shift B (since old assignment is on inactive Shift A)
    const supAssigned = await svc.assignEmployeeShift(supUser, {
      employeeId: 'emp-1',
      shiftId: 'sh-b',
      effectiveFrom: '2026-12-28',
    });
    expect(supAssigned).toMatchObject({ id: 'asg-new', shiftId: 'sh-b' });
    expect(updateAsgMock).toHaveBeenCalledWith({
      where: { id: 'asg-old' },
      data: { isActive: false },
    });
  });
});
