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
import { hasShiftTimeOverlap } from './shift-overlap.util.js';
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

  async getMyShifts(actor: AuthenticatedUser, now: Date = new Date()) {
    const emp = await this.prisma.employee.findUnique({
      where: { userId: actor.id },
      select: { id: true, departmentId: true },
    });
    if (!emp) {
      throw new NotFoundException('Employee profile not found');
    }

    const [rawAssignments, rotations, defaultShift] = await Promise.all([
      this.prisma.shiftAssignmentRecord.findMany({
        where: { employeeId: emp.id },
        orderBy: [{ effectiveFrom: 'desc' }],
        include: {
          shift: true,
          assignedBy: {
            select: {
              id: true,
              username: true,
              category: true,
              employee: {
                select: {
                  firstName: true,
                  lastName: true,
                  employeeCode: true,
                },
              },
            },
          },
        },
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

    const today = normalizeUtcDate(now);
    const todayMs = today.getTime();
    const yesterdayMs = todayMs - 86400000;
    const nowMs = now.getTime();

    const toMinutes = (hhmm: string) => {
      const [h, m] = hhmm.split(':').map(Number);
      return (h || 0) * 60 + (m || 0);
    };

    const assignments = rawAssignments.map((a) => {
      const empInfo = (a as unknown as {
        assignedBy?: {
          username?: string;
          employee?: { firstName?: string; lastName?: string } | null;
        } | null;
      }).assignedBy;
      const assignedByName = empInfo?.employee
        ? `${empInfo.employee.firstName ?? ''} ${empInfo.employee.lastName ?? ''}`.trim() ||
          empInfo.username ||
          a.assignedByRole
        : empInfo?.username || a.assignedByRole;
      return {
        ...a,
        assignedByName,
      };
    });

    const todayShift =
      assignments.find((a) => {
        if (!a.isActive) return false;
        const fromMs = normalizeUtcDate(new Date(a.effectiveFrom)).getTime();
        const toMs = a.effectiveTo
          ? normalizeUtcDate(new Date(a.effectiveTo)).getTime()
          : null;
        if (fromMs <= todayMs && (toMs === null || toMs >= todayMs)) {
          return true;
        }
        // Overnight spillover: shift started yesterday and ends today after midnight
        if (a.shift?.isOvernight && fromMs <= yesterdayMs && (toMs === null || toMs >= yesterdayMs)) {
          const startMin = toMinutes(a.shift.startTime);
          let endMin = toMinutes(a.shift.endTime);
          if (endMin <= startMin) endMin += 1440;
          const shiftEndMs = yesterdayMs + endMin * 60000;
          return nowMs < shiftEndMs;
        }
        return false;
      }) ?? null;

    const upcomingShifts = assignments
      .filter((a) => {
        if (!a.isActive) return false;
        const fromMs = normalizeUtcDate(new Date(a.effectiveFrom)).getTime();
        return fromMs > todayMs;
      })
      .sort(
        (a, b) =>
          new Date(a.effectiveFrom).getTime() - new Date(b.effectiveFrom).getTime(),
      );

    const shiftHistory = assignments.filter((a) => {
      if (todayShift && a.id === todayShift.id) return false;
      if (upcomingShifts.some((u) => u.id === a.id)) return false;
      return true;
    });

    return {
      todayShift,
      upcomingShifts,
      shiftHistory,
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
        include: { shift: true },
      }),
    ]);

    if (!employee) throw new NotFoundException('Employee not found');
    this.assertEmployeeInScope(actor, employee.departmentId);
    if (!shift || !shift.isActive) {
      throw new BadRequestException('Active shift definition is required');
    }

    const effectiveFrom = normalizeUtcDate(new Date(dto.effectiveFrom));
    const effectiveTo = dto.effectiveTo
      ? normalizeUtcDate(new Date(dto.effectiveTo))
      : null;

    // Shift-specific lock & Supervisor modification check
    if (actor.category === UserCategory.SUPERVISOR) {
      const grants = await this.listSupervisorEditGrants(actor);
      const hasActiveGrantForShift = grants.some(
        (g) => (g as Record<string, unknown>).shiftId === dto.shiftId && g.isActiveGrant,
      );

      if (!hasActiveGrantForShift && this.prisma.shiftAssignmentRecord?.count) {
        const ppcAssignedCount = await this.prisma.shiftAssignmentRecord.count({
          where: {
            shiftId: dto.shiftId,
            isActive: true,
            assignedByRole: 'PPC',
          },
        });
        if (ppcAssignedCount > 0) {
          throw new ForbiddenException(
            'PPC has already assigned employees to this shift; submit a Change Request instead',
          );
        }
      }

      if (!hasActiveGrantForShift && this.prisma.shiftChangeRequest?.findFirst) {
        const pendingForShift = await this.prisma.shiftChangeRequest.findFirst({
          where: {
            requestedShiftId: dto.shiftId,
            requestedById: actor.id,
            status: {
              in: [
                ShiftChangeStatus.PENDING_PPC,
                ShiftChangeStatus.PENDING_MANAGER,
                ShiftChangeStatus.PENDING_HR,
                ShiftChangeStatus.PENDING_EXECUTIVE,
              ],
            },
          },
          select: { id: true, status: true },
        });
        if (pendingForShift) {
          throw new ForbiddenException(
            `Shift is locked while request ${pendingForShift.id} is pending approval (${pendingForShift.status}); submit a Change Request instead`,
          );
        }
      }

      if (!hasActiveGrantForShift && existingActive) {
        // Block only if modifying the same shift or overlapping an existing active assignment
        const existingWithShift = existingActive as unknown as {
          shiftId?: string;
          effectiveFrom?: Date;
          effectiveTo?: Date | null;
          shift?: { startTime: string; endTime: string; isOvernight: boolean };
        };
        const sameShift = existingWithShift.shiftId === dto.shiftId || !existingWithShift.shift;
        const overlapsExisting =
          existingWithShift.shift && existingWithShift.effectiveFrom
            ? hasShiftTimeOverlap(
                {
                  effectiveFrom: existingWithShift.effectiveFrom,
                  effectiveTo: existingWithShift.effectiveTo ?? null,
                  startTime: existingWithShift.shift.startTime,
                  endTime: existingWithShift.shift.endTime,
                  isOvernight: existingWithShift.shift.isOvernight,
                },
                {
                  effectiveFrom,
                  effectiveTo,
                  startTime: shift.startTime,
                  endTime: shift.endTime,
                  isOvernight: shift.isOvernight,
                },
              )
            : false;

        if (sameShift || overlapsExisting) {
          throw new ForbiddenException(
            'Supervisor cannot directly modify an existing shift assignment; submit a change request instead',
          );
        }
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const sameShiftOrOverlap =
        existingActive &&
        (existingActive.shiftId === dto.shiftId ||
          (existingActive.shift &&
            hasShiftTimeOverlap(
              {
                effectiveFrom: existingActive.effectiveFrom,
                effectiveTo: existingActive.effectiveTo,
                startTime: existingActive.shift.startTime,
                endTime: existingActive.shift.endTime,
                isOvernight: existingActive.shift.isOvernight,
              },
              {
                effectiveFrom,
                effectiveTo,
                startTime: shift.startTime,
                endTime: shift.endTime,
                isOvernight: shift.isOvernight,
              },
            )));
      if (existingActive && sameShiftOrOverlap) {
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

  async listAssignableEmployees(
    actor?: AuthenticatedUser,
    query?: { shiftId?: string; effectiveFrom?: string; effectiveTo?: string },
  ) {
    const scopeIds = this.getDepartmentScope(actor);
    if (scopeIds !== null && scopeIds.length === 0) {
      return [];
    }
    const employees = await this.prisma.employee.findMany({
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

    if (!query?.shiftId || !query?.effectiveFrom || !this.prisma.shiftDefinition.findUnique) {
      return employees;
    }

    const targetShift = await this.prisma.shiftDefinition.findUnique({
      where: { id: query.shiftId },
    });
    if (!targetShift) {
      return employees;
    }

    const targetFrom = normalizeUtcDate(new Date(query.effectiveFrom));
    const targetTo = query.effectiveTo
      ? normalizeUtcDate(new Date(query.effectiveTo))
      : null;

    const activeAssignments = await this.prisma.shiftAssignmentRecord.findMany({
      where: {
        employeeId: { in: employees.map((e) => e.id) },
        isActive: true,
      },
      include: { shift: true },
    });

    return employees.map((emp) => {
      const empAssigns = activeAssignments.filter((a) => a.employeeId === emp.id);
      let eligibilityStatus: 'AVAILABLE' | 'ALREADY_ASSIGNED' | 'TIME_CONFLICT' = 'AVAILABLE';
      let conflictDetails: string | null = null;
      const latest = empAssigns[0] ?? null;

      for (const a of empAssigns) {
        if (!a.shift) continue;
        const overlaps = hasShiftTimeOverlap(
          {
            effectiveFrom: a.effectiveFrom,
            effectiveTo: a.effectiveTo,
            startTime: a.shift.startTime,
            endTime: a.shift.endTime,
            isOvernight: a.shift.isOvernight,
          },
          {
            effectiveFrom: targetFrom,
            effectiveTo: targetTo,
            startTime: targetShift.startTime,
            endTime: targetShift.endTime,
            isOvernight: targetShift.isOvernight,
          },
        );
        if (overlaps) {
          if (a.shiftId === targetShift.id) {
            eligibilityStatus = 'ALREADY_ASSIGNED';
            conflictDetails = `Already assigned to ${a.shift.name} (${a.shift.startTime}-${a.shift.endTime})`;
          } else {
            eligibilityStatus = 'TIME_CONFLICT';
            conflictDetails = `Conflicts with ${a.shift.name} (${a.shift.startTime}-${a.shift.endTime})`;
          }
          break;
        }
      }

      return {
        ...emp,
        eligibilityStatus,
        conflictDetails,
        currentAssignment: latest
          ? {
              id: latest.id,
              shiftId: latest.shiftId,
              shiftName: latest.shift?.name ?? null,
              startTime: latest.shift?.startTime ?? null,
              endTime: latest.shift?.endTime ?? null,
              effectiveFrom: latest.effectiveFrom,
              effectiveTo: latest.effectiveTo,
              assignedByRole: latest.assignedByRole,
            }
          : null,
      };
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
      actor.category !== UserCategory.MANAGER &&
      actor.category !== UserCategory.PPC
    ) {
      throw new ForbiddenException(
        'Only PPC, Supervisor, or Department Manager can submit shift change requests',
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
        include: { shift: true },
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
            ShiftChangeStatus.PENDING_MANAGER,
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

    let workflowKind: ShiftChangeWorkflowKind;
    let status: ShiftChangeStatus;
    if (actor.category === UserCategory.PPC) {
      workflowKind = ShiftChangeWorkflowKind.PPC_TO_MANAGER_HR_EXEC;
      status = ShiftChangeStatus.PENDING_MANAGER;
    } else if (actor.category === UserCategory.MANAGER) {
      workflowKind = ShiftChangeWorkflowKind.MANAGER_TO_HR_EXEC;
      status = ShiftChangeStatus.PENDING_HR;
    } else if (currentAssignment?.assignedByRole === 'SUPERVISOR') {
      workflowKind = ShiftChangeWorkflowKind.MANAGER_TO_HR_EXEC;
      status = ShiftChangeStatus.PENDING_MANAGER;
    } else {
      workflowKind = ShiftChangeWorkflowKind.SUPERVISOR_TO_PPC;
      status = ShiftChangeStatus.PENDING_PPC;
    }

    const effectiveFrom = normalizeUtcDate(new Date(dto.effectiveFrom));
    const effectiveTo = dto.effectiveTo
      ? normalizeUtcDate(new Date(dto.effectiveTo))
      : null;

    const initialVersions = [
      {
        version: 1,
        stage: actor.category,
        actorId: actor.id,
        actorUsername: actor.username,
        shiftId: dto.requestedShiftId,
        effectiveFrom: dto.effectiveFrom,
        effectiveTo: dto.effectiveTo ?? null,
        reason,
        timestamp: new Date().toISOString(),
      },
    ];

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
          proposalVersions: initialVersions as never,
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

  async managerReviewChangeRequest(
    actor: AuthenticatedUser,
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    remarks?: string,
    adjustment?: {
      modifiedShiftId?: string;
      modificationReason?: string;
    },
  ) {
    if (actor.category !== UserCategory.MANAGER) {
      throw new ForbiddenException('Only Production Manager can review at Manager stage');
    }

    const req = await this.prisma.shiftChangeRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Shift change request not found');
    if (req.status !== ShiftChangeStatus.PENDING_MANAGER) {
      throw new BadRequestException('Request is not pending Manager review');
    }
    if (req.requestedById === actor.id) {
      throw new ForbiddenException('Self-approval is not allowed');
    }

    const hasAdjustment = Boolean(
      adjustment?.modifiedShiftId && adjustment.modifiedShiftId !== req.requestedShiftId,
    );
    if (
      hasAdjustment &&
      (!adjustment?.modificationReason || adjustment.modificationReason.trim().length < 3)
    ) {
      throw new BadRequestException(
        'Mandatory adjustment reason (min 3 characters) is required',
      );
    }

    const existingVersions = Array.isArray(req.proposalVersions)
      ? (req.proposalVersions as Array<Record<string, unknown>>)
      : [];
    const nextVersions = [
      ...existingVersions,
      {
        version: existingVersions.length + 1,
        stage: 'MANAGER_REVIEW',
        decision,
        actorId: actor.id,
        actorUsername: actor.username,
        shiftId: hasAdjustment ? adjustment?.modifiedShiftId : req.requestedShiftId,
        reason: hasAdjustment
          ? adjustment?.modificationReason?.trim()
          : remarks?.trim() || `Manager ${decision}`,
        timestamp: new Date().toISOString(),
      },
    ];

    return this.prisma.$transaction(async (tx) => {
      // Manager decision (approve or reject) always forwards to HR for next review stage
      const updated = await tx.shiftChangeRequest.update({
        where: { id },
        data: {
          status: ShiftChangeStatus.PENDING_HR,
          managerReviewedById: actor.id,
          managerReviewedAt: new Date(),
          managerDecision: decision,
          managerRemarks: remarks?.trim() || adjustment?.modificationReason?.trim() || null,
          proposalVersions: nextVersions as never,
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftChangeRequest',
        entityId: id,
        action: `MANAGER_STAGE_${decision}_FORWARDED_TO_HR`,
        actor,
        reason: remarks?.trim() || adjustment?.modificationReason?.trim() || req.reason,
        decision,
        approverId: actor.id,
        effectiveDate: req.effectiveFrom,
        newValue: updated,
      });

      return updated;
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
    adjustment?: {
      modifiedShiftId?: string;
      modificationReason?: string;
    },
  ) {
    if (actor.category !== UserCategory.HR) {
      throw new ForbiddenException('Only HR can review shift requests at HR stage');
    }

    const req = await this.prisma.shiftChangeRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Shift change request not found');
    if (
      (req.workflowKind !== ShiftChangeWorkflowKind.MANAGER_TO_HR_EXEC &&
        req.workflowKind !== ShiftChangeWorkflowKind.PPC_TO_MANAGER_HR_EXEC) ||
      req.status !== ShiftChangeStatus.PENDING_HR
    ) {
      throw new BadRequestException('Request is not pending HR review');
    }
    if (req.requestedById === actor.id) {
      throw new ForbiddenException('Self-approval is not allowed');
    }

    const existingVersions = Array.isArray(req.proposalVersions)
      ? (req.proposalVersions as Array<Record<string, unknown>>)
      : [];
    const latestShiftId =
      (existingVersions[existingVersions.length - 1]?.shiftId as string | undefined) ??
      req.requestedShiftId;
    const hasAdjustment = Boolean(
      adjustment?.modifiedShiftId && adjustment.modifiedShiftId !== latestShiftId,
    );
    if (
      hasAdjustment &&
      (!adjustment?.modificationReason || adjustment.modificationReason.trim().length < 3)
    ) {
      throw new BadRequestException(
        'Mandatory adjustment reason (min 3 characters) is required',
      );
    }

    const nextVersions = [
      ...existingVersions,
      {
        version: existingVersions.length + 1,
        stage: 'HR_REVIEW',
        decision,
        actorId: actor.id,
        actorUsername: actor.username,
        shiftId: hasAdjustment ? adjustment?.modifiedShiftId : latestShiftId,
        reason: hasAdjustment
          ? adjustment?.modificationReason?.trim()
          : remarks?.trim() || `HR ${decision}`,
        timestamp: new Date().toISOString(),
      },
    ];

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
          hrRemarks: remarks?.trim() || adjustment?.modificationReason?.trim() || null,
          proposalVersions: nextVersions as never,
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftChangeRequest',
        entityId: id,
        action: `SHIFT_REQUEST_HR_${decision}`,
        actor,
        reason: remarks?.trim() || adjustment?.modificationReason?.trim() || req.reason,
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
    adjustment?: {
      modifiedShiftId?: string;
      modificationReason?: string;
    },
  ) {
    if (!isTopExecutive(actor)) {
      throw new ForbiddenException('Only CEO or CIO can give final approval');
    }

    const req = await this.prisma.shiftChangeRequest.findUnique({
      where: { id },
      include: { currentAssignment: true },
    });
    if (!req) throw new NotFoundException('Shift change request not found');
    if (
      (req.workflowKind !== ShiftChangeWorkflowKind.MANAGER_TO_HR_EXEC &&
        req.workflowKind !== ShiftChangeWorkflowKind.PPC_TO_MANAGER_HR_EXEC) ||
      req.status !== ShiftChangeStatus.PENDING_EXECUTIVE
    ) {
      throw new BadRequestException('Request is not pending executive approval');
    }
    if (req.requestedById === actor.id) {
      throw new ForbiddenException('Self-approval is not allowed');
    }

    const existingVersions = Array.isArray(req.proposalVersions)
      ? (req.proposalVersions as Array<Record<string, unknown>>)
      : [];
    const latestShiftId =
      (existingVersions[existingVersions.length - 1]?.shiftId as string | undefined) ??
      req.requestedShiftId;
    const hasAdjustment = Boolean(
      adjustment?.modifiedShiftId && adjustment.modifiedShiftId !== latestShiftId,
    );
    if (
      hasAdjustment &&
      (!adjustment?.modificationReason || adjustment.modificationReason.trim().length < 3)
    ) {
      throw new BadRequestException(
        'Mandatory adjustment reason (min 3 characters) is required',
      );
    }

    const finalShiftId =
      hasAdjustment && adjustment?.modifiedShiftId
        ? adjustment.modifiedShiftId
        : latestShiftId;

    const nextVersions = [
      ...existingVersions,
      {
        version: existingVersions.length + 1,
        stage: `${actor.category}_FINAL_REVIEW`,
        decision,
        actorId: actor.id,
        actorUsername: actor.username,
        shiftId: finalShiftId,
        reason: hasAdjustment
          ? adjustment?.modificationReason?.trim()
          : remarks?.trim() || `${actor.category} ${decision}`,
        timestamp: new Date().toISOString(),
      },
    ];

    if (
      decision === 'REJECTED' &&
      (!remarks || remarks.trim().length < 3)
    ) {
      throw new BadRequestException(
        'Mandatory rejection reason (min 3 characters) is required for final rejection',
      );
    }

    const preservedOrigin =
      req.currentAssignment?.assignedByRole ??
      (req.workflowKind === ShiftChangeWorkflowKind.PPC_TO_MANAGER_HR_EXEC
        ? 'PPC'
        : 'SUPERVISOR');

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
            effectiveFrom: req.effectiveFrom,
            effectiveTo: req.effectiveTo,
            isActive: true,
            assignedById: actor.id,
            assignedByRole: preservedOrigin,
            notes: `Approved by ${actor.category}: ${remarks?.trim() || adjustment?.modificationReason?.trim() || req.reason}`,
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
      } else {
        // CEO/CIO rejection -> notify PPC that action/reassignment is required
        const ppcUsers = await tx.user.findMany({
          where: { category: UserCategory.PPC, status: 'ACTIVE' },
          select: { id: true },
        });
        if (ppcUsers.length > 0 && tx.notificationOutbox?.createMany) {
          await tx.notificationOutbox.createMany({
            data: ppcUsers.map((u) => ({
              eventType: 'SHIFT_CHANGE_REJECTED_PPC_ACTION_REQUIRED',
              recipientUserId: u.id,
              payload: {
                title: 'Shift Change Rejected — PPC Action Required',
                requestId: id,
                shiftId: finalShiftId,
                rejectedBy: actor.category,
                rejectionReason: remarks?.trim() || '',
                managerRemarks: req.managerRemarks,
                hrRemarks: req.hrRemarks,
              },
              idempotencyKey: `SHIFT_CHANGE_REJECTED_PPC:${id}:${u.id}:${Date.now()}`,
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
          finalRemarks: remarks?.trim() || adjustment?.modificationReason?.trim() || null,
          proposalVersions: nextVersions as never,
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

  async ppcResubmitRejectedRequest(
    actor: AuthenticatedUser,
    id: string,
    dto: {
      modifiedShiftId: string;
      effectiveFrom?: string;
      effectiveTo?: string;
      reason: string;
    },
  ) {
    if (actor.category !== UserCategory.PPC) {
      throw new ForbiddenException('Only PPC can resubmit a rejected shift change request');
    }
    if (!dto?.reason || dto.reason.trim().length < 3) {
      throw new BadRequestException('Mandatory explanation (min 3 characters) is required');
    }
    const req = await this.prisma.shiftChangeRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Shift change request not found');
    if (req.status !== ShiftChangeStatus.REJECTED) {
      throw new BadRequestException('Only rejected requests can be resubmitted by PPC');
    }
    const shift = await this.prisma.shiftDefinition.findUnique({
      where: { id: dto.modifiedShiftId },
    });
    if (!shift || !shift.isActive) {
      throw new BadRequestException('Selected shift must be active');
    }

    const effectiveFrom = dto.effectiveFrom
      ? normalizeUtcDate(new Date(dto.effectiveFrom))
      : req.effectiveFrom;
    const effectiveTo = dto.effectiveTo
      ? normalizeUtcDate(new Date(dto.effectiveTo))
      : req.effectiveTo;

    const existingVersions = Array.isArray(req.proposalVersions)
      ? (req.proposalVersions as Array<Record<string, unknown>>)
      : [];
    const nextVersions = [
      ...existingVersions,
      {
        version: existingVersions.length + 1,
        stage: 'PPC_RESUBMITTED',
        actorId: actor.id,
        actorUsername: actor.username,
        shiftId: dto.modifiedShiftId,
        effectiveFrom: effectiveFrom.toISOString().slice(0, 10),
        reason: dto.reason.trim(),
        timestamp: new Date().toISOString(),
      },
    ];

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.shiftChangeRequest.update({
        where: { id },
        data: {
          workflowKind: ShiftChangeWorkflowKind.PPC_TO_MANAGER_HR_EXEC,
          status: ShiftChangeStatus.PENDING_MANAGER,
          effectiveFrom,
          effectiveTo,
          managerReviewedById: null,
          managerReviewedAt: null,
          managerDecision: null,
          managerRemarks: null,
          hrReviewedById: null,
          hrReviewedAt: null,
          hrRemarks: null,
          finalReviewedById: null,
          finalReviewedAt: null,
          finalRemarks: null,
          proposalVersions: nextVersions as never,
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftChangeRequest',
        entityId: id,
        action: 'PPC_REASSIGNMENT_RESUBMITTED',
        actor,
        reason: dto.reason.trim(),
        effectiveDate: effectiveFrom,
        newValue: updated,
      });

      return updated;
    });
  }

  async enableSupervisorEditAccess(
    actor: AuthenticatedUser,
    id: string,
    dto: {
      supervisorUserId: string;
      permittedTask: string;
      reason: string;
      expiresAt?: string;
    },
  ) {
    if (actor.category !== UserCategory.PPC) {
      throw new ForbiddenException('Only PPC can enable temporary Supervisor edit access');
    }
    if (!dto?.supervisorUserId || !dto?.permittedTask?.trim() || !dto?.reason || dto.reason.trim().length < 3) {
      throw new BadRequestException('supervisorUserId, permittedTask, and mandatory reason are required');
    }
    const req = await this.prisma.shiftChangeRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Shift change request not found');
    if (
      req.status !== ShiftChangeStatus.REJECTED &&
      req.status !== ShiftChangeStatus.PENDING_PPC
    ) {
      throw new BadRequestException(
        'Temporary Supervisor edit access is only for pending PPC or rejected requests',
      );
    }

    const grantPayload = {
      requestId: id,
      shiftId: req.requestedShiftId,
      employeeId: req.employeeId,
      supervisorUserId: dto.supervisorUserId,
      permittedTask: dto.permittedTask.trim(),
      reason: dto.reason.trim(),
      expiresAt: dto.expiresAt || null,
      enabledById: actor.id,
      enabledByUsername: actor.username,
      active: true,
    };

    return this.prisma.$transaction(async (tx) => {
      const grant = await tx.shiftAuditLog.create({
        data: {
          entityType: 'SUPERVISOR_EDIT_GRANT',
          entityId: id,
          action: 'SUPERVISOR_EDIT_ACCESS_ENABLED',
          actorUserId: actor.id,
          actorRole: actor.category,
          reason: dto.reason.trim(),
          effectiveDate: req.effectiveFrom,
          newValue: grantPayload as never,
        },
      });

      if (tx.notificationOutbox?.create) {
        await tx.notificationOutbox.create({
          data: {
            eventType: 'SUPERVISOR_EDIT_ACCESS_ENABLED',
            recipientUserId: dto.supervisorUserId,
            payload: {
              title: 'Temporary Shift Edit Access Enabled by PPC',
              requestId: id,
              shiftId: req.requestedShiftId,
              permittedTask: dto.permittedTask.trim(),
              reason: dto.reason.trim(),
              expiresAt: dto.expiresAt || null,
            },
            idempotencyKey: `SUP_EDIT_GRANT:${grant.id}`,
          },
        });
      }

      return grant;
    });
  }

  async listSupervisorEditGrants(actor: AuthenticatedUser) {
    if (!this.prisma.shiftAuditLog?.findMany) {
      return [];
    }
    const logs = await this.prisma.shiftAuditLog.findMany({
      where: { entityType: 'SUPERVISOR_EDIT_GRANT' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const consumedIds = new Set(
      logs
        .filter((l) => l.action === 'SUPERVISOR_EDIT_ACCESS_CONSUMED')
        .map((l) => l.entityId),
    );
    const now = Date.now();
    return logs
      .filter((l) => l.action === 'SUPERVISOR_EDIT_ACCESS_ENABLED')
      .map((l) => {
        const val = (l.newValue as Record<string, unknown>) ?? {};
        const expiresAt = val.expiresAt ? new Date(String(val.expiresAt)).getTime() : null;
        const isExpired = expiresAt !== null && now > expiresAt;
        const isConsumed = consumedIds.has(l.entityId);
        return {
          id: l.id,
          requestId: l.entityId,
          createdAt: l.createdAt,
          ...val,
          isExpired,
          isConsumed,
          isActiveGrant: !isExpired && !isConsumed,
        };
      })
      .filter((g) =>
        actor.category === UserCategory.SUPERVISOR
          ? (g as Record<string, unknown>).supervisorUserId === actor.id
          : true,
      );
  }

  async supervisorResubmitRejectedRequest(
    actor: AuthenticatedUser,
    id: string,
    dto: {
      modifiedShiftId: string;
      effectiveFrom?: string;
      effectiveTo?: string;
      reason: string;
    },
  ) {
    if (actor.category !== UserCategory.SUPERVISOR) {
      throw new ForbiddenException('Only designated Supervisor can resubmit this task');
    }
    if (!dto?.reason || dto.reason.trim().length < 3) {
      throw new BadRequestException('Mandatory reason (min 3 characters) is required');
    }
    const req = await this.prisma.shiftChangeRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Shift change request not found');
    if (
      req.status !== ShiftChangeStatus.REJECTED &&
      req.status !== ShiftChangeStatus.PENDING_PPC
    ) {
      throw new BadRequestException('Request is not in pending PPC or rejected state');
    }

    const grants = await this.listSupervisorEditGrants(actor);
    const activeGrant = grants.find(
      (g) => g.requestId === id && g.isActiveGrant,
    );
    if (!activeGrant) {
      throw new ForbiddenException(
        'No active temporary PPC edit access grant exists for this request and Supervisor',
      );
    }

    const shift = await this.prisma.shiftDefinition.findUnique({
      where: { id: dto.modifiedShiftId },
    });
    if (!shift || !shift.isActive) {
      throw new BadRequestException('Selected shift must be active');
    }

    const effectiveFrom = dto.effectiveFrom
      ? normalizeUtcDate(new Date(dto.effectiveFrom))
      : req.effectiveFrom;
    const effectiveTo = dto.effectiveTo
      ? normalizeUtcDate(new Date(dto.effectiveTo))
      : req.effectiveTo;

    const existingVersions = Array.isArray(req.proposalVersions)
      ? (req.proposalVersions as Array<Record<string, unknown>>)
      : [];
    const nextVersions = [
      ...existingVersions,
      {
        version: existingVersions.length + 1,
        stage: 'SUPERVISOR_RESUBMITTED',
        actorId: actor.id,
        actorUsername: actor.username,
        shiftId: dto.modifiedShiftId,
        effectiveFrom: effectiveFrom.toISOString().slice(0, 10),
        reason: dto.reason.trim(),
        timestamp: new Date().toISOString(),
      },
    ];

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.shiftChangeRequest.update({
        where: { id },
        data: {
          workflowKind: ShiftChangeWorkflowKind.MANAGER_TO_HR_EXEC,
          status: ShiftChangeStatus.PENDING_MANAGER,
          effectiveFrom,
          effectiveTo,
          managerReviewedById: null,
          managerReviewedAt: null,
          managerDecision: null,
          managerRemarks: null,
          hrReviewedById: null,
          hrReviewedAt: null,
          hrRemarks: null,
          finalReviewedById: null,
          finalReviewedAt: null,
          finalRemarks: null,
          proposalVersions: nextVersions as never,
        },
      });

      await tx.shiftAuditLog.create({
        data: {
          entityType: 'SUPERVISOR_EDIT_GRANT',
          entityId: id,
          action: 'SUPERVISOR_EDIT_ACCESS_CONSUMED',
          actorUserId: actor.id,
          actorRole: actor.category,
          reason: dto.reason.trim(),
          effectiveDate: effectiveFrom,
          newValue: { grantId: activeGrant.id, consumedAt: new Date().toISOString() } as never,
        },
      });

      await this.logAudit(tx, {
        entityType: 'ShiftChangeRequest',
        entityId: id,
        action: 'SUPERVISOR_REASSIGNMENT_RESUBMITTED',
        actor,
        reason: dto.reason.trim(),
        effectiveDate: effectiveFrom,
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
