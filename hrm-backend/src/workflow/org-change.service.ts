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
} from '../auth/auth.types.js';
import type { EmploymentStatus, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WorkflowService } from './workflow.service.js';

export type OrgChangeOperation =
  | 'EMPLOYEE_ORG_UPDATE'
  | 'EMPLOYEE_STATUS_CHANGE'
  | 'DEPARTMENT_CREATE'
  | 'DEPARTMENT_UPDATE'
  | 'DEPARTMENT_DELETE'
  | 'DESIGNATION_CREATE'
  | 'DESIGNATION_UPDATE'
  | 'DESIGNATION_DELETE';

export interface OrgChangeMetadata {
  operation: OrgChangeOperation;
  targetId: string | null;
  before?: Record<string, unknown> | null;
  proposed: Record<string, unknown>;
}

export interface SubmitOrgChangeInput {
  actor: AuthenticatedUser;
  operation: OrgChangeOperation;
  targetId: string | null;
  before?: Record<string, unknown> | null;
  proposed: Record<string, unknown>;
  idempotencyKey?: string;
}

export interface ReviewOrgChangeInput {
  workflowInstanceId: string;
  actor: AuthenticatedUser;
  decision: 'APPROVED' | 'REJECTED';
  comments?: string;
}

@Injectable()
export class OrgChangeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflowService: WorkflowService,
  ) {}

  assertCanDirectMutate(
    actor: AuthenticatedUser,
    operation: OrgChangeOperation,
  ): void {
    if (!isTopExecutive(actor)) {
      throw new ForbiddenException(
        `Direct execution of ${operation} requires CEO or CIO approval. Submit an ORG_CHANGE workflow request instead.`,
      );
    }
  }

  async submitOrgChange(input: SubmitOrgChangeInput) {
    if (input.actor.category !== 'HR' && !isTopExecutive(input.actor)) {
      throw new ForbiddenException(
        'Only HR, CEO, or CIO can submit organizational change requests',
      );
    }

    const entityId =
      input.targetId ?? `${input.operation}:${input.idempotencyKey ?? Date.now()}`;
    const metadata: OrgChangeMetadata = {
      operation: input.operation,
      targetId: input.targetId,
      before: input.before ?? null,
      proposed: input.proposed,
    };

    return this.workflowService.startWorkflow({
      moduleType: 'ORG_CHANGE',
      entityId,
      requester: input.actor,
      idempotencyKey: input.idempotencyKey,
      metadata: metadata as unknown as Prisma.InputJsonValue,
    });
  }

  async reviewOrgChange(input: ReviewOrgChangeInput) {
    if (!isTopExecutive(input.actor)) {
      throw new ForbiddenException(
        'Only CEO or CIO can approve or reject organizational change requests',
      );
    }
    if (input.decision === 'REJECTED' && !input.comments?.trim()) {
      throw new BadRequestException('Rejection comments are required');
    }

    return this.prisma.$transaction(async (tx) => {
      const instance = await tx.workflowInstance.findUnique({
        where: { id: input.workflowInstanceId },
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
      });
      if (!instance) {
        throw new NotFoundException('Workflow instance not found');
      }
      if (instance.moduleType !== 'ORG_CHANGE') {
        throw new BadRequestException('Workflow is not an ORG_CHANGE request');
      }
      if (instance.status !== 'PENDING') {
        throw new ConflictException('Workflow is already completed');
      }
      if (instance.requesterUserId === input.actor.id) {
        throw new ForbiddenException(
          'Executive cannot approve or reject their own request',
        );
      }

      const execStep = instance.steps.find(
        (s) => s.stageType === 'EXECUTIVE' && s.status === 'PENDING',
      );
      if (!execStep) {
        throw new ConflictException('No pending EXECUTIVE stage available');
      }

      const transitioned = await tx.workflowStep.updateMany({
        where: { id: execStep.id, status: 'PENDING' },
        data: {
          status: input.decision,
          actedByUserId: input.actor.id,
          actedAt: new Date(),
          comments: input.comments?.trim() ?? null,
        },
      });
      if (transitioned.count === 0) {
        throw new ConflictException(
          'Concurrent decision already completed this organizational change',
        );
      }

      await tx.workflowHistory.create({
        data: {
          workflowInstanceId: instance.id,
          stepOrder: execStep.stepOrder,
          action: input.decision,
          actorUserId: input.actor.id,
          actorCategory: input.actor.category,
          comments: input.comments?.trim() ?? null,
        },
      });

      if (input.decision === 'REJECTED') {
        const rejected = await tx.workflowInstance.update({
          where: { id: instance.id },
          data: { status: 'REJECTED', completedAt: new Date() },
        });
        await tx.notificationOutbox.create({
          data: {
            recipientUserId: instance.requesterUserId,
            eventType: 'ORG_CHANGE_REJECTED',
            title: 'Organizational Change Rejected',
            body: 'Your organizational change request was rejected.',
            payload: { workflowInstanceId: instance.id },
            idempotencyKey: `org-reject:${instance.id}`,
          },
        });
        return rejected;
      }

      const meta = instance.metadata as unknown as OrgChangeMetadata | null;
      if (!meta || !meta.operation || !meta.proposed) {
        throw new BadRequestException('Invalid ORG_CHANGE workflow metadata');
      }

      await this.applyOrgMutation(tx, meta);

      const approved = await tx.workflowInstance.update({
        where: { id: instance.id },
        data: { status: 'APPROVED', completedAt: new Date() },
      });
      await tx.notificationOutbox.create({
        data: {
          recipientUserId: instance.requesterUserId,
          eventType: 'ORG_CHANGE_APPROVED',
          title: 'Organizational Change Approved',
          body: 'Your organizational change request has been approved and applied.',
          payload: { workflowInstanceId: instance.id },
          idempotencyKey: `org-approve:${instance.id}`,
        },
      });
      return approved;
    });
  }

  private async applyOrgMutation(
    tx: Prisma.TransactionClient,
    meta: OrgChangeMetadata,
  ): Promise<void> {
    switch (meta.operation) {
      case 'EMPLOYEE_ORG_UPDATE': {
        if (!meta.targetId) {
          throw new BadRequestException('Missing target employee ID');
        }
        await tx.employee.update({
          where: { id: meta.targetId },
          data: {
            ...(meta.proposed.departmentId !== undefined
              ? { departmentId: meta.proposed.departmentId as string | null }
              : {}),
            ...(meta.proposed.designationId !== undefined
              ? { designationId: meta.proposed.designationId as string | null }
              : {}),
            ...(meta.proposed.designation !== undefined
              ? { designation: meta.proposed.designation as string }
              : {}),
          },
        });
        return;
      }
      case 'EMPLOYEE_STATUS_CHANGE': {
        if (!meta.targetId || !meta.proposed.employmentStatus) {
          throw new BadRequestException('Missing employee ID or status');
        }
        await tx.employee.update({
          where: { id: meta.targetId },
          data: {
            employmentStatus: meta.proposed.employmentStatus as EmploymentStatus,
          },
        });
        return;
      }
      case 'DEPARTMENT_CREATE': {
        await tx.department.create({
          data: {
            code: String(meta.proposed.code),
            name: String(meta.proposed.name),
            description:
              typeof meta.proposed.description === 'string'
                ? meta.proposed.description
                : null,
          },
        });
        return;
      }
      case 'DEPARTMENT_UPDATE': {
        if (!meta.targetId) {
          throw new BadRequestException('Missing target department ID');
        }
        await tx.department.update({
          where: { id: meta.targetId },
          data: {
            ...(meta.proposed.name !== undefined
              ? { name: String(meta.proposed.name) }
              : {}),
            ...(meta.proposed.description !== undefined
              ? { description: meta.proposed.description as string | null }
              : {}),
          },
        });
        return;
      }
      case 'DEPARTMENT_DELETE': {
        if (!meta.targetId) {
          throw new BadRequestException('Missing target department ID');
        }
        await tx.department.delete({ where: { id: meta.targetId } });
        return;
      }
      case 'DESIGNATION_CREATE': {
        await tx.designation.create({
          data: {
            departmentId: String(meta.proposed.departmentId),
            name: String(meta.proposed.name),
          },
        });
        return;
      }
      case 'DESIGNATION_UPDATE': {
        if (!meta.targetId) {
          throw new BadRequestException('Missing target designation ID');
        }
        await tx.designation.update({
          where: { id: meta.targetId },
          data: {
            ...(meta.proposed.name !== undefined
              ? { name: String(meta.proposed.name) }
              : {}),
          },
        });
        return;
      }
      case 'DESIGNATION_DELETE': {
        if (!meta.targetId) {
          throw new BadRequestException('Missing target designation ID');
        }
        await tx.designation.delete({ where: { id: meta.targetId } });
        return;
      }
      default:
        throw new BadRequestException('Unsupported organizational operation');
    }
  }
}
