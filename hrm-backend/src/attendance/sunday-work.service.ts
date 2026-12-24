import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import {
  SundayWorkScope,
  SundayWorkStatus,
  UserCategory,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { normalizeUtcDate } from './attendance-ingestion.service.js';
import type { CreateSundayWorkProposalDto } from './dto/sunday-work.dto.js';

@Injectable()
export class SundayWorkService {
  constructor(private readonly prisma: PrismaService) {}

  async propose(actor: AuthenticatedUser, dto: CreateSundayWorkProposalDto) {
    if (actor.category !== UserCategory.HR) {
      throw new ForbiddenException(
        'Only HR can propose a Sunday working day',
      );
    }

    const parsed = new Date(dto.date);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('Invalid Sunday date');
    }
    const dateOnly = normalizeUtcDate(parsed);
    if (dateOnly.getUTCDay() !== 0) {
      throw new BadRequestException('Proposed date must be a Sunday');
    }

    const reason = dto.reason?.trim();
    if (!reason) {
      throw new BadRequestException('Reason is required');
    }

    const uniqueDeptIds =
      dto.scope === SundayWorkScope.SELECTED_DEPARTMENTS
        ? Array.from(new Set((dto.departmentIds ?? []).map((id) => id.trim()).filter(Boolean)))
        : [];

    if (
      dto.scope === SundayWorkScope.SELECTED_DEPARTMENTS &&
      uniqueDeptIds.length === 0
    ) {
      throw new BadRequestException(
        'At least one department must be selected for SELECTED_DEPARTMENTS scope',
      );
    }

    if (uniqueDeptIds.length > 0) {
      const existingDepts = await this.prisma.department.findMany({
        where: { id: { in: uniqueDeptIds } },
        select: { id: true },
      });
      if (existingDepts.length !== uniqueDeptIds.length) {
        throw new BadRequestException('One or more selected departments do not exist');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const proposal = await tx.sundayWorkProposal.create({
        data: {
          date: dateOnly,
          scope: dto.scope,
          status: SundayWorkStatus.PENDING,
          reason,
          proposedById: actor.id,
          ...(uniqueDeptIds.length > 0
            ? {
                departments: {
                  create: uniqueDeptIds.map((departmentId) => ({
                    departmentId,
                  })),
                },
              }
            : {}),
        },
        include: {
          proposedBy: { select: { id: true, username: true, email: true } },
          reviewedBy: { select: { id: true, username: true, email: true } },
          departments: {
            include: {
              department: { select: { id: true, code: true, name: true } },
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          userId: actor.id,
          action: 'SUNDAY_WORK_PROPOSED',
          resource: 'SundayWorkProposal',
          targetId: proposal.id,
          metadata: {
            date: dateOnly.toISOString().slice(0, 10),
            scope: dto.scope,
            departmentIds: uniqueDeptIds,
            reason,
          },
        },
      });

      return proposal;
    });
  }

  async listProposals(query?: {
    status?: string;
    from?: string;
    to?: string;
    departmentId?: string;
  }) {
    let statusFilter: SundayWorkStatus | undefined;
    if (query?.status) {
      if (
        !Object.values(SundayWorkStatus).includes(
          query.status as SundayWorkStatus,
        )
      ) {
        throw new BadRequestException('Invalid proposal status');
      }
      statusFilter = query.status as SundayWorkStatus;
    }

    const fromDate = query?.from ? normalizeUtcDate(new Date(query.from)) : undefined;
    const toDate = query?.to ? normalizeUtcDate(new Date(query.to)) : undefined;
    if (fromDate && Number.isNaN(fromDate.getTime())) {
      throw new BadRequestException('Invalid from date');
    }
    if (toDate && Number.isNaN(toDate.getTime())) {
      throw new BadRequestException('Invalid to date');
    }

    const deptId = query?.departmentId?.trim() || undefined;

    return this.prisma.sundayWorkProposal.findMany({
      where: {
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(fromDate || toDate
          ? {
              date: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
        ...(deptId
          ? {
              OR: [
                { scope: SundayWorkScope.ALL_EMPLOYEES },
                { departments: { some: { departmentId: deptId } } },
              ],
            }
          : {}),
      },
      orderBy: [{ date: 'desc' }, { proposedAt: 'desc' }],
      include: {
        proposedBy: { select: { id: true, username: true, email: true } },
        reviewedBy: { select: { id: true, username: true, email: true } },
        departments: {
          include: {
            department: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });
  }

  async reviewProposal(
    actor: AuthenticatedUser,
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    decisionReason?: string,
  ) {
    if (actor.category !== UserCategory.CEO) {
      throw new ForbiddenException(
        'Only CEO can approve or reject Sunday working day proposals',
      );
    }

    const existing = await this.prisma.sundayWorkProposal.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Sunday working day proposal not found');
    }
    if (existing.status !== SundayWorkStatus.PENDING) {
      throw new BadRequestException(
        `Only PENDING proposals can be reviewed (current status: ${existing.status})`,
      );
    }

    const trimmedReason = decisionReason?.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.sundayWorkProposal.update({
        where: { id },
        data: {
          status:
            decision === 'APPROVED'
              ? SundayWorkStatus.APPROVED
              : SundayWorkStatus.REJECTED,
          reviewedById: actor.id,
          reviewedAt: new Date(),
          decisionReason: trimmedReason,
        },
        include: {
          proposedBy: { select: { id: true, username: true, email: true } },
          reviewedBy: { select: { id: true, username: true, email: true } },
          departments: {
            include: {
              department: { select: { id: true, code: true, name: true } },
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          userId: actor.id,
          action:
            decision === 'APPROVED'
              ? 'SUNDAY_WORK_APPROVED'
              : 'SUNDAY_WORK_REJECTED',
          resource: 'SundayWorkProposal',
          targetId: id,
          metadata: {
            date: existing.date.toISOString().slice(0, 10),
            scope: existing.scope,
            decisionReason: trimmedReason,
          },
        },
      });

      return updated;
    });
  }

  async isSundayWorkApprovedForEmployee(
    date: Date,
    departmentId: string | null,
  ): Promise<boolean> {
    const dateOnly = normalizeUtcDate(date);
    if (dateOnly.getUTCDay() !== 0) {
      return false;
    }

    const approved = await this.prisma.sundayWorkProposal.findFirst({
      where: {
        date: dateOnly,
        status: SundayWorkStatus.APPROVED,
        OR: [
          { scope: SundayWorkScope.ALL_EMPLOYEES },
          ...(departmentId
            ? [
                {
                  scope: SundayWorkScope.SELECTED_DEPARTMENTS,
                  departments: { some: { departmentId } },
                },
              ]
            : []),
        ],
      },
      select: { id: true },
    });

    return Boolean(approved);
  }
}
