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
    mockTx.shiftChangeRequest.update.mockResolvedValue({ id: 'req-2', status: 'PENDING_PPC' });

    const resub = await service.supervisorResubmitRejectedRequest(supActor, 'req-2', {
      modifiedShiftId: 'shift-night',
      reason: 'Corrected per CEO feedback',
    });
    expect((resub as { status: string }).status).toBe('PENDING_PPC');
    expect(mockTx.shiftAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'SUPERVISOR_EDIT_ACCESS_CONSUMED' }),
      }),
    );

    // PPC explicitly forwards to Department Manager -> PENDING_MANAGER
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-2',
      status: 'PENDING_PPC',
      requestedShiftId: 'shift-night',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
      reason: 'Corrected per CEO feedback',
      proposalVersions: [{ version: 2, stage: 'SUPERVISOR_SENT_TO_PPC', shiftId: 'shift-night' }],
    });
    mockTx.shiftChangeRequest.update.mockResolvedValue({ id: 'req-2', status: 'PENDING_MANAGER' });
    const forwarded = await service.ppcForwardToManager(ppcActor, 'req-2', 'Reviewed and forwarded');
    expect((forwarded as { status: string }).status).toBe('PENDING_MANAGER');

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

  it('3. blocks ppcForwardToManager when temporary Supervisor edit access is active or another Supervisor request is pending on the same shift', async () => {
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-3',
      status: 'PENDING_PPC',
      requestedShiftId: 'shift-gen',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
      reason: 'Need change',
      proposalVersions: [],
    });

    // Active temporary grant on shift-gen -> blocked
    (mockTx as unknown as Record<string, unknown>).shiftAuditLog = {
      ...mockTx.shiftAuditLog,
      findMany: vi.fn().mockResolvedValue([
        {
          id: 'g1',
          entityId: 'req-3',
          action: 'SUPERVISOR_EDIT_ACCESS_ENABLED',
          createdAt: new Date(),
          newValue: { shiftId: 'shift-gen', supervisorUserId: 'u-sup', expiresAt: null },
        },
      ]),
    };
    await expect(service.ppcForwardToManager(ppcActor, 'req-3')).rejects.toThrow(
      BadRequestException,
    );

    // No active grant, but another PENDING_PPC Supervisor request on shift-gen -> blocked
    (mockTx as unknown as Record<string, unknown>).shiftAuditLog = {
      ...mockTx.shiftAuditLog,
      findMany: vi.fn().mockResolvedValue([]),
    };
    (mockTx as unknown as Record<string, unknown>).shiftChangeRequest = {
      ...mockTx.shiftChangeRequest,
      findFirst: vi.fn().mockResolvedValue({ id: 'req-other' }),
    };
    await expect(service.ppcForwardToManager(ppcActor, 'req-3')).rejects.toThrow(
      BadRequestException,
    );

    // Unrelated shift cleared -> forwarding succeeds
    (mockTx as unknown as Record<string, unknown>).shiftChangeRequest = {
      ...mockTx.shiftChangeRequest,
      findFirst: vi.fn().mockResolvedValue(null),
      update: vi.fn().mockResolvedValue({ id: 'req-3', status: 'PENDING_MANAGER' }),
    };
    const ok = await service.ppcForwardToManager(ppcActor, 'req-3');
    expect((ok as { status: string }).status).toBe('PENDING_MANAGER');
  });

  it('4. Manager rejection requires mandatory reason; saveProposalAdjustment preserves PENDING_MANAGER and propagates to CEO final approval', async () => {
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-4',
      workflowKind: 'PPC_TO_MANAGER_HR_EXEC',
      status: 'PENDING_MANAGER',
      employeeId: 'emp-1',
      requestedById: 'u-ppc',
      requestedShiftId: 'shift-night',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
      effectiveTo: null,
      reason: 'Need shift adjustment',
      proposalVersions: [{ version: 1, stage: 'PPC', shiftId: 'shift-night' }],
    });

    // Manager rejection without reason -> blocked
    await expect(
      service.managerReviewChangeRequest(mgrActor, 'req-4', 'REJECTED'),
    ).rejects.toThrow(BadRequestException);

    // Manager saveProposalAdjustment requires mandatory reason and does NOT advance status
    await expect(
      service.saveProposalAdjustment(mgrActor, 'req-4', {
        modifiedShiftId: 'shift-night',
        addedEmployeeIds: ['emp-2'],
        reason: 'ok',
      }),
    ).rejects.toThrow(BadRequestException);

    mockTx.shiftChangeRequest.update.mockResolvedValue({
      id: 'req-4',
      status: 'PENDING_MANAGER',
      proposalVersions: [
        { version: 1, stage: 'PPC', shiftId: 'shift-night' },
        {
          version: 2,
          stage: 'MANAGER_ADJUSTMENT_SAVED',
          shiftId: 'shift-night',
          proposedEmployeeIds: ['emp-1', 'emp-2'],
          addedEmployeeIds: ['emp-2'],
          removedEmployeeIds: [],
          transferredEmployees: [],
          reason: 'Add backup operator for night coverage',
        },
      ],
    });
    const saved = await service.saveProposalAdjustment(mgrActor, 'req-4', {
      modifiedShiftId: 'shift-night',
      proposedEmployeeIds: ['emp-1', 'emp-2'],
      addedEmployeeIds: ['emp-2'],
      reason: 'Add backup operator for night coverage',
    });
    expect((saved as { status: string }).status).toBe('PENDING_MANAGER');

    // CEO final approval applies req.employeeId AND addedEmployeeIds
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-4',
      workflowKind: 'PPC_TO_MANAGER_HR_EXEC',
      status: 'PENDING_EXECUTIVE',
      employeeId: 'emp-1',
      requestedById: 'u-ppc',
      requestedShiftId: 'shift-night',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
      effectiveTo: null,
      reason: 'Need shift adjustment',
      currentAssignment: { assignedByRole: 'PPC' },
      proposalVersions: (saved as { proposalVersions: unknown[] }).proposalVersions,
    });
    mockTx.shiftChangeRequest.update.mockResolvedValue({
      id: 'req-4',
      status: 'APPROVED',
    });
    const approved = await service.executiveReviewManagerChangeRequest(ceoActor, 'req-4', 'APPROVED');
    expect((approved as { status: string }).status).toBe('APPROVED');
    expect(mockTx.shiftAssignmentRecord.create).toHaveBeenCalledTimes(2);
  });

  it('5. ppcForwardShiftToManager forwards Supervisor-assigned shift to PENDING_MANAGER and blocks when Supervisor request/grant is active', async () => {
    mockPrisma.shiftDefinition.findUnique.mockResolvedValue({
      id: 'shift-gen',
      isActive: true,
    });
    (mockTx as unknown as Record<string, unknown>).shiftAuditLog = {
      ...mockTx.shiftAuditLog,
      findMany: vi.fn().mockResolvedValue([]),
    };
    (mockTx as unknown as Record<string, unknown>).shiftChangeRequest = {
      ...mockTx.shiftChangeRequest,
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({
        id: 'req-shift-fwd',
        requestedShiftId: 'shift-gen',
        status: 'PENDING_MANAGER',
      }),
    };
    (mockTx as unknown as Record<string, unknown>).shiftAssignmentRecord = {
      ...mockTx.shiftAssignmentRecord,
      findMany: vi.fn().mockResolvedValue([
        {
          id: 'asg-sup-1',
          employeeId: 'emp-1',
          shiftId: 'shift-gen',
          effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
          effectiveTo: null,
          isActive: true,
        },
      ]),
    };

    const fwd = await service.ppcForwardShiftToManager(ppcActor, 'shift-gen');
    expect((fwd as { status: string }).status).toBe('PENDING_MANAGER');

    // Blocked if another Supervisor PENDING_PPC request exists on same shift
    (mockTx as unknown as Record<string, unknown>).shiftChangeRequest = {
      ...mockTx.shiftChangeRequest,
      findFirst: vi.fn().mockResolvedValue({ id: 'req-sup-pending' }),
    };
    await expect(
      service.ppcForwardShiftToManager(ppcActor, 'shift-gen'),
    ).rejects.toThrow(BadRequestException);
  });

  it('6. triggers AttendanceReprocessingService only on CEO final approval and never on pending/rejected stages', async () => {
    const mockReprocess = {
      reprocessConfirmedAssignments: vi.fn().mockResolvedValue({ processedCount: 1 }),
    };
    const svcWithReproc = new ShiftsService(mockPrisma as never, mockReprocess as never);

    // Pending / intermediate HR review -> must NOT trigger
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-6',
      workflowKind: 'PPC_TO_MANAGER_HR_EXEC',
      status: 'PENDING_HR',
      employeeId: 'emp-1',
      requestedById: 'u-ppc',
      requestedShiftId: 'shift-night',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
      effectiveTo: null,
      reason: 'Rebalance',
      proposalVersions: [],
    });
    mockTx.shiftChangeRequest.update.mockResolvedValue({ id: 'req-6', status: 'PENDING_EXECUTIVE' });
    await svcWithReproc.hrReviewManagerChangeRequest(hrActor, 'req-6', 'APPROVED');
    expect(mockReprocess.reprocessConfirmedAssignments).not.toHaveBeenCalled();

    // CEO final rejection -> must NOT trigger
    mockPrisma.shiftChangeRequest.findUnique.mockResolvedValue({
      id: 'req-6',
      workflowKind: 'PPC_TO_MANAGER_HR_EXEC',
      status: 'PENDING_EXECUTIVE',
      employeeId: 'emp-1',
      requestedById: 'u-ppc',
      requestedShiftId: 'shift-night',
      effectiveFrom: new Date('2026-12-26T00:00:00.000Z'),
      effectiveTo: null,
      reason: 'Rebalance',
      proposalVersions: [],
    });
    mockTx.shiftChangeRequest.update.mockResolvedValue({ id: 'req-6', status: 'REJECTED' });
    await svcWithReproc.executiveReviewManagerChangeRequest(ceoActor, 'req-6', 'REJECTED', 'Not needed');
    expect(mockReprocess.reprocessConfirmedAssignments).not.toHaveBeenCalled();

    // CEO final approval -> MUST trigger reprocessing
    mockTx.shiftChangeRequest.update.mockResolvedValue({ id: 'req-6', status: 'APPROVED' });
    await svcWithReproc.executiveReviewManagerChangeRequest(ceoActor, 'req-6', 'APPROVED');
    expect(mockReprocess.reprocessConfirmedAssignments).toHaveBeenCalledTimes(1);
    expect(mockReprocess.reprocessConfirmedAssignments).toHaveBeenCalledWith(
      expect.objectContaining({
        trigger: 'CEO_FINAL_APPROVAL:req-6',
        targets: [
          expect.objectContaining({ employeeId: 'emp-1' }),
        ],
      }),
    );
  });
});
