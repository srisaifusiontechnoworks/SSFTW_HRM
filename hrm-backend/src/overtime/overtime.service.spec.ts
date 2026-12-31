import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { computeOtInterval, OvertimeService } from './overtime.service.js';

describe('OvertimeService', () => {
  it('computes cross-midnight OT intervals accurately', () => {
    const res = computeOtInterval('2026-12-22', '18:00', '02:30');
    expect(res.crossesMidnight).toBe(true);
    expect(res.startAt.toISOString()).toBe('2026-12-22T12:30:00.000Z');
    expect(res.endAt.toISOString()).toBe('2026-12-22T21:00:00.000Z');
  });

  it('restricts OT eligibility changes to CEO, CIO, and HR', async () => {
    const prismaMock = {
      employee: { findUnique: vi.fn().mockResolvedValue({ id: 'emp-1' }) },
      overtimeEligibilityHistory: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'elig-1', eligible: true }),
      },
    } as any;
    const service = new OvertimeService(prismaMock);

    await expect(
      service.setEmployeeOtEligibility(
        { id: 'u-sup', category: 'SUPERVISOR' } as any,
        'emp-1',
        { eligible: true, reason: 'Test' },
      ),
    ).rejects.toThrow(ForbiddenException);

    const res = await service.setEmployeeOtEligibility(
      { id: 'u-hr', category: 'HR' } as any,
      'emp-1',
      { eligible: true, reason: 'Approved for OT' },
    );
    expect(res.eligible).toBe(true);
  });

  it('blocks assigning ineligible employees to Planned or Emergency OT', async () => {
    const prismaMock = {
      overtimeRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ot-1',
          type: 'PLANNED',
          status: 'PENDING_APPROVAL',
          supervisorUserId: 'u-sup',
        }),
      },
      overtimeEligibilityHistory: {
        findFirst: vi.fn().mockResolvedValue({ eligible: false }),
      },
    } as any;
    const service = new OvertimeService(prismaMock);

    await expect(
      service.assignPlannedOtEmployees(
        { id: 'u-sup', category: 'SUPERVISOR' } as any,
        'ot-1',
        { employeeIds: ['emp-1'] },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces Manager department scope on OT review', async () => {
    const prismaMock = {
      overtimeRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ot-1',
          status: 'PENDING_APPROVAL',
          departmentId: 'dept-other',
          requesterUserId: 'u-ppc',
          assignments: [],
        }),
      },
      userDepartmentScope: {
        findMany: vi.fn().mockResolvedValue([{ departmentId: 'dept-prod' }]),
      },
    } as any;
    const service = new OvertimeService(prismaMock);

    await expect(
      service.reviewOt(
        { id: 'u-mgr', category: 'MANAGER' } as any,
        'ot-1',
        { decision: 'APPROVED' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('marks ATTENDANCE_MISMATCH on partial punch and PAYROLL_READY on full interval', async () => {
    const update = vi.fn().mockResolvedValue({ id: 'ot-1', status: 'ATTENDANCE_MISMATCH' });
    const prismaMock = {
      overtimeRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ot-1',
          status: 'APPROVED_AWAITING_ATTENDANCE',
          otDate: new Date('2026-12-22T00:00:00.000Z'),
          startTime: '18:00',
          endTime: '20:00',
          rateMultiplierSnap: 1.5,
          assignments: [{ id: 'a-1', employeeId: 'emp-1' }],
        }),
        update,
      },
      attendance: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({
            checkIn: new Date('2026-12-22T12:45:00.000Z'),
            checkOut: new Date('2026-12-22T14:30:00.000Z'),
          })
          .mockResolvedValueOnce({
            checkIn: new Date('2026-12-22T12:30:00.000Z'),
            checkOut: new Date('2026-12-22T14:30:00.000Z'),
          }),
      },
      overtimeAssignment: { update: vi.fn() },
    } as any;
    const service = new OvertimeService(prismaMock);

    await service.verifyAttendance({ id: 'u-hr', category: 'HR' } as any, 'ot-1');
    expect(update).toHaveBeenCalledWith({
      where: { id: 'ot-1' },
      data: { status: 'ATTENDANCE_MISMATCH' },
    });

    await service.verifyAttendance({ id: 'u-ceo', category: 'CEO' } as any, 'ot-1');
    expect(update).toHaveBeenCalledWith({
      where: { id: 'ot-1' },
      data: { status: 'PAYROLL_READY' },
    });
  });

  it('enforces HR-only rate proposal and CEO/CIO-only rate approval', async () => {
    const prismaMock = {
      overtimeRateConfig: {
        create: vi.fn().mockResolvedValue({ id: 'rate-1', status: 'PENDING' }),
        findUnique: vi.fn().mockResolvedValue({ id: 'rate-1', status: 'PENDING' }),
        update: vi.fn().mockResolvedValue({ id: 'rate-1', status: 'APPROVED' }),
      },
    } as any;
    const service = new OvertimeService(prismaMock);

    await expect(
      service.proposeRate({ id: 'u-ceo', category: 'CEO' } as any, {
        rateMultiplier: 1.5,
        effectiveFrom: '2027-01-01',
        reason: 'Policy',
      }),
    ).rejects.toThrow(ForbiddenException);

    const proposed = await service.proposeRate({ id: 'u-hr', category: 'HR' } as any, {
      rateMultiplier: 1.5,
      effectiveFrom: '2027-01-01',
      reason: 'Policy',
    });
    expect(proposed.status).toBe('PENDING');

    const approved = await service.reviewRate({ id: 'u-cio', category: 'CIO' } as any, 'rate-1', {
      decision: 'APPROVED',
    });
    expect(approved.status).toBe('APPROVED');
  });

  it('allows PPC to review Planned OT it created, blocks Emergency self-review, and requires remarks on return', async () => {
    const prismaMock = {
      overtimeRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ot-planned',
          type: 'PLANNED',
          status: 'PENDING_APPROVAL',
          departmentId: 'dept-prod',
          requesterUserId: 'u-ppc',
          assignments: [{ id: 'a-1', employeeId: 'emp-1' }],
        }),
      },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          overtimeRequest: {
            update: vi.fn().mockResolvedValue({
              id: 'ot-planned',
              status: 'RETURNED_TO_SUPERVISOR',
            }),
          },
          auditLog: { create: vi.fn() },
        }),
      ),
    } as any;
    const service = new OvertimeService(prismaMock);

    await expect(
      service.reviewOt(
        { id: 'u-ppc', category: 'PPC' } as any,
        'ot-planned',
        { decision: 'RETURNED', remarks: '' },
      ),
    ).rejects.toThrow(BadRequestException);

    const returned = await service.reviewOt(
      { id: 'u-ppc', category: 'PPC' } as any,
      'ot-planned',
      { decision: 'RETURNED', remarks: 'Reassign operator' },
    );
    expect(returned.status).toBe('RETURNED_TO_SUPERVISOR');

    prismaMock.overtimeRequest.findUnique.mockResolvedValueOnce({
      id: 'ot-emerg',
      type: 'EMERGENCY',
      status: 'PENDING_APPROVAL',
      departmentId: 'dept-prod',
      requesterUserId: 'u-ppc',
      assignments: [],
    });
    await expect(
      service.reviewOt(
        { id: 'u-ppc', category: 'PPC' } as any,
        'ot-emerg',
        { decision: 'APPROVED' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('includes workflow-assigned DEPARTMENT_MANAGER requests in Manager queue', async () => {
    const findManyOt = vi.fn().mockResolvedValue([
      { id: 'ot-mgr-1', departmentId: 'dept-prod', status: 'PENDING_APPROVAL' },
    ]);
    const prismaMock = {
      userDepartmentScope: {
        findMany: vi.fn().mockResolvedValue([{ departmentId: 'dept-prod' }]),
      },
      workflowInstance: {
        findMany: vi.fn().mockResolvedValue([{ entityId: 'ot-mgr-1' }]),
      },
      overtimeRequest: { findMany: findManyOt },
    } as any;
    const service = new OvertimeService(prismaMock);

    const res = await service.listOtRequests({
      id: 'u-mgr',
      category: 'MANAGER',
    } as any);
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe('ot-mgr-1');
  });

  it('allows Department Manager to return Planned OT to Supervisor with remarks', async () => {
    const prismaMock = {
      overtimeRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ot-mgr-ret',
          type: 'PLANNED',
          status: 'PENDING_APPROVAL',
          departmentId: 'dept-prod',
          requesterUserId: 'u-ppc',
          assignments: [{ id: 'a-1', employeeId: 'emp-1' }],
        }),
      },
      userDepartmentScope: {
        findMany: vi.fn().mockResolvedValue([{ departmentId: 'dept-prod' }]),
      },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          overtimeRequest: {
            update: vi.fn().mockResolvedValue({
              id: 'ot-mgr-ret',
              status: 'RETURNED_TO_SUPERVISOR',
            }),
          },
          auditLog: { create: vi.fn() },
        }),
      ),
    } as any;
    const service = new OvertimeService(prismaMock);

    const res = await service.reviewOt(
      { id: 'u-mgr', category: 'MANAGER' } as any,
      'ot-mgr-ret',
      { decision: 'RETURNED', remarks: 'Need different operator' },
    );
    expect(res.status).toBe('RETURNED_TO_SUPERVISOR');
  });

  it('advances workflow on Manager approval and requires remarks on Manager rejection', async () => {
    const actOnCurrentStep = vi.fn().mockResolvedValue({ status: 'PENDING' });
    const updateOt = vi.fn().mockResolvedValue({ id: 'ot-mgr-2', status: 'REJECTED' });
    const prismaMock = {
      overtimeRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ot-mgr-2',
          type: 'PLANNED',
          status: 'PENDING_APPROVAL',
          departmentId: 'dept-prod',
          requesterUserId: 'u-ppc',
          assignments: [{ id: 'a-1', employeeId: 'emp-1' }],
        }),
      },
      userDepartmentScope: {
        findMany: vi.fn().mockResolvedValue([{ departmentId: 'dept-prod' }]),
      },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          workflowInstance: {
            findFirst: vi.fn().mockResolvedValue({ id: 'wf-1' }),
          },
          overtimeRequest: { update: updateOt },
          auditLog: { create: vi.fn() },
        }),
      ),
    } as any;
    const workflowMock = { actOnCurrentStep } as any;
    const service = new OvertimeService(prismaMock, workflowMock);

    await service.reviewOt(
      { id: 'u-mgr', category: 'MANAGER' } as any,
      'ot-mgr-2',
      { decision: 'APPROVED', remarks: 'Approved by Manager' },
    );
    expect(actOnCurrentStep).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowInstanceId: 'wf-1',
        decision: 'APPROVED',
        comments: 'Approved by Manager',
      }),
      expect.anything(),
    );

    await expect(
      service.reviewOt(
        { id: 'u-mgr', category: 'MANAGER' } as any,
        'ot-mgr-2',
        { decision: 'REJECTED', remarks: '' },
      ),
    ).rejects.toThrow(BadRequestException);

    const rejected = await service.reviewOt(
      { id: 'u-mgr', category: 'MANAGER' } as any,
      'ot-mgr-2',
      { decision: 'REJECTED', remarks: 'Not needed' },
    );
    expect(rejected.status).toBe('REJECTED');
  });

  it('allows Manager/PPC to edit assignments without advancing workflow', async () => {
    const actOnCurrentStep = vi.fn();
    const createHistory = vi.fn();
    const prismaMock = {
      overtimeRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ot-edit-1',
          type: 'PLANNED',
          status: 'PENDING_APPROVAL',
          departmentId: 'dept-prod',
          assignments: [{ id: 'a-1', employeeId: 'emp-1' }],
        }),
      },
      userDepartmentScope: {
        findMany: vi.fn().mockResolvedValue([{ departmentId: 'dept-prod' }]),
      },
      overtimeEligibilityHistory: {
        findFirst: vi.fn().mockResolvedValue({ eligible: true }),
      },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          overtimeAssignment: {
            deleteMany: vi.fn(),
            createMany: vi.fn(),
          },
          overtimeAssignmentHistory: { create: createHistory },
          overtimeRequest: {
            findUnique: vi.fn().mockResolvedValue({ id: 'ot-edit-1' }),
          },
        }),
      ),
    } as any;
    const service = new OvertimeService(prismaMock, { actOnCurrentStep } as any);

    await service.editOtAssignments(
      { id: 'u-mgr', category: 'MANAGER' } as any,
      'ot-edit-1',
      { employeeIds: ['emp-1', 'emp-2'], reason: 'Added backup operator' },
    );
    expect(createHistory).toHaveBeenCalled();
    expect(actOnCurrentStep).not.toHaveBeenCalled();
  });

  it('reactivates PPC workflow step on Supervisor resubmission from RETURNED_TO_SUPERVISOR', async () => {
    const wfUpdate = vi.fn().mockResolvedValue({});
    const stepUpdate = vi.fn().mockResolvedValue({});
    const stepUpdateMany = vi.fn().mockResolvedValue({ count: 2 });
    const prismaMock = {
      overtimeRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ot-resub-1',
          type: 'PLANNED',
          status: 'RETURNED_TO_SUPERVISOR',
          supervisorUserId: 'u-sup',
        }),
      },
      overtimeEligibilityHistory: {
        findFirst: vi.fn().mockResolvedValue({ eligible: true }),
      },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          overtimeAssignment: { deleteMany: vi.fn(), createMany: vi.fn() },
          overtimeRequest: {
            update: vi.fn().mockResolvedValue({
              id: 'ot-resub-1',
              status: 'PENDING_APPROVAL',
            }),
          },
          overtimeAssignmentHistory: { create: vi.fn() },
          workflowInstance: {
            findFirst: vi.fn().mockResolvedValue({
              id: 'wf-resub-1',
              steps: [
                { id: 's-1', stepOrder: 1, stageType: 'SUPERVISOR' },
                { id: 's-2', stepOrder: 2, stageType: 'PPC' },
                { id: 's-3', stepOrder: 3, stageType: 'DEPARTMENT_MANAGER' },
              ],
            }),
            update: wfUpdate,
          },
          workflowStep: {
            update: stepUpdate,
            updateMany: stepUpdateMany,
          },
        }),
      ),
    } as any;
    const service = new OvertimeService(prismaMock);

    const res = await service.assignPlannedOtEmployees(
      { id: 'u-sup', category: 'SUPERVISOR', username: 'uat_sup' } as any,
      'ot-resub-1',
      { employeeIds: ['emp-1'], reason: 'Reassigned operator' },
    );
    expect(res.status).toBe('PENDING_APPROVAL');
    expect(wfUpdate).toHaveBeenCalledWith({
      where: { id: 'wf-resub-1' },
      data: { status: 'PENDING', currentStepOrder: 2 },
    });
    expect(stepUpdate).toHaveBeenCalledWith({
      where: { id: 's-2' },
      data: { status: 'PENDING', actedByUserId: null, actedAt: null },
    });
    expect(stepUpdateMany).toHaveBeenCalledWith({
      where: { workflowInstanceId: 'wf-resub-1', stepOrder: { gt: 2 } },
      data: { status: 'PENDING', actedByUserId: null, actedAt: null },
    });
  });
});
