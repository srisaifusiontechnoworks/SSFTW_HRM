import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AuthenticatedUser,
  isManager,
  isManagerCategory,
  isTopExecutive,
  TOP_EXECUTIVE_CATEGORIES,
} from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { WorkflowService } from '../workflow/workflow.service.js';
import type { AdjustLeaveBalanceDto } from './dto/adjust-leave-balance.dto.js';
import type { ApplyLeaveDto } from './dto/apply-leave.dto.js';
import type { LeaveQueryDto } from './dto/leave-query.dto.js';
import type { OverrideSupervisorDto } from './dto/override-supervisor.dto.js';
import type { ProbationEligibilityDto } from './dto/probation-eligibility.dto.js';
import type { RequestLeaveCancellationDto } from './dto/request-leave-cancellation.dto.js';
import type { ReviewLeaveCancellationDto } from './dto/review-leave-cancellation.dto.js';
import type { ReviewLeaveDto } from './dto/review-leave.dto.js';
import { LeaveBalanceService } from './leave-balance.service.js';
import { LeaveCalculationService } from './leave-calculation.service.js';

@Injectable()
export class LeavesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balanceService: LeaveBalanceService,
    private readonly calculationService: LeaveCalculationService,
    private readonly workflowService: WorkflowService,
  ) {}

  private async startLeaveWorkflowIfAvailable(
    tx: Prisma.TransactionClient,
    leaveRequestId: string,
    requester: AuthenticatedUser,
  ): Promise<void> {
    await this.workflowService.startWorkflow(
      {
        moduleType: 'LEAVE',
        entityId: leaveRequestId,
        requester,
        idempotencyKey: `leave-wf:${leaveRequestId}`,
      },
      tx,
    );
  }

  private async advanceLeaveWorkflowIfAvailable(
    tx: Prisma.TransactionClient,
    leaveRequestId: string,
    actor: AuthenticatedUser,
    decision: 'APPROVED' | 'REJECTED',
    comments?: string,
  ): Promise<void> {
    const wf = await tx.workflowInstance?.findFirst?.({
      where: { moduleType: 'LEAVE', entityId: leaveRequestId, status: 'PENDING' },
      select: { id: true },
    });
    if (!wf) return;
    await this.workflowService.actOnCurrentStep(
      {
        workflowInstanceId: wf.id,
        actor,
        decision,
        comments,
      },
      tx,
    );
  }

  private async reassignBridgedHolidaysIfNeeded(
    tx: any,
    fromRequestId: string,
    employeeId: string,
    actorUserId: string,
  ) {
    const bridgedDays = await tx.leaveRequestDay?.findMany?.({
      where: {
        leaveRequestId: fromRequestId,
        deductionType: 'BRIDGED_LOP',
      },
    });
    if (!bridgedDays || bridgedDays.length === 0) return;

    for (const bd of bridgedDays) {
      const prevDay = new Date(bd.date);
      prevDay.setUTCDate(prevDay.getUTCDate() - 1);
      const nextDay = new Date(bd.date);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);

      const candidate = await tx.leaveRequest?.findFirst?.({
        where: {
          employeeId,
          id: { not: fromRequestId },
          status: { in: ['PENDING', 'APPROVED'] },
          OR: [
            { endDate: prevDay, OR: [{ isHalfDay: false }, { halfDaySession: 'SECOND_HALF' }] },
            { startDate: nextDay, OR: [{ isHalfDay: false }, { halfDaySession: 'FIRST_HALF' }] },
          ],
          days: {
            none: {
              date: bd.date,
              deductionType: 'BRIDGED_LOP',
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      });

      if (!candidate) continue;

      await tx.leaveRequestDay.create({
        data: {
          leaveRequestId: candidate.id,
          date: bd.date,
          year: bd.year,
          month: bd.month,
          calendarType: bd.calendarType,
          deductionType: 'BRIDGED_LOP',
          quantity: 1,
          isBridged: true,
        },
      });

      await tx.leaveRequest.update({
        where: { id: candidate.id },
        data: {
          lopDays: { increment: 1 },
          bridgedDays: { increment: 1 },
        },
      });

      await tx.leaveRequestAllocation.upsert({
        where: {
          leaveRequestId_year_month: {
            leaveRequestId: candidate.id,
            year: bd.year,
            month: bd.month,
          },
        },
        update: {
          lopDays: { increment: 1 },
          bridgedDays: { increment: 1 },
        },
        create: {
          leaveRequestId: candidate.id,
          year: bd.year,
          month: bd.month,
          clDays: 0,
          lopDays: 1,
          bridgedDays: 1,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: actorUserId,
          action: 'LEAVE_BRIDGED_HOLIDAY_REASSIGNED',
          resource: 'LeaveRequest',
          targetId: candidate.id,
          metadata: {
            fromRequestId,
            holidayDate: bd.date.toISOString().slice(0, 10),
          },
        },
      });
    }
  }

  /**
   * Idempotently recalculates half-day leave requests on `date` when attendance
   * is finalized or regularized, preserving approval status and audit history.
   */
  async recalculateForAttendanceDate(
    employeeId: string,
    date: Date,
    actorUserId: string | null,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM "Employee" WHERE "id" = ${employeeId} FOR UPDATE`;

      const employee = await tx.employee.findUnique({
        where: { id: employeeId },
        select: { id: true, departmentId: true },
      });
      if (!employee) return [];

      const requests = await tx.leaveRequest.findMany({
        where: {
          employeeId,
          isHalfDay: true,
          startDate: date,
          status: { in: ['PENDING', 'APPROVED'] },
        },
      });

      const updatedIds: string[] = [];
      for (const req of requests) {
        const y = req.startDate.getUTCFullYear();
        const m = req.startDate.getUTCMonth() + 1;
        const avail = await this.balanceService.getAvailableCl(
          tx,
          employeeId,
          y,
          m,
        );
        const availMap = new Map<string, number>([
          [`${y}-${m}`, Math.max(0, avail + Number(req.clDays))],
        ]);

        const calc = await this.calculationService.calculateLeave(
          employeeId,
          employee.departmentId,
          req.startDate,
          req.endDate,
          true,
          availMap,
          req.halfDaySession,
          tx,
          req.id,
        );

        const changed =
          Number(req.clDays) !== calc.clDays ||
          Number(req.lopDays) !== calc.lopDays ||
          Number(req.bridgedDays) !== calc.bridgedDays;
        if (!changed) continue;

        await tx.leaveRequestDay.deleteMany({
          where: { leaveRequestId: req.id },
        });
        await tx.leaveRequestDay.createMany({
          data: calc.days.map((d) => ({
            leaveRequestId: req.id,
            date: d.date,
            year: d.year,
            month: d.month,
            calendarType: d.calendarType,
            deductionType: d.deductionType,
            quantity: d.quantity,
            isBridged: d.isBridged,
          })),
        });

        await tx.leaveRequestAllocation.deleteMany({
          where: { leaveRequestId: req.id },
        });
        await tx.leaveRequestAllocation.createMany({
          data: calc.allocations.map((a) => ({
            leaveRequestId: req.id,
            year: a.year,
            month: a.month,
            clDays: a.clDays,
            lopDays: a.lopDays,
            bridgedDays: a.bridgedDays,
          })),
        });

        await tx.leaveRequest.update({
          where: { id: req.id },
          data: {
            clDays: calc.clDays,
            lopDays: calc.lopDays,
            bridgedDays: calc.bridgedDays,
            calculationSnapshot: calc as any,
          },
        });

        const clDelta = calc.clDays - Number(req.clDays);
        if (req.status === 'APPROVED' && clDelta !== 0) {
          const existingRecalcCount = await tx.leaveLedger.count({
            where: {
              referenceType: 'LEAVE_REQUEST',
              referenceId: req.id,
              idempotencyKey: { startsWith: `ATT_RECALC:${req.id}:` },
            },
          });
          const seq = existingRecalcCount + 1;
          await tx.leaveLedger.create({
            data: {
              employeeId,
              year: y,
              month: m,
              transactionType: 'HR_ADJUSTMENT',
              quantity: -clDelta,
              effectiveDate: date,
              referenceType: 'LEAVE_REQUEST',
              referenceId: req.id,
              idempotencyKey: `ATT_RECALC:${req.id}:${date.toISOString().slice(0, 10)}:${Number(req.clDays)}->${calc.clDays}:${seq}`,
              createdById: actorUserId,
              remarks: 'Automatic attendance recalculation CL adjustment',
            },
          });
          await this.balanceService.reconcileBalance(tx, employeeId, y, m);
        }

        await tx.auditLog.create({
          data: {
            userId: actorUserId,
            action: 'LEAVE_ATTENDANCE_RECALCULATED',
            resource: 'LeaveRequest',
            targetId: req.id,
            metadata: {
              date: date.toISOString().slice(0, 10),
              previousClDays: Number(req.clDays),
              newClDays: calc.clDays,
              previousLopDays: Number(req.lopDays),
              newLopDays: calc.lopDays,
              previousBridgedDays: Number(req.bridgedDays),
              newBridgedDays: calc.bridgedDays,
            },
          },
        });
        updatedIds.push(req.id);
      }

      return updatedIds;
    });
  }

  private async resolveEmployeeForUser(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: {
        id: true,
        departmentId: true,
      },
    });
    if (!employee) {
      throw new NotFoundException('Employee record not found for current user');
    }
    return employee;
  }

  private assertHrOrCeo(user: AuthenticatedUser) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR or CEO can perform this action');
    }
  }

  async assertCanAccessEmployeeScope(
    user: AuthenticatedUser,
    employeeId: string,
  ) {
    if (user.category === 'HR' || isTopExecutive(user)) {
      return;
    }
    if (isManager(user)) {
      const assigned =
        await this.prisma.employeeSupervisorAssignment.findFirst({
          where: {
            employeeId,
            supervisorUserId: user.id,
            isActive: true,
          },
        });
      if (assigned) return;

      const emp = await this.prisma.employee.findUnique({
        where: { id: employeeId },
        select: { departmentId: true },
      });
      if (emp?.departmentId) {
        const deptScope = await this.prisma.userDepartmentScope.findFirst({
          where: { userId: user.id, departmentId: emp.departmentId },
        });
        if (deptScope) return;
      }
    }
    throw new ForbiddenException(
      'You do not have scope to access this employee record',
    );
  }

  async applyLeave(user: AuthenticatedUser, dto: ApplyLeaveDto) {
    if (isTopExecutive(user)) {
      throw new ForbiddenException(
        'CEO does not use self-service leave application',
      );
    }
    const employee = await this.resolveEmployeeForUser(user.id);
    const startDate = new Date(`${dto.startDate}T00:00:00.000Z`);
    const endDate = new Date(`${dto.endDate}T00:00:00.000Z`);

    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      startDate > endDate
    ) {
      throw new BadRequestException('Invalid leave date range');
    }

    const todayIst = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());
    if (dto.startDate <= todayIst) {
      throw new BadRequestException(
        'Leave applications must be for future dates only',
      );
    }

    const isHalfDay = Boolean(dto.isHalfDay);
    if (isHalfDay) {
      if (startDate.getTime() !== endDate.getTime()) {
        throw new BadRequestException(
          'Half-day leave must be a single-day request',
        );
      }
      if (!dto.halfDaySession) {
        throw new BadRequestException(
          'halfDaySession is required for half-day leave',
        );
      }
    }

    const activeSupervisor =
      await this.prisma.employeeSupervisorAssignment.findFirst({
        where: { employeeId: employee.id, isActive: true },
      });

    const requiresHrException = !activeSupervisor;

    const ceos = await this.prisma.user.findMany({
      where: { category: { in: [...TOP_EXECUTIVE_CATEGORIES] }, status: 'ACTIVE' },
      select: { id: true },
    });

    return this.prisma.$transaction(async (tx) => {
      const overlapping = await tx.leaveRequest.findFirst({
        where: {
          employeeId: employee.id,
          status: { in: ['PENDING', 'APPROVED'] },
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
      });
      if (overlapping) {
        throw new ConflictException(
          'Overlapping leave request already exists for this date range',
        );
      }

      const overlappingAbsence = await tx.uninformedAbsence.findFirst({
        where: {
          employeeId: employee.id,
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
        select: { id: true },
      });
      if (overlappingAbsence) {
        throw new ConflictException(
          'Date range overlaps an already regularized absence',
        );
      }

      // Lock LeaveBalance rows in chronological order and subtract PENDING reservations
      const availableByMonth = new Map<string, number>();
      const cursor = new Date(
        Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), 1),
      );
      const endMonth = new Date(
        Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), 1),
      );

      const pendingAllocs = await tx.leaveRequestAllocation.groupBy({
        by: ['year', 'month'],
        where: { leaveRequest: { employeeId: employee.id, status: 'PENDING' } },
        _sum: { clDays: true },
      });
      const reservedMap = new Map<string, number>(
        pendingAllocs.map((p) => [
          `${p.year}-${p.month}`,
          Number(p._sum.clDays ?? 0),
        ]),
      );

      while (cursor <= endMonth) {
        const y = cursor.getUTCFullYear();
        const m = cursor.getUTCMonth() + 1;
        const avail = await this.balanceService.getAvailableCl(
          tx,
          employee.id,
          y,
          m,
        );
        const reserved = reservedMap.get(`${y}-${m}`) ?? 0;
        availableByMonth.set(`${y}-${m}`, Math.max(0, avail - reserved));
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      }

      await tx.$executeRaw`SELECT 1 FROM "Employee" WHERE "id" = ${employee.id} FOR UPDATE`;

      const calc = await this.calculationService.calculateLeave(
        employee.id,
        employee.departmentId,
        startDate,
        endDate,
        isHalfDay,
        availableByMonth,
        dto.halfDaySession,
        tx,
      );
      if (calc.durationDays <= 0) {
        throw new BadRequestException(
          'Leave request must include at least one working-session absence day',
        );
      }
      const trimmedReason = dto.reason?.trim();
      if (!trimmedReason) {
        throw new BadRequestException('Remarks / reason is required');
      }
      const leaveRequest = await tx.leaveRequest.create({
        data: {
          employeeId: employee.id,
          leaveType: 'CASUAL',
          startDate,
          endDate,
          workflowVersion: 2,
          durationDays: calc.durationDays,
          isHalfDay,
          halfDaySession: isHalfDay ? dto.halfDaySession : null,
          clDays: calc.clDays,
          lopDays: calc.lopDays,
          bridgedDays: calc.bridgedDays,
          reason: trimmedReason,
          status: 'PENDING',
          supervisorId: activeSupervisor?.supervisorUserId ?? null,
          supervisorStatus: requiresHrException
            ? 'EXCEPTION_REQUIRED'
            : 'PENDING',
          requiresHrException,
          exceptionStatus: requiresHrException ? 'PENDING' : 'NONE',
          exceptionReason: requiresHrException
            ? 'No active supervisor assigned'
            : null,
          finalStatus: 'PENDING',
          calculationSnapshot: calc as unknown as object,
        },
      });

      if (calc.allocations.length > 0) {
        await tx.leaveRequestAllocation.createMany({
          data: calc.allocations.map((a) => ({
            leaveRequestId: leaveRequest.id,
            year: a.year,
            month: a.month,
            clDays: a.clDays,
            lopDays: a.lopDays,
            bridgedDays: a.bridgedDays,
          })),
        });
      }

      if (calc.days.length > 0) {
        await tx.leaveRequestDay.createMany({
          data: calc.days.map((d) => ({
            leaveRequestId: leaveRequest.id,
            date: d.date,
            year: d.year,
            month: d.month,
            calendarType: d.calendarType,
            deductionType: d.deductionType,
            quantity: d.quantity,
            isBridged: d.isBridged,
          })),
        });
      }

      await this.startLeaveWorkflowIfAvailable(tx, leaveRequest.id, user);

      if (ceos.length > 0) {
        await tx.notificationOutbox.createMany({
          data: ceos.map((ceo) => ({
            eventType: requiresHrException
              ? 'LEAVE_REQUEST_EXCEPTION_REQUIRED'
              : 'LEAVE_REQUEST_SUBMITTED',
            recipientUserId: ceo.id,
            payload: {
              leaveRequestId: leaveRequest.id,
              employeeId: employee.id,
              startDate: dto.startDate,
              endDate: dto.endDate,
              clDays: calc.clDays,
              lopDays: calc.lopDays,
              bridgedDays: calc.bridgedDays,
            },
            idempotencyKey: `LEAVE_SUBMIT:${leaveRequest.id}:CEO:${ceo.id}`,
          })),
        });
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'LEAVE_APPLIED',
          resource: 'LeaveRequest',
          targetId: leaveRequest.id,
          metadata: {
            clDays: calc.clDays,
            lopDays: calc.lopDays,
            bridgedDays: calc.bridgedDays,
            requiresHrException,
          },
        },
      });

      return leaveRequest;
    });
  }

  async getMyRequests(user: AuthenticatedUser) {
    const employee = await this.resolveEmployeeForUser(user.id);
    return this.prisma.leaveRequest.findMany({
      where: { employeeId: employee.id },
      include: { allocations: true, days: true, cancellations: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getMyRequestById(user: AuthenticatedUser, id: string) {
    const employee = await this.resolveEmployeeForUser(user.id);
    const req = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: { allocations: true, days: true, cancellations: true },
    });
    if (!req || req.employeeId !== employee.id) {
      throw new NotFoundException('Leave request not found');
    }
    return req;
  }

  async getMyBalance(user: AuthenticatedUser, year: number, month: number) {
    const employee = await this.resolveEmployeeForUser(user.id);
    const [bal, summary] = await Promise.all([
      this.balanceService.getEmployeeBalance(employee.id, year, month),
      this.balanceService.getMonthlyLeaveSummary(employee.id, year, month),
    ]);
    return {
      ...bal,
      normalLeaveLop: summary.normalLeaveLop,
      bridgedLop: summary.bridgedLop,
      regularizedLop: summary.regularizedLop,
      overallLop: summary.overallNetLop,
    };
  }

  async getEmployeeMonthlySummary(
    user: AuthenticatedUser,
    employeeId: string,
    year: number,
    month: number,
  ) {
    await this.assertCanAccessEmployeeScope(user, employeeId);
    return this.balanceService.getMonthlyLeaveSummary(employeeId, year, month);
  }

  async getMyHistory(user: AuthenticatedUser) {
    const employee = await this.resolveEmployeeForUser(user.id);
    const [ledgerRows, lopAbsences] = await Promise.all([
      this.prisma.leaveLedger.findMany({
        where: { employeeId: employee.id },
        orderBy: [{ year: 'desc' }, { month: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.uninformedAbsence.findMany({
        where: { employeeId: employee.id, decision: 'MARK_LOP' },
        include: { decidedBy: { select: { username: true } } },
        orderBy: { decidedAt: 'desc' },
      }),
    ]);

    const lopHistoryItems = lopAbsences.map((a) => ({
      id: `absence-${a.id}`,
      year: a.startDate.getUTCFullYear(),
      month: a.startDate.getUTCMonth() + 1,
      transactionType: 'REGULARIZATION_LOP',
      quantity: a.lopDays,
      remarks: `${a.startDate.toISOString().slice(0, 10)} → ${a.endDate.toISOString().slice(0, 10)}: ${a.investigationReason}${a.decidedBy ? ` (by ${a.decidedBy.username})` : ''}`,
      createdAt: a.decidedAt,
    }));

    return [...ledgerRows, ...lopHistoryItems].sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year;
      if (b.month !== a.month) return b.month - a.month;
      return new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime();
    });
  }

  async listRequests(user: AuthenticatedUser, query: LeaveQueryDto) {
    let managerDepartmentFilter: { departmentId: { in: string[] } } | undefined;
    if (isManager(user)) {
      const scopes = await this.prisma.userDepartmentScope.findMany({
        where: { userId: user.id },
        select: { departmentId: true },
      });
      const scopedDeptIds = scopes.map((s) => s.departmentId);
      if (scopedDeptIds.length === 0) {
        return [];
      }
      managerDepartmentFilter = { departmentId: { in: scopedDeptIds } };
    }

    const rows = await this.prisma.leaveRequest.findMany({
      where: {
        status: query.status,
        employeeId: query.employeeId,
        employee: {
          userId: { not: user.id },
          ...(managerDepartmentFilter ?? {}),
        },
      },
      include: {
        allocations: true,
        cancellations: true,
        employee: {
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
            user: { select: { category: true } },
          },
        },
        supervisor: { select: { id: true, username: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((row) => ({
      ...row,
      employee: row.employee
        ? {
            id: row.employee.id,
            employeeCode: row.employee.employeeCode,
            firstName: row.employee.firstName,
            lastName: row.employee.lastName,
            category: row.employee.user?.category ?? null,
          }
        : null,
    }));
  }

  async getRequestById(user: AuthenticatedUser, id: string) {
    const req = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: { allocations: true, days: true, cancellations: true },
    });
    if (!req) {
      throw new NotFoundException('Leave request not found');
    }
    await this.assertCanAccessEmployeeScope(user, req.employeeId);
    return req;
  }

  async getEmployeeTransactions(
    user: AuthenticatedUser,
    employeeId: string,
    page = 1,
    limit = 20,
  ) {
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new BadRequestException('Invalid pagination parameters');
    }
    await this.assertCanAccessEmployeeScope(user, employeeId);
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.leaveLedger.findMany({
        where: { employeeId },
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.leaveLedger.count({ where: { employeeId } }),
    ]);
    return { items, total, page, limit };
  }

  async getRequestWorkflow(user: AuthenticatedUser, leaveRequestId: string) {
    const leaveReq = await this.prisma.leaveRequest.findUnique({
      where: { id: leaveRequestId },
      select: {
        id: true,
        employeeId: true,
        employee: { select: { userId: true, departmentId: true } },
      },
    });
    if (!leaveReq) {
      throw new NotFoundException('Leave request not found');
    }

    const wf = await this.prisma.workflowInstance?.findFirst({
      where: { moduleType: 'LEAVE', entityId: leaveRequestId },
      orderBy: { createdAt: 'desc' },
      include: {
        steps: { orderBy: { stepOrder: 'asc' } },
        history: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!wf) {
      throw new NotFoundException('Workflow instance not found');
    }

    const isOwner = leaveReq.employee.userId === user.id;
    const isAssignedApprover = wf.steps.some((s) => s.assignedUserId === user.id);

    if (user.category === 'HR' || isTopExecutive(user)) {
      // Authorized
    } else if (isManager(user)) {
      if (!isOwner && !isAssignedApprover) {
        const scopes = await this.prisma.userDepartmentScope.findMany({
          where: { userId: user.id },
          select: { departmentId: true },
        });
        const scopedDeptIds = scopes.map((s) => s.departmentId);
        if (
          !leaveReq.employee.departmentId ||
          !scopedDeptIds.includes(leaveReq.employee.departmentId)
        ) {
          throw new ForbiddenException(
            'Not authorized to view this leave workflow',
          );
        }
      }
    } else if (!isOwner && !isAssignedApprover) {
      throw new ForbiddenException(
        'Not authorized to view this leave workflow',
      );
    }

    return {
      id: wf.id,
      moduleType: wf.moduleType,
      entityId: wf.entityId,
      status: wf.status,
      currentStepOrder: wf.currentStepOrder,
      createdAt: wf.createdAt,
      completedAt: wf.completedAt,
      steps: wf.steps.map((s) => ({
        id: s.id,
        stepOrder: s.stepOrder,
        stageType: s.stageType,
        assignedUserId: s.assignedUserId,
        assignedRoleCategory: s.assignedRoleCategory,
        status: s.status,
        skipReason: s.skipReason,
        actedByUserId: s.actedByUserId,
        actedAt: s.actedAt,
        comments: s.comments,
      })),
      history: wf.history.map((h) => ({
        id: h.id,
        stepOrder: h.stepOrder,
        action: h.action,
        actorUserId: h.actorUserId,
        actorCategory: h.actorCategory,
        comments: h.comments,
        createdAt: h.createdAt,
      })),
    };
  }

  async getMyPendingApprovals(user: AuthenticatedUser) {
    if (user.category === 'EMPLOYEE') {
      throw new ForbiddenException(
        'Employees do not have a pending approval queue',
      );
    }

    const steps = await this.prisma.workflowStep.findMany({
      where: {
        status: 'PENDING',
        workflowInstance: {
          moduleType: 'LEAVE',
          status: 'PENDING',
          requesterUserId: { not: user.id },
        },
        ...(user.category === 'HR'
          ? {
              OR: [
                { assignedUserId: user.id },
                { assignedUserId: null, assignedRoleCategory: 'HR' },
              ],
            }
          : { assignedUserId: user.id }),
      },
      include: {
        workflowInstance: {
          select: {
            id: true,
            entityId: true,
            status: true,
            currentStepOrder: true,
          },
        },
      },
      orderBy: { stepOrder: 'asc' },
      take: 50,
    });

    const activeSteps = steps.filter(
      (s) => s.stepOrder === s.workflowInstance.currentStepOrder,
    );
    if (activeSteps.length === 0) return [];

    const entityIds = activeSteps.map((s) => s.workflowInstance.entityId);
    const leaveRequests = await this.prisma.leaveRequest.findMany({
      where: { id: { in: entityIds }, status: 'PENDING' },
      select: {
        id: true,
        startDate: true,
        endDate: true,
        durationDays: true,
        clDays: true,
        lopDays: true,
        reason: true,
        status: true,
        employee: {
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
            designation: true,
            department: { select: { id: true, name: true } },
          },
        },
      },
    });
    const lrMap = new Map(leaveRequests.map((lr) => [lr.id, lr]));

    return activeSteps
      .map((s) => {
        const lr = lrMap.get(s.workflowInstance.entityId);
        if (!lr) return null;
        return {
          workflowInstanceId: s.workflowInstance.id,
          stepId: s.id,
          stepOrder: s.stepOrder,
          stageType: s.stageType,
          leaveRequest: {
            ...lr,
            totalDays: Number(lr.durationDays ?? 0),
          },
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }

  async actOnAssignedWorkflowStep(
    user: AuthenticatedUser,
    leaveRequestId: string,
    dto: ReviewLeaveDto,
  ) {
    if (user.category === 'EMPLOYEE') {
      throw new ForbiddenException(
        'Employees cannot approve or reject leave requests',
      );
    }
    if (dto.decision === 'REJECTED' && !dto.remarks?.trim()) {
      throw new BadRequestException('Remarks are required when rejecting');
    }

    return this.prisma.$transaction(async (tx) => {
      const req = await tx.leaveRequest.findUnique({
        where: { id: leaveRequestId },
        include: { employee: { select: { userId: true } } },
      });
      if (!req) {
        throw new NotFoundException('Leave request not found');
      }
      if (req.status !== 'PENDING') {
        throw new BadRequestException('Leave request is no longer pending');
      }

      const wf = await tx.workflowInstance.findFirst({
        where: {
          moduleType: 'LEAVE',
          entityId: leaveRequestId,
          status: 'PENDING',
        },
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
      });
      if (!wf) {
        throw new NotFoundException('Active leave workflow not found');
      }

      const currentStep = wf.steps.find(
        (s) => s.stepOrder === wf.currentStepOrder,
      );
      if (!currentStep || currentStep.status !== 'PENDING') {
        throw new ConflictException('No pending workflow step available');
      }
      if (currentStep.assignedUserId !== user.id) {
        throw new ForbiddenException(
          'You are not the assigned approver for the current workflow stage',
        );
      }

      const validStageForCategory =
        (currentStep.stageType === 'SUPERVISOR' &&
          user.category === 'SUPERVISOR') ||
        (currentStep.stageType === 'PPC' && user.category === 'PPC') ||
        (currentStep.stageType === 'DEPARTMENT_MANAGER' && isManager(user));

      if (!validStageForCategory) {
        throw new ForbiddenException(
          'Your user category is not authorized for this workflow stage',
        );
      }

      await this.workflowService.actOnCurrentStep(
        {
          workflowInstanceId: wf.id,
          actor: user,
          decision: dto.decision,
          comments: dto.remarks,
        },
        tx,
      );

      const leaveUpdateData: Prisma.LeaveRequestUpdateInput = {
        ...(currentStep.stageType === 'SUPERVISOR'
          ? {
              supervisorStatus: dto.decision,
              supervisorReviewedById: user.id,
              supervisorReviewedAt: new Date(),
              supervisorRemarks: dto.remarks?.trim() ?? null,
            }
          : {}),
        ...(dto.decision === 'REJECTED' ? { status: 'REJECTED' } : {}),
      };

      const updated =
        Object.keys(leaveUpdateData).length > 0
          ? await tx.leaveRequest.update({
              where: { id: leaveRequestId },
              data: leaveUpdateData,
            })
          : req;

      if (dto.decision === 'REJECTED') {
        await this.reassignBridgedHolidaysIfNeeded(
          tx,
          updated.id,
          updated.employeeId,
          user.id,
        );
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: `LEAVE_WORKFLOW_${currentStep.stageType}_${dto.decision}`,
          resource: 'LeaveRequest',
          targetId: leaveRequestId,
        },
      });

      return updated;
    });
  }

  async supervisorReview(
    user: AuthenticatedUser,
    id: string,
    dto: ReviewLeaveDto,
  ) {
    const req = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: { employee: true },
    });
    if (!req) throw new NotFoundException('Leave request not found');
    if (req.employee.userId === user.id) {
      throw new ForbiddenException('Cannot approve or reject your own leave');
    }
    if (req.supervisorId !== user.id) {
      throw new ForbiddenException('You are not the assigned supervisor');
    }
    if (req.status !== 'PENDING' || req.supervisorStatus !== 'PENDING') {
      throw new BadRequestException('Leave request is not pending supervisor review');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.leaveRequest.update({
        where: { id },
        data: {
          supervisorStatus: dto.decision,
          supervisorReviewedById: user.id,
          supervisorReviewedAt: new Date(),
          supervisorRemarks: dto.remarks ?? null,
          ...(dto.decision === 'APPROVED' ? { hrStatus: 'PENDING' } : {}),
          ...(dto.decision === 'REJECTED' ? { status: 'REJECTED' } : {}),
        },
      });
      if (dto.decision === 'REJECTED') {
        await this.reassignBridgedHolidaysIfNeeded(
          tx,
          updated.id,
          updated.employeeId,
          user.id,
        );
      }
      await this.advanceLeaveWorkflowIfAvailable(
        tx,
        id,
        user,
        dto.decision,
        dto.remarks,
      );
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: `LEAVE_SUPERVISOR_${dto.decision}`,
          resource: 'LeaveRequest',
          targetId: id,
        },
      });
      return updated;
    });
  }

  async exceptionReview(
    user: AuthenticatedUser,
    id: string,
    dto: ReviewLeaveDto,
  ) {
    this.assertHrOrCeo(user);
    const req = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: { employee: true },
    });
    if (!req) throw new NotFoundException('Leave request not found');
    if (req.employee.userId === user.id) {
      throw new ForbiddenException('Cannot review your own leave exception');
    }
    if (!req.requiresHrException || req.exceptionStatus !== 'PENDING') {
      throw new BadRequestException('Leave request is not pending HR exception');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.leaveRequest.update({
        where: { id },
        data: {
          exceptionStatus: dto.decision,
          exceptionReviewedById: user.id,
          exceptionReviewedAt: new Date(),
          exceptionRemarks: dto.remarks ?? null,
          ...(dto.decision === 'REJECTED' ? { status: 'REJECTED' } : {}),
        },
      });
      if (dto.decision === 'REJECTED') {
        await this.reassignBridgedHolidaysIfNeeded(
          tx,
          updated.id,
          updated.employeeId,
          user.id,
        );
      }
      await this.advanceLeaveWorkflowIfAvailable(
        tx,
        id,
        user,
        dto.decision,
        dto.remarks,
      );
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: `LEAVE_EXCEPTION_${dto.decision}`,
          resource: 'LeaveRequest',
          targetId: id,
        },
      });
      return updated;
    });
  }

  async hrReview(
    user: AuthenticatedUser,
    id: string,
    dto: ReviewLeaveDto,
  ) {
    if (user.category !== 'HR') {
      throw new ForbiddenException('Only HR can perform HR review');
    }
    if (dto.decision === 'REJECTED' && !dto.remarks?.trim()) {
      throw new BadRequestException('Rejection remarks are required');
    }
    const req = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: { employee: true },
    });
    if (!req) throw new NotFoundException('Leave request not found');
    if (req.employee.userId === user.id) {
      throw new ForbiddenException('Cannot approve or reject your own leave');
    }
    if (req.status !== 'PENDING') {
      throw new BadRequestException('Leave request is not pending HR review');
    }
    const wf = await this.prisma.workflowInstance?.findFirst({
      where: { moduleType: 'LEAVE', entityId: id, status: 'PENDING' },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });
    const currentStep = wf?.steps.find(
      (s) => s.stepOrder === wf.currentStepOrder,
    );
    const isWorkflowAtHr =
      currentStep?.stageType === 'HR' && currentStep.status === 'PENDING';
    if (!isWorkflowAtHr && req.hrStatus !== 'PENDING') {
      throw new BadRequestException('Leave request is not pending HR review');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.leaveRequest.update({
        where: { id },
        data: {
          hrStatus: dto.decision,
          hrReviewedById: user.id,
          hrReviewedAt: new Date(),
          hrRemarks: dto.remarks?.trim() ?? null,
          ...(dto.decision === 'REJECTED' ? { status: 'REJECTED' } : {}),
        },
      });
      if (dto.decision === 'REJECTED') {
        await this.reassignBridgedHolidaysIfNeeded(
          tx,
          updated.id,
          updated.employeeId,
          user.id,
        );
      }
      await this.advanceLeaveWorkflowIfAvailable(
        tx,
        id,
        user,
        dto.decision,
        dto.remarks,
      );
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: `LEAVE_HR_${dto.decision}`,
          resource: 'LeaveRequest',
          targetId: id,
        },
      });
      return updated;
    });
  }

  async finalReview(
    user: AuthenticatedUser,
    id: string,
    dto: ReviewLeaveDto,
  ) {
    this.assertHrOrCeo(user);
    const req = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: {
        employee: { include: { user: { select: { category: true } } } },
        allocations: { orderBy: [{ year: 'asc' }, { month: 'asc' }] },
      },
    });
    if (!req) throw new NotFoundException('Leave request not found');
    if (req.employee.userId === user.id) {
      throw new ForbiddenException('Cannot approve or reject your own leave');
    }
    if (req.employee.user.category === 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only CEO can perform final review for HR leave requests',
      );
    }
    if (req.status !== 'PENDING' || req.finalStatus !== 'PENDING') {
      throw new BadRequestException('Leave request is not pending final review');
    }

    const supervisorOk =
      req.supervisorStatus === 'APPROVED' && req.hrStatus === 'APPROVED';
    const exceptionOk =
      req.requiresHrException && req.exceptionStatus === 'APPROVED';
    const ceoOverrideOk = req.ceoOverrideStatus === 'APPROVED';
    const hrDirectToCeo =
      req.employee.user.category === 'HR' && isTopExecutive(user);
    const wf = await this.prisma.workflowInstance?.findFirst({
      where: { moduleType: 'LEAVE', entityId: id, status: 'PENDING' },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });
    const currentStep = wf?.steps.find(
      (s) => s.stepOrder === wf.currentStepOrder,
    );
    const workflowAtExecutive =
      currentStep?.stageType === 'EXECUTIVE' &&
      currentStep.status === 'PENDING';

    if (wf && !workflowAtExecutive) {
      throw new BadRequestException(
        'Supervisor approval, HR exception approval, or CEO override approval is required before final review',
      );
    }

    if (
      !wf &&
      !supervisorOk &&
      !exceptionOk &&
      !ceoOverrideOk &&
      !hrDirectToCeo
    ) {
      throw new BadRequestException(
        'Supervisor approval, HR exception approval, or CEO override approval is required before final review',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.decision === 'APPROVED') {
        for (const alloc of req.allocations) {
          const clQty = Number(alloc.clDays);
          if (clQty > 0) {
            await this.balanceService.recordLedgerEntry(tx, {
              employeeId: req.employeeId,
              year: alloc.year,
              month: alloc.month,
              transactionType: 'CL_CONSUMPTION',
              quantity: -clQty,
              effectiveDate: req.startDate,
              referenceType: 'LEAVE_REQUEST',
              referenceId: req.id,
              idempotencyKey: `CL_CONSUME:${req.id}:${alloc.year}-${alloc.month}`,
              remarks: `Leave approved (${req.id})`,
              createdById: user.id,
            });
          }
        }
      }

      const updated = await tx.leaveRequest.update({
        where: { id },
        data: {
          finalApproverId: user.id,
          finalStatus: dto.decision,
          finalReviewedAt: new Date(),
          finalRemarks: dto.remarks ?? null,
          approverId: user.id,
          reviewedAt: new Date(),
          status: dto.decision === 'APPROVED' ? 'APPROVED' : 'REJECTED',
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: `LEAVE_FINAL_${dto.decision}`,
          resource: 'LeaveRequest',
          targetId: id,
        },
      });

      await this.advanceLeaveWorkflowIfAvailable(
        tx,
        id,
        user,
        dto.decision,
        dto.remarks,
      );

      return updated;
    });
  }

  async earlyDecision(
    user: AuthenticatedUser,
    id: string,
    dto: ReviewLeaveDto,
  ) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException('Only CEO can make an early decision');
    }
    if (dto.decision === 'REJECTED' && !dto.remarks?.trim()) {
      throw new BadRequestException('Rejection remarks are required');
    }
    const req = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: {
        employee: true,
        allocations: { orderBy: [{ year: 'asc' }, { month: 'asc' }] },
      },
    });
    if (!req) throw new NotFoundException('Leave request not found');
    if (req.employee.userId === user.id) {
      throw new ForbiddenException('Cannot approve or reject your own leave');
    }
    if (req.status !== 'PENDING' || req.finalStatus !== 'PENDING') {
      throw new BadRequestException('Leave request is not pending');
    }
    const wf = await this.prisma.workflowInstance?.findFirst({
      where: { moduleType: 'LEAVE', entityId: id, status: 'PENDING' },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });
    const currentStep = wf?.steps.find(
      (s) => s.stepOrder === wf.currentStepOrder,
    );
    const isWorkflowAtEarlierStage =
      currentStep?.status === 'PENDING' &&
      (currentStep.stageType === 'SUPERVISOR' ||
        currentStep.stageType === 'PPC' ||
        currentStep.stageType === 'DEPARTMENT_MANAGER' ||
        currentStep.stageType === 'HR');
    const hasPendingEarlierStage =
      isWorkflowAtEarlierStage ||
      (!wf &&
        ((!req.requiresHrException && req.hrStatus !== 'APPROVED') ||
          (req.requiresHrException && req.exceptionStatus === 'PENDING')));
    if (!hasPendingEarlierStage) {
      throw new BadRequestException(
        'Request is not awaiting an earlier review; use normal final review',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.decision === 'APPROVED') {
        for (const alloc of req.allocations) {
          const clQty = Number(alloc.clDays);
          if (clQty > 0) {
            await this.balanceService.recordLedgerEntry(tx, {
              employeeId: req.employeeId,
              year: alloc.year,
              month: alloc.month,
              transactionType: 'CL_CONSUMPTION',
              quantity: -clQty,
              effectiveDate: req.startDate,
              referenceType: 'LEAVE_REQUEST',
              referenceId: req.id,
              idempotencyKey: `CL_CONSUME:${req.id}:${alloc.year}-${alloc.month}`,
              remarks: `Early CEO leave approved (${req.id})`,
              createdById: user.id,
            });
          }
        }
      }

      const updated = await tx.leaveRequest.update({
        where: { id },
        data: {
          finalApproverId: user.id,
          finalStatus: dto.decision,
          finalReviewedAt: new Date(),
          finalRemarks: dto.remarks ?? null,
          approverId: user.id,
          reviewedAt: new Date(),
          status: dto.decision === 'APPROVED' ? 'APPROVED' : 'REJECTED',
        },
      });

      if (dto.decision === 'REJECTED') {
        await this.reassignBridgedHolidaysIfNeeded(
          tx,
          updated.id,
          updated.employeeId,
          user.id,
        );
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: `LEAVE_CEO_EARLY_${dto.decision}`,
          resource: 'LeaveRequest',
          targetId: id,
          metadata: {
            supervisorStatus: req.supervisorStatus,
            exceptionStatus: req.exceptionStatus,
          },
        },
      });

      await this.advanceLeaveWorkflowIfAvailable(
        tx,
        id,
        user,
        dto.decision,
        dto.remarks,
      );

      return updated;
    });
  }

  async ceoOverrideSupervisor(
    user: AuthenticatedUser,
    id: string,
    dto: OverrideSupervisorDto,
  ) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only CEO can override supervisor decisions',
      );
    }
    const trimmedReason = dto.reason?.trim();
    if (!trimmedReason) {
      throw new BadRequestException('Override reason is required');
    }
    const req = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: {
        employee: { include: { user: { select: { category: true } } } },
      },
    });
    if (!req) throw new NotFoundException('Leave request not found');
    if (req.employee.userId === user.id) {
      throw new ForbiddenException('Cannot override your own leave request');
    }
    if (req.ceoOverrideStatus !== null) {
      throw new BadRequestException(
        'CEO override has already been recorded for this request',
      );
    }
    const isCaseA =
      req.employee.user.category === 'EMPLOYEE' &&
      req.status === 'REJECTED' &&
      req.supervisorStatus === 'REJECTED' &&
      req.supervisorId !== null &&
      req.supervisorReviewedById !== null &&
      req.supervisorReviewedById === req.supervisorId &&
      req.supervisorReviewedAt !== null &&
      Boolean(req.supervisorRemarks?.trim()) &&
      req.finalStatus === 'PENDING';
    let isCaseB =
      isManagerCategory(req.employee.user.category) &&
      req.status === 'REJECTED' &&
      req.requiresHrException &&
      req.exceptionStatus === 'REJECTED' &&
      req.exceptionReviewedById !== null &&
      req.exceptionReviewedAt !== null &&
      Boolean(req.exceptionRemarks?.trim()) &&
      req.finalStatus === 'PENDING';
    if (isCaseB && req.exceptionReviewedById) {
      const reviewer = await this.prisma.user.findUnique({
        where: { id: req.exceptionReviewedById },
        select: { category: true },
      });
      isCaseB = reviewer?.category === 'HR';
    }
    if (!isCaseA && !isCaseB) {
      throw new BadRequestException(
        'CEO override is only permitted for employee requests rejected by their supervisor or supervisor requests rejected by HR',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.leaveRequest.update({
        where: { id },
        data: {
          ceoOverrideStatus: dto.decision,
          ceoOverrideById: user.id,
          ceoOverrideAt: new Date(),
          ceoOverrideReason: trimmedReason,
          ...(dto.decision === 'APPROVED' ? { status: 'PENDING' } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: `LEAVE_CEO_SUPERVISOR_OVERRIDE_${dto.decision}`,
          resource: 'LeaveRequest',
          targetId: id,
          metadata: {
            originalSupervisorStatus: req.supervisorStatus,
            overrideDecision: dto.decision,
            reason: dto.reason,
          },
        },
      });
      return updated;
    });
  }

  async requestCancellation(
    user: AuthenticatedUser,
    leaveRequestId: string,
    dto: RequestLeaveCancellationDto,
  ) {
    const employee = await this.resolveEmployeeForUser(user.id);
    const req = await this.prisma.leaveRequest.findUnique({
      where: { id: leaveRequestId },
      include: { allocations: true },
    });
    if (!req || req.employeeId !== employee.id) {
      throw new NotFoundException('Leave request not found');
    }
    if (req.status !== 'APPROVED') {
      throw new BadRequestException(
        'Only approved leave requests can be cancelled',
      );
    }

    const pending = await this.prisma.leaveCancellation.findFirst({
      where: { leaveRequestId, status: 'PENDING' },
    });
    if (pending) {
      throw new ConflictException(
        'A pending cancellation request already exists',
      );
    }

    const now = new Date();
    const curYear = now.getUTCFullYear();
    const curMonth = now.getUTCMonth() + 1;
    const isPostExpiry = req.allocations.some(
      (a) => a.year < curYear || (a.year === curYear && a.month < curMonth),
    );

    return this.prisma.$transaction(async (tx) => {
      const cancellation = await tx.leaveCancellation.create({
        data: {
          leaveRequestId,
          requestedByEmployeeId: employee.id,
          reason: dto.reason,
          status: 'PENDING',
          isPostExpiry,
        },
      });

      const ceos = await tx.user.findMany({
        where: { category: { in: [...TOP_EXECUTIVE_CATEGORIES] }, status: 'ACTIVE' },
        select: { id: true },
      });
      if (ceos.length > 0) {
        await tx.notificationOutbox.createMany({
          data: ceos.map((ceo) => ({
            eventType: 'LEAVE_CANCELLATION_REQUESTED',
            recipientUserId: ceo.id,
            payload: {
              cancellationId: cancellation.id,
              leaveRequestId,
              employeeId: employee.id,
              reason: dto.reason,
              isPostExpiry,
            },
            idempotencyKey: `LEAVE_CANCEL_REQ:${cancellation.id}:CEO:${ceo.id}`,
          })),
        });
      }

      return cancellation;
    });
  }

  async listCancellations(user: AuthenticatedUser, status?: 'PENDING' | 'APPROVED' | 'REJECTED') {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException('Only CEO can view pending cancellations');
    }
    return this.prisma.leaveCancellation.findMany({
      where: status ? { status } : undefined,
      include: {
        requestedByEmployee: {
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
          },
        },
        leaveRequest: {
          select: {
            id: true,
            leaveType: true,
            startDate: true,
            endDate: true,
            clDays: true,
            lopDays: true,
            status: true,
            supervisorStatus: true,
            finalStatus: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async reviewCancellation(
    user: AuthenticatedUser,
    cancellationId: string,
    dto: ReviewLeaveCancellationDto,
  ) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only CEO can approve or reject cancellations',
      );
    }
    const cancellation = await this.prisma.leaveCancellation.findUnique({
      where: { id: cancellationId },
      include: {
        leaveRequest: {
          include: {
            allocations: { orderBy: [{ year: 'asc' }, { month: 'asc' }] },
            employee: { select: { userId: true } },
          },
        },
      },
    });
    if (!cancellation) {
      throw new NotFoundException('Cancellation request not found');
    }
    if (cancellation.status !== 'PENDING') {
      throw new BadRequestException('Cancellation is not pending');
    }

    if (
      dto.decision === 'APPROVED' &&
      cancellation.isPostExpiry &&
      !dto.restorationDecision
    ) {
      throw new BadRequestException(
        'restorationDecision is required for post-expiry cancellation',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.decision === 'APPROVED') {
        const shouldRestore =
          !cancellation.isPostExpiry ||
          dto.restorationDecision === 'RESTORE_ORIGINAL_PERIOD';

        if (shouldRestore) {
          for (const alloc of cancellation.leaveRequest.allocations) {
            const clQty = Number(alloc.clDays);
            if (clQty > 0) {
              const origConsume = await tx.leaveLedger.findUnique({
                where: {
                  idempotencyKey: `CL_CONSUME:${cancellation.leaveRequestId}:${alloc.year}-${alloc.month}`,
                },
              });
              if (origConsume) {
                const txType = cancellation.isPostExpiry
                  ? 'CL_RESTORATION'
                  : 'CANCELLATION_REVERSAL';
                await this.balanceService.recordLedgerEntry(tx, {
                  employeeId: cancellation.leaveRequest.employeeId,
                  year: alloc.year,
                  month: alloc.month,
                  transactionType: txType,
                  quantity: clQty,
                  effectiveDate: cancellation.leaveRequest.startDate,
                  referenceType: 'LEAVE_CANCELLATION',
                  referenceId: cancellation.id,
                  reversedLedgerId: origConsume.id,
                  idempotencyKey: `${txType}:${cancellation.id}:${alloc.year}-${alloc.month}`,
                  remarks: `Cancellation approved (${cancellation.id})`,
                  createdById: user.id,
                });
              }
            }
          }
        }

        await tx.leaveRequest.update({
          where: { id: cancellation.leaveRequestId },
          data: { status: 'CANCELLED' },
        });
        await this.reassignBridgedHolidaysIfNeeded(
          tx,
          cancellation.leaveRequestId,
          cancellation.leaveRequest.employeeId,
          user.id,
        );
      }

      const updated = await tx.leaveCancellation.update({
        where: { id: cancellationId },
        data: {
          status: dto.decision,
          restorationDecision: dto.restorationDecision ?? null,
          reviewedById: user.id,
          reviewedAt: new Date(),
          remarks: dto.remarks ?? null,
        },
      });

      const empUserId = cancellation.leaveRequest.employee?.userId;
      if (empUserId && tx.notificationOutbox?.create) {
        await tx.notificationOutbox.create({
          data: {
            eventType:
              dto.decision === 'APPROVED'
                ? 'LEAVE_CANCELLATION_APPROVED'
                : 'LEAVE_CANCELLATION_REJECTED',
            recipientUserId: empUserId,
            payload: {
              cancellationId,
              leaveRequestId: cancellation.leaveRequestId,
              decision: dto.decision,
              remarks: dto.remarks ?? null,
            },
            idempotencyKey: `LEAVE_CANCEL_DECISION:${cancellationId}:EMP:${empUserId}`,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: `LEAVE_CANCELLATION_${dto.decision}`,
          resource: 'LeaveCancellation',
          targetId: cancellationId,
          metadata: {
            isPostExpiry: cancellation.isPostExpiry,
            restorationDecision: dto.restorationDecision ?? null,
          },
        },
      });

      return updated;
    });
  }

  async adjustBalance(user: AuthenticatedUser, dto: AdjustLeaveBalanceDto) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException('Only CEO can adjust CL balances');
    }
    if (dto.quantity === 0) {
      throw new BadRequestException('Adjustment quantity must be non-zero');
    }
    const targetEmployee = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      select: { id: true, userId: true },
    });
    if (targetEmployee?.userId === user.id) {
      throw new ForbiddenException('Cannot adjust your own CL balance');
    }
    return this.prisma.$transaction(async (tx) => {
      return this.balanceService.recordLedgerEntry(tx, {
        employeeId: dto.employeeId,
        year: dto.year,
        month: dto.month,
        transactionType: 'HR_ADJUSTMENT',
        quantity: dto.quantity,
        effectiveDate: new Date(Date.UTC(dto.year, dto.month - 1, 1)),
        referenceType: 'HR_ADJUSTMENT',
        referenceId: `${dto.employeeId}:${Date.now()}`,
        idempotencyKey: `HR_ADJUSTMENT:${dto.employeeId}:${dto.year}-${dto.month}:${Date.now()}`,
        remarks: dto.remarks,
        createdById: user.id,
      });
    });
  }

  async setProbationEligibility(
    user: AuthenticatedUser,
    dto: ProbationEligibilityDto,
  ) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only CEO can change probationary CL eligibility',
      );
    }
    const effectiveFrom = new Date(`${dto.effectiveFrom}T00:00:00.000Z`);
    return this.prisma.probationEligibilityHistory.create({
      data: {
        employeeId: dto.employeeId,
        eligible: dto.eligible,
        effectiveFrom,
        reason: dto.reason,
        changedById: user.id,
      },
    });
  }
}
