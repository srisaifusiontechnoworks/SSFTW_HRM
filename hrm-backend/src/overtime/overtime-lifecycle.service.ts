import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { evaluateOtAttendance } from './overtime-calculator.js';
import { computeIstInterval } from '../common/ist-time.js';

@Injectable()
export class OvertimeLifecycleService {
  private readonly logger = new Logger(OvertimeLifecycleService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getEffectiveGraceMinutes(asOfDate: Date): Promise<number> {
    const cfg = await this.prisma.overtimeConfig.findFirst({
      where: { effectiveFrom: { lte: asOfDate } },
      orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    });
    if (!cfg) {
      throw new BadRequestException(
        'HR must configure the company-wide OT OUT-punch grace period before verification',
      );
    }
    return cfg.graceMinutes;
  }

  async setGraceConfig(
    user: AuthenticatedUser,
    dto: { graceMinutes: number; effectiveFrom: string; reason: string },
  ) {
    if (user.category !== 'HR') {
      throw new ForbiddenException('Only HR can configure OT grace period');
    }
    if (dto.graceMinutes < 0 || dto.graceMinutes > 180) {
      throw new BadRequestException('graceMinutes must be between 0 and 180');
    }
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Reason is required for grace configuration');
    }
    return this.prisma.overtimeConfig.create({
      data: {
        graceMinutes: dto.graceMinutes,
        effectiveFrom: new Date(`${dto.effectiveFrom}T00:00:00.000Z`),
        reason: dto.reason.trim(),
        createdById: user.id,
      },
    });
  }

