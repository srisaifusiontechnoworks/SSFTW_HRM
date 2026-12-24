import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { type AuthenticatedUser, isTopExecutive } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WorkflowService } from '../workflow/workflow.service.js';

@Injectable()
export class PayrollService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly workflowService?: WorkflowService,
  ) {}

  async createSalaryStructure(
    user: AuthenticatedUser,
    dto: {
      employeeId: string;
      grossSalary: number;
      pfApplicable?: boolean;
      esiApplicable?: boolean;
      effectiveFrom: string;
    },
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only HR, CEO, or CIO can configure salary structures',
      );
    }
    if (dto.grossSalary <= 0) {
      throw new BadRequestException('Gross salary must be greater than zero');
    }
    const latest = await this.prisma.salaryStructure.findFirst({
      where: { employeeId: dto.employeeId },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const nextVersion = (latest?.version ?? 0) + 1;
    return this.prisma.$transaction(async (tx) => {
      await tx.salaryStructure.updateMany({
        where: { employeeId: dto.employeeId, isActive: true },
        data: { isActive: false },
      });
      return tx.salaryStructure.create({
        data: {
          employeeId: dto.employeeId,
          version: nextVersion,
          grossSalary: dto.grossSalary,
          pfApplicable: dto.pfApplicable ?? true,
          esiApplicable: dto.esiApplicable ?? true,
          effectiveFrom: new Date(`${dto.effectiveFrom}T00:00:00.000Z`),
          isActive: true,
          createdById: user.id,
        },
      });
    });
  }

  async createPayrollRun(
    user: AuthenticatedUser,
    dto: { periodStart: string; periodEnd: string },
  ) {
    if (user.category !== 'HR') {
      throw new ForbiddenException('Only HR can create payroll runs');
    }
    return this.prisma.payrollRun.create({
      data: {
        periodStart: new Date(`${dto.periodStart}T00:00:00.000Z`),
        periodEnd: new Date(`${dto.periodEnd}T00:00:00.000Z`),
        status: 'DRAFT',
        processedById: user.id,
      },
    });
  }

  async reviewPayrollRun(
    user: AuthenticatedUser,
    id: string,
    dto: { decision: 'APPROVED' | 'REJECTED' },
  ) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException('Only CEO or CIO can approve payroll runs');
    }
    const run = await this.prisma.payrollRun.findUnique({ where: { id } });
    if (!run) throw new NotFoundException('Payroll run not found');
    if (run.status === 'APPROVED') {
      throw new ConflictException('Payroll run is already approved');
    }
    return this.prisma.payrollRun.update({
      where: { id },
      data: {
        status: dto.decision === 'APPROVED' ? 'APPROVED' : 'DRAFT',
        approvedById: user.id,
      },
    });
  }

  async recordPayment(
    user: AuthenticatedUser,
    payslipId: string,
    dto: { amount: number; reference: string; idempotencyKey: string },
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can record payments');
    }
    if (dto.amount <= 0 || !dto.reference?.trim() || !dto.idempotencyKey?.trim()) {
      throw new BadRequestException('Amount, reference, and idempotencyKey are required');
    }
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.payrollPayment.findUnique({
        where: { idempotencyKey: dto.idempotencyKey.trim() },
      });
      if (existing) {
        throw new ConflictException('Duplicate payroll payment');
      }
      const slip = await tx.payslip.findUnique({ where: { id: payslipId } });
      if (!slip) throw new NotFoundException('Payslip not found');
      return tx.payrollPayment.create({
        data: {
          payslipId,
          amount: dto.amount,
          reference: dto.reference.trim(),
          idempotencyKey: dto.idempotencyKey.trim(),
          paidById: user.id,
        },
      });
    });
  }

  async listRuns(user: AuthenticatedUser) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can list payroll runs');
    }
    return this.prisma.payrollRun.findMany({
      include: { payslips: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listMyPayslips(user: AuthenticatedUser) {
    const emp = await this.prisma.employee.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!emp) return [];
    return this.prisma.payslip.findMany({
      where: { employeeId: emp.id },
      include: { payrollRun: true, payments: true },
      orderBy: { createdAt: 'desc' },
    });
  }
}
