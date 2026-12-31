import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AuthenticatedUser,
  isTopExecutive,
  TOP_EXECUTIVE_CATEGORIES,
} from '../auth/auth.types.js';
import type {
  Prisma,
  WorkflowModuleType,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WorkflowResolverService } from './workflow-resolver.service.js';

export interface StartWorkflowInput {
  moduleType: WorkflowModuleType;
  entityId: string;
  requester: AuthenticatedUser;
  idempotencyKey?: string;
  supervisorUserId?: string;
  metadata?: Prisma.InputJsonValue;
}

export interface ActOnWorkflowInput {
  workflowInstanceId: string;
  actor: AuthenticatedUser;
  decision: 'APPROVED' | 'REJECTED';
  comments?: string;
}

@Injectable()
export class WorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resolver: WorkflowResolverService,
  ) {}

  private async notifyStageRecipients(
    tx: Prisma.TransactionClient,
    instance: {
      id: string;
      moduleType: WorkflowModuleType;
      entityId: string;
      requesterUserId: string;
    },
    step: {
      stepOrder: number;
      stageType: string;
      assignedUserId: string | null;
      snapshot?: unknown;
    },
    keyPrefix: string,
  ): Promise<void> {
    let recipientIds: string[] = [];

    if (step.assignedUserId) {
      recipientIds = [step.assignedUserId];
    } else if (step.stageType === 'HR') {
      const hrUsers = await tx.user.findMany({
        where: { category: 'HR', status: 'ACTIVE' },
        select: { id: true },
      });
      recipientIds = hrUsers.map((u) => u.id);
    } else if (step.stageType === 'EXECUTIVE') {
      const execUsers = await tx.user.findMany({
        where: {
          category: { in: [...TOP_EXECUTIVE_CATEGORIES] },
          status: 'ACTIVE',
        },
        select: { id: true },
      });
      recipientIds = execUsers.map((u) => u.id);
    }

    const uniqueRecipients = [...new Set(recipientIds)].filter(
      (id) => id !== instance.requesterUserId,
    );
    if (uniqueRecipients.length === 0) return;

    const snap = step.snapshot as Record<string, unknown> | null | undefined;
    const exceptionMeta =
      snap?.isExceptionRoute === true
        ? { isExceptionRoute: true, reason: String(snap.reason) }
        : {};

    for (const recipientUserId of uniqueRecipients) {
      await tx.notificationOutbox.create({
        data: {
          recipientUserId,
          eventType: 'WORKFLOW_APPROVAL_PENDING',
          payload: {
            title: 'Approval Required',
            body: `A ${instance.moduleType} request is pending your approval.`,
            workflowInstanceId: instance.id,
            moduleType: instance.moduleType,
            entityId: instance.entityId,
            ...exceptionMeta,
          },
          idempotencyKey: `${keyPrefix}:${instance.id}:step:${step.stepOrder}:${recipientUserId}`,
        },
      });
    }
  }

  private runInTx<T>(
    fn: (db: Prisma.TransactionClient) => Promise<T>,
    tx?: Prisma.TransactionClient,
  ): Promise<T> {
    return tx ? fn(tx) : this.prisma.$transaction(fn);
  }

  async startWorkflow(
    input: StartWorkflowInput,
    externalTx?: Prisma.TransactionClient,
  ) {
    const db = externalTx ?? this.prisma;
    if (input.idempotencyKey) {
      const existingByKey = await db.workflowInstance.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
      });
      if (existingByKey) return existingByKey;
    }

    const existingPending = await db.workflowInstance.findFirst({
      where: {
        moduleType: input.moduleType,
        entityId: input.entityId,
        status: 'PENDING',
      },
    });
    if (existingPending) {
      throw new ConflictException(
        'An active workflow already exists for this entity',
      );
    }

    const resolved = await this.resolver.resolveChain(input.requester.id);
    if (input.moduleType === 'OVERTIME') {
      if (input.supervisorUserId) {
        const supStep = resolved.steps.find((s) => s.stageType === 'SUPERVISOR');
        if (supStep) {
          supStep.status = 'PENDING';
          supStep.skipReason = null;
          supStep.assignedUserId = input.supervisorUserId;
        }
      }
      const ppcStep = resolved.steps.find((s) => s.stageType === 'PPC');
      if (ppcStep && ppcStep.status === 'SKIPPED') {
        ppcStep.status = 'PENDING';
        ppcStep.skipReason = null;
        ppcStep.assignedUserId =
          input.requester.category === 'PPC' ? input.requester.id : null;
      }
    }
    if (
      input.moduleType === 'ADVANCE' ||
      input.moduleType === 'ADVANCE_POLICY'
    ) {
      for (const s of resolved.steps) {
        if (
          s.stageType === 'SUPERVISOR' ||
          s.stageType === 'PPC' ||
          s.stageType === 'DEPARTMENT_MANAGER'
        ) {
          s.status = 'SKIPPED';
          s.skipReason = 'Not applicable for Advance workflow';
        }
        if (
          s.stageType === 'HR' &&
          (input.moduleType === 'ADVANCE_POLICY' ||
            input.requester.category === 'HR')
        ) {
          s.status = 'SKIPPED';
          s.skipReason =
            input.moduleType === 'ADVANCE_POLICY'
              ? 'Policy requires executive approval'
              : 'Applicant is HR';
        }
      }
    }
    const firstPending = resolved.steps.find((s) => s.status === 'PENDING');
    if (!firstPending) {
      throw new BadRequestException('No eligible approval stage resolved');
    }

    return this.runInTx(async (tx) => {
      const instance = await tx.workflowInstance.create({
        data: {
          moduleType: input.moduleType,
          entityId: input.entityId,
          requesterUserId: input.requester.id,
          requesterEmployeeId: resolved.requesterEmployeeId,
          departmentId: resolved.departmentId,
          status: 'PENDING',
          currentStepOrder: firstPending.stepOrder,
          idempotencyKey: input.idempotencyKey ?? null,
          metadata: input.metadata ?? undefined,
          steps: {
            create: resolved.steps.map((s) => ({
              stepOrder: s.stepOrder,
              stageType: s.stageType,
              assignedUserId: s.assignedUserId,
              assignedRoleCategory: s.assignedRoleCategory,
              status: s.status,
              skipReason: s.skipReason,
              snapshot: s.snapshot as Prisma.InputJsonValue,
            })),
          },
          history: {
            create: [
              {
                stepOrder: firstPending.stepOrder,
                action: 'STARTED',
                actorUserId: input.requester.id,
                actorCategory: input.requester.category,
                comments: 'Workflow started',
              },
              ...resolved.steps
                .filter((s) => s.status === 'SKIPPED')
                .map((s) => ({
                  stepOrder: s.stepOrder,
                  action: 'SKIPPED' as const,
                  actorUserId: null,
                  actorCategory: null,
                  comments: s.skipReason ?? 'Stage skipped',
                })),
            ],
          },
        },
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
      });

      await this.notifyStageRecipients(tx, instance, firstPending, 'wf-start');

      return instance;
    }, externalTx);
  }

  async actOnCurrentStep(
    input: ActOnWorkflowInput,
    externalTx?: Prisma.TransactionClient,
  ) {
    if (input.decision === 'REJECTED' && !input.comments?.trim()) {
      throw new BadRequestException('Rejection comments are required');
    }

    return this.runInTx(async (tx) => {
      const instance = await tx.workflowInstance.findUnique({
        where: { id: input.workflowInstanceId },
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
      });
      if (!instance) {
        throw new NotFoundException('Workflow instance not found');
      }
      if (instance.status !== 'PENDING') {
        throw new ConflictException('Workflow is already completed');
      }
      const currentStep = instance.steps.find(
        (s) => s.stepOrder === instance.currentStepOrder,
      );
      if (!currentStep || currentStep.status !== 'PENDING') {
        throw new ConflictException('No pending step available for action');
      }

      const isOvertimePpcStage =
        instance.moduleType === 'OVERTIME' &&
        currentStep.stageType === 'PPC' &&
        input.actor.category === 'PPC';

      if (instance.requesterUserId === input.actor.id && !isOvertimePpcStage) {
        throw new ForbiddenException('Requester cannot approve their own request');
      }

      const authorized =
        currentStep.stageType === 'EXECUTIVE'
          ? isTopExecutive(input.actor)
          : currentStep.stageType === 'HR'
            ? input.actor.category === 'HR'
            : currentStep.stageType === 'PPC' &&
                instance.moduleType === 'OVERTIME' &&
                input.actor.category === 'PPC'
              ? currentStep.assignedUserId === null ||
                currentStep.assignedUserId === input.actor.id
              : currentStep.assignedUserId === input.actor.id;

      if (!authorized) {
        throw new ForbiddenException(
          'You are not authorized to act on the current workflow stage',
        );
      }

      const updatedStep = await tx.workflowStep.updateMany({
        where: { id: currentStep.id, status: 'PENDING' },
        data: {
          status: input.decision,
          actedByUserId: input.actor.id,
          actedAt: new Date(),
          comments: input.comments?.trim() ?? null,
        },
      });
      if (updatedStep.count === 0) {
        throw new ConflictException(
          'Concurrent decision already completed this stage',
        );
      }

      const history = await tx.workflowHistory.create({
        data: {
          workflowInstanceId: instance.id,
          stepOrder: currentStep.stepOrder,
          action: input.decision,
          actorUserId: input.actor.id,
          actorCategory: input.actor.category,
          comments: input.comments?.trim() ?? null,
        },
      });

      if (input.decision === 'REJECTED') {
        await tx.workflowStep.updateMany({
          where: {
            workflowInstanceId: instance.id,
            status: 'PENDING',
            stepOrder: { gt: currentStep.stepOrder },
          },
          data: { status: 'CANCELLED' },
        });
        const rejected = await tx.workflowInstance.update({
          where: { id: instance.id },
          data: { status: 'REJECTED', completedAt: new Date() },
        });
        await tx.notificationOutbox.create({
          data: {
            recipientUserId: instance.requesterUserId,
            eventType: 'WORKFLOW_REJECTED',
            payload: {
              title: 'Request Rejected',
              body: `Your ${instance.moduleType} request was rejected.`,
              workflowInstanceId: instance.id,
              moduleType: instance.moduleType,
              entityId: instance.entityId,
            },
            idempotencyKey: `wf-reject:${instance.id}:${currentStep.stepOrder}`,
          },
        });
        return rejected;
      }

      const nextPending = instance.steps.find(
        (s) => s.stepOrder > currentStep.stepOrder && s.status === 'PENDING',
      );
      if (nextPending) {
        const advanced = await tx.workflowInstance.update({
          where: { id: instance.id },
          data: { currentStepOrder: nextPending.stepOrder },
        });
        const nextKeyPrefix = history?.id ? `wf-next:${history.id}` : 'wf-next';
        await this.notifyStageRecipients(tx, instance, nextPending, nextKeyPrefix);
        return advanced;
      }

      const completed = await tx.workflowInstance.update({
        where: { id: instance.id },
        data: { status: 'APPROVED', completedAt: new Date() },
      });
      await tx.notificationOutbox.create({
        data: {
          recipientUserId: instance.requesterUserId,
          eventType: 'WORKFLOW_APPROVED',
          payload: {
            title: 'Request Approved',
            body: `Your ${instance.moduleType} request has been approved.`,
            workflowInstanceId: instance.id,
            moduleType: instance.moduleType,
            entityId: instance.entityId,
          },
          idempotencyKey: `wf-approve:${instance.id}`,
        },
      });
      return completed;
    }, externalTx);
  }

  async cancelWorkflow(
    workflowInstanceId: string,
    actor: AuthenticatedUser,
    comments?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const instance = await tx.workflowInstance.findUnique({
        where: { id: workflowInstanceId },
      });
      if (!instance) {
        throw new NotFoundException('Workflow instance not found');
      }
      if (instance.status !== 'PENDING') {
        throw new ConflictException('Only pending workflows can be cancelled');
      }
      if (
        instance.requesterUserId !== actor.id &&
        actor.category !== 'HR' &&
        !isTopExecutive(actor)
      ) {
        throw new ForbiddenException(
          'Not authorized to cancel this workflow',
        );
      }

      await tx.workflowStep.updateMany({
        where: { workflowInstanceId, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });
      const history = await tx.workflowHistory.create({
        data: {
          workflowInstanceId,
          stepOrder: instance.currentStepOrder,
          action: 'CANCELLED',
          actorUserId: actor.id,
          actorCategory: actor.category,
          comments: comments?.trim() ?? 'Workflow cancelled',
        },
      });

      return tx.workflowInstance.update({
        where: { id: workflowInstanceId },
        data: { status: 'CANCELLED', completedAt: new Date() },
      });
    });
  }

  async getWorkflowHistory(workflowInstanceId: string, actor: AuthenticatedUser) {
    const instance = await this.prisma.workflowInstance.findUnique({
      where: { id: workflowInstanceId },
      include: {
        steps: { orderBy: { stepOrder: 'asc' } },
        history: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!instance) {
      throw new NotFoundException('Workflow instance not found');
    }

    const isAssigned = instance.steps.some(
      (s) => s.assignedUserId === actor.id,
    );
    if (
      instance.requesterUserId !== actor.id &&
      !isAssigned &&
      actor.category !== 'HR' &&
      !isTopExecutive(actor)
    ) {
      throw new ForbiddenException(
        'Not authorized to view this workflow history',
      );
    }

    return instance;
  }
}
