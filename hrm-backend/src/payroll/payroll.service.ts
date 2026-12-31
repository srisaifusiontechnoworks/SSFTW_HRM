import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  } from '@nestjs/common';
import { AttendanceLedgerService   } from '../attendance/attendance-ledger.service.js';
import { type AuthenticatedUser, isTopExecutive   } from '../auth/auth.types.js';
import { PrismaService   } from '../prisma/prisma.service.js';
import { WorkflowService   } from '../workflow/workflow.service.js';
import {
  calculateOtPayment,
  calculatePayroll,
  calculatePerDaySalary,
  } from './payroll-calculator.js';

export function computeNextMonthFirstDayUtc(dateInput: Date | string): Date {
  const d =
    typeof dateInput === 'string'
      ? new Date(`${dateInput.slice(0, 10)  }T00:00:00.000Z`)
      : dateInput;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  }

export function applyOtToLopConversion(
  originalLopDays: number,
  totalEligibleOtHours: number,
) {
  const safeLop = Math.max(0, originalLopDays);
  const safeOt = Math.max(0, totalEligibleOtHours);
  const convertibleDays = Math.min(
    Math.floor(safeLop),
    Math.floor(safeOt / 9),
  );
  const convertedOtHours = convertibleDays * 9;
  const adjustedLopDays = Number((safeLop - convertibleDays).toFixed(4));
  const remainingPayableOtHours = Number(
    (safeOt - convertedOtHours).toFixed(4),
  );
  return {
    originalLopDays: safeLop,
    totalEligibleOtHours: safeOt,
    convertibleDays,
    convertedOtHours,
    adjustedLopDays,
    remainingPayableOtHours,
    };
  }

