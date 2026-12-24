import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type AuthenticatedUser, isTopExecutive } from '../auth/auth.types.js';
import {
  type Prisma,
  ShiftChangeStatus,
  ShiftChangeWorkflowKind,
  ShiftType,
  SundayWorkScope,
  SundayWorkStatus,
  UserCategory,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AssignEmployeeRotationDto,
  AssignShiftDto,
  BulkAssignShiftDto,
  CreateShiftChangeRequestDto,
  CreateShiftDto,
  CreateShiftRotationPatternDto,
  CreateShiftSundayDeclarationDto,
  UpdateShiftDto,
  UpdateWeeklyScheduleDto,
} from './dto/shift.dto.js';

function normalizeUtcDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

@Injectable()
export class ShiftsService {
  constructor(private readonly prisma: PrismaService) {}

  private getDepartmentScope(actor?: AuthenticatedUser): string[] | null {
    if (
      actor?.category === UserCategory.SUPERVISOR ||
      actor?.category === UserCategory.MANAGER
    ) {
      return actor.departmentScopeIds ?? [];
    }
    return null;
  }

  private assertEmployeeInScope(
    actor: AuthenticatedUser,
    employeeDepartmentId: string | null | undefined,
  ) {
    const scopeIds = this.getDepartmentScope(actor);
    if (scopeIds === null) return;
    if (
      scopeIds.length === 0 ||
      !employeeDepartmentId ||
      !scopeIds.includes(employeeDepartmentId)
    ) {
      throw new ForbiddenException(
        'Access denied outside assigned department scope',
      );
    }
  }

  private async logAudit(
    tx: Prisma.TransactionClient,
    params: {
      entityType: string;
      entityId: string;
      action: string;
      actor: AuthenticatedUser;
      reason?: string | null;
      decision?: string | null;
      approverId?: string | null;
      effectiveDate?: Date | null;
      previousValue?: unknown;
      newValue?: unknown;
    },
  ) {
    await tx.shiftAuditLog.create({
      data: {
        entityType: params.entityType,
        entityId: params.entityId,
        action: params.action,
        actorUserId: params.actor.id,
        actorRole: params.actor.category,
        reason: params.reason ?? null,
        decision: params.decision ?? null,
        approverId: params.approverId ?? null,
        effectiveDate: params.effectiveDate ?? null,
        previousValue: (params.previousValue as Prisma.InputJsonValue) ?? undefined,
        newValue: (params.newValue as Prisma.InputJsonValue) ?? undefined,
      },
    });
  }

  // -------------------------------------------------------------------------
  // 1. Shift Master Management
  // -------------------------------------------------------------------------

