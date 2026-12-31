import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  isManager,
  isTopExecutive,
  type AuthenticatedUser,
} from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WorkflowService } from '../workflow/workflow.service.js';
import { computeIstInterval } from '../common/ist-time.js';

export interface ShiftWindow {
  code: string;
  startMinutes: number;
  endMinutes: number;
  crossesMidnight: boolean;
}

export const SHIFT_WINDOWS: Record<string, ShiftWindow> = {
  GENERAL: { code: 'GENERAL', startMinutes: 9 * 60, endMinutes: 18 * 60, crossesMidnight: false },
  NIGHT: { code: 'NIGHT', startMinutes: 18 * 60, endMinutes: 26 * 60 + 30, crossesMidnight: true },
};

export function parseTimeToMinutes(hhmm: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) throw new BadRequestException(`Invalid time format "${hhmm}", expected HH:MM`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) {
    throw new BadRequestException(`Invalid time value "${hhmm}"`);
  }
  return h * 60 + min;
}

export function computeOtInterval(
  otDateIso: string,
  startTime: string,
  endTime: string,
): { startAt: Date; endAt: Date; crossesMidnight: boolean } {
  return computeIstInterval(otDateIso, startTime, endTime);
}

@Injectable()
export class OvertimeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflowService?: WorkflowService,
  ) {}

  async setEmployeeOtEligibility(
    user: AuthenticatedUser,
    employeeId: string,
    dto: { eligible: boolean; reason: string },
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only CEO, CIO, or HR can change OT eligibility');
    }
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Reason is required');
    }
    const emp = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true },
    });
    if (!emp) throw new NotFoundException('Employee not found');

    const latest = await this.prisma.overtimeEligibilityHistory.findFirst({
      where: { employeeId },
      orderBy: { changedAt: 'desc' },
    });
    const previousEligible = latest?.eligible ?? false;

    return this.prisma.overtimeEligibilityHistory.create({
      data: {
        employeeId,
        previousEligible,
        eligible: dto.eligible,
        reason: dto.reason.trim(),
        changedById: user.id,
      },
    });
  }

  async getEmployeeOtEligibility(employeeId: string) {
    const latest = await this.prisma.overtimeEligibilityHistory.findFirst({
      where: { employeeId },
      orderBy: { changedAt: 'desc' },
    });
    return {
      employeeId,
      eligible: latest?.eligible ?? false,
      lastChangedAt: latest?.changedAt ?? null,
      reason: latest?.reason ?? null,
    };
  }

  private async assertEmployeesOtEligible(employeeIds: string[]) {
    if (employeeIds.length === 0) {
      throw new BadRequestException('At least one employee must be assigned');
    }
    for (const empId of employeeIds) {
      const latest = await this.prisma.overtimeEligibilityHistory.findFirst({
        where: { employeeId: empId },
        orderBy: { changedAt: 'desc' },
      });
      if (!latest?.eligible) {
        throw new BadRequestException(
          `Employee ${empId} is not marked Overtime Eligible`,
        );
      }
    }
  }

  async createPlannedOt(
    user: AuthenticatedUser,
    dto: {
      jobName: string;
      workDescription: string;
      jobCode?: string;
      departmentId: string;
      reason: string;
      requiredEmployees: number;
      otDate: string;
      startTime: string;
      endTime: string;
      supervisorUserId: string;
    },
  ) {
    if (user.category !== 'PPC') {
      throw new ForbiddenException('Only PPC can create Planned OT requirements');
    }
    const todayIst = new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });
    if (dto.otDate.slice(0, 10) < todayIst) {
      throw new BadRequestException(
        'Planned OT cannot be created for a previous business date',
      );
    }
    computeOtInterval(dto.otDate, dto.startTime, dto.endTime);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.overtimeRequest.create({
        data: {
          type: 'PLANNED',
          status: 'PENDING_APPROVAL',
          jobName: dto.jobName.trim(),
          workDescription: dto.workDescription.trim(),
          jobCode: dto.jobCode?.trim() || null,
          departmentId: dto.departmentId,
          reason: dto.reason.trim(),
          requiredEmployees: dto.requiredEmployees,
          otDate: new Date(`${dto.otDate}T00:00:00.000Z`),
          startTime: dto.startTime,
          endTime: dto.endTime,
          requesterUserId: user.id,
          supervisorUserId: dto.supervisorUserId,
        },
      });

      await tx.overtimeAssignmentHistory.create({
        data: {
          overtimeRequestId: created.id,
          actorUserId: user.id,
          action: 'PLANNED_OT_CREATED',
          reason: dto.reason.trim(),
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'OT_PLANNED_CREATED',
          resource: 'OvertimeRequest',
          targetId: created.id,
        },
      });

      if (this.workflowService) {
        await this.workflowService.startWorkflow(
          {
            moduleType: 'OVERTIME',
            entityId: created.id,
            requester: user,
            idempotencyKey: `ot-wf:${created.id}`,
          },
          tx,
        );
      }

      return created;
    });
  }

  async assignPlannedOtEmployees(
    user: AuthenticatedUser,
    id: string,
    dto: { employeeIds: string[]; reason?: string },
  ) {
    if (user.category !== 'SUPERVISOR') {
      throw new ForbiddenException('Only Supervisor can assign employees to Planned OT');
    }
    const req = await this.prisma.overtimeRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Overtime request not found');
    if (req.type !== 'PLANNED') {
      throw new BadRequestException('Only Planned OT supports supervisor assignment');
    }
    if (
      req.supervisorUserId &&
      req.supervisorUserId !== user.id &&
      req.supervisorUserId !== user.username
    ) {
      throw new ForbiddenException('You are not the assigned supervisor for this OT request');
    }
    if (req.status !== 'PENDING_APPROVAL' && req.status !== 'RETURNED_TO_SUPERVISOR') {
      throw new BadRequestException('Overtime request is not awaiting supervisor assignment');
    }

    if (new Set(dto.employeeIds).size !== dto.employeeIds.length) {
      throw new BadRequestException('Duplicate employees are not allowed');
    }
    if (dto.employeeIds.length < req.requiredEmployees) {
      throw new BadRequestException(
        `At least ${req.requiredEmployees} eligible employee(s) must be assigned`,
      );
    }

    await this.assertEmployeesOtEligible(dto.employeeIds);

    if (this.prisma.employeeSupervisorAssignment) {
      const supAssignments =
        await this.prisma.employeeSupervisorAssignment.findMany({
          where: {
            supervisorUserId: user.id,
            isActive: true,
            employeeId: { in: dto.employeeIds },
            employee: { employmentStatus: 'ACTIVE' },
          },
          select: { employeeId: true },
        });
      const validIds = new Set(supAssignments.map((a) => a.employeeId));
      const outOfScope = dto.employeeIds.filter((eid) => !validIds.has(eid));
      if (outOfScope.length > 0) {
        throw new ForbiddenException(
          'One or more selected employees are not active under your supervision',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.overtimeAssignment.deleteMany({ where: { overtimeRequestId: id } });
      await tx.overtimeAssignment.createMany({
        data: dto.employeeIds.map((employeeId) => ({
          overtimeRequestId: id,
          employeeId,
        })),
      });
      const updated = await tx.overtimeRequest.update({
        where: { id },
        data: { status: 'PENDING_APPROVAL' },
      });
      await tx.overtimeAssignmentHistory.create({
        data: {
          overtimeRequestId: id,
          actorUserId: user.id,
          action: 'SUPERVISOR_ASSIGNED',
          newEmpIds: dto.employeeIds,
          reason: dto.reason?.trim() ?? null,
        },
      });
      if (tx.workflowInstance) {
        const wf = await tx.workflowInstance.findFirst({
          where: { moduleType: 'OVERTIME', entityId: id },
          include: { steps: { orderBy: { stepOrder: 'asc' } } },
        });
        if (wf) {
          const activeStep = wf.steps.find(
            (s) => s.stepOrder === wf.currentStepOrder,
          );
          if (this.workflowService && activeStep?.stageType === 'SUPERVISOR') {
            await this.workflowService.actOnCurrentStep(
              {
                workflowInstanceId: wf.id,
                actor: user,
                decision: 'APPROVED',
                comments:
                  dto.reason?.trim() ||
                  'Supervisor submitted employee assignments',
              },
              tx,
            );
          } else {
            const ppcStep = wf.steps.find((s) => s.stageType === 'PPC');
            if (ppcStep) {
              await tx.workflowInstance.update({
                where: { id: wf.id },
                data: { status: 'PENDING', currentStepOrder: ppcStep.stepOrder },
              });
              await tx.workflowStep.update({
                where: { id: ppcStep.id },
                data: { status: 'PENDING', actedByUserId: null, actedAt: null },
              });
              await tx.workflowStep.updateMany({
                where: {
                  workflowInstanceId: wf.id,
                  stepOrder: { gt: ppcStep.stepOrder },
                },
                data: { status: 'PENDING', actedByUserId: null, actedAt: null },
              });
            }
          }
        }
      }
      return updated;
    });
  }

  async createEmergencyOt(
    user: AuthenticatedUser,
    dto: {
      jobName: string;
      workDescription: string;
      jobCode?: string;
      departmentId: string;
      reason: string;
      otDate: string;
      startTime: string;
      endTime: string;
      actualWorkStart?: string;
      employeeIds: string[];
    },
  ) {
    if (user.category !== 'SUPERVISOR') {
      throw new ForbiddenException('Only Supervisor can create Emergency OT requests');
    }
    computeOtInterval(dto.otDate, dto.startTime, dto.endTime);

    await this.assertEmployeesOtEligible(dto.employeeIds);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.overtimeRequest.create({
        data: {
          type: 'EMERGENCY',
          status: 'PENDING_APPROVAL',
          jobName: dto.jobName.trim(),
          workDescription: dto.workDescription.trim(),
          jobCode: dto.jobCode?.trim() || null,
          departmentId: dto.departmentId,
          reason: dto.reason.trim(),
          requiredEmployees: dto.employeeIds.length,
          otDate: new Date(`${dto.otDate}T00:00:00.000Z`),
          startTime: dto.startTime,
          endTime: dto.endTime,
          actualWorkStart: dto.actualWorkStart
            ? new Date(dto.actualWorkStart)
            : new Date(),
          requesterUserId: user.id,
          supervisorUserId: user.id,
        },
      });

      await tx.overtimeAssignment.createMany({
        data: dto.employeeIds.map((employeeId) => ({
          overtimeRequestId: created.id,
          employeeId,
        })),
      });

      await tx.overtimeAssignmentHistory.create({
        data: {
          overtimeRequestId: created.id,
          actorUserId: user.id,
          action: 'EMERGENCY_OT_CREATED',
          newEmpIds: dto.employeeIds,
          reason: dto.reason.trim(),
        },
      });

      if (this.workflowService) {
        await this.workflowService.startWorkflow(
          {
            moduleType: 'OVERTIME',
            entityId: created.id,
            requester: user,
            idempotencyKey: `ot-wf:${created.id}`,
          },
          tx,
        );
      }

      return created;
    });
  }

  private async assertManagerAuthorizedForOt(
    user: AuthenticatedUser,
    req: { id: string; departmentId: string },
  ) {
    const scopes = await this.prisma.userDepartmentScope.findMany({
      where: { userId: user.id },
      select: { departmentId: true },
    });
    if (scopes.some((s) => s.departmentId === req.departmentId)) {
      return;
    }
    const assignedStep = await this.prisma.workflowInstance?.findFirst({
      where: {
        moduleType: 'OVERTIME',
        entityId: req.id,
        status: 'PENDING',
        steps: {
          some: {
            stageType: 'DEPARTMENT_MANAGER',
            status: 'PENDING',
            assignedUserId: user.id,
          },
        },
      },
      select: { id: true },
    });
    if (!assignedStep) {
      throw new ForbiddenException('OT request is outside your department scope');
    }
  }

  async reviewOt(
    user: AuthenticatedUser,
    id: string,
    dto: {
      decision: 'APPROVED' | 'REJECTED' | 'RETURNED';
      remarks?: string;
      employeeIds?: string[];
    },
  ) {
    if (
      user.category !== 'PPC' &&
      !isManager(user) &&
      user.category !== 'HR' &&
      !isTopExecutive(user)
    ) {
      throw new ForbiddenException('Not authorized to review OT requests');
    }
    if (
      (dto.decision === 'REJECTED' || dto.decision === 'RETURNED') &&
      !dto.remarks?.trim()
    ) {
      throw new BadRequestException('Remarks are required when rejecting or returning');
    }
    if (
      dto.decision === 'RETURNED' &&
      user.category !== 'PPC' &&
      !isManager(user)
    ) {
      throw new ForbiddenException(
        'Only PPC or Department Manager can return Planned OT to Supervisor',
      );
    }

    const req = await this.prisma.overtimeRequest.findUnique({
      where: { id },
      include: {
        assignments: {
          include: {
            verifications: { orderBy: { createdAt: 'asc' } },
            investigations: { orderBy: { createdAt: 'asc' } },
          },
        },
      },
    });
    if (!req) throw new NotFoundException('Overtime request not found');
    if (req.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('Overtime request is not pending approval');
    }
    if (
      req.requesterUserId === user.id &&
      !(user.category === 'PPC' && req.type === 'PLANNED')
    ) {
      throw new ForbiddenException('Cannot approve or reject your own OT request');
    }

    if (isManager(user)) {
      await this.assertManagerAuthorizedForOt(user, req);
    }

    if (user.category === 'PPC') {
      if (req.assignments.length === 0) {
        throw new BadRequestException(
          'At least one employee must be assigned before PPC review',
        );
      }
      if (
        req.type === 'PLANNED' &&
        req.assignments.length < req.requiredEmployees
      ) {
        throw new BadRequestException(
          `Supervisor must assign at least ${req.requiredEmployees} employee(s) before PPC review`,
        );
      }
    }

    if (dto.employeeIds) {
      if (new Set(dto.employeeIds).size !== dto.employeeIds.length) {
      throw new BadRequestException('Duplicate employees are not allowed');
    }
    if (dto.employeeIds.length < req.requiredEmployees) {
      throw new BadRequestException(
        `At least ${req.requiredEmployees} eligible employee(s) must be assigned`,
      );
    }

    await this.assertEmployeesOtEligible(dto.employeeIds);

    if (this.prisma.employeeSupervisorAssignment) {
      const supAssignments =
        await this.prisma.employeeSupervisorAssignment.findMany({
          where: {
            supervisorUserId: user.id,
            isActive: true,
            employeeId: { in: dto.employeeIds },
            employee: { employmentStatus: 'ACTIVE' },
          },
          select: { employeeId: true },
        });
      const validIds = new Set(supAssignments.map((a) => a.employeeId));
      const outOfScope = dto.employeeIds.filter((eid) => !validIds.has(eid));
      if (outOfScope.length > 0) {
        throw new ForbiddenException(
          'One or more selected employees are not active under your supervision',
        );
      }
    }
    }

    return this.prisma.$transaction(async (tx) => {
      if (user.category === 'PPC') {
      if (req.assignments.length === 0) {
        throw new BadRequestException(
          'At least one employee must be assigned before PPC review',
        );
      }
      if (
        req.type === 'PLANNED' &&
        req.assignments.length < req.requiredEmployees
      ) {
        throw new BadRequestException(
          `Supervisor must assign at least ${req.requiredEmployees} employee(s) before PPC review`,
        );
      }
    }

    if (dto.employeeIds) {
        const prevIds = req.assignments.map((a) => a.employeeId);
        await tx.overtimeAssignment.deleteMany({ where: { overtimeRequestId: id } });
        await tx.overtimeAssignment.createMany({
          data: dto.employeeIds.map((employeeId) => ({
            overtimeRequestId: id,
            employeeId,
          })),
        });
        await tx.overtimeAssignmentHistory.create({
          data: {
            overtimeRequestId: id,
            actorUserId: user.id,
            action: 'ASSIGNMENTS_EDITED',
            previousEmpIds: prevIds,
            newEmpIds: dto.employeeIds,
            reason: dto.remarks?.trim() ?? null,
          },
        });
      }

      if (this.workflowService && dto.decision !== 'RETURNED') {
        const wf = await tx.workflowInstance.findFirst({
          where: { moduleType: 'OVERTIME', entityId: id },
          select: { id: true },
        });
        if (wf) {
          await this.workflowService.actOnCurrentStep(
            {
              workflowInstanceId: wf.id,
              actor: user,
              decision: dto.decision,
              comments: dto.remarks?.trim(),
            },
            tx,
          );
        }
      }

      if (dto.decision === 'RETURNED') {
        if (tx.workflowInstance) {
          const wf = await tx.workflowInstance.findFirst({
            where: { moduleType: 'OVERTIME', entityId: id },
            include: { steps: { orderBy: { stepOrder: 'asc' } } },
          });
          const supStep = wf?.steps.find((s) => s.stageType === 'SUPERVISOR');
          if (wf && supStep) {
            await tx.workflowInstance.update({
              where: { id: wf.id },
              data: { status: 'PENDING', currentStepOrder: supStep.stepOrder },
            });
            await tx.workflowStep.update({
              where: { id: supStep.id },
              data: {
                status: 'PENDING',
                actedByUserId: null,
                actedAt: null,
                assignedUserId: req.supervisorUserId ?? supStep.assignedUserId,
              },
            });
            await tx.workflowStep.updateMany({
              where: {
                workflowInstanceId: wf.id,
                stepOrder: { gt: supStep.stepOrder },
              },
              data: { status: 'PENDING', actedByUserId: null, actedAt: null },
            });
            if (tx.workflowHistory) {
              await tx.workflowHistory.create({
                data: {
                  workflowInstanceId: wf.id,
                  actorUserId: user.id,
                  action: 'REJECTED',
                  stepOrder: supStep.stepOrder,
                  comments: `Returned to Supervisor: ${dto.remarks?.trim() ?? ''}`,
                },
              });
            }
          }
        }
        return tx.overtimeRequest.update({
          where: { id },
          data: { status: 'RETURNED_TO_SUPERVISOR' },
        });
      }
      if (dto.decision === 'REJECTED') {
        return tx.overtimeRequest.update({
          where: { id },
          data: { status: 'REJECTED' },
        });
      }

      if (isTopExecutive(user)) {
        const activeRate = await tx.overtimeRateConfig.findFirst({
          where: { status: 'APPROVED', effectiveFrom: { lte: req.otDate } },
          orderBy: { effectiveFrom: 'desc' },
        });
        return tx.overtimeRequest.update({
          where: { id },
          data: {
            status: 'APPROVED_AWAITING_ATTENDANCE',
            rateMultiplierSnap: activeRate?.rateMultiplier ?? null,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: `OT_${user.category}_APPROVED`,
          resource: 'OvertimeRequest',
          targetId: id,
        },
      });
      return req;
    });
  }

  async editOtAssignments(
    user: AuthenticatedUser,
    id: string,
    dto: { employeeIds: string[]; reason: string },
  ) {
    if (user.category !== 'PPC' && !isManager(user)) {
      throw new ForbiddenException(
        'Only PPC or Department Manager can edit OT employee assignments',
      );
    }
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Reason is required when editing assignments');
    }
    if (new Set(dto.employeeIds).size !== dto.employeeIds.length) {
      throw new BadRequestException('Duplicate employees are not allowed');
    }

    const req = await this.prisma.overtimeRequest.findUnique({
      where: { id },
      include: {
        assignments: {
          include: {
            verifications: { orderBy: { createdAt: 'asc' } },
            investigations: { orderBy: { createdAt: 'asc' } },
          },
        },
      },
    });
    if (!req) throw new NotFoundException('Overtime request not found');
    if (req.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('Overtime request is not pending approval');
    }

    if (isManager(user)) {
      await this.assertManagerAuthorizedForOt(user, req);
    }

    if (new Set(dto.employeeIds).size !== dto.employeeIds.length) {
      throw new BadRequestException('Duplicate employees are not allowed');
    }
    if (dto.employeeIds.length < req.requiredEmployees) {
      throw new BadRequestException(
        `At least ${req.requiredEmployees} eligible employee(s) must be assigned`,
      );
    }

    await this.assertEmployeesOtEligible(dto.employeeIds);

    if (this.prisma.employeeSupervisorAssignment) {
      const supAssignments =
        await this.prisma.employeeSupervisorAssignment.findMany({
          where: {
            supervisorUserId: user.id,
            isActive: true,
            employeeId: { in: dto.employeeIds },
            employee: { employmentStatus: 'ACTIVE' },
          },
          select: { employeeId: true },
        });
      const validIds = new Set(supAssignments.map((a) => a.employeeId));
      const outOfScope = dto.employeeIds.filter((eid) => !validIds.has(eid));
      if (outOfScope.length > 0) {
        throw new ForbiddenException(
          'One or more selected employees are not active under your supervision',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const prevIds = req.assignments.map((a) => a.employeeId);
      await tx.overtimeAssignment.deleteMany({ where: { overtimeRequestId: id } });
      await tx.overtimeAssignment.createMany({
        data: dto.employeeIds.map((employeeId) => ({
          overtimeRequestId: id,
          employeeId,
        })),
      });
      await tx.overtimeAssignmentHistory.create({
        data: {
          overtimeRequestId: id,
          actorUserId: user.id,
          action: 'ASSIGNMENTS_EDITED',
          previousEmpIds: prevIds,
          newEmpIds: dto.employeeIds,
          reason: dto.reason.trim(),
        },
      });
      return tx.overtimeRequest.findUnique({
        where: { id },
        include: { assignments: true, history: true },
      });
    });
  }

  async verifyAttendance(user: AuthenticatedUser, id: string) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR or CEO/CIO can verify OT attendance');
    }
    const req = await this.prisma.overtimeRequest.findUnique({
      where: { id },
      include: {
        assignments: {
          include: {
            verifications: { orderBy: { createdAt: 'asc' } },
            investigations: { orderBy: { createdAt: 'asc' } },
          },
        },
      },
    });
    if (!req) throw new NotFoundException('Overtime request not found');
    if (
      req.status !== 'APPROVED_AWAITING_ATTENDANCE' &&
      req.status !== 'ATTENDANCE_MISMATCH'
    ) {
      throw new BadRequestException('OT request must be approved before attendance verification');
    }

    const { startAt, endAt } = computeOtInterval(
      req.otDate.toISOString().slice(0, 10),
      req.startTime,
      req.endTime,
    );

    let allVerified = req.assignments.length > 0;
    for (const a of req.assignments) {
      const att = await this.prisma.attendance.findFirst({
        where: { employeeId: a.employeeId, date: req.otDate },
        select: { checkIn: true, checkOut: true },
      });
      const ok =
        Boolean(att?.checkIn && att?.checkOut) &&
        att!.checkIn! <= startAt &&
        att!.checkOut! >= endAt;
      if (!ok) allVerified = false;
      await this.prisma.overtimeAssignment.update({
        where: { id: a.id },
        data: {
          attendanceStatus: ok ? 'VERIFIED' : 'MISMATCH',
          attendanceNotes: ok
            ? 'Full OT interval present'
            : 'Missing or partial punch for approved OT interval',
        },
      });
    }

    const nextStatus = allVerified
      ? req.rateMultiplierSnap
        ? 'PAYROLL_READY'
        : 'ATTENDANCE_VERIFIED'
      : 'ATTENDANCE_MISMATCH';

    return this.prisma.overtimeRequest.update({
      where: { id },
      data: { status: nextStatus },
    });
  }

  async cancelOt(user: AuthenticatedUser, id: string, reason: string) {
    if (!reason?.trim()) {
      throw new BadRequestException('Cancellation reason is required');
    }
    const req = await this.prisma.overtimeRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Overtime request not found');
    if (req.status === 'CANCELLED' || req.status === 'REJECTED') {
      throw new BadRequestException('Overtime request is already closed');
    }
    if (
      req.requesterUserId !== user.id &&
      user.category !== 'HR' &&
      !isTopExecutive(user)
    ) {
      throw new ForbiddenException('Not authorized to cancel this OT request');
    }
    return this.prisma.overtimeRequest.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        cancellationReason: reason.trim(),
        cancelledById: user.id,
        cancelledAt: new Date(),
      },
    });
  }

  async proposeRate(
    user: AuthenticatedUser,
    dto: { rateMultiplier: number; effectiveFrom: string; reason: string },
  ) {
    if (user.category !== 'HR') {
      throw new ForbiddenException('Only HR can propose OT rate changes');
    }
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Reason is required');
    }
    return this.prisma.overtimeRateConfig.create({
      data: {
        rateMultiplier: dto.rateMultiplier,
        effectiveFrom: new Date(`${dto.effectiveFrom}T00:00:00.000Z`),
        reason: dto.reason.trim(),
        proposedById: user.id,
      },
    });
  }

  async reviewRate(
    user: AuthenticatedUser,
    rateId: string,
    dto: { decision: 'APPROVED' | 'REJECTED'; remarks?: string },
  ) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException('Only CEO or CIO can approve OT rate changes');
    }
    const rate = await this.prisma.overtimeRateConfig.findUnique({
      where: { id: rateId },
    });
    if (!rate) throw new NotFoundException('OT rate proposal not found');
    if (rate.status !== 'PENDING') {
      throw new BadRequestException('OT rate proposal is already reviewed');
    }
    return this.prisma.overtimeRateConfig.update({
      where: { id: rateId },
      data: {
        status: dto.decision,
        reviewedById: user.id,
        reviewedAt: new Date(),
        reviewRemarks: dto.remarks?.trim() ?? null,
      },
    });
  }

  async listRates() {
    return this.prisma.overtimeRateConfig.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPpcSupervisors(user: AuthenticatedUser) {
    if (user.category !== 'PPC') {
      throw new ForbiddenException('Only PPC can list supervisors');
    }
    const ppcEmp = await this.prisma.employee.findUnique({
      where: { userId: user.id },
      select: { departmentId: true },
    });
    const supervisors = await this.prisma.user.findMany({
      where: {
        category: 'SUPERVISOR',
        status: 'ACTIVE',
        ...(ppcEmp?.departmentId
          ? { employee: { departmentId: ppcEmp.departmentId } }
          : {}),
      },
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
            departmentId: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: { username: 'asc' },
    });
    return supervisors
      .filter((s) => s.employee)
      .map((s) => ({
        userId: s.id,
        employeeId: s.employee!.id,
        employeeCode: s.employee!.employeeCode,
        fullName: `${s.employee!.firstName} ${s.employee!.lastName}`.trim(),
        departmentId: s.employee!.departmentId,
        departmentName: s.employee!.department?.name ?? 'Unknown',
      }));
  }

  async getSupervisorDepartment(user: AuthenticatedUser) {
    if (user.category !== 'SUPERVISOR') {
      throw new ForbiddenException('Only Supervisor can retrieve department');
    }
    const emp = await this.prisma.employee.findUnique({
      where: { userId: user.id },
      select: {
        departmentId: true,
        department: { select: { name: true } },
      },
    });
    if (!emp?.departmentId) {
      throw new BadRequestException('Supervisor has no assigned department');
    }
    return {
      departmentId: emp.departmentId,
      departmentName: emp.department?.name ?? emp.departmentId,
    };
  }

  async getEligibleEmployeesForRequest(user: AuthenticatedUser, id: string) {
    if (user.category !== 'PPC' && !isManager(user)) {
      throw new ForbiddenException(
        'Only PPC or Department Manager can list eligible employees for OT',
      );
    }
    const req = await this.prisma.overtimeRequest.findUnique({
      where: { id },
      select: { id: true, departmentId: true, supervisorUserId: true },
    });
    if (!req) throw new NotFoundException('Overtime request not found');
    if (isManager(user)) {
      await this.assertManagerAuthorizedForOt(user, req);
    }
    if (!req.supervisorUserId) return [];

    const assignments = await this.prisma.employeeSupervisorAssignment.findMany({
      where: {
        supervisorUserId: req.supervisorUserId,
        isActive: true,
        employee: { employmentStatus: 'ACTIVE' },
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
      },
      orderBy: { assignedAt: 'asc' },
    });

    const results = await Promise.all(
      assignments.map(async (a) => {
        const latest = await this.prisma.overtimeEligibilityHistory.findFirst({
          where: { employeeId: a.employee.id },
          orderBy: { changedAt: 'desc' },
          select: { eligible: true },
        });
        return {
          id: a.employee.id,
          employeeCode: a.employee.employeeCode,
          firstName: a.employee.firstName,
          lastName: a.employee.lastName,
          eligible: latest?.eligible ?? false,
        };
      }),
    );

    return results.filter((r) => r.eligible);
  }

  async getSupervisorAssignableEmployees(user: AuthenticatedUser) {
    if (user.category !== 'SUPERVISOR') {
      throw new ForbiddenException(
        'Only Supervisor can retrieve assignable team employees',
      );
    }
    const assignments = await this.prisma.employeeSupervisorAssignment.findMany({
      where: {
        supervisorUserId: user.id,
        isActive: true,
        employee: { employmentStatus: 'ACTIVE' },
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
      },
      orderBy: { assignedAt: 'asc' },
    });

    const results = await Promise.all(
      assignments.map(async (a) => {
        const latest = await this.prisma.overtimeEligibilityHistory.findFirst({
          where: { employeeId: a.employee.id },
          orderBy: { changedAt: 'desc' },
          select: { eligible: true },
        });
        return {
          id: a.employee.id,
          employeeCode: a.employee.employeeCode,
          fullName: `${a.employee.firstName} ${a.employee.lastName}`.trim(),
          eligible: latest?.eligible ?? false,
        };
      }),
    );

    return results;
  }

  async getOtWorkflowTimeline(user: AuthenticatedUser, id: string) {
    const req = await this.prisma.overtimeRequest.findUnique({
      where: { id },
      include: {
        assignments: {
          include: {
            verifications: { orderBy: { createdAt: 'asc' } },
            investigations: { orderBy: { createdAt: 'asc' } },
          },
        },
      },
    });
    if (!req) throw new NotFoundException('Overtime request not found');

    if (user.category === 'EMPLOYEE') {
      const emp = await this.prisma.employee.findUnique({
        where: { userId: user.id },
        select: { id: true },
      });
      if (!emp || !req.assignments.some((a) => a.employeeId === emp.id)) {
        throw new ForbiddenException('Not authorized to view this OT timeline');
      }
    } else if (isManager(user)) {
      const scopes = await this.prisma.userDepartmentScope.findMany({
        where: { userId: user.id },
        select: { departmentId: true },
      });
      if (!scopes.some((s) => s.departmentId === req.departmentId)) {
        throw new ForbiddenException('OT request is outside your department scope');
      }
    }

    const [workflow, assignmentHistory] = await Promise.all([
      this.prisma.workflowInstance.findFirst({
        where: { moduleType: 'OVERTIME', entityId: id },
        include: {
          steps: { orderBy: { stepOrder: 'asc' } },
          history: {
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
      this.prisma.overtimeAssignmentHistory.findMany({
        where: { overtimeRequestId: id },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    return { workflow, assignmentHistory };
  }

  private async enrichAssignmentsWithEmployees<
    T extends { assignments?: Array<{ employeeId: string }> },
  >(requests: T[]) {
    const empIds = [
      ...new Set(
        requests.flatMap((r) => (r.assignments ?? []).map((a) => a.employeeId)),
      ),
    ];
    if (empIds.length === 0 || !this.prisma.employee) return requests;
    const employees = await this.prisma.employee.findMany({
      where: { id: { in: empIds } },
      select: { id: true, firstName: true, lastName: true, employeeCode: true },
    });
    const empMap = new Map(employees.map((e) => [e.id, e]));
    return requests.map((r) => ({
      ...r,
      assignments: (r.assignments ?? []).map((a) => ({
        ...a,
        employee: empMap.get(a.employeeId) ?? null,
      })),
    }));
  }

  async listOtRequests(user: AuthenticatedUser) {
    if (user.category === 'EMPLOYEE') {
      const emp = await this.prisma.employee.findUnique({
        where: { userId: user.id },
        select: { id: true },
      });
      if (!emp) return [];
      const empReqs = await this.prisma.overtimeRequest.findMany({
        where: { assignments: { some: { employeeId: emp.id } } },
        include: { assignments: true, history: true },
        orderBy: { createdAt: 'desc' },
      });
      return this.enrichAssignmentsWithEmployees(empReqs);
    }
    if (isManager(user)) {
      const scopes = await this.prisma.userDepartmentScope.findMany({
        where: { userId: user.id },
        select: { departmentId: true },
      });
      const deptIds = scopes.map((s) => s.departmentId);
      const assignedWorkflows = await this.prisma.workflowInstance.findMany({
        where: {
          moduleType: 'OVERTIME',
          status: 'PENDING',
          steps: {
            some: {
              stageType: 'DEPARTMENT_MANAGER',
              status: 'PENDING',
              assignedUserId: user.id,
            },
          },
        },
        select: { entityId: true },
      });
      const assignedEntityIds = assignedWorkflows.map((w) => w.entityId);
      if (deptIds.length === 0 && assignedEntityIds.length === 0) return [];
      const mgrResults = await this.prisma.overtimeRequest.findMany({
        where: {
          OR: [
            ...(deptIds.length > 0 ? [{ departmentId: { in: deptIds } }] : []),
            ...(assignedEntityIds.length > 0
              ? [{ id: { in: assignedEntityIds } }]
              : []),
          ],
        },
        include: { assignments: true, history: true },
        orderBy: { createdAt: 'desc' },
      });
      if (mgrResults.length === 0 || !this.prisma.workflowInstance) {
        return mgrResults;
      }
      const mgrWf = await this.prisma.workflowInstance.findMany({
        where: {
          moduleType: 'OVERTIME',
          entityId: { in: mgrResults.map((r) => r.id) },
        },
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
      });
      const mgrStageMap = new Map<string, string | null>();
      for (const wf of mgrWf) {
        const activeStep = wf.steps?.find(
          (s) => s.stepOrder === wf.currentStepOrder && s.status === 'PENDING',
        );
        mgrStageMap.set(wf.entityId, activeStep?.stageType ?? null);
      }
      const enrichedMgr = await this.enrichAssignmentsWithEmployees(mgrResults);
      return enrichedMgr.map((r) => ({
        ...r,
        currentWorkflowStage: mgrStageMap.get(r.id) ?? null,
      }));
    }
    const results = await this.prisma.overtimeRequest.findMany({
      include: { assignments: true, history: true },
      orderBy: { createdAt: 'desc' },
    });
    if (results.length === 0 || !this.prisma.workflowInstance) {
      return results;
    }
    const wfInstances = await this.prisma.workflowInstance.findMany({
      where: {
        moduleType: 'OVERTIME',
        entityId: { in: results.map((r) => r.id) },
      },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });
    const stageByEntityId = new Map<string, string | null>();
    for (const wf of wfInstances) {
      const activeStep = wf.steps.find(
        (s) => s.stepOrder === wf.currentStepOrder && s.status === 'PENDING',
      );
      stageByEntityId.set(wf.entityId, activeStep?.stageType ?? null);
    }
    const enrichedResults = await this.enrichAssignmentsWithEmployees(results);
    return enrichedResults.map((r) => ({
      ...r,
      currentWorkflowStage: stageByEntityId.get(r.id) ?? null,
    }));
  }
}
