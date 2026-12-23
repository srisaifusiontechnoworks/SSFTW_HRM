import { ConflictException, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { OrgChangeService } from './org-change.service.js';

const mkUser = (
  id: string,
  category: AuthenticatedUser['category'],
): AuthenticatedUser => ({
  id,
  username: id,
  email: `${id}@example.com`,
  category,
  status: 'ACTIVE',
  mustChangePassword: false,
  roles: [],
});

describe('OrgChangeService (M6.2.5.3.9.6 Option A)', () => {
  let prisma: {
    workflowInstance: {
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    workflowStep: { updateMany: ReturnType<typeof vi.fn> };
    workflowHistory: { create: ReturnType<typeof vi.fn> };
    notificationOutbox: { create: ReturnType<typeof vi.fn> };
    employee: { update: ReturnType<typeof vi.fn> };
    department: {
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    designation: {
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let workflowService: { startWorkflow: ReturnType<typeof vi.fn> };
  let service: OrgChangeService;

  beforeEach(() => {
    prisma = {
      workflowInstance: { findUnique: vi.fn(), update: vi.fn() },
      workflowStep: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      workflowHistory: { create: vi.fn() },
      notificationOutbox: { create: vi.fn() },
      employee: { update: vi.fn() },
      department: { create: vi.fn(), update: vi.fn(), delete: vi.fn() },
      designation: { create: vi.fn(), update: vi.fn(), delete: vi.fn() },
      $transaction: vi.fn(async (cb: (tx: typeof prisma) => Promise<unknown>) =>
        cb(prisma),
      ),
    };
    workflowService = { startWorkflow: vi.fn() };
    service = new OrgChangeService(prisma as never, workflowService as never);
  });

  it('blocks HR and non-executives from direct major organizational mutations', () => {
    expect(() =>
      service.assertCanDirectMutate(mkUser('u-hr', 'HR'), 'DEPARTMENT_CREATE'),
    ).toThrow(ForbiddenException);
    expect(() =>
      service.assertCanDirectMutate(
        mkUser('u-mgr', 'MANAGER'),
        'EMPLOYEE_ORG_UPDATE',
      ),
    ).toThrow(ForbiddenException);
    expect(() =>
      service.assertCanDirectMutate(mkUser('u-ceo', 'CEO'), 'DEPARTMENT_CREATE'),
    ).not.toThrow();
    expect(() =>
      service.assertCanDirectMutate(mkUser('u-cio', 'CIO'), 'DEPARTMENT_CREATE'),
    ).not.toThrow();
  });

  it('allows HR to submit ORG_CHANGE and rejects MANAGER/PPC/SUPERVISOR/EMPLOYEE', async () => {
    workflowService.startWorkflow.mockResolvedValueOnce({ id: 'wf-1' });
    await service.submitOrgChange({
      actor: mkUser('u-hr', 'HR'),
      operation: 'EMPLOYEE_ORG_UPDATE',
      targetId: 'emp-1',
      proposed: { departmentId: 'dept-qual' },
    });
    expect(workflowService.startWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({ moduleType: 'ORG_CHANGE', entityId: 'emp-1' }),
    );

    for (const cat of ['MANAGER', 'PPC', 'SUPERVISOR', 'EMPLOYEE'] as const) {
      await expect(
        service.submitOrgChange({
          actor: mkUser(`u-${cat}`, cat),
          operation: 'DEPARTMENT_CREATE',
          targetId: null,
          proposed: { code: 'X', name: 'X' },
        }),
      ).rejects.toThrow(ForbiddenException);
    }
  });

  it('rejects HR approval and executive self-approval', async () => {
    await expect(
      service.reviewOrgChange({
        workflowInstanceId: 'wf-1',
        actor: mkUser('u-hr', 'HR'),
        decision: 'APPROVED',
      }),
    ).rejects.toThrow(ForbiddenException);

    prisma.workflowInstance.findUnique.mockResolvedValueOnce({
      id: 'wf-self',
      moduleType: 'ORG_CHANGE',
      status: 'PENDING',
      requesterUserId: 'u-ceo',
      steps: [{ id: 's1', stepOrder: 1, stageType: 'EXECUTIVE', status: 'PENDING' }],
    });
    await expect(
      service.reviewOrgChange({
        workflowInstanceId: 'wf-self',
        actor: mkUser('u-ceo', 'CEO'),
        decision: 'APPROVED',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('executes mutation atomically on CIO approval and skips mutation on rejection or concurrency conflict', async () => {
    prisma.workflowInstance.findUnique.mockResolvedValueOnce({
      id: 'wf-1',
      moduleType: 'ORG_CHANGE',
      status: 'PENDING',
      requesterUserId: 'u-hr',
      metadata: {
        operation: 'EMPLOYEE_ORG_UPDATE',
        targetId: 'emp-1',
        proposed: { departmentId: 'dept-qual' },
      },
      steps: [{ id: 's1', stepOrder: 1, stageType: 'EXECUTIVE', status: 'PENDING' }],
    });
    prisma.workflowInstance.update.mockResolvedValueOnce({
      id: 'wf-1',
      status: 'APPROVED',
    });

    const approved = await service.reviewOrgChange({
      workflowInstanceId: 'wf-1',
      actor: mkUser('u-cio', 'CIO'),
      decision: 'APPROVED',
    });
    expect(approved.status).toBe('APPROVED');
    expect(prisma.employee.update).toHaveBeenCalledWith({
      where: { id: 'emp-1' },
      data: { departmentId: 'dept-qual' },
    });

    // Rejection does not mutate
    prisma.employee.update.mockClear();
    prisma.workflowInstance.findUnique.mockResolvedValueOnce({
      id: 'wf-2',
      moduleType: 'ORG_CHANGE',
      status: 'PENDING',
      requesterUserId: 'u-hr',
      metadata: {
        operation: 'EMPLOYEE_ORG_UPDATE',
        targetId: 'emp-1',
        proposed: { departmentId: 'dept-qual' },
      },
      steps: [{ id: 's2', stepOrder: 1, stageType: 'EXECUTIVE', status: 'PENDING' }],
    });
    prisma.workflowInstance.update.mockResolvedValueOnce({
      id: 'wf-2',
      status: 'REJECTED',
    });
    await service.reviewOrgChange({
      workflowInstanceId: 'wf-2',
      actor: mkUser('u-ceo', 'CEO'),
      decision: 'REJECTED',
      comments: 'No transfer needed',
    });
    expect(prisma.employee.update).not.toHaveBeenCalled();

    // Concurrency conflict does not mutate
    prisma.workflowInstance.findUnique.mockResolvedValueOnce({
      id: 'wf-3',
      moduleType: 'ORG_CHANGE',
      status: 'PENDING',
      requesterUserId: 'u-hr',
      metadata: {
        operation: 'EMPLOYEE_ORG_UPDATE',
        targetId: 'emp-1',
        proposed: { departmentId: 'dept-qual' },
      },
      steps: [{ id: 's3', stepOrder: 1, stageType: 'EXECUTIVE', status: 'PENDING' }],
    });
    prisma.workflowStep.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      service.reviewOrgChange({
        workflowInstanceId: 'wf-3',
        actor: mkUser('u-ceo', 'CEO'),
        decision: 'APPROVED',
      }),
    ).rejects.toThrow(ConflictException);
    expect(prisma.employee.update).not.toHaveBeenCalled();
  });
});
