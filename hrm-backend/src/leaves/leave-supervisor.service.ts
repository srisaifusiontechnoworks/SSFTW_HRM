import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AssignShiftDto } from './dto/assign-shift.dto.js';
import type { AssignSupervisorDto } from './dto/assign-supervisor.dto.js';

@Injectable()
export class LeaveSupervisorService {
  constructor(private readonly prisma: PrismaService) {}

  async assignSupervisor(dto: AssignSupervisorDto, assignedById: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (employee.userId === dto.supervisorUserId) {
      throw new BadRequestException(
        'An employee cannot be assigned as their own supervisor',
      );
    }

    const supervisor = await this.prisma.user.findUnique({
      where: { id: dto.supervisorUserId },
    });
    if (!supervisor || supervisor.status !== 'ACTIVE') {
      throw new BadRequestException(
        'Assigned supervisor must be an active user',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.employeeSupervisorAssignment.updateMany({
        where: { employeeId: dto.employeeId, isActive: true },
        data: { isActive: false, endedAt: new Date() },
      });

      return tx.employeeSupervisorAssignment.create({
        data: {
          employeeId: dto.employeeId,
          supervisorUserId: dto.supervisorUserId,
          assignedById,
          reason: dto.reason ?? null,
          isActive: true,
        },
      });
    });
  }

  async getSupervisorHistory(employeeId: string) {
    return this.prisma.employeeSupervisorAssignment.findMany({
      where: { employeeId },
      orderBy: { assignedAt: 'desc' },
    });
  }

  async assignShift(dto: AssignShiftDto, assignedById: string) {
    const effectiveFrom = new Date(`${dto.effectiveFrom}T00:00:00.000Z`);
    if (Number.isNaN(effectiveFrom.getTime())) {
      throw new BadRequestException('Invalid effectiveFrom date');
    }

    return this.prisma.$transaction(async (tx) => {
      // Acquire employee-level advisory lock before reading or writing shift assignments
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('shift:' || ${dto.employeeId}))`;

      const openAssignment = await tx.employeeShiftAssignment.findFirst({
        where: { employeeId: dto.employeeId, effectiveTo: null },
      });

      if (openAssignment) {
        if (openAssignment.effectiveFrom >= effectiveFrom) {
          throw new ConflictException(
            'New shift effectiveFrom must be after the current open shift effectiveFrom',
          );
        }
        const closeDate = new Date(effectiveFrom);
        closeDate.setUTCDate(closeDate.getUTCDate() - 1);
        await tx.employeeShiftAssignment.update({
          where: { id: openAssignment.id },
          data: { effectiveTo: closeDate },
        });
      }

      const overlapping = await tx.employeeShiftAssignment.findFirst({
        where: {
          employeeId: dto.employeeId,
          effectiveFrom: { lte: effectiveFrom },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: effectiveFrom } }],
        },
      });
      if (overlapping) {
        throw new ConflictException(
          'Shift assignment overlaps with an existing historical shift',
        );
      }

      return tx.employeeShiftAssignment.create({
        data: {
          employeeId: dto.employeeId,
          shiftCode: dto.shiftCode,
          effectiveFrom,
          assignedById,
        },
      });
    });
  }
}
