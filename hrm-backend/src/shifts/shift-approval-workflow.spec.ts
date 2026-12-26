import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ShiftsService } from './shifts.service.js';

describe('ShiftsService — Complete Approval Workflow & Temporary Access', () => {
  const mockTx = {
    shiftChangeRequest: { create: vi.fn(), update: vi.fn() },
    shiftAssignmentRecord: { updateMany: vi.fn(), create: vi.fn() },
    shiftAuditLog: { create: vi.fn() },
    notificationOutbox: { createMany: vi.fn(), create: vi.fn() },
    user: { findMany: vi.fn() },
  };

  const mockPrisma = {
    employee: { findUnique: vi.fn() },
    shiftDefinition: { findUnique: vi.fn() },
    shiftAssignmentRecord: { findFirst: vi.fn(), count: vi.fn() },
    shiftChangeRequest: { findFirst: vi.fn(), findUnique: vi.fn() },
    shiftAuditLog: { findMany: vi.fn() },
    $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
  };

  let service: ShiftsService;

  const ppcActor = { id: 'u-ppc', username: 'EMP-1008', category: 'PPC', departmentScopeIds: [] } as never;
  const supActor = { id: 'u-sup', username: 'EMP-1010', category: 'SUPERVISOR', departmentScopeIds: ['dept-prod'] } as never;
  const mgrActor = { id: 'u-mgr', username: 'EMP-1011', category: 'MANAGER', departmentScopeIds: ['dept-prod'] } as never;
  const hrActor = { id: 'u-hr', username: 'hr', category: 'HR', departmentScopeIds: [] } as never;
  const ceoActor = { id: 'u-ceo', username: 'ceo', category: 'CEO', departmentScopeIds: [] } as never;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ShiftsService(mockPrisma as never);
    mockPrisma.employee.findUnique.mockResolvedValue({ id: 'emp-1', departmentId: 'dept-prod' });
    mockPrisma.shiftDefinition.findUnique.mockResolvedValue({ id: 'shift-night', isActive: true });
    mockPrisma.shiftAssignmentRecord.findFirst.mockResolvedValue({ id: 'asg-1', assignedByRole: 'PPC' });
    mockPrisma.shiftChangeRequest.findFirst.mockResolvedValue(null);
    mockPrisma.shiftAuditLog.findMany.mockResolvedValue([]);
    mockTx.user.findMany.mockResolvedValue([{ id: 'u-ppc' }]);
  });

  it('1. PPC change request routes through PENDING_MANAGER -> Manager Reject forwards to PENDING_HR -> HR Adjust -> CEO Final Approve', async () => {
    mockTx.shiftChangeRequest.create.mockResolvedValue({
      id: 'req-1',
      workflowKind: 'PPC_TO_MANAGER_HR_EXEC',
      status: 'PENDING_MANAGER',
      proposalVersions: [{ version: 1, stage: 'PPC', shiftId: 'shift-night' }],
    });

    const created = await service.createChangeRequest(ppcActor, {
      employeeId: 'emp-1',
      requestedShiftId: 'shift-night',
      effectiveFrom: '2026-12-26',
      reason: 'Operational balancing',
    });
    expect((created as { status: string }).status).toBe('PENDING_MANAGER');

    // Manager rejects -> must still forward to PENDING_HR
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      workflowKind: 'PPC_TO_MANAGER_HR_EXEC',
      status: 'PENDING_MANAGER',
      requestedById: 'u-ppc',
      requestedShiftId: 'shift-night',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
      reason: 'Operational balancing',
      proposalVersions: [{ version: 1, stage: 'PPC', shiftId: 'shift-night' }],
    });
    mockTx.shiftChangeRequest.update.mockResolvedValue({
      id: 'req-1',
      status: 'PENDING_HR',
      managerDecision: 'REJECTED',
    });

    const afterMgr = await service.managerReviewChangeRequest(mgrActor, 'req-1', 'REJECTED', 'Prefer General');
    expect((afterMgr as { status: string }).status).toBe('PENDING_HR');
    expect((afterMgr as { managerDecision: string }).managerDecision).toBe('REJECTED');

    // HR adjusts with mandatory reason -> PENDING_EXECUTIVE
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      workflowKind: 'PPC_TO_MANAGER_HR_EXEC',
      status: 'PENDING_HR',
      requestedById: 'u-ppc',
      requestedShiftId: 'shift-night',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
      reason: 'Operational balancing',
      proposalVersions: [
        { version: 1, stage: 'PPC', shiftId: 'shift-night' },
        { version: 2, stage: 'MANAGER_REVIEW', shiftId: 'shift-night' },
      ],
    });
    mockTx.shiftChangeRequest.update.mockResolvedValue({
      id: 'req-1',
      status: 'PENDING_EXECUTIVE',
    });

    const afterHr = await service.hrReviewManagerChangeRequest(hrActor, 'req-1', 'APPROVED', undefined, {
      modifiedShiftId: 'shift-custom',
      modificationReason: 'HR adjusted to Custom shift',
    });
    expect((afterHr as { status: string }).status).toBe('PENDING_EXECUTIVE');

    // CEO final approves -> updates ShiftAssignmentRecord with latest shiftId (shift-custom)
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      employeeId: 'emp-1',
      workflowKind: 'PPC_TO_MANAGER_HR_EXEC',
      status: 'PENDING_EXECUTIVE',
      requestedById: 'u-ppc',
      requestedShiftId: 'shift-night',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
      effectiveTo: null,
      reason: 'Operational balancing',
      currentAssignment: { assignedByRole: 'PPC' },
      proposalVersions: [
        { version: 1, stage: 'PPC', shiftId: 'shift-night' },
        { version: 2, stage: 'MANAGER_REVIEW', shiftId: 'shift-night' },
        { version: 3, stage: 'HR_REVIEW', shiftId: 'shift-custom' },
      ],
    });
    mockTx.shiftChangeRequest.update.mockResolvedValue({ id: 'req-1', status: 'APPROVED' });

    const finalRes = await service.executiveReviewManagerChangeRequest(ceoActor, 'req-1', 'APPROVED', 'Approved');
    expect((finalRes as { status: string }).status).toBe('APPROVED');
    expect(mockTx.shiftAssignmentRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          shiftId: 'shift-custom',
          assignedByRole: 'PPC',
        }),
      }),
    );
  });

  it('2. CEO rejection requires mandatory reason, notifies PPC, and allows PPC or temporary Supervisor resubmission with automatic revocation', async () => {
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-2',
      employeeId: 'emp-1',
      workflowKind: 'MANAGER_TO_HR_EXEC',
      status: 'PENDING_EXECUTIVE',
      requestedById: 'u-sup',
      requestedShiftId: 'shift-night',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
      reason: 'Need night coverage',
      proposalVersions: [{ version: 1, stage: 'SUPERVISOR', shiftId: 'shift-night' }],
    });

    await expect(
      service.executiveReviewManagerChangeRequest(ceoActor, 'req-2', 'REJECTED', ''),
    ).rejects.toThrow(BadRequestException);

    mockTx.shiftChangeRequest.update.mockResolvedValue({ id: 'req-2', status: 'REJECTED' });
    await service.executiveReviewManagerChangeRequest(ceoActor, 'req-2', 'REJECTED', 'Wrong shift selected');
    expect(mockTx.shiftAssignmentRecord.create).not.toHaveBeenCalled();
    expect(mockTx.notificationOutbox.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({ eventType: 'SHIFT_CHANGE_REJECTED_PPC_ACTION_REQUIRED' }),
        ]),
      }),
    );

    // PPC enables temporary Supervisor edit access
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-2',
      employeeId: 'emp-1',
      status: 'REJECTED',
      requestedShiftId: 'shift-night',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
    });
    mockTx.shiftAuditLog.create.mockResolvedValue({ id: 'grant-1' });
    await service.enableSupervisorEditAccess(ppcActor, 'req-2', {
      supervisorUserId: 'u-sup',
      permittedTask: 'Select General shift instead',
      reason: 'Authorized correction',
    });
    expect(mockTx.notificationOutbox.create).toHaveBeenCalled();

    // Supervisor resubmits using active grant -> consumed and restarted at PENDING_MANAGER
    mockPrisma.shiftAuditLog.findMany.mockResolvedValue([
      {
        id: 'grant-1',
        entityId: 'req-2',
        action: 'SUPERVISOR_EDIT_ACCESS_ENABLED',
        createdAt: new Date(),
        newValue: { supervisorUserId: 'u-sup', shiftId: 'shift-night', expiresAt: null },
      },
    ]);
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-2',
      employeeId: 'emp-1',
      status: 'REJECTED',
      requestedShiftId: 'shift-night',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
      effectiveTo: null,
      proposalVersions: [],
    });
    mockTx.shiftChangeRequest.update.mockResolvedValue({ id: 'req-2', status: 'PENDING_MANAGER' });

    const resub = await service.supervisorResubmitRejectedRequest(supActor, 'req-2', {
      modifiedShiftId: 'shift-night',
      reason: 'Corrected per CEO feedback',
    });
    expect((resub as { status: string }).status).toBe('PENDING_MANAGER');
    expect(mockTx.shiftAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'SUPERVISOR_EDIT_ACCESS_CONSUMED' }),
      }),
    );

    // Second attempt after consumption is blocked
    mockPrisma.shiftAuditLog.findMany.mockResolvedValue([
      {
        id: 'grant-1',
        entityId: 'req-2',
        action: 'SUPERVISOR_EDIT_ACCESS_ENABLED',
        createdAt: new Date(),
        newValue: { supervisorUserId: 'u-sup', shiftId: 'shift-night', expiresAt: null },
      },
      {
        id: 'consume-1',
        entityId: 'req-2',
        action: 'SUPERVISOR_EDIT_ACCESS_CONSUMED',
        createdAt: new Date(),
        newValue: {},
      },
    ]);
    await expect(
      service.supervisorResubmitRejectedRequest(supActor, 'req-2', {
        modifiedShiftId: 'shift-night',
        reason: 'Retry',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
