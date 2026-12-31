import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { WorkflowResolverService } from './workflow-resolver.service.js';
import { WorkflowService } from './workflow.service.js';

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

describe('WorkflowResolverService & WorkflowService (M6.2.4.2)', () => {
  let prisma: {
    employee: { findUnique: ReturnType<typeof vi.fn> };
    user: {
      findUnique: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
    employeeSupervisorAssignment: { findFirst: ReturnType<typeof vi.fn> };
    departmentApprovalAuthority: { findFirst: ReturnType<typeof vi.fn> };
    workflowInstance: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    workflowStep: { updateMany: ReturnType<typeof vi.fn> };
    workflowHistory: { create: ReturnType<typeof vi.fn> };
    notificationOutbox: { create: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let resolver: WorkflowResolverService;
  let service: WorkflowService;

  beforeEach(() => {
    prisma = {
      employee: { findUnique: vi.fn() },
      user: { findUnique: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
      employeeSupervisorAssignment: { findFirst: vi.fn() },
      departmentApprovalAuthority: { findFirst: vi.fn() },
      workflowInstance: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      workflowStep: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      workflowHistory: { create: vi.fn() },
      notificationOutbox: { create: vi.fn() },
      $transaction: vi.fn(async (cb: (tx: typeof prisma) => Promise<unknown>) =>
        cb(prisma),
      ),
    };
    resolver = new WorkflowResolverService(prisma as never);
    service = new WorkflowService(prisma as never, resolver);
  });

  describe('WorkflowResolverService', () => {
    it('resolves full Production chain: Supervisor -> PPC -> Production Manager -> HR -> EXECUTIVE', async () => {
      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-1',
        userId: 'u-emp',
        departmentId: 'dept-prod',
        designation: 'Operator',
        department: { id: 'dept-prod', name: 'Production', code: 'PROD' },
      });
      prisma.employeeSupervisorAssignment.findFirst
        .mockResolvedValueOnce({
          supervisorUserId: 'u-sup',
          supervisorUser: {
            id: 'u-sup',
            status: 'ACTIVE',
            category: 'PRODUCTION_MANAGER',
            employee: {
              id: 'emp-sup',
              departmentId: 'dept-prod',
              designation: 'Production Engineer',
            },
          },
        })
        .mockResolvedValueOnce({
          supervisorUserId: 'u-ppc',
          supervisorUser: {
            id: 'u-ppc',
            status: 'ACTIVE',
            category: 'PRODUCTION_MANAGER',
            employee: {
              id: 'emp-ppc',
              departmentId: 'dept-prod',
              designation: 'PPC',
            },
          },
        })
        .mockResolvedValueOnce({
          supervisorUserId: 'u-pm',
          supervisorUser: {
            id: 'u-pm',
            status: 'ACTIVE',
            category: 'PRODUCTION_MANAGER',
            employee: {
              id: 'emp-pm',
              departmentId: 'dept-prod',
              designation: 'Production Manager',
            },
          },
        })
        .mockResolvedValueOnce(null);
      prisma.user.findUnique.mockResolvedValueOnce({ category: 'EMPLOYEE' });

      const chain = await resolver.resolveChain('u-emp');
      expect(chain.steps.map((s) => s.stageType)).toEqual([
        'SUPERVISOR',
        'PPC',
        'DEPARTMENT_MANAGER',
        'HR',
        'EXECUTIVE',
      ]);
      expect(chain.steps.every((s) => s.status === 'PENDING')).toBe(true);
      expect(chain.steps[0].assignedUserId).toBe('u-sup');
      expect(chain.steps[1].assignedUserId).toBe('u-ppc');
      expect(chain.steps[2].assignedUserId).toBe('u-pm');
    });

    it('skips PPC for non-Production and skips unassigned stages for Other Staff / Interns', async () => {
      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-intern',
        userId: 'u-intern',
        departmentId: 'dept-intern',
        designation: 'Intern',
        department: { id: 'dept-intern', name: 'Interns', code: 'INT' },
      });
      prisma.employeeSupervisorAssignment.findFirst.mockResolvedValueOnce(null);
      prisma.departmentApprovalAuthority.findFirst.mockResolvedValueOnce(null);
      prisma.user.findUnique.mockResolvedValueOnce({ category: 'EMPLOYEE' });

      const chain = await resolver.resolveChain('u-intern');
      expect(chain.steps.map((s) => s.stageType)).toEqual([
        'SUPERVISOR',
        'DEPARTMENT_MANAGER',
        'HR',
        'EXECUTIVE',
      ]);
      expect(chain.steps[0].status).toBe('SKIPPED');
      expect(chain.steps[1].status).toBe('SKIPPED');
      expect(chain.steps[2].status).toBe('PENDING');
      expect(chain.steps[3].status).toBe('PENDING');
    });

    it('rejects cross-department reporting assignments', async () => {
      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-1',
        userId: 'u-emp',
        departmentId: 'dept-prod',
        designation: 'Operator',
        department: { id: 'dept-prod', name: 'Production', code: 'PROD' },
      });
      prisma.employeeSupervisorAssignment.findFirst.mockResolvedValueOnce({
        supervisorUserId: 'u-other',
        supervisorUser: {
          id: 'u-other',
          status: 'ACTIVE',
          category: 'PRODUCTION_MANAGER',
          employee: {
            id: 'emp-other',
            departmentId: 'dept-purchase',
            designation: 'Purchase Manager',
          },
        },
      });

      await expect(resolver.resolveChain('u-emp')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('WorkflowService', () => {
    it('prevents duplicate active workflow initialization for the same entity', async () => {
      prisma.workflowInstance.findFirst.mockResolvedValueOnce({
        id: 'wf-existing',
        status: 'PENDING',
      });

      await expect(
        service.startWorkflow({
          moduleType: 'ORG_CHANGE',
          entityId: 'req-1',
          requester: mkUser('u-hr', 'HR'),
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('allows CIO to complete the EXECUTIVE stage and records exact actor', async () => {
      prisma.workflowInstance.findUnique.mockResolvedValueOnce({
        id: 'wf-1',
        moduleType: 'ORG_CHANGE',
        entityId: 'req-1',
        requesterUserId: 'u-hr',
        status: 'PENDING',
        currentStepOrder: 4,
        steps: [
          {
            id: 'step-4',
            stepOrder: 4,
            stageType: 'EXECUTIVE',
            assignedUserId: null,
            assignedRoleCategory: 'CEO_CIO',
            status: 'PENDING',
          },
        ],
      });
      prisma.workflowInstance.update.mockResolvedValueOnce({
        id: 'wf-1',
        status: 'APPROVED',
      });

      const res = await service.actOnCurrentStep({
        workflowInstanceId: 'wf-1',
        actor: mkUser('u-cio', 'CIO'),
        decision: 'APPROVED',
        comments: 'Approved by CIO',
      });

      expect(res.status).toBe('APPROVED');
      expect(prisma.workflowHistory.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'APPROVED',
            actorUserId: 'u-cio',
            actorCategory: 'CIO',
          }),
        }),
      );
    });

    it('throws ConflictException on concurrent executive decision', async () => {
      prisma.workflowInstance.findUnique.mockResolvedValueOnce({
        id: 'wf-1',
        moduleType: 'ORG_CHANGE',
        entityId: 'req-1',
        requesterUserId: 'u-hr',
        status: 'PENDING',
        currentStepOrder: 4,
        steps: [
          {
            id: 'step-4',
            stepOrder: 4,
            stageType: 'EXECUTIVE',
            assignedUserId: null,
            status: 'PENDING',
          },
        ],
      });
      prisma.workflowStep.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(
        service.actOnCurrentStep({
          workflowInstanceId: 'wf-1',
          actor: mkUser('u-ceo', 'CEO'),
          decision: 'APPROVED',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects self-approval by requester', async () => {
      prisma.workflowInstance.findUnique.mockResolvedValueOnce({
        id: 'wf-1',
        requesterUserId: 'u-cio',
        status: 'PENDING',
        currentStepOrder: 4,
        steps: [
          {
            id: 'step-4',
            stepOrder: 4,
            stageType: 'EXECUTIVE',
            status: 'PENDING',
          },
        ],
      });

      await expect(
        service.actOnCurrentStep({
          workflowInstanceId: 'wf-1',
          actor: mkUser('u-cio', 'CIO'),
          decision: 'APPROVED',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows HR to approve HR stage, advances to EXECUTIVE, and blocks non-HR', async () => {
      prisma.workflowInstance.findUnique.mockResolvedValue({
        id: 'wf-hr',
        moduleType: 'ORG_CHANGE',
        entityId: 'req-hr',
        requesterUserId: 'u-emp',
        status: 'PENDING',
        currentStepOrder: 3,
        steps: [
          {
            id: 'step-3',
            stepOrder: 3,
            stageType: 'HR',
            assignedUserId: null,
            status: 'PENDING',
          },
          {
            id: 'step-4',
            stepOrder: 4,
            stageType: 'EXECUTIVE',
            assignedUserId: null,
            status: 'PENDING',
          },
        ],
      });

      await expect(
        service.actOnCurrentStep({
          workflowInstanceId: 'wf-hr',
          actor: mkUser('u-emp-other', 'EMPLOYEE'),
          decision: 'APPROVED',
        }),
      ).rejects.toThrow(ForbiddenException);

      prisma.workflowInstance.update.mockResolvedValueOnce({
        id: 'wf-hr',
        status: 'PENDING',
        currentStepOrder: 4,
      });

      const res = await service.actOnCurrentStep({
        workflowInstanceId: 'wf-hr',
        actor: mkUser('u-hr', 'HR'),
        decision: 'APPROVED',
      });
      expect(res.currentStepOrder).toBe(4);
    });

    it('rejects workflow, cancels remaining steps, records history, and notifies requester', async () => {
      prisma.workflowInstance.findUnique.mockResolvedValueOnce({
        id: 'wf-rej',
        moduleType: 'ORG_CHANGE',
        entityId: 'req-rej',
        requesterUserId: 'u-hr',
        status: 'PENDING',
        currentStepOrder: 4,
        steps: [
          {
            id: 'step-4',
            stepOrder: 4,
            stageType: 'EXECUTIVE',
            status: 'PENDING',
          },
        ],
      });
      prisma.workflowInstance.update.mockResolvedValueOnce({
        id: 'wf-rej',
        status: 'REJECTED',
      });

      const res = await service.actOnCurrentStep({
        workflowInstanceId: 'wf-rej',
        actor: mkUser('u-ceo', 'CEO'),
        decision: 'REJECTED',
        comments: 'Not aligned with budget',
      });

      expect(res.status).toBe('REJECTED');
      expect(prisma.notificationOutbox.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            recipientUserId: 'u-hr',
            eventType: 'WORKFLOW_REJECTED',
            idempotencyKey: 'wf-reject:wf-rej:4',
          }),
        }),
      );
    });

    it('enforces cancellation authorization and records CANCELLED history', async () => {
      prisma.workflowInstance.findUnique.mockResolvedValue({
        id: 'wf-can',
        requesterUserId: 'u-emp',
        status: 'PENDING',
        currentStepOrder: 1,
      });

      await expect(
        service.cancelWorkflow('wf-can', mkUser('u-other', 'EMPLOYEE')),
      ).rejects.toThrow(ForbiddenException);

      prisma.workflowInstance.update.mockResolvedValueOnce({
        id: 'wf-can',
        status: 'CANCELLED',
      });

      const res = await service.cancelWorkflow(
        'wf-can',
        mkUser('u-emp', 'EMPLOYEE'),
        'Withdrawn',
      );
      expect(res.status).toBe('CANCELLED');
      expect(prisma.workflowHistory.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'CANCELLED',
            actorUserId: 'u-emp',
          }),
        }),
      );
    });

    it('enforces history retrieval authorization for requester, approver, HR, CEO/CIO, and blocks unrelated users', async () => {
      prisma.workflowInstance.findUnique.mockResolvedValue({
        id: 'wf-hist',
        requesterUserId: 'u-emp',
        steps: [{ stepOrder: 1, assignedUserId: 'u-sup' }],
        history: [],
      });

      await expect(
        service.getWorkflowHistory('wf-hist', mkUser('u-unrelated', 'EMPLOYEE')),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.getWorkflowHistory('wf-hist', mkUser('u-cio', 'CIO')),
      ).resolves.toMatchObject({ id: 'wf-hist' });
    });

    it('creates NotificationOutbox on startWorkflow when first pending step has assignedUserId', async () => {
      prisma.workflowInstance.findFirst.mockResolvedValueOnce(null);
      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-1',
        userId: 'u-emp',
        departmentId: 'dept-1',
        designation: 'Operator',
        department: { id: 'dept-1', name: 'Purchase', code: 'PUR' },
      });
      prisma.employeeSupervisorAssignment.findFirst
        .mockResolvedValueOnce({
          supervisorUserId: 'u-sup',
          supervisorUser: {
            id: 'u-sup',
            status: 'ACTIVE',
            category: 'PRODUCTION_MANAGER',
            employee: {
              id: 'emp-sup',
              departmentId: 'dept-1',
              designation: 'Purchase Lead',
            },
          },
        })
        .mockResolvedValueOnce(null);
      prisma.departmentApprovalAuthority.findFirst.mockResolvedValueOnce(null);
      prisma.user.findUnique.mockResolvedValueOnce({ category: 'EMPLOYEE' });
      prisma.workflowInstance.create.mockResolvedValueOnce({
        id: 'wf-new',
        steps: [],
      });

      await service.startWorkflow({
        moduleType: 'PURCHASE',
        entityId: 'po-1',
        requester: mkUser('u-emp', 'EMPLOYEE'),
      });

      expect(prisma.notificationOutbox.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            recipientUserId: 'u-sup',
            eventType: 'WORKFLOW_APPROVAL_PENDING',
            idempotencyKey: 'wf-start:wf-new:step:1:u-sup',
          }),
        }),
      );
    });

    it('marks HR step as exception route when employee has no assigned supervisor', async () => {
      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-nosup',
        userId: 'u-emp-nosup',
        departmentId: 'dept-1',
        designation: 'Operator',
        department: { id: 'dept-1', name: 'Purchase', code: 'PUR' },
      });
      prisma.employeeSupervisorAssignment.findFirst.mockResolvedValueOnce(null);
      prisma.departmentApprovalAuthority.findFirst.mockResolvedValueOnce(null);
      prisma.user.findUnique.mockResolvedValueOnce({ category: 'EMPLOYEE' });

      const chain = await resolver.resolveChain('u-emp-nosup');
      expect(chain.steps[0].stageType).toBe('SUPERVISOR');
      expect(chain.steps[0].status).toBe('SKIPPED');
      expect(chain.steps[0].skipReason).toBe(
        'No assigned supervisor — routed to HR exception review',
      );
      const hrStep = chain.steps.find((s) => s.stageType === 'HR');
      expect(hrStep?.snapshot).toEqual({
        isExceptionRoute: true,
        reason: 'NO_ASSIGNED_SUPERVISOR',
      });
    });

    it('uses external transaction client without opening a nested $transaction', async () => {
      const externalTx = {
        user: { findMany: vi.fn().mockResolvedValueOnce([]) },
        workflowInstance: {
          findUnique: vi.fn(),
          findFirst: vi.fn().mockResolvedValueOnce(null),
          create: vi.fn().mockResolvedValueOnce({ id: 'wf-ext', steps: [] }),
          update: vi.fn(),
        },
        workflowStep: { updateMany: vi.fn() },
        workflowHistory: { create: vi.fn() },
        notificationOutbox: { create: vi.fn() },
      };

      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-ext',
        userId: 'u-emp-ext',
        departmentId: 'dept-1',
        designation: 'Operator',
        department: { id: 'dept-1', name: 'Purchase', code: 'PUR' },
      });
      prisma.employeeSupervisorAssignment.findFirst.mockResolvedValueOnce(null);
      prisma.departmentApprovalAuthority.findFirst.mockResolvedValueOnce(null);
      prisma.user.findUnique.mockResolvedValueOnce({ category: 'EMPLOYEE' });

      await service.startWorkflow(
        {
          moduleType: 'LEAVE',
          entityId: 'leave-ext-1',
          requester: mkUser('u-emp-ext', 'EMPLOYEE'),
        },
        externalTx as never,
      );

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(externalTx.workflowInstance.create).toHaveBeenCalledTimes(1);
    });

    it('uses external transaction client in actOnCurrentStep without opening a nested $transaction', async () => {
      const externalTx = {
        user: { findMany: vi.fn().mockResolvedValueOnce([]) },
        workflowInstance: {
          findUnique: vi.fn().mockResolvedValueOnce({
            id: 'wf-act-ext',
            moduleType: 'LEAVE',
            entityId: 'leave-act-1',
            requesterUserId: 'u-emp',
            status: 'PENDING',
            currentStepOrder: 4,
            steps: [
              {
                id: 'step-4',
                stepOrder: 4,
                stageType: 'EXECUTIVE',
                assignedUserId: null,
                status: 'PENDING',
              },
            ],
          }),
          update: vi.fn().mockResolvedValueOnce({
            id: 'wf-act-ext',
            status: 'APPROVED',
          }),
        },
        workflowStep: { updateMany: vi.fn().mockResolvedValueOnce({ count: 1 }) },
        workflowHistory: { create: vi.fn() },
        notificationOutbox: { create: vi.fn() },
      };

      const res = await service.actOnCurrentStep(
        {
          workflowInstanceId: 'wf-act-ext',
          actor: mkUser('u-cio', 'CIO'),
          decision: 'APPROVED',
        },
        externalTx as never,
      );

      expect(res.status).toBe('APPROVED');
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(externalTx.workflowStep.updateMany).toHaveBeenCalledTimes(1);
      expect(externalTx.workflowHistory.create).toHaveBeenCalledTimes(1);
      expect(externalTx.notificationOutbox.create).toHaveBeenCalledTimes(1);
    });

    it('skips HR stage with auditable reason when HR requester has no supervisor', async () => {
      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-hr-nosup',
        userId: 'u-hr-nosup',
        departmentId: null,
        designation: 'HR',
        department: null,
      });
      prisma.employeeSupervisorAssignment.findFirst.mockResolvedValueOnce(null);
      prisma.user.findUnique.mockResolvedValueOnce({ category: 'HR' });

      const chain = await resolver.resolveChain('u-hr-nosup');
      const hrStep = chain.steps.find((s) => s.stageType === 'HR');
      expect(hrStep?.status).toBe('SKIPPED');
      expect(hrStep?.skipReason).toBe('Requester is HR');
      const execStep = chain.steps.find((s) => s.stageType === 'EXECUTIVE');
      expect(execStep?.status).toBe('PENDING');
    });

    it('notifies all active HR users (deduplicated, excluding requester) with exception metadata on HR exception route', async () => {
      (prisma.user as unknown as { findMany: ReturnType<typeof vi.fn> }).findMany =
        vi.fn().mockResolvedValueOnce([
          { id: 'u-hr-1' },
          { id: 'u-hr-2' },
          { id: 'u-hr-1' },
        ]);
      prisma.workflowInstance.findFirst.mockResolvedValueOnce(null);
      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-nosup',
        userId: 'u-emp-nosup',
        departmentId: 'dept-1',
        designation: 'Operator',
        department: { id: 'dept-1', name: 'Purchase', code: 'PUR' },
      });
      prisma.employeeSupervisorAssignment.findFirst.mockResolvedValueOnce(null);
      prisma.departmentApprovalAuthority.findFirst.mockResolvedValueOnce(null);
      prisma.user.findUnique.mockResolvedValueOnce({ category: 'EMPLOYEE' });
      prisma.workflowInstance.create.mockResolvedValueOnce({
        id: 'wf-hr-exc',
        moduleType: 'LEAVE',
        entityId: 'leave-exc-1',
        requesterUserId: 'u-emp-nosup',
        steps: [],
      });

      await service.startWorkflow({
        moduleType: 'LEAVE',
        entityId: 'leave-exc-1',
        requester: mkUser('u-emp-nosup', 'EMPLOYEE'),
      });

      expect(prisma.notificationOutbox.create).toHaveBeenCalledTimes(2);
      expect(prisma.notificationOutbox.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            recipientUserId: 'u-hr-1',
            eventType: 'WORKFLOW_APPROVAL_PENDING',
            payload: expect.objectContaining({
              workflowInstanceId: 'wf-hr-exc',
              isExceptionRoute: true,
              reason: 'NO_ASSIGNED_SUPERVISOR',
            }),
          }),
        }),
      );
    });

    it('allows PPC requester to approve OVERTIME PPC pool step and blocks non-PPC', async () => {
      prisma.workflowInstance.findUnique.mockResolvedValue({
        id: 'wf-ot-ppc',
        moduleType: 'OVERTIME',
        entityId: 'cmxx2m4se000vwkvuogw8fo55',
        requesterUserId: 'u-ppc',
        status: 'PENDING',
        currentStepOrder: 1,
        steps: [
          {
            id: 'step-ppc',
            stepOrder: 1,
            stageType: 'PPC',
            status: 'PENDING',
            assignedUserId: null,
          },
          {
            id: 'step-mgr',
            stepOrder: 2,
            stageType: 'DEPARTMENT_MANAGER',
            status: 'WAITING',
            assignedUserId: 'u-mgr',
          },
        ],
      });
      prisma.workflowStep.updateMany.mockResolvedValue({ count: 1 });
      (prisma.workflowStep as any).update = vi.fn().mockResolvedValue({});
      prisma.workflowInstance.update.mockResolvedValue({
        id: 'wf-ot-ppc',
        status: 'PENDING',
        currentStepOrder: 2,
      });

      await expect(
        service.actOnCurrentStep({
          workflowInstanceId: 'wf-ot-ppc',
          actor: mkUser('u-emp', 'EMPLOYEE'),
          decision: 'APPROVED',
        }),
      ).rejects.toThrow('You are not authorized to act on the current workflow stage');

      await expect(
        service.actOnCurrentStep({
          workflowInstanceId: 'wf-ot-ppc',
          actor: mkUser('u-sup', 'SUPERVISOR'),
          decision: 'APPROVED',
        }),
      ).rejects.toThrow('You are not authorized to act on the current workflow stage');

      await expect(
        service.actOnCurrentStep({
          workflowInstanceId: 'wf-ot-ppc',
          actor: mkUser('u-mgr', 'MANAGER'),
          decision: 'APPROVED',
        }),
      ).rejects.toThrow('You are not authorized to act on the current workflow stage');

      const res = await service.actOnCurrentStep({
        workflowInstanceId: 'wf-ot-ppc',
        actor: mkUser('u-ppc', 'PPC'),
        decision: 'APPROVED',
        comments: 'Approved by PPC',
      });
      expect(res.currentStepOrder).toBe(2);
    });

    it('routes ADVANCE to HR -> EXECUTIVE for non-HR and EXECUTIVE directly for HR/ADVANCE_POLICY', async () => {
      vi.spyOn(resolver, 'resolveChain').mockResolvedValue({
        requesterUserId: 'u-emp',
        requesterEmployeeId: 'emp-1',
        departmentId: 'dept-1',
        departmentName: 'Production',
        steps: [
          { stepOrder: 1, stageType: 'SUPERVISOR', status: 'PENDING', assignedUserId: 'u-sup', assignedRoleCategory: null, skipReason: null, snapshot: {} },
          { stepOrder: 2, stageType: 'PPC', status: 'SKIPPED', assignedUserId: null, assignedRoleCategory: null, skipReason: 'No PPC', snapshot: {} },
          { stepOrder: 3, stageType: 'DEPARTMENT_MANAGER', status: 'PENDING', assignedUserId: 'u-mgr', assignedRoleCategory: null, skipReason: null, snapshot: {} },
          { stepOrder: 4, stageType: 'HR', status: 'PENDING', assignedUserId: null, assignedRoleCategory: 'HR', skipReason: null, snapshot: {} },
          { stepOrder: 5, stageType: 'EXECUTIVE', status: 'PENDING', assignedUserId: null, assignedRoleCategory: 'CEO', skipReason: null, snapshot: {} },
        ],
      });
      prisma.workflowInstance.findFirst.mockResolvedValue(null);
      prisma.workflowInstance.create.mockResolvedValue({
        id: 'wf-adv-1',
        moduleType: 'ADVANCE',
        entityId: 'adv-1',
        requesterUserId: 'u-emp',
        currentStepOrder: 4,
      });

      await service.startWorkflow({
        moduleType: 'ADVANCE',
        entityId: 'adv-1',
        requester: mkUser('u-emp', 'EMPLOYEE'),
      });
      expect(prisma.workflowInstance.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ currentStepOrder: 4 }),
        }),
      );

      prisma.workflowInstance.create.mockResolvedValue({
        id: 'wf-pol-1',
        moduleType: 'ADVANCE_POLICY',
        entityId: 'pol-1',
        requesterUserId: 'u-hr',
        currentStepOrder: 5,
      });
      await service.startWorkflow({
        moduleType: 'ADVANCE_POLICY',
        entityId: 'pol-1',
        requester: mkUser('u-hr', 'HR'),
      });
      expect(prisma.workflowInstance.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ currentStepOrder: 5 }),
        }),
      );
    });
  });
});
