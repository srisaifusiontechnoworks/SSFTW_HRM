import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { type AuthenticatedUser, isTopExecutive } from '../auth/auth.types.js';
import type { RegularizeAbsenceDto } from './dto/regularize-absence.dto.js';
import { LeaveBalanceService } from './leave-balance.service.js';

@Injectable()
export class LeaveRegularizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balanceService: LeaveBalanceService,
  ) {}

  async regularizeAbsence(dto: RegularizeAbsenceDto, actorId: string) {
    const startDate = new Date(`${dto.startDate}T00:00:00.000Z`);
    const endDate = new Date(`${dto.endDate}T00:00:00.000Z`);
    if (startDate > endDate) {
      throw new BadRequestException('startDate must not exceed endDate');
    }

    const clDays = dto.clDays ?? 0;
    const lopDays = dto.lopDays ?? 0;

    if (dto.decision === 'REGULARIZE_CL' && clDays <= 0) {
      throw new BadRequestException('REGULARIZE_CL requires clDays > 0');
    }
    if (dto.decision === 'MARK_LOP' && (clDays !== 0 || lopDays <= 0)) {
      throw new BadRequestException(
        'MARK_LOP requires clDays = 0 and lopDays > 0',
      );
    }

    let normalizedLopDates: Array<{ date: Date; lopDays: number }> = [];
    if (dto.decision === 'MARK_LOP') {
      const rawDates =
        dto.selectedDates && dto.selectedDates.length > 0
          ? dto.selectedDates
          : startDate.getTime() === endDate.getTime()
            ? [{ date: dto.startDate, lopDays }]
            : null;
      if (!rawDates) {
        throw new BadRequestException(
          'selectedDates are required for multi-day MARK_LOP regularization',
        );
      }
      const seen = new Set<string>();
      let sum = 0;
      for (const item of rawDates) {
        if (seen.has(item.date)) {
          throw new BadRequestException(
            `Duplicate selected date: ${item.date}`,
          );
        }
        seen.add(item.date);
        const d = new Date(`${item.date}T00:00:00.000Z`);
        if (Number.isNaN(d.getTime()) || d < startDate || d > endDate) {
          throw new BadRequestException(
            `Selected date ${item.date} is outside absence range`,
          );
        }
        if (item.lopDays !== 0.5 && item.lopDays !== 1) {
          throw new BadRequestException(
            `Selected date ${item.date} lopDays must be 0.5 or 1`,
          );
        }
        sum += item.lopDays;
        normalizedLopDates.push({ date: d, lopDays: item.lopDays });
      }
      if (Math.round(sum * 100) !== Math.round(lopDays * 100)) {
        throw new BadRequestException(
          'Sum of selectedDates lopDays must equal total lopDays',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({
        where: { id: dto.employeeId },
        select: { id: true, userId: true },
      });
      if (!employee) {
        throw new NotFoundException('Employee not found');
      }
      if (employee.userId === actorId) {
        throw new ForbiddenException(
          'Cannot regularize your own uninformed absence',
        );
      }

      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`uninformed-absence:${dto.employeeId}`}))`;
      }

      if (dto.decision === 'MARK_LOP' && normalizedLopDates.length > 0) {
        const targetDates = normalizedLopDates.map((d) => d.date);
        const existingDays = tx.uninformedAbsenceDay?.findMany
          ? await tx.uninformedAbsenceDay.findMany({
              where: {
                date: { in: targetDates },
                uninformedAbsence: { employeeId: dto.employeeId },
              },
              select: { date: true },
            })
          : [];

        const legacyParents = tx.uninformedAbsence?.findMany
          ? await tx.uninformedAbsence.findMany({
              where: {
                employeeId: dto.employeeId,
                days: { none: {} },
                startDate: { lte: endDate },
                endDate: { gte: startDate },
              },
              select: { startDate: true, endDate: true },
            })
          : [];

        const conflictSet = new Set<string>();
        for (const row of existingDays) {
          conflictSet.add(row.date.toISOString().slice(0, 10));
        }
        for (const parent of legacyParents) {
          for (const d of targetDates) {
            if (d >= parent.startDate && d <= parent.endDate) {
              conflictSet.add(d.toISOString().slice(0, 10));
            }
          }
        }
        if (conflictSet.size > 0) {
          const conflictingDates = Array.from(conflictSet).sort();
          throw new ConflictException(
            `Already regularized LOP for date(s): ${conflictingDates.join(', ')}`,
          );
        }
      }

      const absence = await tx.uninformedAbsence.create({
        data: {
          employeeId: dto.employeeId,
          startDate,
          endDate,
          investigationReason: dto.investigationReason,
          decision: dto.decision,
          clDays,
          lopDays,
          decidedById: actorId,
          remarks: dto.remarks ?? null,
        },
      });

      if (normalizedLopDates.length > 0) {
        await tx.uninformedAbsenceDay.createMany({
          data: normalizedLopDates.map((d) => ({
            uninformedAbsenceId: absence.id,
            date: d.date,
            lopDays: d.lopDays,
          })),
        });
      }

      if (dto.decision === 'REGULARIZE_CL') {
        const year = startDate.getUTCFullYear();
        const month = startDate.getUTCMonth() + 1;
        await this.balanceService.recordLedgerEntry(tx, {
          employeeId: dto.employeeId,
          year,
          month,
          transactionType: 'REGULARIZATION',
          quantity: -clDays,
          effectiveDate: startDate,
          referenceType: 'UNINFORMED_ABSENCE',
          referenceId: absence.id,
          idempotencyKey: `REGULARIZATION:${absence.id}`,
          remarks: dto.investigationReason,
          createdById: actorId,
        });
      }

      await tx.auditLog.create({
        data: {
          userId: actorId,
          action: 'UNINFORMED_ABSENCE_REGULARIZED',
          resource: 'UninformedAbsence',
          targetId: absence.id,
          metadata: {
            employeeId: dto.employeeId,
            decision: dto.decision,
            clDays,
            lopDays,
          },
        },
      });

      return absence;
    });
  }

  async resolvePendingAbsence(
    id: string,
    dto: { clDays: number; lopDays: number; remarks: string },
    actorId: string,
  ) {
    const remarks = typeof dto.remarks === 'string' ? dto.remarks.trim() : '';
    if (!remarks) {
      throw new BadRequestException('Remarks are required to resolve an absence');
    }
    const clDays = Number(dto.clDays ?? 0);
    const lopDays = Number(dto.lopDays ?? 0);
    if (clDays < 0 || lopDays < 0 || clDays + lopDays <= 0) {
      throw new BadRequestException(
        'clDays and lopDays must be non-negative and sum to > 0',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const absence = await tx.uninformedAbsence.findUnique({
        where: { id },
        include: { employee: { select: { id: true, userId: true } } },
      });
      if (!absence) {
        throw new NotFoundException('Uninformed absence case not found');
      }
      if (absence.status !== 'PENDING') {
        throw new ConflictException(
          `Cannot resolve absence in ${absence.status} status`,
        );
      }
      if (absence.employee.userId === actorId) {
        throw new ForbiddenException(
          'Cannot resolve your own uninformed absence',
        );
      }

      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`uninformed-absence:${absence.employeeId}`}))`;
      }

      if (clDays > 0) {
        const year = absence.startDate.getUTCFullYear();
        const month = absence.startDate.getUTCMonth() + 1;
        await this.balanceService.recordLedgerEntry(tx, {
          employeeId: absence.employeeId,
          year,
          month,
          transactionType: 'REGULARIZATION',
          quantity: -clDays,
          effectiveDate: absence.startDate,
          referenceType: 'UNINFORMED_ABSENCE',
          referenceId: absence.id,
          idempotencyKey: `REGULARIZATION:${absence.id}`,
          remarks,
          createdById: actorId,
        });
      }

      await tx.uninformedAbsenceDay.upsert({
        where: {
          uninformedAbsenceId_date: {
            uninformedAbsenceId: absence.id,
            date: absence.startDate,
          },
        },
        update: { clDays, lopDays },
        create: {
          uninformedAbsenceId: absence.id,
          date: absence.startDate,
          clDays,
          lopDays,
        },
      });

      const decision =
        clDays > 0 && lopDays === 0 ? 'REGULARIZE_CL' : 'MARK_LOP';

      const updated = await tx.uninformedAbsence.update({
        where: { id: absence.id },
        data: {
          status: 'RESOLVED',
          decision,
          clDays,
          lopDays,
          decidedById: actorId,
          decidedAt: new Date(),
          remarks,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: actorId,
          action: 'UNINFORMED_ABSENCE_RESOLVED',
          resource: 'UninformedAbsence',
          targetId: absence.id,
          metadata: {
            employeeId: absence.employeeId,
            previousStatus: 'PENDING',
            newStatus: 'RESOLVED',
            decision,
            clDays,
            lopDays,
            remarks,
          },
        },
      });

      return updated;
    });
  }

  async listUnauthorizedAbsences(user: AuthenticatedUser, employeeId?: string) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only HR or CEO can view unauthorized absence records',
      );
    }
    return this.prisma.uninformedAbsence.findMany({
      where: {
        ...(employeeId ? { employeeId } : {}),
        ...(user.category === 'HR' ? { employee: { assignedHrId: user.id } } : {}),
      },
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
          },
        },
        decidedBy: {
          select: { id: true, username: true },
        },
      },
      orderBy: { decidedAt: 'desc' },
    });
  }
}