  async listShifts(includeInactive = false) {
    return this.prisma.shiftDefinition.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: [{ isDefault: 'desc' }, { code: 'asc' }],
    });
  }

  async createShift(actor: AuthenticatedUser, dto: CreateShiftDto) {
    if (actor.category !== UserCategory.PPC) {
      throw new ForbiddenException('Only PPC can create shift definitions');
    }

    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.shiftDefinition.findUnique({
      where: { code },
    });
    if (existing) {
      throw new ConflictException(`Shift code ${code} already exists`);
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.shiftDefinition.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      }

      const shift = await tx.shiftDefinition.create({
        data: {
          code,
          name: dto.name.trim(),
          shiftType: dto.shiftType ?? ShiftType.CUSTOM,
          startTime: dto.startTime,
          endTime: dto.endTime,
          isOvernight: dto.isOvernight ?? dto.endTime < dto.startTime,
          paidBreakMinutes: dto.paidBreakMinutes ?? 0,
          isActive: true,
          isDefault: dto.isDefault ?? false,
          createdById: actor.id,
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftDefinition',
        entityId: shift.id,
        action: 'SHIFT_CREATED',
        actor,
        newValue: shift,
      });

      return shift;
    });
  }

  async updateShift(actor: AuthenticatedUser, id: string, dto: UpdateShiftDto) {
    if (
      actor.category === UserCategory.SUPERVISOR ||
      actor.category === UserCategory.MANAGER ||
      actor.category === UserCategory.EMPLOYEE
    ) {
      throw new ForbiddenException('Not authorized to modify shift definitions');
    }

    const existing = await this.prisma.shiftDefinition.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Shift definition not found');
    }

    if (dto.isDefault === true && actor.category !== UserCategory.PPC) {
      throw new ForbiddenException('Only PPC can configure default shifts');
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.shiftDefinition.updateMany({
          where: { isDefault: true, id: { not: id } },
          data: { isDefault: false },
        });
      }

      const updated = await tx.shiftDefinition.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.startTime !== undefined ? { startTime: dto.startTime } : {}),
          ...(dto.endTime !== undefined ? { endTime: dto.endTime } : {}),
          ...(dto.isOvernight !== undefined ? { isOvernight: dto.isOvernight } : {}),
          ...(dto.paidBreakMinutes !== undefined ? { paidBreakMinutes: dto.paidBreakMinutes } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftDefinition',
        entityId: id,
        action: dto.isDefault ? 'DEFAULT_SHIFT_UPDATED' : 'SHIFT_UPDATED',
        actor,
        reason: dto.reason,
        previousValue: existing,
        newValue: updated,
      });

      return updated;
    });
  }

  // -------------------------------------------------------------------------
  // 2. Employee Shift Assignments & Missing-Assignment Alerts
  // -------------------------------------------------------------------------

  async listAssignments(
    query: {
      employeeId?: string;
      departmentId?: string;
      activeOnly?: boolean;
    },
    actor?: AuthenticatedUser,
  ) {
    const scopeIds = this.getDepartmentScope(actor);
    if (scopeIds !== null) {
      if (scopeIds.length === 0) {
        return [];
      }
      if (query.departmentId && !scopeIds.includes(query.departmentId)) {
        throw new ForbiddenException(
          'Access denied for the requested department',
        );
      }
    }

    const deptFilter =
      scopeIds !== null
        ? query.departmentId
          ? { departmentId: query.departmentId }
          : { departmentId: { in: scopeIds } }
        : query.departmentId
          ? { departmentId: query.departmentId }
          : undefined;

    return this.prisma.shiftAssignmentRecord.findMany({
      where: {
        ...(query.employeeId ? { employeeId: query.employeeId } : {}),
        ...(query.activeOnly ? { isActive: true } : {}),
        ...(deptFilter ? { employee: deptFilter } : {}),
      },
      orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
            department: { select: { id: true, name: true, code: true } },
          },
        },
        shift: true,
        assignedBy: { select: { id: true, username: true, category: true } },
      },
    });
  }

  async getMyShifts(actor: AuthenticatedUser) {
    const emp = await this.prisma.employee.findUnique({
      where: { userId: actor.id },
      select: { id: true, departmentId: true },
    });
    if (!emp) {
      throw new NotFoundException('Employee profile not found');
    }

    const [assignments, rotations, defaultShift] = await Promise.all([
      this.prisma.shiftAssignmentRecord.findMany({
        where: { employeeId: emp.id },
        orderBy: [{ effectiveFrom: 'desc' }],
        include: { shift: true },
      }),
      this.prisma.employeeShiftRotation.findMany({
        where: { employeeId: emp.id, isActive: true },
        include: {
          pattern: {
            include: {
              steps: { orderBy: { stepOrder: 'asc' }, include: { shift: true } },
            },
          },
        },
      }),
      this.prisma.shiftDefinition.findFirst({
        where: { isDefault: true, isActive: true },
      }),
    ]);

    return {
      assignments,
      rotations,
      defaultShift,
    };
  }

  async assignEmployeeShift(actor: AuthenticatedUser, dto: AssignShiftDto) {
    if (actor.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException('Employees cannot assign shifts');
    }
    if (actor.category === UserCategory.MANAGER) {
      throw new ForbiddenException(
        'Department Manager must submit a shift change request for HR and CEO/CIO approval',
      );
    }

    const [employee, shift, existingActive] = await Promise.all([
      this.prisma.employee.findUnique({ where: { id: dto.employeeId } }),
      this.prisma.shiftDefinition.findUnique({ where: { id: dto.shiftId } }),
      this.prisma.shiftAssignmentRecord.findFirst({
        where: { employeeId: dto.employeeId, isActive: true },
      }),
    ]);

    if (!employee) throw new NotFoundException('Employee not found');
    this.assertEmployeeInScope(actor, employee.departmentId);
    if (!shift || !shift.isActive) {
      throw new BadRequestException('Active shift definition is required');
    }

    // Supervisor can perform initial assignment, but cannot directly modify an existing active assignment
    if (actor.category === UserCategory.SUPERVISOR && existingActive) {
      throw new ForbiddenException(
        'Supervisor cannot directly modify an existing shift assignment; submit a change request to PPC instead',
      );
    }

    const effectiveFrom = normalizeUtcDate(new Date(dto.effectiveFrom));
    const effectiveTo = dto.effectiveTo
      ? normalizeUtcDate(new Date(dto.effectiveTo))
      : null;

    return this.prisma.$transaction(async (tx) => {
      if (existingActive) {
        await tx.shiftAssignmentRecord.update({
          where: { id: existingActive.id },
          data: { isActive: false },
        });
      }

      const assignment = await tx.shiftAssignmentRecord.create({
        data: {
          employeeId: dto.employeeId,
          shiftId: dto.shiftId,
          effectiveFrom,
          effectiveTo,
          isActive: true,
          assignedById: actor.id,
          assignedByRole: actor.category,
          notes: dto.notes?.trim() || null,
        },
        include: { shift: true },
      });

      await tx.shiftMissingAssignmentAlert.deleteMany({
        where: { employeeId: dto.employeeId },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftAssignmentRecord',
        entityId: assignment.id,
        action: existingActive ? 'SHIFT_ASSIGNMENT_UPDATED' : 'SHIFT_ASSIGNED',
        actor,
        reason: dto.notes,
        effectiveDate: effectiveFrom,
        previousValue: existingActive ?? null,
        newValue: assignment,
      });

      return assignment;
    });
  }

  async bulkAssignShifts(actor: AuthenticatedUser, dto: BulkAssignShiftDto) {
    if (actor.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException('Employees cannot assign shifts');
    }
    if (actor.category === UserCategory.MANAGER) {
      throw new ForbiddenException(
        'Department Manager cannot perform bulk shift assignments',
      );
    }

    const scopeIds = this.getDepartmentScope(actor);
    if (scopeIds !== null) {
      if (scopeIds.length === 0) {
        throw new ForbiddenException(
          'Access denied outside assigned department scope',
        );
      }
      const targetEmployees = await this.prisma.employee.findMany({
        where: { id: { in: dto.employeeIds } },
        select: { id: true, departmentId: true },
      });
      if (targetEmployees.length !== new Set(dto.employeeIds).size) {
        throw new NotFoundException('One or more target employees not found');
      }
      for (const emp of targetEmployees) {
        this.assertEmployeeInScope(actor, emp.departmentId);
      }
    }

    const created: unknown[] = [];
    for (const employeeId of dto.employeeIds) {
      const res = await this.assignEmployeeShift(actor, {
        employeeId,
        shiftId: dto.shiftId,
        effectiveFrom: dto.effectiveFrom,
        effectiveTo: dto.effectiveTo,
        notes: dto.notes,
      });
      created.push(res);
    }
    return { count: created.length, assignments: created };
  }

  async listAssignableEmployees(actor?: AuthenticatedUser) {
    const scopeIds = this.getDepartmentScope(actor);
    if (scopeIds !== null && scopeIds.length === 0) {
      return [];
    }
    return this.prisma.employee.findMany({
      where: {
        user: { status: 'ACTIVE' },
        ...(scopeIds !== null ? { departmentId: { in: scopeIds } } : {}),
      },
      orderBy: { employeeCode: 'asc' },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        departmentId: true,
        department: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async syncAndListMissingAssignmentAlerts(actor?: AuthenticatedUser) {
    const scopeIds = this.getDepartmentScope(actor);
    if (scopeIds !== null && scopeIds.length === 0) {
      return [];
    }

    const defaultShift = await this.prisma.shiftDefinition.findFirst({
      where: { isDefault: true, isActive: true },
    });

    if (defaultShift) {
      return [];
    }

    const employeesWithoutShift = await this.prisma.employee.findMany({
      where: {
        user: { status: 'ACTIVE' },
        shiftAssignmentRecords: { none: { isActive: true } },
        ...(scopeIds !== null ? { departmentId: { in: scopeIds } } : {}),
      },
      select: { id: true, employeeCode: true, firstName: true, lastName: true },
    });

    for (const emp of employeesWithoutShift) {
      await this.prisma.shiftMissingAssignmentAlert.upsert({
        where: { employeeId: emp.id },
        update: {},
        create: {
          employeeId: emp.id,
          message: `Employee ${emp.employeeCode} (${emp.firstName} ${emp.lastName}) has no assigned shift and no default shift configured.`,
        },
      });
    }

    return this.prisma.shiftMissingAssignmentAlert.findMany({
      where: {
        ...(scopeIds !== null
          ? { employee: { departmentId: { in: scopeIds } } }
          : {}),
        ...(actor?.category === UserCategory.PPC
          ? { isAcknowledgedByPpc: false }
          : {}),
        ...(actor?.category === UserCategory.SUPERVISOR
          ? { isAcknowledgedBySupervisor: false }
          : {}),
      },
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
            department: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async acknowledgeMissingAlert(actor: AuthenticatedUser, alertId: string) {
    const alert = await this.prisma.shiftMissingAssignmentAlert.findUnique({
      where: { id: alertId },
    });
    if (!alert) throw new NotFoundException('Alert not found');

    if (actor.category === UserCategory.PPC) {
      return this.prisma.shiftMissingAssignmentAlert.update({
        where: { id: alertId },
        data: {
          isAcknowledgedByPpc: true,
          ppcAckById: actor.id,
          ppcAckAt: new Date(),
        },
      });
    }
    if (actor.category === UserCategory.SUPERVISOR) {
      return this.prisma.shiftMissingAssignmentAlert.update({
        where: { id: alertId },
        data: {
          isAcknowledgedBySupervisor: true,
          supAckById: actor.id,
          supAckAt: new Date(),
        },
      });
    }

    throw new ForbiddenException(
      'Only PPC or Supervisor can acknowledge missing shift alerts',
    );
  }

  // -------------------------------------------------------------------------
  // 3. Approval Workflows (Supervisor -> PPC, Manager -> HR -> CEO/CIO)
  // -------------------------------------------------------------------------

  async createChangeRequest(
    actor: AuthenticatedUser,
    dto: CreateShiftChangeRequestDto,
  ) {
    if (
      actor.category !== UserCategory.SUPERVISOR &&
      actor.category !== UserCategory.MANAGER
    ) {
      throw new ForbiddenException(
        'Only Supervisor or Department Manager can submit shift change requests',
      );
    }

    const reason = dto.reason?.trim();
    if (!reason) {
      throw new BadRequestException('Mandatory reason is required');
    }

    const [employee, shift, currentAssignment] = await Promise.all([
      this.prisma.employee.findUnique({ where: { id: dto.employeeId } }),
      this.prisma.shiftDefinition.findUnique({ where: { id: dto.requestedShiftId } }),
      this.prisma.shiftAssignmentRecord.findFirst({
        where: { employeeId: dto.employeeId, isActive: true },
      }),
    ]);

    if (!employee) throw new NotFoundException('Employee not found');
    this.assertEmployeeInScope(actor, employee.departmentId);
    if (!shift || !shift.isActive) {
      throw new BadRequestException('Requested shift must be active');
    }

    const existingPending = await this.prisma.shiftChangeRequest.findFirst({
      where: {
        employeeId: dto.employeeId,
        status: {
          in: [
            ShiftChangeStatus.PENDING_PPC,
            ShiftChangeStatus.PENDING_HR,
            ShiftChangeStatus.PENDING_EXECUTIVE,
          ],
        },
      },
      select: { id: true },
    });
    if (existingPending) {
      throw new ConflictException(
        'A pending shift change request already exists for this employee',
      );
    }

    const workflowKind =
      actor.category === UserCategory.SUPERVISOR
        ? ShiftChangeWorkflowKind.SUPERVISOR_TO_PPC
        : ShiftChangeWorkflowKind.MANAGER_TO_HR_EXEC;

    const status =
      workflowKind === ShiftChangeWorkflowKind.SUPERVISOR_TO_PPC
        ? ShiftChangeStatus.PENDING_PPC
        : ShiftChangeStatus.PENDING_HR;

    const effectiveFrom = normalizeUtcDate(new Date(dto.effectiveFrom));
    const effectiveTo = dto.effectiveTo
      ? normalizeUtcDate(new Date(dto.effectiveTo))
      : null;

    return this.prisma.$transaction(async (tx) => {
      const req = await tx.shiftChangeRequest.create({
        data: {
          workflowKind,
          employeeId: dto.employeeId,
          currentAssignmentId: currentAssignment?.id ?? null,
          requestedShiftId: dto.requestedShiftId,
          effectiveFrom,
          effectiveTo,
          reason,
          status,
          requestedById: actor.id,
          requestedByRole: actor.category,
        },
        include: {
          employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
          requestedShift: true,
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftChangeRequest',
        entityId: req.id,
        action: 'SHIFT_CHANGE_REQUESTED',
        actor,
        reason,
        effectiveDate: effectiveFrom,
        previousValue: currentAssignment ?? null,
        newValue: req,
      });

      return req;
    });
  }

  async createBulkChangeRequests(
    actor: AuthenticatedUser,
    dto: {
      employeeIds: string[];
      requestedShiftId: string;
      effectiveFrom: string;
      effectiveTo?: string;
      reason: string;
    },
  ) {
    const created: unknown[] = [];
    for (const employeeId of dto.employeeIds) {
      const req = await this.createChangeRequest(actor, {
        employeeId,
        requestedShiftId: dto.requestedShiftId,
        effectiveFrom: dto.effectiveFrom,
        effectiveTo: dto.effectiveTo,
        reason: dto.reason,
      });
      created.push(req);
    }
    return { count: created.length, requests: created };
  }

  async listChangeRequests(status?: string, actor?: AuthenticatedUser) {
    const scopeIds = this.getDepartmentScope(actor);
    if (scopeIds !== null && scopeIds.length === 0) {
      return [];
    }
    return this.prisma.shiftChangeRequest.findMany({
      where: {
        ...(status ? { status: status as ShiftChangeStatus } : {}),
        ...(scopeIds !== null
          ? { employee: { departmentId: { in: scopeIds } } }
          : {}),
      },
      orderBy: { requestedAt: 'desc' },
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
            department: { select: { id: true, name: true } },
          },
        },
        requestedShift: true,
        currentAssignment: { include: { shift: true } },
        requestedBy: { select: { id: true, username: true, category: true } },
        hrReviewedBy: { select: { id: true, username: true, category: true } },
        finalReviewedBy: { select: { id: true, username: true, category: true } },
      },
    });
  }

  async ppcReviewChangeRequest(
    actor: AuthenticatedUser,
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    remarks?: string,
    modification?: {
      modifiedShiftId?: string;
      effectiveFrom?: string;
      effectiveTo?: string;
      modificationReason?: string;
    },
  ) {
    if (actor.category !== UserCategory.PPC) {
      throw new ForbiddenException('Only PPC can review Supervisor shift requests');
    }

    const req = await this.prisma.shiftChangeRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Shift change request not found');
    if (
      req.workflowKind !== ShiftChangeWorkflowKind.SUPERVISOR_TO_PPC ||
      req.status !== ShiftChangeStatus.PENDING_PPC
    ) {
      throw new BadRequestException('Request is not pending PPC review');
    }

    const hasModification = Boolean(
      modification?.modifiedShiftId &&
        modification.modifiedShiftId !== req.requestedShiftId,
    );
    if (hasModification && (!modification?.modificationReason || modification.modificationReason.trim().length < 3)) {
      throw new BadRequestException(
        'Mandatory modification reason (min 3 characters) is required when modifying the proposed shift',
      );
    }

    const finalShiftId =
      hasModification && modification?.modifiedShiftId
        ? modification.modifiedShiftId
        : req.requestedShiftId;
    const finalEffectiveFrom = modification?.effectiveFrom
      ? new Date(modification.effectiveFrom)
      : req.effectiveFrom;
    const finalEffectiveTo = modification?.effectiveTo
      ? new Date(modification.effectiveTo)
      : req.effectiveTo;

    return this.prisma.$transaction(async (tx) => {
      if (decision === 'APPROVED') {
        await tx.shiftAssignmentRecord.updateMany({
          where: { employeeId: req.employeeId, isActive: true },
          data: { isActive: false },
        });
        await tx.shiftAssignmentRecord.create({
          data: {
            employeeId: req.employeeId,
            shiftId: finalShiftId,
            effectiveFrom: finalEffectiveFrom,
            effectiveTo: finalEffectiveTo,
            isActive: true,
            assignedById: actor.id,
            assignedByRole: actor.category,
            notes: hasModification
              ? `Approved by PPC with modification (${modification?.modificationReason?.trim()}). Original Supervisor reason: ${req.reason}`
              : `Approved Supervisor request: ${req.reason}`,
          },
        });
      }

      const combinedRemarks = hasModification
        ? `PPC Modified Shift (${req.requestedShiftId} -> ${finalShiftId}). Reason: ${modification?.modificationReason?.trim()}${remarks?.trim() ? ` | Remarks: ${remarks.trim()}` : ''}`
        : remarks?.trim() || null;

      const updated = await tx.shiftChangeRequest.update({
        where: { id },
        data: {
          status:
            decision === 'APPROVED'
              ? ShiftChangeStatus.APPROVED
              : ShiftChangeStatus.REJECTED,
          finalReviewedById: actor.id,
          finalReviewedAt: new Date(),
          finalRemarks: combinedRemarks,
          ...(decision === 'APPROVED'
            ? { executedById: actor.id, executedAt: new Date() }
            : {}),
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftChangeRequest',
        entityId: id,
        action: hasModification
          ? `SUPERVISOR_SHIFT_REQUEST_MODIFIED_${decision}`
          : `SUPERVISOR_SHIFT_REQUEST_${decision}`,
        actor,
        reason: hasModification
          ? `${modification?.modificationReason?.trim()} (Original: ${req.reason})`
          : req.reason,
        decision,
        approverId: actor.id,
        effectiveDate: req.effectiveFrom,
        newValue: updated,
      });

      return updated;
    });
  }

  async hrReviewManagerChangeRequest(
    actor: AuthenticatedUser,
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    remarks?: string,
  ) {
    if (actor.category !== UserCategory.HR) {
      throw new ForbiddenException('Only HR can review Manager shift requests');
    }

    const req = await this.prisma.shiftChangeRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Shift change request not found');
    if (
      req.workflowKind !== ShiftChangeWorkflowKind.MANAGER_TO_HR_EXEC ||
      req.status !== ShiftChangeStatus.PENDING_HR
    ) {
      throw new BadRequestException('Request is not pending HR review');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.shiftChangeRequest.update({
        where: { id },
        data: {
          status:
            decision === 'APPROVED'
              ? ShiftChangeStatus.PENDING_EXECUTIVE
              : ShiftChangeStatus.REJECTED,
          hrReviewedById: actor.id,
          hrReviewedAt: new Date(),
          hrRemarks: remarks?.trim() || null,
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftChangeRequest',
        entityId: id,
        action: `MANAGER_SHIFT_REQUEST_HR_${decision}`,
        actor,
        reason: req.reason,
        decision,
        approverId: actor.id,
        effectiveDate: req.effectiveFrom,
        newValue: updated,
      });

      return updated;
    });
  }

  async executiveReviewManagerChangeRequest(
    actor: AuthenticatedUser,
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    remarks?: string,
  ) {
    if (!isTopExecutive(actor)) {
      throw new ForbiddenException('Only CEO or CIO can give final approval');
    }

    const req = await this.prisma.shiftChangeRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Shift change request not found');
    if (
      req.workflowKind !== ShiftChangeWorkflowKind.MANAGER_TO_HR_EXEC ||
      req.status !== ShiftChangeStatus.PENDING_EXECUTIVE
    ) {
      throw new BadRequestException('Request is not pending executive approval');
    }

    return this.prisma.$transaction(async (tx) => {
      if (decision === 'APPROVED') {
        await tx.shiftAssignmentRecord.updateMany({
          where: { employeeId: req.employeeId, isActive: true },
          data: { isActive: false },
        });
        await tx.shiftAssignmentRecord.create({
          data: {
            employeeId: req.employeeId,
            shiftId: req.requestedShiftId,
            effectiveFrom: req.effectiveFrom,
            effectiveTo: req.effectiveTo,
            isActive: true,
            assignedById: actor.id,
            assignedByRole: actor.category,
            notes: `Approved Manager change: ${req.reason}`,
          },
        });

        // Notify PPC and Supervisor users with the mandatory reason
        const recipients = await tx.user.findMany({
          where: {
            category: { in: [UserCategory.PPC, UserCategory.SUPERVISOR] },
            status: 'ACTIVE',
          },
          select: { id: true },
        });
        if (recipients.length > 0 && tx.notificationOutbox?.createMany) {
          await tx.notificationOutbox.createMany({
            data: recipients.map((u) => ({
              eventType: 'SHIFT_CHANGE_APPROVED',
              recipientUserId: u.id,
              payload: {
                title: 'Shift Assignment Change Approved',
                body: `Department Manager shift change approved by ${actor.category}. Reason: ${req.reason}`,
                reason: req.reason,
              },
              idempotencyKey: `SHIFT_CHANGE_APPROVED:${id}:${u.id}`,
            })),
          });
        }
      }

      const updated = await tx.shiftChangeRequest.update({
        where: { id },
        data: {
          status:
            decision === 'APPROVED'
              ? ShiftChangeStatus.APPROVED
              : ShiftChangeStatus.REJECTED,
          finalReviewedById: actor.id,
          finalReviewedAt: new Date(),
          finalRemarks: remarks?.trim() || null,
          ...(decision === 'APPROVED'
            ? { executedById: actor.id, executedAt: new Date() }
            : {}),
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftChangeRequest',
        entityId: id,
        action: `MANAGER_SHIFT_REQUEST_EXEC_${decision}`,
        actor,
        reason: req.reason,
        decision,
        approverId: actor.id,
        effectiveDate: req.effectiveFrom,
        newValue: updated,
      });

      return updated;
    });
  }

  // -------------------------------------------------------------------------
  // 4. Shift Rotation
  // -------------------------------------------------------------------------

  async listRotations() {
    return this.prisma.shiftRotationPattern.findMany({
      include: {
        steps: { orderBy: { stepOrder: 'asc' }, include: { shift: true } },
        assignments: {
          where: { isActive: true },
          include: {
            employee: {
              select: { id: true, employeeCode: true, firstName: true, lastName: true },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async createRotationPattern(
    actor: AuthenticatedUser,
    dto: CreateShiftRotationPatternDto,
  ) {
    if (
      actor.category === UserCategory.EMPLOYEE ||
      actor.category === UserCategory.SUPERVISOR ||
      actor.category === UserCategory.MANAGER
    ) {
      throw new ForbiddenException('Not authorized to configure shift rotations');
    }

    return this.prisma.$transaction(async (tx) => {
      const pattern = await tx.shiftRotationPattern.create({
        data: {
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          createdById: actor.id,
          steps: {
            create: dto.steps.map((s) => ({
              stepOrder: s.stepOrder,
              shiftId: s.shiftId,
              durationDays: s.durationDays,
            })),
          },
        },
        include: { steps: { orderBy: { stepOrder: 'asc' }, include: { shift: true } } },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftRotationPattern',
        entityId: pattern.id,
        action: 'ROTATION_PATTERN_CREATED',
        actor,
        newValue: pattern,
      });

      return pattern;
    });
  }

  async assignEmployeeRotation(
    actor: AuthenticatedUser,
    dto: AssignEmployeeRotationDto,
  ) {
    if (actor.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException('Employees cannot assign shift rotations');
    }

    const emp = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      select: { id: true, departmentId: true },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    this.assertEmployeeInScope(actor, emp.departmentId);

    const effectiveFrom = normalizeUtcDate(new Date(dto.effectiveFrom));
    const effectiveTo = dto.effectiveTo
      ? normalizeUtcDate(new Date(dto.effectiveTo))
      : null;

    return this.prisma.$transaction(async (tx) => {
      await tx.employeeShiftRotation.updateMany({
        where: { employeeId: dto.employeeId, isActive: true },
        data: { isActive: false },
      });

      const assignment = await tx.employeeShiftRotation.create({
        data: {
          employeeId: dto.employeeId,
          patternId: dto.patternId,
          effectiveFrom,
          effectiveTo,
          isActive: true,
          assignedById: actor.id,
        },
        include: { pattern: true },
      });

      await this.logAudit(tx, {
        entityType: 'EmployeeShiftRotation',
        entityId: assignment.id,
        action: 'ROTATION_ASSIGNED',
        actor,
        effectiveDate: effectiveFrom,
        newValue: assignment,
      });

      return assignment;
    });
  }

  // -------------------------------------------------------------------------
  // 5. Weekly Schedule & Advance Sunday Declarations
  // -------------------------------------------------------------------------

  async getWeeklySchedule() {
    let config = await this.prisma.weeklyScheduleConfig.findFirst();
    if (!config) {
      config = await this.prisma.weeklyScheduleConfig.create({
        data: {
          monday: true,
          tuesday: true,
          wednesday: true,
          thursday: true,
          friday: true,
          saturday: true,
          sunday: false,
        },
      });
    }
    return config;
  }

  async updateWeeklySchedule(
    actor: AuthenticatedUser,
    dto: UpdateWeeklyScheduleDto,
  ) {
    if (
      actor.category !== UserCategory.HR &&
      actor.category !== UserCategory.PPC &&
      !isTopExecutive(actor)
    ) {
      throw new ForbiddenException('Not authorized to update weekly schedule');
    }

    const current = await this.getWeeklySchedule();

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.weeklyScheduleConfig.update({
        where: { id: current.id },
        data: {
          monday: dto.monday,
          tuesday: dto.tuesday,
          wednesday: dto.wednesday,
          thursday: dto.thursday,
          friday: dto.friday,
          saturday: dto.saturday,
          sunday: dto.sunday,
          updatedById: actor.id,
        },
      });

      await this.logAudit(tx, {
        entityType: 'WeeklyScheduleConfig',
        entityId: updated.id,
        action: 'WEEKLY_SCHEDULE_UPDATED',
        actor,
        reason: dto.reason,
        previousValue: current,
        newValue: updated,
      });

      return updated;
    });
  }

  async declareSundayWork(
    actor: AuthenticatedUser,
    dto: CreateShiftSundayDeclarationDto,
  ) {
    if (actor.category !== UserCategory.HR) {
      throw new ForbiddenException('Only HR can initiate Sunday working declarations');
    }

    const dateOnly = normalizeUtcDate(new Date(dto.date));
    if (Number.isNaN(dateOnly.getTime()) || dateOnly.getUTCDay() !== 0) {
      throw new BadRequestException('Declaration date must be a valid Sunday');
    }

    const todayUtc = normalizeUtcDate(new Date());
    if (dateOnly <= todayUtc) {
      throw new BadRequestException(
        'Retrospective Sunday declarations are not permitted; date must be in advance',
      );
    }

    const reason = dto.reason?.trim();
    if (!reason) {
      throw new BadRequestException('Mandatory reason is required');
    }

    const deptIds =
      dto.scope === SundayWorkScope.SELECTED_DEPARTMENTS
        ? Array.from(new Set(dto.departmentIds ?? []))
        : [];

    return this.prisma.$transaction(async (tx) => {
      const decl = await tx.shiftSundayDeclaration.create({
        data: {
          date: dateOnly,
          scope: dto.scope,
          departmentIds: deptIds,
          reason,
          status: SundayWorkStatus.PENDING,
          declaredById: actor.id,
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftSundayDeclaration',
        entityId: decl.id,
        action: 'SUNDAY_DECLARATION_CREATED',
        actor,
        reason,
        effectiveDate: dateOnly,
        newValue: decl,
      });

      return decl;
    });
  }

  async listSundayDeclarations() {
    return this.prisma.shiftSundayDeclaration.findMany({
      orderBy: [{ date: 'desc' }, { declaredAt: 'desc' }],
      include: {
        declaredBy: { select: { id: true, username: true, category: true } },
        reviewedBy: { select: { id: true, username: true, category: true } },
      },
    });
  }

  async reviewSundayDeclaration(
    actor: AuthenticatedUser,
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    decisionReason?: string,
  ) {
    if (actor.category !== UserCategory.CEO) {
      throw new ForbiddenException(
        'Only CEO can approve or reject Sunday working declarations',
      );
    }

    const existing = await this.prisma.shiftSundayDeclaration.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('Sunday declaration not found');
    if (existing.status !== SundayWorkStatus.PENDING) {
      throw new BadRequestException('Only PENDING declarations can be reviewed');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.shiftSundayDeclaration.update({
        where: { id },
        data: {
          status:
            decision === 'APPROVED'
              ? SundayWorkStatus.APPROVED
              : SundayWorkStatus.REJECTED,
          reviewedById: actor.id,
          reviewedAt: new Date(),
          decisionReason: decisionReason?.trim() || null,
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftSundayDeclaration',
        entityId: id,
        action: `SUNDAY_DECLARATION_${decision}`,
        actor,
        reason: existing.reason,
        decision,
        approverId: actor.id,
        effectiveDate: existing.date,
        previousValue: existing,
        newValue: updated,
      });

      return updated;
    });
  }

  // -------------------------------------------------------------------------
  // 6. Audit History
  // -------------------------------------------------------------------------

  async listAuditLogs(actor: AuthenticatedUser) {
    if (
      !isTopExecutive(actor) &&
      actor.category !== UserCategory.HR &&
      actor.category !== UserCategory.PPC &&
      actor.category !== UserCategory.SUPERVISOR
    ) {
      throw new ForbiddenException('Not authorized to view shift audit history');
    }
    return this.prisma.shiftAuditLog.findMany({
      where:
        actor.category === UserCategory.SUPERVISOR
          ? { actorUserId: actor.id }
          : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }
}