@Injectable()
export class PayrollService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly workflowService?: WorkflowService,
    @Optional()
    private readonly attendanceLedgerService?: AttendanceLedgerService,
  ) {  }

  async getConfig(user: AuthenticatedUser) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR or CEO/CIO can view payroll config');
      }
    return this.prisma.payrollConfig.findFirst({
      where: { isActive: true   },
      orderBy: { version: 'desc'   },
      });
    }

  async updateConfig(
    user: AuthenticatedUser,
    dto: { effectiveFrom: string   },
  ) {
    if (user.category !== 'HR') {
      throw new ForbiddenException('Only HR can update payroll config');
      }
    const latest = await this.prisma.payrollConfig.findFirst({
      orderBy: { version: 'desc'   },
      select: { version: true   },
      });
    const nextVersion = (latest?.version ?? 0) + 1;
    return this.prisma.$transaction(async (tx) => {
      await tx.payrollConfig.updateMany({
        where: { isActive: true   },
        data: { isActive: false   },
        });
      return tx.payrollConfig.create({
        data: {
          version: nextVersion,
          effectiveFrom: new Date(`${dto.effectiveFrom  }T00:00:00.000Z`),
          isActive: true,
          createdById: user.id,
          },
        });
      });
    }

  async adjustPayslip(
    user: AuthenticatedUser,
    payslipId: string,
    dto: { amount: number; reason: string; reference: string   },
  ) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only CEO or CIO can authorize post-approval payroll adjustments',
      );
      }
    if (!dto.reason?.trim() || !dto.reference?.trim()) {
      throw new BadRequestException('Reason and reference are required');
      }
    const payslip = await this.prisma.payslip.findUnique({
      where: { id: payslipId   },
      include: { payrollRun: true   },
      });
    if (!payslip) throw new NotFoundException('Payslip not found');
    if (payslip.payrollRun.status !== 'APPROVED') {
      throw new BadRequestException(
        'Post-approval adjustments are only permitted on approved payroll runs',
      );
      }
    return this.prisma.payrollAdjustment.create({
      data: {
        payslipId,
        amount: dto.amount,
        reason: dto.reason.trim(),
        reference: dto.reference.trim(),
        createdById: user.id,
        },
      });
    }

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
      where: { employeeId: dto.employeeId   },
      orderBy: { version: 'desc'   },
      select: { version: true   },
      });
    const nextVersion = (latest?.version ?? 0) + 1;
    return this.prisma.$transaction(async (tx) => {
      await tx.salaryStructure.updateMany({
        where: { employeeId: dto.employeeId, isActive: true   },
        data: { isActive: false   },
        });
      const isRevision = nextVersion > 1;
      const effectiveFrom = isRevision
        ? computeNextMonthFirstDayUtc(new Date())
        : new Date(`${dto.effectiveFrom  }T00:00:00.000Z`);

      return tx.salaryStructure.create({
        data: {
          employeeId: dto.employeeId,
          version: nextVersion,
          grossSalary: dto.grossSalary,
          pfApplicable: dto.pfApplicable ?? true,
          esiApplicable: dto.esiApplicable ?? true,
          effectiveFrom,
          isActive: true,
          createdById: user.id,
          },
        });
      });
    }

  async createPayrollRun(
    user: AuthenticatedUser,
    dto: { periodStart: string; periodEnd: string   },
  ) {
    if (user.category !== 'HR') {
      throw new ForbiddenException('Only HR can create payroll runs');
      }
    const periodStart = new Date(`${dto.periodStart  }T00:00:00.000Z`);
    const periodEnd = new Date(`${dto.periodEnd  }T23:59:59.999Z`);
    const monthStr = dto.periodStart.slice(0, 7);

    try {
      return await this.prisma.$transaction(async (tx) => {
      if (tx.uninformedAbsence?.findMany) {
        const pendingAbsences = await tx.uninformedAbsence.findMany({
          where: {
            status: 'PENDING',
            startDate: { lte: periodEnd   },
            endDate: { gte: periodStart   },
            },
          select: {
            id: true,
            startDate: true,
            employee: { select: { employeeCode: true   }   },
            },
          });
        if (pendingAbsences.length > 0) {
          const summary = pendingAbsences
            .map(
              (a) =>
                `${a.employee.employeeCode  } (${a.startDate.toISOString().slice(0, 10)  })`,
            )
            .join(', ');
          throw new BadRequestException(
            `Payroll blocked: ${pendingAbsences.length  } unresolved PENDING uninformed absence(s) in period (${summary  })`,
          );
          }
        }

      const run = await tx.payrollRun.create({
        data: {
          periodStart,
          periodEnd: new Date(`${dto.periodEnd  }T00:00:00.000Z`),
          status: 'DRAFT',
          processedById: user.id,
          },
        });

      if (!tx.employee?.findMany) {
        return run;
        }

      const employees = await tx.employee.findMany({
        where: {
          payrollEligible: true,
          employmentStatus: 'ACTIVE',
          user: { status: 'ACTIVE'   },
          },
        select: { id: true, employeeCode: true   },
        });

      const ledgerRows = this.attendanceLedgerService
        ? await this.attendanceLedgerService.getMonthlyLedger({ month: monthStr   })
        : [];
      const ledgerByEmp = new Map(ledgerRows.map((r) => [r.employeeId, r]));

      for (const emp of employees) {
        const structure = await tx.salaryStructure.findFirst({
          where: {
            employeeId: emp.id,
            isActive: true,
            effectiveFrom: { lte: periodStart   },
            },
          orderBy: { effectiveFrom: 'desc'   },
          });
        if (!structure) {
          throw new BadRequestException(
            `Missing active salary structure for employee ${emp.employeeCode  }`,
          );
          }

        const ledger = ledgerByEmp.get(emp.id);
        const calendarDays = ledger?.calendarDays ?? 30;
        const scheduledWorkingDays = ledger?.scheduledWorkingDays ?? 26;
        const presentDays = ledger?.presentDays ?? scheduledWorkingDays;
        const paidLeaveDays = ledger?.paidLeaveDays ?? 0;
        const unpaidLeaveDays = ledger?.unpaidLeaveDays ?? 0;
        const paidDays = Math.min(calendarDays, presentDays + paidLeaveDays);

        // Approved, unconsumed OT aggregated for OT-to-LOP conversion
        let totalEligibleOtHours = 0;
        const otRecords = tx.overtimeRequest?.findMany
          ? await tx.overtimeRequest.findMany({
              where: {
                status: 'PAYROLL_READY',
                otDate: { gte: periodStart, lte: periodEnd   },
                assignments: { some: { employeeId: emp.id   }   },
                },
              select: {
                id: true,
                assignments: {
                  where: { employeeId: emp.id   },
                  select: {
                    id: true,
                    payableMinutes: true,
                    finalApprovalStatus: true,
                    },
                  },
                },
              })
          : [];

        for (const ot of otRecords) {
          const empAssignment = ot.assignments?.[0];
          if (
            empAssignment &&
            empAssignment.finalApprovalStatus !== 'APPROVED' &&
            empAssignment.finalApprovalStatus !== 'NOT_REQUIRED'
          ) {
            continue;
            }
          const payableMinutes = empAssignment?.payableMinutes ?? 0;
          if (payableMinutes <= 0) continue;

          const alreadyConsumed = tx.payrollOvertimeConsumption?.findUnique
            ? await tx.payrollOvertimeConsumption.findUnique({
                where: { overtimeRequestId: ot.id   },
                })
            : null;
          if (!alreadyConsumed) {
            totalEligibleOtHours += payableMinutes / 60;
            if (tx.payrollOvertimeConsumption?.create) {
              await tx.payrollOvertimeConsumption.create({
                data: { payrollRunId: run.id, overtimeRequestId: ot.id   },
                });
              }
            }
          }

        const otLopConversion = applyOtToLopConversion(
          unpaidLeaveDays,
          totalEligibleOtHours,
        );
        const perDay = calculatePerDaySalary(
          Number(structure.grossSalary),
          calendarDays,
        );
        const otPay =
          otLopConversion.remainingPayableOtHours > 0
            ? calculateOtPayment(
                perDay,
                otLopConversion.remainingPayableOtHours,
                1.5,
              )
            : 0;

        // Due Loan and Salary Advance installments
        let loanRecovery = 0;
        let salaryAdvanceRecovery = 0;
        if (tx.advanceInstallment?.findMany) {
          const dueInst = await tx.advanceInstallment.findMany({
            where: {
              advanceRequest: {
                employeeId: emp.id,
                status: { in: ['DISBURSED', 'REPAYING']   },
                },
              status: { in: ['PENDING', 'PARTIAL']   },
              dueDate: { gte: periodStart, lte: periodEnd   },
              },
            select: {
              advanceRequestId: true,
              remainingAmount: true,
              advanceRequest: {
                select: { category: true, calculationSnap: true   },
                },
              },
            });
          const byAdv = new Map<
            string,
            { category: string; totalRem: number; cap: number | null   }
          >();
          for (const inst of dueInst) {
            const rem = Number(inst.remainingAmount ?? 0);
            const snap = inst.advanceRequest.calculationSnap as
              | { recoveryConfig?: { mode?: string; maxMonthlyInstallment?: number | null   }   }
              | null
              | undefined;
            const cfg = snap?.recoveryConfig;
            const cap =
              cfg?.mode === 'MONTHLY_INSTALLMENT' &&
              typeof cfg.maxMonthlyInstallment === 'number'
                ? cfg.maxMonthlyInstallment
                : null;
            const cur = byAdv.get(inst.advanceRequestId) ?? {
              category: inst.advanceRequest.category,
              totalRem: 0,
              cap,
              };
            cur.totalRem += rem;
            byAdv.set(inst.advanceRequestId, cur);
            }
          for (const entry of byAdv.values()) {
            const capped =
              entry.cap !== null ? Math.min(entry.totalRem, entry.cap) : entry.totalRem;
            if (entry.category === 'LOAN') loanRecovery += capped;
            else if (entry.category === 'SALARY_ADVANCE')
              salaryAdvanceRecovery += capped;
            }
          }

        const calc = calculatePayroll({
          grossSalary: Number(structure.grossSalary),
          calendarDays,
          paidDays: calendarDays,
          actualDaysWorked: ledger
            ? ledger.presentDays + ledger.halfDays * 0.5
            : calendarDays,
          lopDays: otLopConversion.adjustedLopDays,
          pfApplicable: structure.pfApplicable,
          esiApplicable: structure.esiApplicable,
          otPay,
          loanRecovery,
          salaryAdvanceRecovery,
          });

        if (tx.payrollEmployeeSnapshot?.create) {
          await tx.payrollEmployeeSnapshot.create({
            data: {
              payrollRunId: run.id,
              employeeId: emp.id,
              calendarDays,
              scheduledWorkingDays,
              presentDays,
              halfDays: 0,
              absences: unpaidLeaveDays,
              paidLeaveDays,
              unpaidLeaveDays,
              holidays: ledger?.holidays ?? 0,
              weeklyOffs: ledger?.weeklyOffs ?? 0,
              otLopConversionSnapshot: {
                originalLopDays: otLopConversion.originalLopDays,
                totalEligibleOtHours: otLopConversion.totalEligibleOtHours,
                convertedOtHours: otLopConversion.convertedOtHours,
                restoredDays: otLopConversion.convertibleDays,
                adjustedLopDays: otLopConversion.adjustedLopDays,
                remainingPayableOtHours:
                  otLopConversion.remainingPayableOtHours,
                },
              verified: true,
              },
            });
          }

        const payslip = await tx.payslip.create({
          data: {
            payrollRunId: run.id,
            employeeId: emp.id,
            grossSalary: calc.grossEarned,
            deductions:
              calc.empPf +
              calc.empEsi +
              calc.loanRecovery +
              calc.salaryAdvanceRecovery,
            netSalary: calc.netSalary,
            },
          });

        if (tx.payslipVersion?.create) {
          await tx.payslipVersion.create({
            data: {
              payslipId: payslip.id,
              version: 1,
              snapshotJson: {
                basicEarned: calc.basicEarned,
                hraEarned: calc.hraEarned,
                daEarned: calc.daEarned,
                conveyanceEarned: calc.conveyanceEarned,
                otPay: calc.otPay,
                grossEarned: calc.grossEarned,
                empPf: calc.empPf,
                empEsi: calc.empEsi,
                loanRecovery: calc.loanRecovery,
                salaryAdvanceRecovery: calc.salaryAdvanceRecovery,
                lopDeduction: calc.lopDeduction,
                emprEps: calc.emprEps,
                emprEpf: calc.emprEpf,
                emprEsi: calc.emprEsi,
                netSalary: calc.netSalary,
              },
              reason: 'Initial payroll calculation',
              reference: run.id,
              status: 'DRAFT',
              createdById: user.id,
              isCurrent: false,
            },
          });
        }

        if (tx.payrollRecoveryAllocation?.create && tx.advanceInstallment?.findMany) {
          const allocInsts = await tx.advanceInstallment.findMany({
            where: {
              advanceRequest: {
                employeeId: emp.id,
                status: { in: ['DISBURSED', 'REPAYING']   },
                },
              status: { in: ['PENDING', 'PARTIAL']   },
              dueDate: { gte: periodStart, lte: periodEnd   },
              },
            select: {
              id: true,
              advanceRequestId: true,
              remainingAmount: true,
              advanceRequest: { select: { category: true   }   },
              },
            });
          for (const inst of allocInsts) {
            const rem = Number(inst.remainingAmount ?? 0);
            if (rem <= 0) continue;
            await tx.payrollRecoveryAllocation.create({
              data: {
                payrollRunId: run.id,
                payslipId: payslip.id,
                advanceRequestId: inst.advanceRequestId,
                installmentId: inst.id,
                recoveryType: inst.advanceRequest.category,
                allocatedAmount: rem,
                reservedAmount: 0,
                settledAmount: 0,
                status: 'DRAFT',
                },
              });
            }
          }
        }

      return run;
      });
      } catch (err: unknown) {
      if ((err as { code?: string   })?.code === 'P2002') {
        throw new ConflictException('Payroll run already exists for this period');
        }
      throw err;
      }
    }

  async reviewPayrollRun(
    user: AuthenticatedUser,
    id: string,
    dto: { decision: 'APPROVED' | 'REJECTED'; remarks?: string   },
  ) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException('Only CEO or CIO can approve payroll runs');
      }
    const trimmedRemarks = dto.remarks?.trim() ?? '';
    if (dto.decision === 'REJECTED' && !trimmedRemarks) {
      throw new BadRequestException('Rejection remarks are required');
      }
    const run = await this.prisma.payrollRun.findUnique({ where: { id   }   });
    if (!run) throw new NotFoundException('Payroll run not found');
    if (run.status === 'APPROVED') {
      throw new ConflictException('Payroll run is already approved');
      }
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            if (dto.decision === 'APPROVED' && tx.payrollRecoveryAllocation?.findMany) {
              const draftAllocs = await tx.payrollRecoveryAllocation.findMany({
                where: { payrollRunId: id, status: 'DRAFT'   },
                });
              for (const alloc of draftAllocs) {
                const inst = await tx.advanceInstallment.findUnique({
                  where: { id: alloc.installmentId   },
                  select: { remainingAmount: true   },
                  });
                const existingReserved = await tx.payrollRecoveryAllocation.findMany({
                  where: { installmentId: alloc.installmentId, status: 'RESERVED'   },
                  select: { reservedAmount: true   },
                  });
                const reservedSum = existingReserved.reduce(
                  (s, r) => s + Number(r.reservedAmount ?? 0),
                  0,
                );
                const remaining = Number(inst?.remainingAmount ?? 0);
                if (reservedSum + Number(alloc.allocatedAmount) > remaining) {
                  throw new ConflictException(
                    'Installment balance already reserved by another payroll run',
                  );
                  }
                await tx.payrollRecoveryAllocation.update({
                  where: { id: alloc.id   },
                  data: { status: 'RESERVED', reservedAmount: alloc.allocatedAmount   },
                  });
                }
              } else if (
              dto.decision === 'REJECTED' &&
              tx.payrollRecoveryAllocation?.updateMany
            ) {
              await tx.payrollRecoveryAllocation.updateMany({
                where: { payrollRunId: id, status: 'RESERVED'   },
                data: { status: 'RELEASED', reservedAmount: 0   },
                });
              }

            const updated = await tx.payrollRun.update({
              where: { id   },
              data: {
                status: dto.decision === 'APPROVED' ? 'APPROVED' : 'DRAFT',
                approvedById: dto.decision === 'APPROVED' ? user.id : null,
                },
              });

            if (dto.decision === 'APPROVED' && tx.payslipVersion?.updateMany) {
              await tx.payslipVersion.updateMany({
                where: {
                  payslip: { payrollRunId: id },
                  version: 1,
                  status: 'DRAFT',
                },
                data: {
                  status: 'APPROVED',
                  isCurrent: true,
                  approvedById: user.id,
                  approvedAt: new Date(),
                },
              });
            }

            if (tx.auditLog?.create) {
              await tx.auditLog.create({
                data: {
                  userId: user.id,
                  action:
                    dto.decision === 'APPROVED'
                      ? 'PAYROLL_RUN_APPROVED'
                      : 'PAYROLL_RUN_REJECTED',
                  resource: 'PayrollRun',
                  targetId: id,
                  metadata:
                    dto.decision === 'APPROVED'
                      ? {
                          approvedAt: new Date().toISOString(),
                          previousStatus: run.status,
                          }
                      : {
                          remarks: trimmedRemarks,
                          rejectedAt: new Date().toISOString(),
                          previousStatus: run.status,
                          },
                  },
                });
              }

            return updated;
            },
          { isolationLevel: 'Serializable'   },
        );
        } catch (err: unknown) {
        const code = (err as { code?: string   })?.code;
        if (code === 'P2034' && attempt < maxAttempts) {
          continue;
          }
        throw err;
        }
      }
    }

  async recordPayment(
    user: AuthenticatedUser,
    payslipId: string,
    dto: { amount: number; reference: string; idempotencyKey: string   },
  ) {
    if (user.category !== 'HR' && user.category !== 'CEO') {
      throw new ForbiddenException('Only HR or CEO can record payments');
      }
    if (dto.amount <= 0 || !dto.reference?.trim() || !dto.idempotencyKey?.trim()) {
      throw new BadRequestException('Amount, reference, and idempotencyKey are required');
      }
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.payrollPayment.findUnique({
        where: { idempotencyKey: dto.idempotencyKey.trim()   },
        });
      if (existing) {
        throw new ConflictException('Duplicate payroll payment');
        }
      const slip = await tx.payslip.findUnique({
        where: { id: payslipId   },
        include: { payrollRun: true   },
        });
      if (!slip) throw new NotFoundException('Payslip not found');

      const payment = await tx.payrollPayment.create({
        data: {
          payslipId,
          amount: dto.amount,
          reference: dto.reference.trim(),
          idempotencyKey: dto.idempotencyKey.trim(),
          paidById: user.id,
          },
        });

      if (tx.payrollRecoveryAllocation?.findMany && tx.advanceInstallment?.update) {
        const paidRatio = Math.min(1, dto.amount / Math.max(1, Number(slip.netSalary)));
        const allocs = await tx.payrollRecoveryAllocation.findMany({
          where: { payslipId, status: 'RESERVED'   },
          });
        for (const alloc of allocs) {
          const inst = await tx.advanceInstallment.findUnique({
            where: { id: alloc.installmentId   },
            select: { id: true, collectedAmount: true, remainingAmount: true   },
            });
          if (!inst) continue;
          const rem = Number(inst.remainingAmount ?? 0);
          const reserved = Number(alloc.reservedAmount ?? 0);
          const settled = Math.min(
            rem,
            reserved,
            Math.round(Number(alloc.allocatedAmount) * paidRatio * 100) / 100,
          );
          const newRem = Math.max(0, Math.round((rem - settled) * 100) / 100);
          await tx.advanceInstallment.update({
            where: { id: inst.id   },
            data: {
              collectedAmount: Number(inst.collectedAmount ?? 0) + settled,
              remainingAmount: newRem,
              status: newRem <= 0 ? 'PAID' : 'PARTIAL',
              },
            });
          await tx.payrollRecoveryAllocation.update({
            where: { id: alloc.id   },
            data: {
              settledAmount: settled,
              reservedAmount: 0,
              status: 'SETTLED',
              },
            });
          }
        } else if (tx.advanceInstallment?.findMany && tx.advanceInstallment?.update && slip.payrollRun) {
        const paidRatio = Math.min(1, dto.amount / Math.max(1, Number(slip.netSalary)));
        const dueInst = await tx.advanceInstallment.findMany({
          where: {
            advanceRequest: {
              employeeId: slip.employeeId,
              status: { in: ['DISBURSED', 'REPAYING']   },
              },
            status: { in: ['PENDING', 'PARTIAL']   },
            dueDate: {
              gte: slip.payrollRun.periodStart,
              lte: slip.payrollRun.periodEnd,
              },
            },
          select: { id: true, collectedAmount: true, remainingAmount: true   },
          });
        for (const inst of dueInst) {
          const rem = Number(inst.remainingAmount ?? 0);
          if (rem <= 0) continue;
          const settled = Math.round(rem * paidRatio * 100) / 100;
          const newRem = Math.max(0, Math.round((rem - settled) * 100) / 100);
          await tx.advanceInstallment.update({
            where: { id: inst.id   },
            data: {
              collectedAmount: Number(inst.collectedAmount ?? 0) + settled,
              remainingAmount: newRem,
              status: newRem <= 0 ? 'PAID' : 'PARTIAL',
              },
            });
          }
        }

      return payment;
      });
    }

  async listRuns(user: AuthenticatedUser) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can list payroll runs');
      }
    const runs = await this.prisma.payrollRun.findMany({
      include: { payslips: true   },
      orderBy: { createdAt: 'desc'   },
      });
    const runIds = runs.map((r) => r.id);
    const snapshots =
      runIds.length > 0 && this.prisma.payrollEmployeeSnapshot?.findMany
        ? await this.prisma.payrollEmployeeSnapshot.findMany({
            where: { payrollRunId: { in: runIds   }   },
            select: {
              payrollRunId: true,
              employeeId: true,
              otLopConversionSnapshot: true,
              },
            })
        : [];
    const snapMap = new Map(
      snapshots.map((s) => [
        `${s.payrollRunId  }:${s.employeeId  }`,
        s.otLopConversionSnapshot ?? null,
      ]),
    );
    const rejectionLogs =
      runIds.length > 0 && this.prisma.auditLog?.findMany
        ? await this.prisma.auditLog.findMany({
            where: {
              resource: 'PayrollRun',
              targetId: { in: runIds   },
              action: 'PAYROLL_RUN_REJECTED',
              },
            orderBy: { createdAt: 'desc'   },
            })
        : [];
    const rejectionMap = new Map<
      string,
      Array<{ actorUserId: string | null; remarks: string | null; rejectedAt: string   }>
    >();
    for (const log of rejectionLogs) {
      if (!log.targetId) continue;
      const meta = (log.metadata ?? {  }) as { remarks?: string; rejectedAt?: string   };
      const list = rejectionMap.get(log.targetId) ?? [];
      list.push({
        actorUserId: log.userId ?? null,
        remarks: meta.remarks ?? null,
        rejectedAt: meta.rejectedAt ?? log.createdAt.toISOString(),
        });
      rejectionMap.set(log.targetId, list);
      }
    return runs.map((r) => {
      const rejectionHistory = rejectionMap.get(r.id) ?? [];
      return {
        ...r,
        latestRejection: rejectionHistory[0] ?? null,
        rejectionHistory,
        payslips: r.payslips.map((p) => ({
          ...p,
          otLopConversionSnapshot:
            snapMap.get(`${r.id  }:${p.employeeId  }`) ?? null,
          })),
        };
      });
    }

  async listMyPayslips(user: AuthenticatedUser) {
    const emp = await this.prisma.employee.findUnique({
      where: { userId: user.id   },
      select: { id: true   },
      });
    if (!emp) return [];
    const payslips = await this.prisma.payslip.findMany({
      where: {
        employeeId: emp.id,
        payrollRun: { status: { in: ['APPROVED', 'PAID'] } },
      },
      include: { payrollRun: true, payments: true   },
      orderBy: { createdAt: 'desc'   },
      });
    const runIds = payslips.map((p) => p.payrollRunId);
    const snapshots =
      runIds.length > 0 && this.prisma.payrollEmployeeSnapshot?.findMany
        ? await this.prisma.payrollEmployeeSnapshot.findMany({
            where: { employeeId: emp.id, payrollRunId: { in: runIds   }   },
            select: {
              payrollRunId: true,
              otLopConversionSnapshot: true,
              },
            })
        : [];
    const snapMap = new Map(snapshots.map((s) => [s.payrollRunId, s]));
    const payslipIds = payslips.map((p) => p.id);
    const currentVersions =
      payslipIds.length > 0 && this.prisma.payslipVersion?.findMany
        ? await this.prisma.payslipVersion.findMany({
            where: { payslipId: { in: payslipIds }, isCurrent: true },
          })
        : [];
    const verMap = new Map(currentVersions.map((v) => [v.payslipId, v]));
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return payslips.map((p) => {
      const snap = snapMap.get(p.payrollRunId);
      const ver = verMap.get(p.id);
      const vj = (ver?.snapshotJson ?? null) as Record<string, unknown> | null;
      const periodDate = p.payrollRun?.periodStart
        ? new Date(p.payrollRun.periodStart)
        : null;
      const month = periodDate ? periodDate.getUTCMonth() + 1 : undefined;
      const year = periodDate ? periodDate.getUTCFullYear() : undefined;
      const paidAmount = (p.payments ?? []).reduce(
        (sum, pay) => sum + Number(pay.amount ?? 0),
        0,
      );
      const gross = Number(vj?.grossEarned ?? p.grossSalary ?? 0);
      const net = Number(vj?.netSalary ?? p.netSalary ?? 0);
      const paymentStatus =
        paidAmount >= net && net > 0
          ? 'PAID'
          : paidAmount > 0
            ? 'PARTIAL'
            : 'UNPAID';

      return {
        ...p,
        basicEarned: vj ? Number(vj.basicEarned ?? 0) : r2(gross * 0.3),
        hraEarned: vj ? Number(vj.hraEarned ?? 0) : r2(gross * 0.3),
        daEarned: vj ? Number(vj.daEarned ?? 0) : r2(gross * 0.3),
        conveyanceEarned: vj ? Number(vj.conveyanceEarned ?? 0) : r2(gross * 0.1),
        otPay: vj ? Number(vj.otPay ?? 0) : 0,
        grossEarned: gross,
        empPf: vj ? Number(vj.empPf ?? 0) : 0,
        empEsi: vj ? Number(vj.empEsi ?? 0) : 0,
        loanRecovery: vj ? Number(vj.loanRecovery ?? 0) : 0,
        salaryAdvanceRecovery: vj ? Number(vj.salaryAdvanceRecovery ?? 0) : 0,
        emprEps: vj ? Number(vj.emprEps ?? 0) : 0,
        emprEpf: vj ? Number(vj.emprEpf ?? 0) : 0,
        emprEsi: vj ? Number(vj.emprEsi ?? 0) : 0,
        netSalary: net,
        otLopConversionSnapshot: snap?.otLopConversionSnapshot ?? null,
        paidAmount,
        paymentStatus,
        payrollRun: p.payrollRun
          ? {
              ...p.payrollRun,
              month,
              year,
              }
          : undefined,
        };
      });
    }

  async listPayrollEligibilityConfig(user: AuthenticatedUser) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only HR, CEO, or CIO can view payroll eligibility configuration',
      );
      }
    const employees = await this.prisma.employee.findMany({
      where: { employmentStatus: 'ACTIVE', user: { status: 'ACTIVE'   }   },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        payrollEligible: true,
        payrollEligibilityUpdatedAt: true,
        user: { select: { category: true   }   },
        },
      orderBy: { employeeCode: 'asc'   },
      });

    const empIds = employees.map((e) => e.id);
    const activeStructures =
      empIds.length > 0 && this.prisma.salaryStructure?.findMany
        ? await this.prisma.salaryStructure.findMany({
            where: { employeeId: { in: empIds   }, isActive: true   },
            select: { employeeId: true, id: true, grossSalary: true, effectiveFrom: true   },
            orderBy: { effectiveFrom: 'desc'   },
            })
        : [];
    const salaryByEmp = new Set(activeStructures.map((s) => s.employeeId));

    return employees.map((e) => {
      const hasValidSalaryStructure = salaryByEmp.has(e.id);
      return {
        employeeId: e.id,
        employeeCode: e.employeeCode,
        name: `${e.firstName  } ${e.lastName  }`.trim(),
        category: e.user.category,
        payrollEligible: e.payrollEligible,
        hasValidSalaryStructure,
        blockingReason: hasValidSalaryStructure
          ? null
          : 'Missing active salary structure',
        payrollEligibilityUpdatedAt: e.payrollEligibilityUpdatedAt,
        };
      });
    }

  async setEmployeePayrollEligibility(
    user: AuthenticatedUser,
    employeeId: string,
    enabled: boolean,
  ) {
    if (user.category !== 'HR') {
      throw new ForbiddenException(
        'Only HR can configure employee payroll eligibility',
      );
      }
    const emp = await this.prisma.employee.findUnique({
      where: { id: employeeId   },
      select: {
        id: true,
        employeeCode: true,
        employmentStatus: true,
        payrollEligible: true,
        },
      });
    if (!emp) {
      throw new NotFoundException('Employee not found');
      }
    if (enabled) {
      const structure = await this.prisma.salaryStructure.findFirst({
        where: { employeeId, isActive: true   },
        select: { id: true   },
        });
      if (!structure) {
        throw new BadRequestException(
          'Cannot enable payroll eligibility without an active salary structure',
        );
        }
      }

    const runTx = async (tx: typeof this.prisma) => {
      const updated = await tx.employee.update({
        where: { id: employeeId   },
        data: {
          payrollEligible: enabled,
          payrollEligibilityUpdatedById: user.id,
          payrollEligibilityUpdatedAt: new Date(),
          },
        select: {
          id: true,
          employeeCode: true,
          payrollEligible: true,
          payrollEligibilityUpdatedAt: true,
          },
        });

      if (tx.auditLog?.create) {
        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: 'PAYROLL_ELIGIBILITY_UPDATED',
            resource: 'Employee',
            targetId: employeeId,
            metadata: {
              employeeId,
              previousEligible: emp.payrollEligible,
              newEligible: enabled,
              },
            },
          });
        }

      return updated;
      };

    return typeof this.prisma.$transaction === 'function'
      ? this.prisma.$transaction(runTx as never)
      : runTx(this.prisma);
    }

  async getOperationalReadiness(user: AuthenticatedUser) {
    if (
      user.category !== 'SUPERVISOR' &&
      user.category !== 'PPC' &&
      user.category !== 'HR' &&
      !isTopExecutive(user)
    ) {
      throw new ForbiddenException(
        'Only Supervisor, PPC, HR, CEO, or CIO can view operational payroll readiness',
      );
      }

    const whereClause: Record<string, unknown> = {
      employmentStatus: 'ACTIVE',
      };
    if (user.category === 'SUPERVISOR') {
      const supEmp = await this.prisma.employee.findUnique({
        where: { userId: user.id   },
        select: { id: true   },
        });
      if (!supEmp) return [];
      whereClause.reportingManagerId = supEmp.id;
      }

    const employees = await this.prisma.employee.findMany({
      where: whereClause,
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        payrollEligible: true,
        department: { select: { name: true   }   },
        },
      orderBy: { employeeCode: 'asc'   },
      });

    return employees.map((e) => ({
      employeeId: e.id,
      employeeCode: e.employeeCode,
      name: `${e.firstName  } ${e.lastName  }`.trim(),
      department: e.department?.name ?? null,
      payrollEligible: e.payrollEligible,
      }));
    }

  async getDepartmentSummary(
    user: AuthenticatedUser,
    periodStartStr?: string,
    periodEndStr?: string,
  ) {
    if (
      user.category !== 'MANAGER' &&
      user.category !== 'HR' &&
      !isTopExecutive(user)
    ) {
      throw new ForbiddenException(
        'Only Manager, HR, CEO, or CIO can view department payroll summary',
      );
      }

    const now = new Date();
    const periodStart = periodStartStr
      ? new Date(periodStartStr)
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const periodEnd = periodEndStr
      ? new Date(periodEndStr)
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));

    const whereClause: Record<string, unknown> = {
      employmentStatus: 'ACTIVE',
      };
    if (user.category === 'MANAGER') {
      const scopeIds = user.departmentScopeIds ?? [];
      if (scopeIds.length === 0) return [];
      whereClause.departmentId = { in: scopeIds   };
      }

    const employees = await this.prisma.employee.findMany({
      where: whereClause,
      select: {
        id: true,
        payrollEligible: true,
        departmentId: true,
        department: { select: { id: true, name: true   }   },
        },
      });

    const empIds = employees.map((e) => e.id);
    const structures =
      empIds.length > 0
        ? await this.prisma.salaryStructure.findMany({
            where: {
              employeeId: { in: empIds   },
              isActive: true,
              effectiveFrom: { lte: periodEnd   },
              },
            orderBy: [{ effectiveFrom: 'desc'   }, { version: 'desc'   }],
            })
        : [];
    const structByEmp = new Map<string, (typeof structures)[number]>();
    for (const s of structures) {
      if (!structByEmp.has(s.employeeId)) structByEmp.set(s.employeeId, s);
      }

    const calendarDays = Math.max(
      1,
      Math.round(
        (periodEnd.getTime() - periodStart.getTime()) / (1000 * 60 * 60 * 24),
      ) + 1,
    );

    const deptMap = new Map<
      string,
      {
        departmentId: string;
        departmentName: string;
        employeeCount: number;
        eligibleCount: number;
        totalGross: number;
        totalNet: number;
        totalEmpPf: number;
        totalEmpEsi: number;
        }
    >();

    for (const emp of employees) {
      const deptId = emp.departmentId ?? 'unassigned';
      const deptName = emp.department?.name ?? 'Unassigned';
      const entry = deptMap.get(deptId) ?? {
        departmentId: deptId,
        departmentName: deptName,
        employeeCount: 0,
        eligibleCount: 0,
        totalGross: 0,
        totalNet: 0,
        totalEmpPf: 0,
        totalEmpEsi: 0,
        };
      entry.employeeCount += 1;
      const struct = structByEmp.get(emp.id);
      if (emp.payrollEligible && struct) {
        entry.eligibleCount += 1;
        const calc = calculatePayroll({
          grossSalary: Number(struct.grossSalary),
          calendarDays,
          paidDays: calendarDays,
          actualDaysWorked: calendarDays,
          otPay: 0,
          lopDays: 0,
          pfApplicable: struct.pfApplicable,
          esiApplicable: struct.esiApplicable,
          loanRecovery: 0,
          salaryAdvanceRecovery: 0,
          });
        entry.totalGross = Math.round((entry.totalGross + Number(struct.grossSalary)) * 100) / 100;
        entry.totalNet = Math.round((entry.totalNet + calc.netSalary) * 100) / 100;
        entry.totalEmpPf = Math.round((entry.totalEmpPf + calc.empPf) * 100) / 100;
        entry.totalEmpEsi = Math.round((entry.totalEmpEsi + calc.empEsi) * 100) / 100;
        }
      deptMap.set(deptId, entry);
      }

    return Array.from(deptMap.values());
    }

  async getEmployeeBreakup(
    user: AuthenticatedUser,
    periodStartStr = '2026-10-01',
    periodEndStr = '2026-10-31',
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only HR, CEO, or CIO can view employee payroll breakup',
      );
      }
    const periodStart = new Date(`${periodStartStr  }T00:00:00.000Z`);
    const monthStr = periodStartStr.slice(0, 7);

    const employees = await this.prisma.employee.findMany({
      where: { employmentStatus: 'ACTIVE', user: { status: 'ACTIVE'   }   },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        payrollEligible: true,
        department: { select: { name: true   }   },
        designationRef: { select: { name: true   }   },
        designation: true,
        },
      orderBy: { employeeCode: 'asc'   },
      });

    const empIds = employees.map((e) => e.id);
    const structures =
      empIds.length > 0 && this.prisma.salaryStructure?.findMany
        ? await this.prisma.salaryStructure.findMany({
            where: { employeeId: { in: empIds   }   },
            orderBy: [{ effectiveFrom: 'desc'   }, { version: 'desc'   }],
            })
        : [];

    const ledgerRows = this.attendanceLedgerService
      ? await this.attendanceLedgerService.getMonthlyLedger({ month: monthStr   })
      : [];
    const ledgerByEmp = new Map(ledgerRows.map((r) => [r.employeeId, r]));

    return employees.map((e) => {
      const empStructs = structures.filter((s) => s.employeeId === e.id);
      const applicable = empStructs.find(
        (s) => s.isActive && s.effectiveFrom <= periodStart,
      );
      const ledger = ledgerByEmp.get(e.id);
      const calendarDays = ledger?.calendarDays ?? 30;
      const calc = applicable
        ? calculatePayroll({
            grossSalary: Number(applicable.grossSalary),
            calendarDays,
            paidDays: calendarDays,
            actualDaysWorked: ledger
              ? ledger.presentDays + ledger.halfDays * 0.5
              : calendarDays,
            lopDays: ledger?.unpaidLeaveDays ?? 0,
            pfApplicable: applicable.pfApplicable,
            esiApplicable: applicable.esiApplicable,
            otPay: 0,
            loanRecovery: 0,
            salaryAdvanceRecovery: 0,
            })
        : null;

      return {
        employeeId: e.id,
        employeeCode: e.employeeCode,
        name: `${e.firstName  } ${e.lastName  }`.trim(),
        department: e.department?.name ?? null,
        designation: e.designationRef?.name ?? e.designation,
        payrollEligible: e.payrollEligible,
        hasSalaryStructure: Boolean(applicable),
        grossSalary: applicable ? Number(applicable.grossSalary) : null,
        attendance: ledger
          ? {
              presentDays: ledger.presentDays,
              clDays: ledger.paidLeaveDays,
              lopDays: ledger.unpaidLeaveDays,
              holidays: ledger.holidays,
              weeklyOffs: ledger.weeklyOffs,
              calendarDays,
              }
          : null,
        breakup: calc,
        salaryHistory: empStructs.map((s) => ({
          version: s.version,
          grossSalary: Number(s.grossSalary),
          effectiveFrom: s.effectiveFrom,
          isActive: s.isActive,
          })),
        };
      });
    }

  async reversePayment(
    user: AuthenticatedUser,
    paymentId: string,
    dto: {
      amount: number;
      reason: string;
      reference: string;
      idempotencyKey: string;
    },
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can reverse payments');
    }
    if (
      dto.amount <= 0 ||
      !dto.reason?.trim() ||
      !dto.reference?.trim() ||
      !dto.idempotencyKey?.trim()
    ) {
      throw new BadRequestException(
        'Positive amount, reason, reference, and idempotencyKey are required',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.payrollPaymentReversal.findUnique({
        where: { idempotencyKey: dto.idempotencyKey.trim() },
      });
      if (existing) {
        throw new ConflictException('Duplicate payment reversal');
      }

      const payment = await tx.payrollPayment.findUnique({
        where: { id: paymentId },
        include: { reversals: true },
      });
      if (!payment) throw new NotFoundException('Payment not found');

      const reversedSoFar = (payment.reversals ?? []).reduce(
        (sum, r) => sum + Number(r.amount ?? 0),
        0,
      );
      const remaining = Number(payment.amount) - reversedSoFar;
      if (dto.amount > remaining) {
        throw new BadRequestException(
          'Reversal amount exceeds unreversed payment balance',
        );
      }

      const reversal = await tx.payrollPaymentReversal.create({
        data: {
          paymentId,
          amount: dto.amount,
          reason: dto.reason.trim(),
          reference: dto.reference.trim(),
          idempotencyKey: dto.idempotencyKey.trim(),
          reversedById: user.id,
        },
      });

      if (tx.auditLog?.create) {
        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: 'PAYROLL_PAYMENT_REVERSED',
            resource: 'PayrollPayment',
            targetId: paymentId,
            metadata: {
              reversalId: reversal.id,
              amount: dto.amount,
              reason: dto.reason.trim(),
              reference: dto.reference.trim(),
            },
          },
        });
      }

      return reversal;
    });
  }

  async initiatePayslipCorrection(
    user: AuthenticatedUser,
    payslipId: string,
    dto: {
      snapshotJson: Record<string, unknown>;
      reason: string;
      reference: string;
    },
  ) {
    if (user.category !== 'HR') {
      throw new ForbiddenException('Only HR can initiate payslip corrections');
    }
    if (!dto.reason?.trim() || !dto.reference?.trim()) {
      throw new BadRequestException('Correction reason and reference are required');
    }
    return this.prisma.$transaction(async (tx) => {
      const slip = await tx.payslip.findUnique({ where: { id: payslipId } });
      if (!slip) throw new NotFoundException('Payslip not found');

      const latest = await tx.payslipVersion.findFirst({
        where: { payslipId },
        orderBy: { version: 'desc' },
      });
      const nextVersion = (latest?.version ?? 0) + 1;

      const created = await tx.payslipVersion.create({
        data: {
          payslipId,
          version: nextVersion,
          snapshotJson: dto.snapshotJson as any,
          reason: dto.reason.trim(),
          reference: dto.reference.trim(),
          status: 'PENDING',
          createdById: user.id,
          isCurrent: false,
        },
      });

      if (tx.auditLog?.create) {
        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: 'PAYSLIP_CORRECTION_INITIATED',
            resource: 'PayslipVersion',
            targetId: created.id,
            metadata: {
              payslipId,
              version: nextVersion,
              reason: dto.reason.trim(),
              reference: dto.reference.trim(),
            },
          },
        });
      }
      return created;
    });
  }

  async reviewPayslipVersion(
    user: AuthenticatedUser,
    versionId: string,
    dto: { decision: 'APPROVED' | 'REJECTED' },
  ) {
    if (!isTopExecutive(user)) {
      throw new ForbiddenException('Only CEO or CIO can review payslip corrections');
    }
    return this.prisma.$transaction(async (tx) => {
      const ver = await tx.payslipVersion.findUnique({ where: { id: versionId } });
      if (!ver) throw new NotFoundException('Payslip version not found');
      if (ver.status !== 'PENDING') {
        throw new ConflictException('Payslip version already reviewed');
      }
      if (ver.createdById === user.id) {
        throw new ForbiddenException('Cannot self-approve payslip correction');
      }

      if (dto.decision === 'APPROVED') {
        await tx.payslipVersion.updateMany({
          where: { payslipId: ver.payslipId, isCurrent: true },
          data: { isCurrent: false },
        });
      }

      const updated = await tx.payslipVersion.update({
        where: { id: versionId },
        data: {
          status: dto.decision,
          approvedById: user.id,
          approvedAt: new Date(),
          isCurrent: dto.decision === 'APPROVED',
        },
      });

      if (tx.auditLog?.create) {
        await tx.auditLog.create({
          data: {
            userId: user.id,
            action:
              dto.decision === 'APPROVED'
                ? 'PAYSLIP_CORRECTION_APPROVED'
                : 'PAYSLIP_CORRECTION_REJECTED',
            resource: 'PayslipVersion',
            targetId: versionId,
            metadata: { payslipId: ver.payslipId, version: ver.version },
          },
        });
      }
      return updated;
    });
  }

  async listPayslipVersions(user: AuthenticatedUser, payslipId: string) {
    const slip = await this.prisma.payslip.findUnique({
      where: { id: payslipId },
      select: { id: true, employeeId: true },
    });
    if (!slip) throw new NotFoundException('Payslip not found');

    if (user.category === 'EMPLOYEE') {
      const emp = await this.prisma.employee.findUnique({
        where: { userId: user.id },
        select: { id: true },
      });
      if (!emp || emp.id !== slip.employeeId) {
        throw new ForbiddenException('Cannot access another employee payslip versions');
      }
    } else if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Insufficient permissions to view payslip versions');
    }

    return this.prisma.payslipVersion.findMany({
      where: { payslipId },
      orderBy: { version: 'desc' },
    });
  }

  async createQuery(
    user: AuthenticatedUser,
    dto: { payrollRunId?: string; category: string; description: string },
  ) {
    if (user.category !== 'EMPLOYEE') {
      throw new ForbiddenException('Only employees can submit payroll queries');
    }
    if (!dto.category?.trim() || !dto.description?.trim()) {
      throw new BadRequestException('Category and description are required');
    }
    const emp = await this.prisma.employee.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!emp) throw new NotFoundException('Employee profile not found');

    return this.prisma.payrollQuery.create({
      data: {
        employeeId: emp.id,
        payrollRunId: dto.payrollRunId ?? null,
        category: dto.category.trim(),
        description: dto.description.trim(),
        status: 'OPEN',
        messages: {
          create: {
            senderUserId: user.id,
            senderCategory: user.category,
            message: dto.description.trim(),
          },
        },
      },
      include: { messages: true },
    });
  }

  async listQueries(user: AuthenticatedUser) {
    if (user.category === 'EMPLOYEE') {
      const emp = await this.prisma.employee.findUnique({
        where: { userId: user.id },
        select: { id: true },
      });
      if (!emp) return [];
      return this.prisma.payrollQuery.findMany({
        where: { employeeId: emp.id },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
        orderBy: { updatedAt: 'desc' },
      });
    }
    if (user.category === 'HR') {
      return this.prisma.payrollQuery.findMany({
        include: { messages: { orderBy: { createdAt: 'asc' } } },
        orderBy: { updatedAt: 'desc' },
      });
    }
    throw new ForbiddenException('Only Employee (own) or HR can access payroll queries');
  }

  async replyQuery(
    user: AuthenticatedUser,
    queryId: string,
    dto: { message: string },
  ) {
    if (!dto.message?.trim()) {
      throw new BadRequestException('Message cannot be empty');
    }
    const q = await this.prisma.payrollQuery.findUnique({ where: { id: queryId } });
    if (!q) throw new NotFoundException('Payroll query not found');

    if (user.category === 'EMPLOYEE') {
      const emp = await this.prisma.employee.findUnique({
        where: { userId: user.id },
        select: { id: true },
      });
      if (!emp || emp.id !== q.employeeId) {
        throw new ForbiddenException('Cannot reply to another employee query');
      }
    } else if (user.category !== 'HR') {
      throw new ForbiddenException('Only Employee owner or HR can reply to payroll queries');
    }

    return this.prisma.payrollQueryMessage.create({
      data: {
        queryId,
        senderUserId: user.id,
        senderCategory: user.category,
        message: dto.message.trim(),
      },
    });
  }

  async updateQueryStatus(
    user: AuthenticatedUser,
    queryId: string,
    dto: { status: string },
  ) {
    if (user.category !== 'HR') {
      throw new ForbiddenException('Only HR can update payroll query status');
    }
    const validTransitions: Record<string, string[]> = {
      OPEN: ['IN_PROGRESS', 'WAITING_FOR_EMPLOYEE', 'RESOLVED'],
      IN_PROGRESS: ['WAITING_FOR_EMPLOYEE', 'RESOLVED'],
      WAITING_FOR_EMPLOYEE: ['IN_PROGRESS', 'RESOLVED'],
      RESOLVED: ['CLOSED', 'IN_PROGRESS'],
      CLOSED: [],
    };
    const q = await this.prisma.payrollQuery.findUnique({ where: { id: queryId } });
    if (!q) throw new NotFoundException('Payroll query not found');
    const allowed = validTransitions[q.status] ?? [];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Invalid status transition from ${q.status} to ${dto.status}`,
      );
    }
    return this.prisma.payrollQuery.update({
      where: { id: queryId },
      data: { status: dto.status, assignedHrId: user.id },
    });
  }

  async upsertCalendar(
    user: AuthenticatedUser,
    dto: {
      month: number;
      year: number;
      attendanceCutoff: string;
      processingDate: string;
      approvalDeadline: string;
      expectedPaymentDate: string;
    },
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can configure payroll calendar');
    }
    return this.prisma.payrollCalendar.upsert({
      where: { month_year: { month: dto.month, year: dto.year } },
      create: {
        month: dto.month,
        year: dto.year,
        attendanceCutoff: new Date(dto.attendanceCutoff),
        processingDate: new Date(dto.processingDate),
        approvalDeadline: new Date(dto.approvalDeadline),
        expectedPaymentDate: new Date(dto.expectedPaymentDate),
        updatedById: user.id,
      },
      update: {
        attendanceCutoff: new Date(dto.attendanceCutoff),
        processingDate: new Date(dto.processingDate),
        approvalDeadline: new Date(dto.approvalDeadline),
        expectedPaymentDate: new Date(dto.expectedPaymentDate),
        updatedById: user.id,
      },
    });
  }

  async listCalendars(user: AuthenticatedUser) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can view payroll calendar');
    }
    return this.prisma.payrollCalendar.findMany({
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
  }

  async getVariance(user: AuthenticatedUser) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR, CEO, or CIO can view payroll variance');
    }
    const finalizedRuns = await this.prisma.payrollRun.findMany({
      where: { status: { in: ['APPROVED', 'PAID'] } },
      include: { payslips: true },
      orderBy: { periodStart: 'desc' },
      take: 7,
    });
    if (finalizedRuns.length === 0) {
      return {
        currentPeriod: null,
        previousPeriodComparison: null,
        sixPeriodAverageComparison: {
          insufficientHistoricalData: true,
          availablePeriods: 0,
          requiredPeriods: 6,
        },
      };
    }
    const sumNet = (r: (typeof finalizedRuns)[number]) =>
      r.payslips.reduce((s, p) => s + Number(p.netSalary ?? 0), 0);

    const current = finalizedRuns[0];
    const currentNet = sumNet(current);
    const previous = finalizedRuns[1] ?? null;
    const previousNet = previous ? sumNet(previous) : null;
    const history = finalizedRuns.slice(1, 7);

    return {
      currentPeriod: {
        id: current.id,
        periodStart: current.periodStart,
        netTotal: currentNet,
        employeeCount: current.payslips.length,
      },
      previousPeriodComparison: previous
        ? {
            id: previous.id,
            netTotal: previousNet,
            delta: currentNet - (previousNet ?? 0),
          }
        : null,
      sixPeriodAverageComparison:
        history.length < 6
          ? {
              insufficientHistoricalData: true,
              availablePeriods: history.length,
              requiredPeriods: 6,
            }
          : {
              insufficientHistoricalData: false,
              availablePeriods: 6,
              requiredPeriods: 6,
              averageNet:
                Math.round(
                  (history.reduce((s, r) => s + sumNet(r), 0) / 6) * 100,
                ) / 100,
            },
    };
  }
}