  async listGraceConfigs() {
    return this.prisma.overtimeConfig.findMany({
      orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async verifyRequestAttendance(user: AuthenticatedUser, requestId: string) {
    if (user.category !== 'HR' && user.category !== 'CEO' && user.category !== 'CIO') {
      throw new ForbiddenException('Only HR or CEO/CIO can trigger OT verification');
    }
    return this.runVerificationForRequest(requestId, user.id);
  }

  /**
   * TEMPORARY UAT-ONLY UTILITY: Allows CEO to trigger EOD attendance verification
   * for selected future-dated requests on hrm_leave_e2e_test without waiting for EOD.
   */
  async simulateEodForUat(user: AuthenticatedUser, requestIds: string[]) {
    if (user.category !== 'CEO') {
      throw new ForbiddenException('Only CEO can run UAT EOD simulation');
    }
    const dbUrl = process.env.DATABASE_URL ?? '';
    if (!dbUrl.includes('hrm_leave_e2e_test')) {
      throw new ForbiddenException(
        'UAT EOD simulation is restricted to the hrm_leave_e2e_test database',
      );
    }
    if (!Array.isArray(requestIds) || requestIds.length === 0) {
      throw new BadRequestException('Select at least one OT request to simulate');
    }
    const results: Array<{
      requestId: string;
      ok: boolean;
      error?: string;
    }> = [];
    for (const requestId of requestIds) {
      try {
        await this.runVerificationForRequest(requestId, user.id);
        results.push({ requestId, ok: true });
      } catch (err: any) {
        results.push({
          requestId,
          ok: false,
          error: err?.message ?? 'Verification failed',
        });
      }
    }
    return results;
  }

  async employeeReverifyAssignment(user: AuthenticatedUser, assignmentId: string) {
    const assignment = await this.prisma.overtimeAssignment.findUnique({
      where: { id: assignmentId },
      include: { overtimeRequest: true },
    });
    if (!assignment) throw new NotFoundException('OT assignment not found');
    const emp = await this.prisma.employee.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!emp || emp.id !== assignment.employeeId) {
      throw new ForbiddenException('You can only re-verify your own OT assignment');
    }
    if (assignment.outcome !== 'MISSING_OUT' && assignment.outcome !== 'MISSING_IN') {
      throw new BadRequestException('Re-verification is only available for MISSING_IN or MISSING_OUT');
    }
    return this.verifySingleAssignment(assignment.id, user.id, 'REVERIFICATION');
  }

  async runVerificationForRequest(requestId: string, actorUserId: string) {
    const req = await this.prisma.overtimeRequest.findUnique({
      where: { id: requestId },
      include: { assignments: true },
    });
    if (!req) throw new NotFoundException('Overtime request not found');
    if (
      req.status !== 'APPROVED_AWAITING_ATTENDANCE' &&
      req.status !== 'ATTENDANCE_MISMATCH'
    ) {
      throw new BadRequestException('OT request is not awaiting attendance verification');
    }
    const results = [];
    for (const a of req.assignments) {
      results.push(await this.verifySingleAssignment(a.id, actorUserId));
    }
    return results;
  }

  async verifySingleAssignment(
    assignmentId: string,
    actorUserId: string,
    eventType: 'ATTENDANCE_VERIFICATION' | 'REVERIFICATION' = 'ATTENDANCE_VERIFICATION',
  ) {
    const assignment = await this.prisma.overtimeAssignment.findUnique({
      where: { id: assignmentId },
      include: { overtimeRequest: true },
    });
    if (!assignment) throw new NotFoundException('OT assignment not found');
    if (assignment.payrollConsumedAt) {
      throw new BadRequestException('Cannot re-verify payroll-consumed OT assignment');
    }
    const req = assignment.overtimeRequest;
    const graceMinutes = await this.getEffectiveGraceMinutes(req.otDate);

    const dateStr = req.otDate.toISOString().slice(0, 10);
    const { startAt: otStart, endAt: otEnd } = computeIstInterval(
      dateStr,
      req.startTime,
      req.endTime,
    );

    const lookbackStart = new Date(otStart.getTime() - 24 * 60 * 60 * 1000);
    const lookaheadEnd = new Date(otEnd.getTime() + (graceMinutes + 60) * 60000);

    const rawPunches = await this.prisma.attendancePunch.findMany({
      where: {
        employeeId: assignment.employeeId,
        punchTime: { gte: lookbackStart, lte: lookaheadEnd },
      },
      orderBy: { punchTime: 'asc' },
      select: { punchTime: true, punchType: true },
    });

    const punches: Array<{ punchTime: Date; punchType: 'IN' | 'OUT' }> =
      rawPunches.map((p) => ({
        punchTime: p.punchTime,
        punchType: p.punchType as 'IN' | 'OUT',
      }));

    const hasIn = punches.some((p) => p.punchType === 'IN');
    const hasOut = punches.some((p) => p.punchType === 'OUT');
    if ((!hasIn || !hasOut) && this.prisma.attendance?.findFirst) {
      const att = await this.prisma.attendance.findFirst({
        where: { employeeId: assignment.employeeId, date: req.otDate },
        select: { checkIn: true, checkOut: true },
      });
      if (att) {
        if (!hasIn && att.checkIn && !Number.isNaN(att.checkIn.getTime())) {
          punches.push({ punchTime: att.checkIn, punchType: 'IN' });
        }
        if (!hasOut && att.checkOut && !Number.isNaN(att.checkOut.getTime())) {
          punches.push({ punchTime: att.checkOut, punchType: 'OUT' });
        }
      }
    }

    const evalRes = evaluateOtAttendance({
      otStart,
      otEnd,
      punches: punches.map((p) => ({
        punchTime: p.punchTime,
        punchType: p.punchType as 'IN' | 'OUT',
      })),
      graceMinutes,
    });

    const isMissingPunch =
      evalRes.outcome === 'MISSING_IN' || evalRes.outcome === 'MISSING_OUT';

    return this.prisma.$transaction(async (tx) => {
      if (tx.overtimeVerificationHistory?.create) {
        await tx.overtimeVerificationHistory.create({
          data: {
            overtimeAssignmentId: assignment.id,
            eventType,
            outcome: evalRes.outcome,
            scheduledMinutes: evalRes.scheduledMinutes,
            netEligibleMinutes: evalRes.netEligibleMinutes,
            payableMinutes: evalRes.payableMinutes,
            actorUserId,
            reason: evalRes.reason,
          },
        });
      }

      const updated = await tx.overtimeAssignment.update({
        where: { id: assignment.id },
        data: {
          outcome: evalRes.outcome,
          scheduledMinutes: evalRes.scheduledMinutes,
          netEligibleMinutes: evalRes.netEligibleMinutes,
          payableMinutes: evalRes.payableMinutes,
          graceMinutesSnap: evalRes.graceMinutesApplied,
          verifiedAt: new Date(),
          verifiedById: actorUserId,
          attendanceStatus: evalRes.outcome === 'VERIFIED' ? 'VERIFIED' : 'MISMATCH',
          attendanceNotes: evalRes.reason,
          finalApprovalStatus: isMissingPunch ? 'NOT_REQUIRED' : 'PENDING_SUPERVISOR',
        },
      });
      if (
        !isMissingPunch &&
        eventType === 'REVERIFICATION' &&
        req.status === 'ATTENDANCE_MISMATCH' &&
        tx.overtimeRequest?.update
      ) {
        await tx.overtimeRequest.update({
          where: { id: assignment.overtimeRequestId },
          data: { status: 'PENDING_APPROVAL' },
        });
      }
      return updated;
    });
  }

  async investigateAssignment(
    user: AuthenticatedUser,
    assignmentId: string,
    dto: { decision: 'NET_HOURS' | 'FULL_SCHEDULED' | 'REJECTED'; reason?: string },
  ) {
    if (user.category !== 'SUPERVISOR') {
      throw new ForbiddenException('Only Supervisor can investigate OT mismatches');
    }
    const assignment = await this.prisma.overtimeAssignment.findUnique({
      where: { id: assignmentId },
      include: { overtimeRequest: true },
    });
    if (!assignment) throw new NotFoundException('OT assignment not found');
    if (
      assignment.overtimeRequest?.supervisorUserId &&
      assignment.overtimeRequest.supervisorUserId !== user.id
    ) {
      throw new ForbiddenException('You can only investigate OT for your assigned requests');
    }
    if (
      assignment.finalApprovalStatus !== 'PENDING_SUPERVISOR' &&
      assignment.finalApprovalStatus !== 'NOT_REQUIRED'
    ) {
      throw new BadRequestException('Assignment is not pending Supervisor review');
    }
    if (dto.decision === 'REJECTED' && !dto.reason?.trim()) {
      throw new BadRequestException('Reason is required when rejecting OT');
    }
    if (dto.decision === 'FULL_SCHEDULED' && !dto.reason?.trim()) {
      throw new BadRequestException('Reason is required when selecting FULL_SCHEDULED');
    }
    const selectedPayableMinutes =
      dto.decision === 'REJECTED'
        ? 0
        : dto.decision === 'FULL_SCHEDULED'
          ? (assignment.scheduledMinutes ?? 0)
          : (assignment.netEligibleMinutes ?? 0);

    const nextStatus = dto.decision === 'REJECTED' ? 'REJECTED' : 'PENDING_PPC';

    return this.prisma.$transaction(async (tx) => {
      await tx.overtimeInvestigationHistory.create({
        data: {
          overtimeAssignmentId: assignment.id,
          eventType: dto.decision === 'REJECTED' ? 'REJECTION' : 'APPROVAL',
          decision: dto.decision === 'FULL_SCHEDULED' ? 'FULL_SCHEDULED' : 'NET_HOURS',
          previousDecision: assignment.finalApprovalStatus,
          selectedPayableMinutes,
          previousPayableMinutes: assignment.payableMinutes ?? 0,
          newPayableMinutes: selectedPayableMinutes,
          netEligibleMinutesSnap: assignment.netEligibleMinutes ?? 0,
          reason: dto.reason?.trim() || 'Net eligible hours selected',
          actorUserId: user.id,
          stage: 'SUPERVISOR',
          approvalStatus: dto.decision === 'REJECTED' ? 'REJECTED' : 'SUBMITTED',
          remarks: dto.reason?.trim() || null,
        },
      });
      return tx.overtimeAssignment.update({
        where: { id: assignment.id },
        data: {
          payableMinutes: selectedPayableMinutes,
          finalApprovalStatus: nextStatus,
        },
      });
    });
  }

  async reviewInvestigation(
    user: AuthenticatedUser,
    assignmentId: string,
    dto: { decision: 'APPROVED' | 'REJECTED' | 'FULL_OT' | 'WORKED_OT'; remarks?: string },
  ) {
    const assignment = await this.prisma.overtimeAssignment.findUnique({
      where: { id: assignmentId },
      include: { overtimeRequest: true },
    });
    if (!assignment) throw new NotFoundException('OT assignment not found');

    const stageMap: Record<
      string,
      { roles: string[]; next: 'PENDING_PPC' | 'PENDING_MANAGER' | 'PENDING_HR' | 'PENDING_CEO' | 'APPROVED' }
    > = {
      PENDING_SUPERVISOR: { roles: ['SUPERVISOR'], next: 'PENDING_PPC' },
      PENDING_PPC: { roles: ['PPC'], next: 'PENDING_MANAGER' },
      PENDING_MANAGER: { roles: ['MANAGER'], next: 'PENDING_HR' },
      PENDING_HR: { roles: ['HR'], next: 'PENDING_CEO' },
      PENDING_CEO: { roles: ['CEO', 'CIO'], next: 'APPROVED' },
    };
    const current = stageMap[assignment.finalApprovalStatus];
    if (!current || !current.roles.includes(user.category)) {
      throw new ForbiddenException('Not authorized for current investigation approval stage');
    }

    if (user.category === 'MANAGER' && assignment.overtimeRequest?.departmentId) {
      const scope = await this.prisma.userDepartmentScope?.findFirst?.({
        where: {
          userId: user.id,
          departmentId: assignment.overtimeRequest.departmentId,
        },
      });
      if (this.prisma.userDepartmentScope && !scope) {
        throw new ForbiddenException('Manager is not authorized for this department');
      }
    }

    if (dto.decision === 'REJECTED' && !dto.remarks?.trim()) {
      throw new BadRequestException('Reason is required when rejecting OT');
    }

    const prevPayable = assignment.payableMinutes ?? 0;
    const newPayable =
      dto.decision === 'REJECTED'
        ? 0
        : dto.decision === 'FULL_OT'
          ? (assignment.scheduledMinutes ?? prevPayable)
          : dto.decision === 'WORKED_OT'
            ? (assignment.netEligibleMinutes ?? prevPayable)
            : prevPayable;

    const nextStatus = dto.decision === 'REJECTED' ? 'REJECTED' : current.next;
    return this.prisma.$transaction(async (tx) => {
      await tx.overtimeInvestigationHistory.create({
        data: {
          overtimeAssignmentId: assignment.id,
          eventType:
            dto.decision === 'REJECTED'
              ? 'REJECTION'
              : newPayable !== prevPayable
                ? 'REVISION'
                : 'APPROVAL',
          decision: dto.decision === 'FULL_OT' ? 'FULL_SCHEDULED' : 'NET_HOURS',
          previousDecision: assignment.finalApprovalStatus,
          selectedPayableMinutes: newPayable,
          previousPayableMinutes: prevPayable,
          newPayableMinutes: newPayable,
          netEligibleMinutesSnap: assignment.netEligibleMinutes ?? 0,
          reason: dto.remarks?.trim() || dto.decision,
          actorUserId: user.id,
          stage: user.category,
          approvalStatus: dto.decision === 'REJECTED' ? 'REJECTED' : 'APPROVED',
          remarks: dto.remarks?.trim() || null,
        },
      });
      const updated = await tx.overtimeAssignment.update({
        where: { id: assignment.id },
        data: {
          payableMinutes: newPayable,
          finalApprovalStatus: nextStatus,
        },
      });
      if (nextStatus === 'APPROVED' && tx.overtimeAssignment?.findMany && tx.overtimeRequest?.update) {
        const siblings = await tx.overtimeAssignment.findMany({
          where: { overtimeRequestId: assignment.overtimeRequestId },
          select: { finalApprovalStatus: true },
        });
        const allApproved = siblings.every((s) => s.finalApprovalStatus === 'APPROVED');
        if (allApproved) {
          await tx.overtimeRequest.update({
            where: { id: assignment.overtimeRequestId },
            data: { status: 'PAYROLL_READY' },
          });
        }
      }
      return updated;
    });
  }

  async overrideRejection(
    user: AuthenticatedUser,
    assignmentId: string,
    dto: { decision: 'FULL_OT' | 'WORKED_OT' | 'REJECTED'; justification: string },
  ) {
    if (
      user.category !== 'MANAGER' &&
      user.category !== 'HR' &&
      user.category !== 'CEO' &&
      user.category !== 'CIO'
    ) {
      throw new ForbiddenException('Only MANAGER, HR, CEO, or CIO can override an OT rejection');
    }
    if (!dto.justification?.trim()) {
      throw new BadRequestException('Mandatory justification is required for override');
    }
    const assignment = await this.prisma.overtimeAssignment.findUnique({
      where: { id: assignmentId },
      include: { overtimeRequest: true },
    });
    if (!assignment) throw new NotFoundException('OT assignment not found');
    if (assignment.finalApprovalStatus !== 'REJECTED') {
      throw new BadRequestException('Only REJECTED OT assignments can be overridden');
    }

    const latestRejection = await this.prisma.overtimeInvestigationHistory.findFirst({
      where: { overtimeAssignmentId: assignment.id, approvalStatus: 'REJECTED' },
      orderBy: { createdAt: 'desc' },
    });
    const rejectedStage = latestRejection?.stage ?? 'SUPERVISOR';
    if (latestRejection?.actorUserId === user.id) {
      throw new ForbiddenException('Cannot override your own rejection');
    }

    const allowedOverrideStages: Record<string, string[]> = {
      MANAGER: ['SUPERVISOR', 'PPC'],
      HR: ['SUPERVISOR', 'PPC', 'MANAGER'],
      CEO: ['SUPERVISOR', 'PPC', 'MANAGER', 'HR'],
      CIO: ['SUPERVISOR', 'PPC', 'MANAGER', 'HR'],
    };
    if (!allowedOverrideStages[user.category]?.includes(rejectedStage)) {
      throw new ForbiddenException(
        `${user.category} cannot override a rejection from stage ${rejectedStage}`,
      );
    }

    if (user.category === 'MANAGER' && assignment.overtimeRequest?.departmentId) {
      const scope = await this.prisma.userDepartmentScope?.findFirst?.({
        where: {
          userId: user.id,
          departmentId: assignment.overtimeRequest.departmentId,
        },
      });
      if (this.prisma.userDepartmentScope && !scope) {
        throw new ForbiddenException('Manager is not authorized for this department');
      }
    }

    const resumeMap: Record<string, 'PENDING_HR' | 'PENDING_CEO' | 'APPROVED'> = {
      MANAGER: 'PENDING_HR',
      HR: 'PENDING_CEO',
      CEO: 'APPROVED',
      CIO: 'APPROVED',
    };
    if (dto.decision === 'REJECTED' && user.category !== 'CEO' && user.category !== 'CIO') {
      throw new BadRequestException('Only CEO or CIO can issue a final REJECT override');
    }
    const nextStatus: 'PENDING_HR' | 'PENDING_CEO' | 'APPROVED' | 'REJECTED' =
      dto.decision === 'REJECTED' ? 'REJECTED' : resumeMap[user.category];
    const prevPayable = assignment.payableMinutes ?? 0;
    const newPayable =
      dto.decision === 'REJECTED'
        ? 0
        : dto.decision === 'FULL_OT'
          ? (assignment.scheduledMinutes ?? 0)
          : (assignment.netEligibleMinutes ?? 0);

    return this.prisma.$transaction(async (tx) => {
      await tx.overtimeInvestigationHistory.create({
        data: {
          overtimeAssignmentId: assignment.id,
          eventType: 'OVERRIDE',
          decision: dto.decision === 'FULL_OT' ? 'FULL_SCHEDULED' : 'NET_HOURS',
          previousDecision: 'REJECTED',
          selectedPayableMinutes: newPayable,
          previousPayableMinutes: prevPayable,
          newPayableMinutes: newPayable,
          netEligibleMinutesSnap: assignment.netEligibleMinutes ?? 0,
          reason: dto.justification.trim(),
          actorUserId: user.id,
          stage: user.category,
          approvalStatus: dto.decision === 'REJECTED' ? 'REJECTED' : 'OVERRIDDEN',
          originalRejectionStage: rejectedStage,
          resumedStage: nextStatus,
          remarks: dto.justification.trim(),
        },
      });
      const updated = await tx.overtimeAssignment.update({
        where: { id: assignment.id },
        data: {
          payableMinutes: newPayable,
          finalApprovalStatus: nextStatus,
        },
      });
      if (nextStatus === 'APPROVED' && tx.overtimeAssignment?.findMany && tx.overtimeRequest?.update) {
        const siblings = await tx.overtimeAssignment.findMany({
          where: { overtimeRequestId: assignment.overtimeRequestId },
          select: { finalApprovalStatus: true },
        });
        const allApproved = siblings.every((s) => s.finalApprovalStatus === 'APPROVED');
        if (allApproved) {
          await tx.overtimeRequest.update({
            where: { id: assignment.overtimeRequestId },
            data: { status: 'PAYROLL_READY' },
          });
        }
      }
      return updated;
    });
  }

  async requestAmendmentOrCancellation(
    user: AuthenticatedUser,
    requestId: string,
    dto: {
      type: 'SCHEDULE_AMENDMENT' | 'CANCELLATION';
      proposedOtDate?: string;
      proposedStartTime?: string;
      proposedEndTime?: string;
      reason: string;
    },
  ) {
    if (user.category !== 'PPC') {
      throw new ForbiddenException('Only PPC can initiate Planned OT amendment or cancellation');
    }
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Reason is required');
    }
    const req = await this.prisma.overtimeRequest.findUnique({
      where: { id: requestId },
      include: { assignments: true },
    });
    if (!req) throw new NotFoundException('Overtime request not found');
    if (req.assignments.some((a) => a.payrollConsumedAt !== null)) {
      throw new BadRequestException('Cannot amend or cancel payroll-consumed OT');
    }
    return this.prisma.overtimeAmendmentRequest.create({
      data: {
        overtimeRequestId: req.id,
        type: dto.type,
        status: 'PENDING_MANAGER',
        originalSnapshot: {
          otDate: req.otDate,
          startTime: req.startTime,
          endTime: req.endTime,
          status: req.status,
        },
        proposedOtDate: dto.proposedOtDate
          ? new Date(`${dto.proposedOtDate}T00:00:00.000Z`)
          : null,
        proposedStartTime: dto.proposedStartTime ?? null,
        proposedEndTime: dto.proposedEndTime ?? null,
        reason: dto.reason.trim(),
        requestedById: user.id,
      },
    });
  }

  async reviewAmendment(
    user: AuthenticatedUser,
    amendmentId: string,
    dto: { decision: 'APPROVED' | 'REJECTED'; remarks?: string },
  ) {
    const amend = await this.prisma.overtimeAmendmentRequest.findUnique({
      where: { id: amendmentId },
    });
    if (!amend) throw new NotFoundException('Amendment request not found');

    if (amend.status === 'PENDING_MANAGER') {
      if (user.category !== 'MANAGER') {
        throw new ForbiddenException('Only Department Manager can review this stage');
      }
      return this.prisma.overtimeAmendmentRequest.update({
        where: { id: amend.id },
        data: {
          status: dto.decision === 'REJECTED' ? 'REJECTED' : 'PENDING_CEO',
          managerReviewedById: user.id,
          managerReviewedAt: new Date(),
          managerRemarks: dto.remarks?.trim() || null,
        },
      });
    }

    if (amend.status === 'PENDING_CEO') {
      if (user.category !== 'CEO') {
        throw new ForbiddenException('Only CEO can grant final amendment/cancellation approval');
      }
      return this.prisma.$transaction(async (tx) => {
        const updated = await tx.overtimeAmendmentRequest.update({
          where: { id: amend.id },
          data: {
            status: dto.decision === 'REJECTED' ? 'REJECTED' : 'APPROVED',
            ceoReviewedById: user.id,
            ceoReviewedAt: new Date(),
            ceoRemarks: dto.remarks?.trim() || null,
          },
        });
        if (dto.decision === 'APPROVED') {
          if (amend.type === 'CANCELLATION') {
            await tx.overtimeRequest.update({
              where: { id: amend.overtimeRequestId },
              data: {
                status: 'CANCELLED',
                cancellationReason: amend.reason,
                cancelledById: user.id,
                cancelledAt: new Date(),
              },
            });
          } else {
            await tx.overtimeRequest.update({
              where: { id: amend.overtimeRequestId },
              data: {
                ...(amend.proposedOtDate ? { otDate: amend.proposedOtDate } : {}),
                ...(amend.proposedStartTime ? { startTime: amend.proposedStartTime } : {}),
                ...(amend.proposedEndTime ? { endTime: amend.proposedEndTime } : {}),
              },
            });
          }
        }
        return updated;
      });
    }

    throw new BadRequestException('Amendment request is already finalized');
  }

  @Cron('55 23 * * *', { timeZone: 'Asia/Kolkata' })
  async runEodVerificationJob() {
    const today = new Date();
    const pending = await this.prisma.overtimeRequest.findMany({
      where: {
        status: 'APPROVED_AWAITING_ATTENDANCE',
        otDate: { lte: today },
      },
      select: { id: true },
    });
    for (const req of pending) {
      try {
        await this.runVerificationForRequest(req.id, 'SYSTEM_EOD');
      } catch (err) {
        this.logger.error(`EOD OT verification failed for ${req.id}`, err);
      }
    }
  }

  async getDashboardSummary(user: AuthenticatedUser) {
    if (user.category !== 'HR' && user.category !== 'CEO') {
      throw new ForbiddenException('Only HR and CEO can access the OT Dashboard & Exception Centre');
    }
    const [
      awaitingApproval,
      returnedToSupervisor,
      awaitingVerification,
      missingInOut,
      pendingInvestigationApproval,
      payrollReadyUnconsumed,
      pendingAmendments,
    ] = await Promise.all([
      this.prisma.overtimeRequest.count({ where: { status: 'PENDING_APPROVAL' } }),
      this.prisma.overtimeRequest.count({ where: { status: 'RETURNED_TO_SUPERVISOR' } }),
      this.prisma.overtimeRequest.count({ where: { status: 'APPROVED_AWAITING_ATTENDANCE' } }),
      this.prisma.overtimeAssignment.count({
        where: { outcome: { in: ['MISSING_IN', 'MISSING_OUT'] } },
      }),
      this.prisma.overtimeAssignment.count({
        where: { finalApprovalStatus: { in: ['PENDING_PPC', 'PENDING_MANAGER', 'PENDING_CEO'] } },
      }),
      this.prisma.overtimeAssignment.count({
        where: {
          payrollConsumedAt: null,
          OR: [{ outcome: 'VERIFIED' }, { finalApprovalStatus: 'APPROVED' }],
        },
      }),
      this.prisma.overtimeAmendmentRequest.count({
        where: { status: { in: ['PENDING_MANAGER', 'PENDING_CEO'] } },
      }),
    ]);

    return {
      awaitingApproval,
      returnedToSupervisor,
      awaitingVerification,
      missingInOut,
      pendingInvestigationApproval,
      payrollReadyUnconsumed,
      pendingAmendments,
    };
  }

  async getReconciliation(user: AuthenticatedUser, params: { from?: string; to?: string }) {
    if (user.category !== 'HR' && user.category !== 'CEO') {
      throw new ForbiddenException('Only HR and CEO can view OT payroll reconciliation');
    }
    const where: any = {
      OR: [{ outcome: 'VERIFIED' }, { finalApprovalStatus: 'APPROVED' }],
    };
    if (params.from || params.to) {
      where.overtimeRequest = { otDate: {} };
      if (params.from) where.overtimeRequest.otDate.gte = new Date(`${params.from}T00:00:00.000Z`);
      if (params.to) where.overtimeRequest.otDate.lte = new Date(`${params.to}T00:00:00.000Z`);
    }
    const assignments = await this.prisma.overtimeAssignment.findMany({
      where,
      include: { overtimeRequest: { select: { id: true, otDate: true, startTime: true, endTime: true, departmentId: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const consumed = assignments.filter((a) => a.payrollConsumedAt !== null);
    const unconsumed = assignments.filter((a) => a.payrollConsumedAt === null);
    return {
      totalPayrollReady: assignments.length,
      consumedCount: consumed.length,
      unconsumedCount: unconsumed.length,
      totalPayableMinutes: assignments.reduce((s, a) => s + (a.payableMinutes ?? 0), 0),
      consumedMinutes: consumed.reduce((s, a) => s + (a.payableMinutes ?? 0), 0),
      unconsumedMinutes: unconsumed.reduce((s, a) => s + (a.payableMinutes ?? 0), 0),
      records: assignments,
    };
  }

  async bulkReviewInvestigations(
    user: AuthenticatedUser,
    items: Array<{ assignmentId: string; decision: 'APPROVED' | 'REJECTED'; remarks?: string }>,
  ) {
    const results: Array<{ assignmentId: string; ok: boolean; error?: string }> = [];
    for (const item of items) {
      try {
        await this.reviewInvestigation(user, item.assignmentId, {
          decision: item.decision,
          remarks: item.remarks,
        });
        results.push({ assignmentId: item.assignmentId, ok: true });
      } catch (err: any) {
        results.push({
          assignmentId: item.assignmentId,
          ok: false,
          error: err?.message ?? 'Review failed',
        });
      }
    }
    return results;
  }

  async getReports(
    user: AuthenticatedUser,
    params: { from?: string; to?: string; departmentId?: string; employeeId?: string },
  ) {
    if (
      user.category !== 'HR' &&
      user.category !== 'CEO' &&
      user.category !== 'CIO' &&
      user.category !== 'MANAGER'
    ) {
      throw new ForbiddenException('Not authorized to view OT reports');
    }
    const where: any = {};
    if (params.employeeId) where.employeeId = params.employeeId;
    if (params.from || params.to || params.departmentId) {
      where.overtimeRequest = {};
      if (params.departmentId) where.overtimeRequest.departmentId = params.departmentId;
      if (params.from || params.to) {
        where.overtimeRequest.otDate = {};
        if (params.from) where.overtimeRequest.otDate.gte = new Date(`${params.from}T00:00:00.000Z`);
        if (params.to) where.overtimeRequest.otDate.lte = new Date(`${params.to}T00:00:00.000Z`);
      }
    }
    const records = await this.prisma.overtimeAssignment.findMany({
      where,
      include: {
        overtimeRequest: {
          select: { id: true, otDate: true, startTime: true, endTime: true, departmentId: true, type: true, status: true },
        },
        investigations: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return {
      totalRecords: records.length,
      totalScheduledMinutes: records.reduce((s, r) => s + (r.scheduledMinutes ?? 0), 0),
      totalPayableMinutes: records.reduce((s, r) => s + (r.payableMinutes ?? 0), 0),
      records,
    };
  }

  @Cron('0 * * * *')
  async runPendingReminderAndEscalationJob() {
    const now = Date.now();
    const cutoff24h = new Date(now - 24 * 60 * 60 * 1000);
    const pendingReqs = await this.prisma.overtimeRequest.findMany({
      where: {
        status: { in: ['PENDING_APPROVAL', 'RETURNED_TO_SUPERVISOR'] },
        updatedAt: { lte: cutoff24h },
      },
      select: { id: true, status: true, updatedAt: true, requesterUserId: true, supervisorUserId: true },
      take: 100,
    });
    for (const req of pendingReqs) {
      const hoursPending = (now - req.updatedAt.getTime()) / (60 * 60 * 1000);
      const bucket24h = Math.floor(hoursPending / 24);
      const isEscalation = hoursPending >= 48;
      const eventType = isEscalation ? 'OT_ESCALATION_48H' : 'OT_REMINDER_24H';
      const recipientId = req.supervisorUserId ?? req.requesterUserId;
      const idempotencyKey = `ot:${req.id}:${eventType}:b${bucket24h}`;
      try {
        await this.prisma.notificationOutbox?.upsert?.({
          where: { idempotencyKey },
          create: {
            recipientUserId: recipientId,
            eventType,
            payload: {
              title: isEscalation ? 'Overtime Action Escalated (48h+)' : 'Overtime Action Reminder (24h+)',
              body: `Overtime request ${req.id} has been pending (${req.status}) for ${Math.floor(hoursPending)}h.`,
            },
            idempotencyKey,
            status: 'PENDING',
          },
          update: {},
        });
      } catch (err) {
        this.logger.error(`Failed to enqueue ${eventType} for ${req.id}`, err);
      }
    }
  }
}
