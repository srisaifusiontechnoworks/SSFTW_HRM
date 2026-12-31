import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AttendanceLedgerService } from '../attendance/attendance-ledger.service.js';
import { type AuthenticatedUser, isTopExecutive } from '../auth/auth.types.js';
import { PermissionEvaluationService } from '../auth/services/permission-evaluation.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WorkflowService } from '../workflow/workflow.service.js';
import { calculatePayroll } from '../payroll/payroll-calculator.js';
import { calculateEarnedSalary } from './earned-salary-calculator.js';

@Injectable()
export class AdvanceService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly workflowService?: WorkflowService,
    @Optional()
    private readonly permissionEvaluationService?: PermissionEvaluationService,
    @Optional()
    private readonly attendanceLedgerService?: AttendanceLedgerService,
  ) {}

  async getSalaryComponents(user?: AuthenticatedUser): Promise<
    Array<{ code: string; name: string; active: boolean }>
  > {
    if (user && user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only HR, CEO, or CIO can view salary components',
      );
    }
    return [
      {
        code: 'NET_SALARY_AFTER_DEDUCTIONS',
        name: 'Net Salary After All Deductions',
        active: true,
      },
    ];
  }

  async listPolicies() {
    return this.prisma.advancePolicy.findMany({
      orderBy: [{ category: 'asc' }, { version: 'desc' }],
    });
  }

  async createPolicy(
    user: AuthenticatedUser,
    dto: {
      category: 'SALARY_ADVANCE' | 'LOAN';
      salaryComponent: string;
      maxConcurrentAdvances: number;
      maxMonthlyDeduction: number;
      repaymentStartMonthsAfter: number;
      effectiveFrom: string;
    },
  ) {
    if (user.category !== 'HR') {
      throw new ForbiddenException('Only HR can create or modify advance policies');
    }
    if (dto.maxConcurrentAdvances < 1 || dto.maxMonthlyDeduction <= 0) {
      throw new BadRequestException('Invalid policy limits');
    }
    const components = await this.getSalaryComponents();
    const matched = components.find(
      (c) => c.active && c.code === dto.salaryComponent?.trim(),
    );
    if (!matched) {
      throw new BadRequestException(
        'Salary components are not configured yet. Advance policy configuration is unavailable until the trusted salary-component source is integrated.',
      );
    }
    const latest = await this.prisma.advancePolicy.findFirst({
      where: { category: dto.category },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const nextVersion = (latest?.version ?? 0) + 1;

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.advancePolicy.create({
        data: {
          category: dto.category,
          version: nextVersion,
          status: 'PENDING_APPROVAL',
          salaryComponent: dto.salaryComponent.trim(),
          maxConcurrentAdvances: dto.maxConcurrentAdvances,
          maxMonthlyDeduction: dto.maxMonthlyDeduction,
          repaymentStartMonthsAfter: dto.repaymentStartMonthsAfter,
          effectiveFrom: new Date(`${dto.effectiveFrom}T00:00:00.000Z`),
          isActive: false,
          createdById: user.id,
        },
      });
      if (this.workflowService) {
        await this.workflowService.startWorkflow(
          {
            moduleType: 'ADVANCE_POLICY',
            entityId: created.id,
            requester: user,
            idempotencyKey: `adv-pol:${created.id}`,
          },
          tx,
        );
      }
      return created;
    });
  }

  async reviewPolicy(
    user: AuthenticatedUser,
    id: string,
    dto: { decision: 'APPROVED' | 'REJECTED' | 'RETURNED'; remarks?: string },
  ) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException('Only CEO or CIO can review advance policies');
    }
    if (
      (dto.decision === 'REJECTED' || dto.decision === 'RETURNED') &&
      !dto.remarks?.trim()
    ) {
      throw new BadRequestException('Remarks are required for Reject or Return');
    }
    const policy = await this.prisma.advancePolicy.findUnique({ where: { id } });
    if (!policy) throw new NotFoundException('Advance policy not found');
    if (policy.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('Advance policy is not pending approval');
    }

    return this.prisma.$transaction(async (tx) => {
      if (this.workflowService && dto.decision !== 'RETURNED') {
        const wf = await tx.workflowInstance.findFirst({
          where: { moduleType: 'ADVANCE_POLICY', entityId: id },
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
      if (dto.decision === 'APPROVED') {
        await tx.advancePolicy.updateMany({
          where: { category: policy.category, isActive: true },
          data: { isActive: false },
        });
        return tx.advancePolicy.update({
          where: { id },
          data: {
            status: 'APPROVED',
            isActive: true,
            reviewedById: user.id,
            reviewedAt: new Date(),
            reviewRemarks: dto.remarks?.trim() ?? null,
          },
        });
      }
      return tx.advancePolicy.update({
        where: { id },
        data: {
          status: dto.decision === 'REJECTED' ? 'REJECTED' : 'RETURNED',
          reviewedById: user.id,
          reviewedAt: new Date(),
          reviewRemarks: dto.remarks?.trim() ?? null,
        },
      });
    });
  }

  async applyAdvance(
    user: AuthenticatedUser,
    dto: {
      category: 'SALARY_ADVANCE' | 'LOAN';
      requestedAmount: number;
      tenureMonths: number;
      reason: string;
    },
  ) {
    if (dto.requestedAmount <= 0 || dto.tenureMonths < 1) {
      throw new BadRequestException('Invalid requested amount or tenure');
    }
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Reason is required');
    }

    const emp = await this.prisma.employee.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!emp) {
      throw new BadRequestException('Authenticated user has no employee record');
    }

    const activePolicy = await this.prisma.advancePolicy.findFirst({
      where: { category: dto.category, status: 'APPROVED', isActive: true },
      orderBy: { version: 'desc' },
    });
    if (!activePolicy) {
      throw new BadRequestException(
        `No approved active policy found for ${dto.category}`,
      );
    }

    const activeCount = await this.prisma.advanceRequest.count({
      where: {
        employeeId: emp.id,
        category: dto.category,
        status: {
          in: [
            'PENDING_APPROVAL',
            'APPROVED_AWAITING_DISBURSEMENT',
            'DISBURSED',
            'REPAYING',
          ],
        },
      },
    });
    if (activeCount >= activePolicy.maxConcurrentAdvances) {
      throw new BadRequestException(
        `Maximum concurrent ${dto.category} limit (${activePolicy.maxConcurrentAdvances}) reached`,
      );
    }

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    let monthlySalaryBasis = 0;
    if (this.prisma.salaryStructure?.findFirst) {
      const structure = await this.prisma.salaryStructure.findFirst({
        where: {
          employeeId: emp.id,
          isActive: true,
          effectiveFrom: { lte: now },
        },
        orderBy: { effectiveFrom: 'desc' },
      });
      if (!structure) {
        throw new BadRequestException(
          'Active salary structure is required to calculate net salary basis',
        );
      }
      let loanRecovery = 0;
      let salaryAdvanceRecovery = 0;
      if (this.prisma.advanceInstallment?.findMany) {
        const monthEnd = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999),
        );
        const dueInstallments = await this.prisma.advanceInstallment.findMany({
          where: {
            advanceRequest: {
              employeeId: emp.id,
              status: { in: ['DISBURSED', 'REPAYING'] },
            },
            status: { in: ['PENDING', 'PARTIAL'] },
            dueDate: { gte: monthStart, lte: monthEnd },
          },
          select: {
            remainingAmount: true,
            advanceRequest: { select: { category: true } },
          },
        });
        for (const inst of dueInstallments) {
          const rem = Number(inst.remainingAmount ?? 0);
          if (inst.advanceRequest.category === 'LOAN') {
            loanRecovery += rem;
          } else if (inst.advanceRequest.category === 'SALARY_ADVANCE') {
            salaryAdvanceRecovery += rem;
          }
        }
      }

      const payrollCalc = calculatePayroll({
        grossSalary: Number(structure.grossSalary),
        calendarDays: 30,
        paidDays: 30,
        pfApplicable: structure.pfApplicable,
        esiApplicable: structure.esiApplicable,
        otPay: 0,
        loanRecovery,
        salaryAdvanceRecovery,
      });
      monthlySalaryBasis = payrollCalc.netSalary;
    }

    let scheduledWorkingDays = 0;
    let fullDaysPresent = 0;
    let halfDaysPresent = 0;
    let approvedLeaveDays = 0;
    if (this.attendanceLedgerService) {
      const summary = await this.attendanceLedgerService.getEmployeePeriodSummary({
        employeeId: emp.id,
        from: monthStart,
        to: now,
      });
      scheduledWorkingDays = summary.scheduledWorkingDays;
      fullDaysPresent = summary.fullDaysPresent;
      halfDaysPresent = summary.halfDaysPresent;
      approvedLeaveDays = summary.approvedLeaveDays;
    } else if (this.prisma.attendance?.findMany) {
      const attRows = await this.prisma.attendance.findMany({
        where: {
          employeeId: emp.id,
          date: { gte: monthStart, lte: now },
        },
        select: { status: true },
      });
      for (const row of attRows) {
        if (row.status === 'PRESENT') {
          fullDaysPresent++;
          scheduledWorkingDays++;
        } else if (row.status === 'HALF_DAY') {
          halfDaysPresent++;
          scheduledWorkingDays++;
        } else if (row.status === 'ON_LEAVE') {
          approvedLeaveDays++;
          scheduledWorkingDays++;
        } else if (row.status === 'ABSENT') {
          scheduledWorkingDays++;
        }
      }
    }

    const breakdown = calculateEarnedSalary({
      monthlySalaryBasis,
      scheduledWorkingDays,
      fullDaysPresent,
      halfDaysPresent,
      approvedLeaveDays,
      salaryComponent: activePolicy.salaryComponent,
      applicationDate: now.toISOString().slice(0, 10),
    });

    const isAboveCeiling = dto.requestedAmount > breakdown.earnedSalary;

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.advanceRequest.create({
        data: {
          employeeId: emp.id,
          requesterUserId: user.id,
          policyId: activePolicy.id,
          category: dto.category,
          status: 'PENDING_APPROVAL',
          requestedAmount: dto.requestedAmount,
          tenureMonths: dto.tenureMonths,
          reason: dto.reason.trim(),
          earnedSalarySnap: breakdown.earnedSalary,
          calculationSnap: breakdown as any,
          isAboveCeiling,
        },
      });
      if (this.workflowService) {
        await this.workflowService.startWorkflow(
          {
            moduleType: 'ADVANCE',
            entityId: created.id,
            requester: user,
            idempotencyKey: `adv-wf:${created.id}`,
          },
          tx,
        );
      }
      return created;
    });
  }

  async listRequests(user: AuthenticatedUser) {
    let canReadAll = user.category === 'HR' || isTopExecutive(user);
    if (canReadAll && this.permissionEvaluationService) {
      canReadAll = await this.permissionEvaluationService.hasAllPermissions(
        user.id,
        ['advance:read'],
      );
    }

    if (canReadAll) {
      const reqs = await this.prisma.advanceRequest.findMany({
        include: { policy: true, repayments: true },
        orderBy: { createdAt: 'desc' },
      });
      const empIds = [...new Set(reqs.map((r) => r.employeeId))];
      const emps =
        empIds.length > 0 && this.prisma.employee
          ? await this.prisma.employee.findMany({
              where: { id: { in: empIds } },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                employeeCode: true,
              },
            })
          : [];
      const empMap = new Map(emps.map((e) => [e.id, e]));
      return reqs.map((r) => ({
        ...r,
        employee: empMap.get(r.employeeId) ?? null,
      }));
    }
    return this.prisma.advanceRequest.findMany({
      where: { requesterUserId: user.id },
      include: { policy: true, repayments: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async reviewRequest(
    user: AuthenticatedUser,
    id: string,
    dto: {
      decision: 'APPROVED' | 'REJECTED' | 'RETURNED';
      approvedAmount?: number;
      remarks?: string;
      aboveCeilingReason?: string;
    },
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can review advances');
    }
    if (this.permissionEvaluationService) {
      const requiredPerm = isTopExecutive(user)
        ? 'advance:approve_executive'
        : 'advance:review_hr';
      const allowed = await this.permissionEvaluationService.hasAllPermissions(
        user.id,
        [requiredPerm],
      );
      if (!allowed) {
        throw new ForbiddenException('Insufficient permissions');
      }
    }
    const req = await this.prisma.advanceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Advance request not found');
    if (req.requesterUserId === user.id) {
      throw new ForbiddenException('Cannot review your own advance request');
    }
    if (req.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('Advance request is not pending approval');
    }
    if (
      (dto.decision === 'REJECTED' || dto.decision === 'RETURNED') &&
      !dto.remarks?.trim()
    ) {
      throw new BadRequestException('Remarks are required for Reject or Return');
    }
    if (
      isTopExecutive(user) &&
      dto.decision === 'APPROVED' &&
      req.isAboveCeiling &&
      !dto.aboveCeilingReason?.trim()
    ) {
      throw new BadRequestException(
        'Mandatory reason is required for above-ceiling executive approval',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      if (this.workflowService && dto.decision !== 'RETURNED') {
        const wf = await tx.workflowInstance.findFirst({
          where: { moduleType: 'ADVANCE', entityId: id },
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

      if (dto.decision === 'REJECTED' || dto.decision === 'RETURNED') {
        return tx.advanceRequest.update({
          where: { id },
          data: {
            status: dto.decision === 'REJECTED' ? 'REJECTED' : 'RETURNED',
            reviewRemarks: dto.remarks?.trim() ?? null,
          },
        });
      }

      if (isTopExecutive(user)) {
        const finalAmount = dto.approvedAmount ?? Number(req.requestedAmount);
        const installment =
          Math.round((finalAmount / Math.max(1, req.tenureMonths)) * 100) / 100;
        return tx.advanceRequest.update({
          where: { id },
          data: {
            status: 'APPROVED_AWAITING_DISBURSEMENT',
            approvedAmount: finalAmount,
            monthlyInstallment: installment,
            aboveCeilingReason: dto.aboveCeilingReason?.trim() ?? null,
            reviewRemarks: dto.remarks?.trim() ?? null,
          },
        });
      }

      return req;
    });
  }

  async disburseRequest(
    user: AuthenticatedUser,
    id: string,
    dto: { reference: string },
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can disburse advances');
    }
    if (!dto.reference?.trim()) {
      throw new BadRequestException('Disbursement reference is required');
    }
    return this.prisma.$transaction(async (tx) => {
      const req = await tx.advanceRequest.findUnique({ where: { id } });
      if (!req) throw new NotFoundException('Advance request not found');
      if (req.status !== 'APPROVED_AWAITING_DISBURSEMENT') {
        throw new ConflictException(
          'Advance is not awaiting disbursement or already disbursed',
        );
      }
      const amount = Number(req.approvedAmount ?? req.requestedAmount);
      const updated = await tx.advanceRequest.updateMany({
        where: { id, status: 'APPROVED_AWAITING_DISBURSEMENT' },
        data: {
          status: 'DISBURSED',
          disbursedAmount: amount,
          outstandingPrincipal: amount,
          disbursedAt: new Date(),
          disbursedById: user.id,
          disbursementRef: dto.reference.trim(),
        },
      });
      if (updated.count === 0) {
        throw new ConflictException('Concurrent disbursement already completed');
      }
      if (tx.advanceDisbursement) {
        await tx.advanceDisbursement.create({
          data: {
            advanceRequestId: id,
            approvedAmount: amount,
            disbursedAmount: amount,
            paymentMethod: 'BANK_TRANSFER',
            reference: dto.reference.trim(),
            disbursedById: user.id,
          },
        });
      }
      if (tx.advanceInstallment) {
        const tenure = Math.max(1, req.tenureMonths);
        const perInstallment = Math.round((amount / tenure) * 100) / 100;
        const start = new Date();
        for (let i = 1; i <= tenure; i += 1) {
          const due = new Date(
            Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1),
          );
          const sched =
            i === tenure
              ? Math.round((amount - perInstallment * (tenure - 1)) * 100) / 100
              : perInstallment;
          await tx.advanceInstallment.create({
            data: {
              advanceRequestId: id,
              installmentNumber: i,
              dueDate: due,
              scheduledAmount: sched,
              collectedAmount: 0,
              remainingAmount: sched,
              status: 'PENDING',
            },
          });
        }
      }
      return tx.advanceRequest.findUnique({ where: { id } });
    });
  }

  async recordRepayment(
    user: AuthenticatedUser,
    id: string,
    dto: {
      amount: number;
      method: 'PAYROLL_DEDUCTION' | 'MANUAL_CASH' | 'MANUAL_BANK' | 'FINAL_SETTLEMENT';
      reference: string;
      evidenceNote?: string;
      payrollRunId?: string;
    },
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can record repayments');
    }
    if (dto.amount <= 0 || !dto.reference?.trim()) {
      throw new BadRequestException('Valid amount and reference are required');
    }
    return this.prisma.$transaction(async (tx) => {
      const req = await tx.advanceRequest.findUnique({
        where: { id },
        include: { repayments: true },
      });
      if (!req) throw new NotFoundException('Advance request not found');
      if (req.status !== 'DISBURSED' && req.status !== 'REPAYING') {
        throw new BadRequestException('Advance is not active for repayment');
      }
      const outstanding = Number(req.outstandingPrincipal);
      if (dto.amount > outstanding) {
        throw new BadRequestException(
          `Repayment (${dto.amount}) exceeds outstanding principal (${outstanding})`,
        );
      }
      const nextOutstanding = Math.round((outstanding - dto.amount) * 100) / 100;
      const repayment = await tx.advanceRepayment.create({
        data: {
          advanceRequestId: id,
          installmentNumber: req.repayments.length + 1,
          amount: dto.amount,
          method: dto.method,
          reference: dto.reference.trim(),
          evidenceNote: dto.evidenceNote?.trim() ?? null,
          payrollRunId: dto.payrollRunId ?? null,
          recordedById: user.id,
        },
      });
      if (tx.advanceInstallment) {
        const openInstallments = await tx.advanceInstallment.findMany({
          where: { advanceRequestId: id, remainingAmount: { gt: 0 } },
          orderBy: { installmentNumber: 'asc' },
        });
        let left = dto.amount;
        for (const inst of openInstallments) {
          if (left <= 0) break;
          const instRem = Number(inst.remainingAmount);
          const alloc = Math.min(left, instRem);
          const nextCollected =
            Math.round((Number(inst.collectedAmount) + alloc) * 100) / 100;
          const nextRemaining = Math.round((instRem - alloc) * 100) / 100;
          await tx.advanceInstallment.update({
            where: { id: inst.id },
            data: {
              collectedAmount: nextCollected,
              remainingAmount: nextRemaining,
              status: nextRemaining === 0 ? 'PAID' : 'PARTIAL',
            },
          });
          if (tx.advanceRepaymentAllocation) {
            await tx.advanceRepaymentAllocation.create({
              data: {
                repaymentId: repayment.id,
                installmentId: inst.id,
                allocatedAmount: alloc,
              },
            });
          }
          left = Math.round((left - alloc) * 100) / 100;
        }
      }
      await tx.advanceRequest.update({
        where: { id },
        data: {
          outstandingPrincipal: nextOutstanding,
          status: nextOutstanding === 0 ? 'SETTLED' : 'REPAYING',
        },
      });
      return repayment;
    });
  }

  async configureRecovery(
    user: AuthenticatedUser,
    id: string,
    dto: {
      recoveryMode: 'SINGLE_PAYMENT' | 'MONTHLY_INSTALLMENT';
      maxMonthlyInstallment?: number;
    },
  ) {
    if (user.category !== 'HR' && user.category !== 'CEO') {
      throw new ForbiddenException(
        'Only HR or CEO can configure advance recovery',
      );
    }
    if (
      dto.recoveryMode !== 'SINGLE_PAYMENT' &&
      dto.recoveryMode !== 'MONTHLY_INSTALLMENT'
    ) {
      throw new BadRequestException('Invalid recoveryMode');
    }
    if (dto.recoveryMode === 'MONTHLY_INSTALLMENT') {
      const cap = dto.maxMonthlyInstallment;
      if (
        typeof cap !== 'number' ||
        !Number.isFinite(cap) ||
        cap <= 0 ||
        Math.round(cap * 100) !== cap * 100
      ) {
        throw new BadRequestException(
          'maxMonthlyInstallment must be a finite positive rupee amount (max 2 decimals)',
        );
      }
    }

    const req = await this.prisma.advanceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Advance request not found');

    const prevSnap =
      req.calculationSnap && typeof req.calculationSnap === 'object'
        ? (req.calculationSnap as Record<string, unknown>)
        : {};

    return this.prisma.advanceRequest.update({
      where: { id },
      data: {
        calculationSnap: {
          ...prevSnap,
          recoveryConfig: {
            mode: dto.recoveryMode,
            maxMonthlyInstallment:
              dto.recoveryMode === 'MONTHLY_INSTALLMENT'
                ? dto.maxMonthlyInstallment
                : null,
            configuredById: user.id,
            configuredAt: new Date().toISOString(),
          },
        } as any,
      },
    });
  }

  async reverseRepayment(
    user: AuthenticatedUser,
    repaymentId: string,
    dto: { reason: string; reference: string },
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can reverse repayments');
    }
    if (!dto.reason?.trim() || !dto.reference?.trim()) {
      throw new BadRequestException('Reason and reference are required');
    }
    return this.prisma.$transaction(async (tx) => {
      const rep = await tx.advanceRepayment.findUnique({
        where: { id: repaymentId },
        include: {
          reversal: true,
          advanceRequest: true,
          allocations: { include: { installment: true } },
        },
      });
      if (!rep) throw new NotFoundException('Repayment not found');
      if (rep.reversal) {
        throw new ConflictException('Repayment has already been reversed');
      }
      const reversedAmount = Number(rep.amount);
      const nextOutstanding =
        Math.round(
          (Number(rep.advanceRequest.outstandingPrincipal) + reversedAmount) *
            100,
        ) / 100;
      const reversal = await tx.advanceRepaymentReversal.create({
        data: {
          repaymentId,
          reversedAmount,
          reason: dto.reason.trim(),
          reference: dto.reference.trim(),
          reversedById: user.id,
        },
      });
      if (rep.allocations && tx.advanceInstallment) {
        for (const alloc of rep.allocations) {
          const inst = alloc.installment;
          const allocAmt = Number(alloc.allocatedAmount);
          const nextCollected = Math.max(
            0,
            Math.round((Number(inst.collectedAmount) - allocAmt) * 100) / 100,
          );
          const nextRemaining =
            Math.round((Number(inst.remainingAmount) + allocAmt) * 100) / 100;
          await tx.advanceInstallment.update({
            where: { id: inst.id },
            data: {
              collectedAmount: nextCollected,
              remainingAmount: nextRemaining,
              status: nextCollected === 0 ? 'PENDING' : 'PARTIAL',
            },
          });
        }
      }
      await tx.advanceRequest.update({
        where: { id: rep.advanceRequestId },
        data: {
          outstandingPrincipal: nextOutstanding,
          status: 'REPAYING',
        },
      });
      return reversal;
    });
  }

  async getRequestFinancialContext(user: AuthenticatedUser, id: string) {
    if (!isTopExecutive(user) && user.category !== 'HR') {
      throw new ForbiddenException(
        'Only CEO, CIO, or HR can view request financial context',
      );
    }
    const req = await this.prisma.advanceRequest.findUnique({
      where: { id },
      include: { policy: true, installments: { orderBy: { installmentNumber: 'asc' } } },
    });
    if (!req) throw new NotFoundException('Advance request not found');

    const empAdvances = await this.prisma.advanceRequest.findMany({
      where: { employeeId: req.employeeId },
      include: { disbursement: true },
    });
    const monthPrefix = new Date().toISOString().slice(0, 7);
    const activeStatuses = new Set([
      'PENDING_APPROVAL',
      'APPROVED_AWAITING_DISBURSEMENT',
      'DISBURSED',
      'REPAYING',
    ]);
    const concurrentActiveCount = empAdvances.filter((a) =>
      activeStatuses.has(a.status),
    ).length;
    const totalDisbursedThisMonth = empAdvances
      .filter((a) => a.disbursedAt?.toISOString().startsWith(monthPrefix))
      .reduce((sum, a) => sum + Number(a.disbursedAmount ?? 0), 0);
    const totalOutstandingPrincipal = empAdvances.reduce(
      (sum, a) => sum + Number(a.outstandingPrincipal ?? 0),
      0,
    );
    const earned = Number(req.earnedSalarySnap ?? 0);
    const requested = Number(req.requestedAmount);
    const excessAmount = Math.max(0, Math.round((requested - earned) * 100) / 100);

    return {
      requestId: req.id,
      employeeId: req.employeeId,
      category: req.category,
      concurrentActiveCount,
      maxConcurrentAdvances: req.policy?.maxConcurrentAdvances ?? 1,
      totalDisbursedThisMonth: Math.round(totalDisbursedThisMonth * 100) / 100,
      totalOutstandingPrincipal:
        Math.round(totalOutstandingPrincipal * 100) / 100,
      earnedSalarySnap: earned,
      requestedAmount: requested,
      remainingNormalEligibility: Math.max(0, Math.round((earned - requested) * 100) / 100),
      isAboveCeiling: req.isAboveCeiling,
      excessAmount,
      installments: req.installments,
    };
  }

  async getExecutiveSummary(user: AuthenticatedUser) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only CEO or CIO can view executive financial summary',
      );
    }
    const all = await this.prisma.advanceRequest.findMany({
      include: { disbursement: true, installments: true, repayments: true },
    });
    const now = new Date();
    const monthPrefix = now.toISOString().slice(0, 7);
    const totalDisbursedThisMonth = all
      .filter((r) => r.disbursedAt?.toISOString().startsWith(monthPrefix))
      .reduce((sum, r) => sum + Number(r.disbursedAmount ?? 0), 0);
    const totalOutstandingPrincipal = all.reduce(
      (sum, r) => sum + Number(r.outstandingPrincipal ?? 0),
      0,
    );
    const pendingCount = all.filter(
      (r) => r.status === 'PENDING_APPROVAL',
    ).length;
    const approvedUndisbursedCount = all.filter(
      (r) => r.status === 'APPROVED_AWAITING_DISBURSEMENT',
    ).length;

    return {
      totalDisbursedThisMonth: Math.round(totalDisbursedThisMonth * 100) / 100,
      totalOutstandingPrincipal:
        Math.round(totalOutstandingPrincipal * 100) / 100,
      pendingCount,
      approvedUndisbursedCount,
      totalRequests: all.length,
    };
  }
}
