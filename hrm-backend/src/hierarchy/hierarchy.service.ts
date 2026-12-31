import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class HierarchyService {
  constructor(private readonly prisma: PrismaService) {}

  private isExecutive(user: AuthenticatedUser) {
    return user.category === 'CEO' || user.category === 'CIO';
  }

  async assignSupervisorToPpc(
    actor: AuthenticatedUser,
    dto: { supervisorUserId: string; ppcUserId: string },
  ) {
    if (actor.category !== 'HR' && !this.isExecutive(actor)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can assign Supervisor to PPC');
    }
    if (!dto.supervisorUserId?.trim() || !dto.ppcUserId?.trim()) {
      throw new BadRequestException('supervisorUserId and ppcUserId are required');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.supervisorPpcAssignment.updateMany({
        where: { supervisorUserId: dto.supervisorUserId, isActive: true },
        data: { isActive: false, effectiveTo: new Date() },
      });
      return tx.supervisorPpcAssignment.create({
        data: {
          supervisorUserId: dto.supervisorUserId,
          ppcUserId: dto.ppcUserId,
          isActive: true,
          assignedById: actor.id,
        },
      });
    });
  }

  async assignPpcToManager(
    actor: AuthenticatedUser,
    dto: { ppcUserId: string; managerUserId: string },
  ) {
    if (actor.category !== 'HR' && !this.isExecutive(actor)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can assign PPC to Manager');
    }
    if (!dto.ppcUserId?.trim() || !dto.managerUserId?.trim()) {
      throw new BadRequestException('ppcUserId and managerUserId are required');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.ppcManagerAssignment.updateMany({
        where: { ppcUserId: dto.ppcUserId, isActive: true },
        data: { isActive: false, effectiveTo: new Date() },
      });
      return tx.ppcManagerAssignment.create({
        data: {
          ppcUserId: dto.ppcUserId,
          managerUserId: dto.managerUserId,
          isActive: true,
          assignedById: actor.id,
        },
      });
    });
  }

  async getEffectiveResponsibility(actor: AuthenticatedUser, targetUserId?: string) {
    const userId = targetUserId ?? actor.id;
    if (
      userId !== actor.id &&
      actor.category !== 'HR' &&
      !this.isExecutive(actor)
    ) {
      throw new ForbiddenException('Cannot view another user responsibility scope');
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, category: true },
    });
    if (!targetUser) throw new NotFoundException('User not found');

    let supervisorUserIds: string[] = [];
    if (targetUser.category === 'SUPERVISOR') {
      supervisorUserIds = [userId];
    } else if (targetUser.category === 'PPC') {
      const supLinks = await this.prisma.supervisorPpcAssignment.findMany({
        where: { ppcUserId: userId, isActive: true },
        select: { supervisorUserId: true },
      });
      supervisorUserIds = supLinks.map((s) => s.supervisorUserId);
    } else if (targetUser.category === 'MANAGER') {
      const ppcLinks = await this.prisma.ppcManagerAssignment.findMany({
        where: { managerUserId: userId, isActive: true },
        select: { ppcUserId: true },
      });
      const ppcIds = ppcLinks.map((p) => p.ppcUserId);
      const supLinks =
        ppcIds.length > 0
          ? await this.prisma.supervisorPpcAssignment.findMany({
              where: { ppcUserId: { in: ppcIds }, isActive: true },
              select: { supervisorUserId: true },
            })
          : [];
      supervisorUserIds = supLinks.map((s) => s.supervisorUserId);
    }

    const empAssignments =
      supervisorUserIds.length > 0
        ? await this.prisma.employeeSupervisorAssignment.findMany({
            where: { supervisorUserId: { in: supervisorUserIds }, isActive: true },
            select: { employeeId: true, supervisorUserId: true },
          })
        : [];

    return {
      userId,
      category: targetUser.category,
      supervisorUserIds,
      employeeIds: Array.from(new Set(empAssignments.map((e) => e.employeeId))),
    };
  }

  async initiateSupervisorReassignment(
    actor: AuthenticatedUser,
    dto: { employeeId: string; toSupervisorUserId: string; reason: string },
  ) {
    if (!['PPC', 'MANAGER', 'HR'].includes(actor.category)) {
      throw new ForbiddenException('Only PPC, MANAGER, or HR can initiate reassignment');
    }
    if (!dto.employeeId?.trim() || !dto.toSupervisorUserId?.trim() || !dto.reason?.trim()) {
      throw new BadRequestException('employeeId, toSupervisorUserId, and reason are required');
    }

    const pending = await this.prisma.supervisorReassignmentRequest.findFirst({
      where: {
        employeeId: dto.employeeId,
        status: { in: ['PENDING_MANAGER', 'PENDING_HR', 'PENDING_EXECUTIVE'] },
      },
    });
    if (pending) {
      throw new ConflictException('A pending supervisor reassignment request already exists');
    }

    const current = await this.prisma.employeeSupervisorAssignment.findFirst({
      where: { employeeId: dto.employeeId, isActive: true },
      select: { supervisorUserId: true },
    });

    const initialStatus =
      actor.category === 'PPC'
        ? 'PENDING_MANAGER'
        : actor.category === 'MANAGER'
          ? 'PENDING_HR'
          : 'PENDING_EXECUTIVE';

    return this.prisma.supervisorReassignmentRequest.create({
      data: {
        employeeId: dto.employeeId,
        fromSupervisorUserId: current?.supervisorUserId ?? null,
        toSupervisorUserId: dto.toSupervisorUserId,
        initiatedByUserId: actor.id,
        initiatorCategory: actor.category,
        status: initialStatus,
        reason: dto.reason.trim(),
      },
    });
  }

  async reviewSupervisorReassignment(
    actor: AuthenticatedUser,
    requestId: string,
    dto: { decision: 'APPROVED' | 'REJECTED'; rejectionReason?: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const req = await tx.supervisorReassignmentRequest.findUnique({
        where: { id: requestId },
      });
      if (!req) throw new NotFoundException('Reassignment request not found');
      if (req.status === 'APPROVED' || req.status === 'REJECTED') {
        throw new ConflictException('Reassignment request is already finalized');
      }
      if (req.initiatedByUserId === actor.id) {
        throw new ForbiddenException('Cannot self-approve reassignment request');
      }

      if (req.status === 'PENDING_MANAGER' && actor.category !== 'MANAGER') {
        throw new ForbiddenException('Only MANAGER can review this stage');
      }
      if (req.status === 'PENDING_HR' && actor.category !== 'HR') {
        throw new ForbiddenException('Only HR can review this stage');
      }
      if (req.status === 'PENDING_EXECUTIVE' && !this.isExecutive(actor)) {
        throw new ForbiddenException('Only CEO or CIO can give final approval');
      }

      if (dto.decision === 'REJECTED') {
        if (!dto.rejectionReason?.trim()) {
          throw new BadRequestException('Rejection reason is required');
        }
        return tx.supervisorReassignmentRequest.update({
          where: { id: requestId },
          data: {
            status: 'REJECTED',
            rejectedById: actor.id,
            rejectedAt: new Date(),
            rejectionReason: dto.rejectionReason.trim(),
          },
        });
      }

      if (req.status === 'PENDING_MANAGER') {
        return tx.supervisorReassignmentRequest.update({
          where: { id: requestId },
          data: {
            status: 'PENDING_HR',
            managerApprovedById: actor.id,
            managerApprovedAt: new Date(),
          },
        });
      }
      if (req.status === 'PENDING_HR') {
        return tx.supervisorReassignmentRequest.update({
          where: { id: requestId },
          data: {
            status: 'PENDING_EXECUTIVE',
            hrApprovedById: actor.id,
            hrApprovedAt: new Date(),
          },
        });
      }

      // Final executive approval: deactivate old EmployeeSupervisorAssignment and activate new
      await tx.employeeSupervisorAssignment.updateMany({
        where: { employeeId: req.employeeId, isActive: true },
        data: { isActive: false },
      });
      await tx.employeeSupervisorAssignment.create({
        data: {
          employeeId: req.employeeId,
          supervisorUserId: req.toSupervisorUserId,
          isActive: true,
          assignedById: actor.id,
        },
      });
      return tx.supervisorReassignmentRequest.update({
        where: { id: requestId },
        data: {
          status: 'APPROVED',
          executiveApprovedById: actor.id,
          executiveApprovedAt: new Date(),
        },
      });
    });
  }

  async listReassignmentRequests() {
    return this.prisma.supervisorReassignmentRequest.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async resolveEmployeeReporting(
    actor: AuthenticatedUser,
    employeeId: string,
    proposedSupervisorUserId?: string,
  ) {
    if (actor.category !== 'HR' && !this.isExecutive(actor)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can view/resolve reporting hierarchy');
    }

    const emp = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, departmentId: true, employmentStatus: true },
    });
    if (!emp) throw new NotFoundException('Employee not found');

    const activeSup = proposedSupervisorUserId
      ? { supervisorUserId: proposedSupervisorUserId }
      : await this.prisma.employeeSupervisorAssignment.findFirst({
          where: { employeeId, isActive: true },
          select: { supervisorUserId: true },
        });

    let ppcUserId: string | null = null;
    if (activeSup) {
      const ppcLinks = await this.prisma.supervisorPpcAssignment.findMany({
        where: { supervisorUserId: activeSup.supervisorUserId, isActive: true },
        select: { ppcUserId: true },
      });
      if (ppcLinks.length > 1) {
        throw new ConflictException('Supervisor has multiple conflicting active PPC assignments');
      }
      if (proposedSupervisorUserId && ppcLinks.length === 0) {
        throw new BadRequestException('Selected Supervisor has no active PPC assignment');
      }
      ppcUserId = ppcLinks[0]?.ppcUserId ?? null;
    }

    let managerUserId: string | null = null;
    if (emp.departmentId) {
      const mgrScopes = await this.prisma.userDepartmentScope.findMany({
        where: {
          departmentId: emp.departmentId,
          user: { category: 'MANAGER', status: 'ACTIVE' },
        },
        select: { userId: true },
      });
      if (mgrScopes.length > 1) {
        throw new ConflictException('Department has multiple conflicting active Managers');
      }
      if (proposedSupervisorUserId && mgrScopes.length === 0) {
        throw new BadRequestException('Employee department has no active Manager scope');
      }
      managerUserId = mgrScopes[0]?.userId ?? null;
    } else if (proposedSupervisorUserId) {
      throw new BadRequestException('Employee has no department assigned for Manager resolution');
    }

    return {
      employeeId,
      supervisorUserId: activeSup?.supervisorUserId ?? null,
      ppcUserId,
      managerUserId,
    };
  }

  async listDesignationRules(departmentId?: string) {
    return this.prisma.designationReportingRule.findMany({
      where: {
        ...(departmentId ? { departmentId } : {}),
      },
      orderBy: [{ departmentId: 'asc' }, { childDesignationId: 'asc' }],
    });
  }

  async createDesignationRule(
    dto: {
      departmentId: string;
      childDesignationId: string;
      parentDesignationId?: string | null;
      reportsToHr?: boolean;
    },
    actor: AuthenticatedUser,
  ) {
    const reportsToHr = Boolean(dto.reportsToHr);
    const parentDesignationId = reportsToHr
      ? null
      : (dto.parentDesignationId ?? null);

    if (!reportsToHr && !parentDesignationId) {
      throw new BadRequestException(
        'Either parentDesignationId or reportsToHr=true is required',
      );
    }
    if (parentDesignationId && parentDesignationId === dto.childDesignationId) {
      throw new BadRequestException(
        'A designation cannot report to itself',
      );
    }

    const existing = await this.prisma.designationReportingRule.findFirst({
      where: {
        departmentId: dto.departmentId,
        childDesignationId: dto.childDesignationId,
        parentDesignationId,
        isActive: true,
      },
    });
    if (existing) {
      throw new ConflictException('Reporting rule already exists');
    }

    return this.prisma.$transaction(async (tx) => {
      const rule = await tx.designationReportingRule.create({
        data: {
          departmentId: dto.departmentId,
          childDesignationId: dto.childDesignationId,
          parentDesignationId,
          reportsToHr,
          isActive: true,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: actor.id,
          action: 'DESIGNATION_REPORTING_RULE_CREATED',
          resource: 'designation_reporting_rule',
          targetId: rule.id,
          metadata: {
            departmentId: dto.departmentId,
            childDesignationId: dto.childDesignationId,
            parentDesignationId,
            reportsToHr,
          },
        },
      });
      return rule;
    });
  }

  async toggleDesignationRule(
    id: string,
    isActive: boolean,
    actor: AuthenticatedUser,
    reason?: string,
    snapshotHash?: string,
  ) {
    if (!isActive && snapshotHash !== undefined) {
      if (!reason?.trim()) {
        throw new BadRequestException(
          'Reason is required when deactivating a reporting rule',
        );
      }
      const preview = await this.previewRuleImpact(id, isActive);
      if (preview.snapshotHash !== snapshotHash) {
        throw new ConflictException(
          'Rule state changed since preview; please re-preview',
        );
      }
      if (preview.hasUnresolved) {
        throw new ConflictException(
          'Cannot deactivate rule while affected employees have unresolved reporting relationships',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const rule = await tx.designationReportingRule.update({
        where: { id },
        data: { isActive },
      });
      await tx.auditLog.create({
        data: {
          userId: actor.id,
          action: 'DESIGNATION_REPORTING_RULE_UPDATED',
          resource: 'designation_reporting_rule',
          targetId: id,
          metadata: { isActive, ...(reason ? { reason: reason.trim() } : {}) },
        },
      });
      return rule;
    });
  }

  async previewRuleImpact(ruleId: string, targetIsActive = false) {
    const rule = await this.prisma.designationReportingRule.findUnique({
      where: { id: ruleId },
    });
    if (!rule) {
      throw new NotFoundException('Designation reporting rule not found');
    }

    const employees = await this.prisma.employee.findMany({
      where: {
        departmentId: rule.departmentId,
        designationId: rule.childDesignationId,
        deletedAt: null,
        employmentStatus: { in: ['ACTIVE', 'PROBATION'] },
      },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        assignedHrId: true,
      },
    });

    const affectedEmployees: Array<{
      employeeId: string;
      employeeCode: string;
      name: string;
      status: 'VALID' | 'UNRESOLVED';
      reason: string;
    }> = [];

    if (!targetIsActive && employees.length > 0) {
      const otherRules = await this.prisma.designationReportingRule.findMany({
        where: {
          departmentId: rule.departmentId,
          childDesignationId: rule.childDesignationId,
          isActive: true,
          id: { not: rule.id },
        },
      });

      for (const emp of employees) {
        const assignment =
          await this.prisma.employeeReportingAssignment.findFirst({
            where: { employeeId: emp.id, isActive: true },
            select: { managerEmployeeId: true, reportsToHr: true },
          });
        if (!assignment) continue;

        let reliesOnRule = false;
        if (rule.reportsToHr && assignment.reportsToHr) {
          reliesOnRule = !otherRules.some((r) => r.reportsToHr);
        } else if (assignment.managerEmployeeId && rule.parentDesignationId) {
          const mgr = await this.prisma.employee.findUnique({
            where: { id: assignment.managerEmployeeId },
            select: { designationId: true },
          });
          if (mgr?.designationId === rule.parentDesignationId) {
            reliesOnRule = !otherRules.some(
              (r) => r.parentDesignationId === mgr.designationId,
            );
          }
        }

        if (reliesOnRule) {
          affectedEmployees.push({
            employeeId: emp.id,
            employeeCode: emp.employeeCode,
            name: `${emp.firstName} ${emp.lastName}`,
            status: 'UNRESOLVED',
            reason: 'Current reporting authority depends on this rule',
          });
        }
      }
    }

    const snapshotHash = `${rule.id}:${rule.isActive}:${employees.length}:${affectedEmployees.length}`;
    return {
      ruleId: rule.id,
      targetIsActive,
      affectedEmployees,
      hasUnresolved: affectedEmployees.some((e) => e.status === 'UNRESOLVED'),
      snapshotHash,
    };
  }

  async getPermittedAuthorities(departmentId: string, designationId: string) {
    const rules = await this.prisma.designationReportingRule.findMany({
      where: { departmentId, childDesignationId: designationId, isActive: true },
    });

    const reportsToHr = rules.some((r) => r.reportsToHr);
    const parentDesignationIds = rules
      .map((r) => r.parentDesignationId)
      .filter((id): id is string => Boolean(id));

    const eligibleManagers =
      parentDesignationIds.length > 0
        ? await this.prisma.employee.findMany({
            where: {
              departmentId,
              designationId: { in: parentDesignationIds },
              deletedAt: null,
              employmentStatus: { in: ['ACTIVE', 'PROBATION'] },
            },
            select: {
              id: true,
              employeeCode: true,
              firstName: true,
              lastName: true,
              designationId: true,
              assignedHrId: true,
            },
          })
        : [];

    const eligibleHrUsers = reportsToHr
      ? await this.prisma.user.findMany({
          where: { category: 'HR', status: 'ACTIVE' },
          select: { id: true, email: true, username: true },
        })
      : [];

    return { reportsToHr, eligibleManagers, eligibleHrUsers };
  }

  async resolveInheritedHr(
    managerEmployeeId: string,
    visited = new Set<string>(),
  ): Promise<string | null> {
    if (visited.has(managerEmployeeId)) {
      throw new BadRequestException('Circular reporting relationship detected');
    }
    visited.add(managerEmployeeId);

    const manager = await this.prisma.employee.findUnique({
      where: { id: managerEmployeeId },
      select: { id: true, assignedHrId: true, deletedAt: true },
    });
    if (!manager || manager.deletedAt) {
      throw new BadRequestException('Selected reporting authority is inactive or not found');
    }
    if (manager.assignedHrId) {
      return manager.assignedHrId;
    }

    const parentAssignment =
      await this.prisma.employeeReportingAssignment.findFirst({
        where: { employeeId: managerEmployeeId, isActive: true },
        select: { managerEmployeeId: true, reportsToHr: true },
      });
    if (parentAssignment?.managerEmployeeId) {
      return this.resolveInheritedHr(
        parentAssignment.managerEmployeeId,
        visited,
      );
    }
    return null;
  }

  async previewReportingChange(
    employeeId: string,
    newManagerEmployeeId: string | null,
    reportsToHr: boolean,
  ) {
    if (newManagerEmployeeId === employeeId) {
      throw new BadRequestException('An employee cannot report to themselves');
    }

    const current = await this.prisma.employeeReportingAssignment.findFirst({
      where: { employeeId, isActive: true },
    });

    if (newManagerEmployeeId) {
      const visited = new Set<string>([employeeId]);
      await this.resolveInheritedHr(newManagerEmployeeId, visited);
    }

    const descendants = await this.prisma.employeeReportingAssignment.findMany({
      where: { managerEmployeeId: employeeId, isActive: true },
      select: { employeeId: true },
    });

    const snapshotHash = `${current?.id ?? 'none'}:${current?.managerEmployeeId ?? 'hr'}:${descendants.length}`;
    return {
      employeeId,
      currentManagerEmployeeId: current?.managerEmployeeId ?? null,
      proposedManagerEmployeeId: newManagerEmployeeId,
      reportsToHr,
      affectedDescendantIds: descendants.map((d) => d.employeeId),
      snapshotHash,
    };
  }

  async applyReportingChange(
    employeeId: string,
    dto: {
      managerEmployeeId?: string | null;
      reportsToHr?: boolean;
      assignedHrId?: string | null;
      reason: string;
      snapshotHash: string;
    },
    actor: AuthenticatedUser,
  ) {
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Reason is required for reporting changes');
    }

    const preview = await this.previewReportingChange(
      employeeId,
      dto.managerEmployeeId ?? null,
      Boolean(dto.reportsToHr),
    );
    if (preview.snapshotHash !== dto.snapshotHash) {
      throw new ConflictException(
        'Hierarchy state changed since preview; please re-preview',
      );
    }

    const resolvedHrId = dto.reportsToHr
      ? (dto.assignedHrId ?? null)
      : dto.managerEmployeeId
        ? await this.resolveInheritedHr(dto.managerEmployeeId)
        : null;

    if (!resolvedHrId) {
      throw new BadRequestException(
        'A valid HR representative could not be resolved',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.employeeReportingAssignment.updateMany({
        where: { employeeId, isActive: true },
        data: { isActive: false, effectiveTo: new Date() },
      });

      const assignment = await tx.employeeReportingAssignment.create({
        data: {
          employeeId,
          managerEmployeeId: dto.reportsToHr
            ? null
            : (dto.managerEmployeeId ?? null),
          reportsToHr: Boolean(dto.reportsToHr),
          reason: dto.reason.trim(),
          assignedByUserId: actor.id,
          isActive: true,
        },
      });

      await tx.employee.update({
        where: { id: employeeId },
        data: { assignedHrId: resolvedHrId },
      });

      await tx.auditLog.create({
        data: {
          userId: actor.id,
          action: 'EMPLOYEE_REPORTING_UPDATED',
          resource: 'employee_reporting_assignment',
          targetId: employeeId,
          metadata: {
            previousManagerEmployeeId: preview.currentManagerEmployeeId,
            newManagerEmployeeId: dto.managerEmployeeId ?? null,
            resolvedHrId,
            reason: dto.reason.trim(),
          },
        },
      });

      return { assignment, resolvedHrId };
    });
  }
}
