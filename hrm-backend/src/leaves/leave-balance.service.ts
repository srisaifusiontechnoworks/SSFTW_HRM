import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type {
  LeaveBalance,
  LeaveLedger,
  LeaveLedgerType,
  Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface RecordLedgerParams {
  employeeId: string;
  year: number;
  month: number;
  transactionType: LeaveLedgerType;
  quantity: number;
  effectiveDate: Date;
  referenceType: string;
  referenceId: string;
  idempotencyKey: string;
  reversedLedgerId?: string;
  remarks?: string;
  createdById?: string;
}

export interface MonthlyLeaveSummary {
  employeeId: string;
  year: number;
  month: number;
  clConsumed: number;
  normalLeaveLop: number;
  bridgedLop: number;
  regularizedLop: number;
  overallNetLop: number;
  unallocatedLegacyLop: number;
  unallocatedLegacyCount: number;
}

/**
 * LeaveBalance Projection Formula (LeaveLedger is the sole source of truth):
 *   entitledCl  = SUM(MONTHLY_CREDIT)
 *   consumedCl  = SUM(|CL_CONSUMPTION|) + SUM(|REGULARIZATION|)
 *   expiredCl   = SUM(|MONTHLY_EXPIRY|)
 *   restoredCl  = SUM(CANCELLATION_REVERSAL) + SUM(CL_RESTORATION)
 *   adjustedCl  = SUM(HR_ADJUSTMENT) (signed)
 *   availableCl = entitledCl - consumedCl - expiredCl + restoredCl + adjustedCl
 *               = SUM(LeaveLedger.quantity) >= 0
 */
@Injectable()
export class LeaveBalanceService {
  constructor(private readonly prisma: PrismaService) {}

  async getMonthlyLeaveSummary(
    employeeId: string,
    year: number,
    month: number,
  ): Promise<MonthlyLeaveSummary> {
    const monthStart = new Date(Date.UTC(year, month - 1, 1));
    const monthEnd = new Date(Date.UTC(year, month, 0));

    const [balance, allocAgg, absences] = await Promise.all([
      this.prisma.leaveBalance.findUnique({
        where: { employeeId_year_month: { employeeId, year, month } },
        select: { consumedCl: true, restoredCl: true },
      }),
      this.prisma.leaveRequestAllocation.aggregate({
        where: {
          year,
          month,
          leaveRequest: { employeeId, status: 'APPROVED' },
        },
        _sum: { lopDays: true, bridgedDays: true },
      }),
      this.prisma.uninformedAbsence.findMany({
        where: {
          employeeId,
          decision: 'MARK_LOP',
          startDate: { lte: monthEnd },
          endDate: { gte: monthStart },
        },
        include: { days: true },
      }),
    ]);

    const clConsumed = Math.max(
      0,
      Math.round(
        (Number(balance?.consumedCl ?? 0) - Number(balance?.restoredCl ?? 0)) *
          100,
      ) / 100,
    );
    const normalLeaveLop =
      Math.round(Number(allocAgg._sum.lopDays ?? 0) * 100) / 100;
    const bridgedLop =
      Math.round(Number(allocAgg._sum.bridgedDays ?? 0) * 100) / 100;

    let regularizedLopRaw = 0;
    let unallocatedLegacyLopRaw = 0;
    let unallocatedLegacyCount = 0;
    for (const a of absences) {
      if (a.days && a.days.length > 0) {
        for (const d of a.days) {
          if (
            d.date.getUTCFullYear() === year &&
            d.date.getUTCMonth() + 1 === month
          ) {
            regularizedLopRaw += Number(d.lopDays);
          }
        }
      } else if (a.startDate.getTime() === a.endDate.getTime()) {
        if (
          a.startDate.getUTCFullYear() === year &&
          a.startDate.getUTCMonth() + 1 === month
        ) {
          regularizedLopRaw += Number(a.lopDays);
        }
      } else {
        // Legacy multi-day records without child days are reported separately as unallocated
        unallocatedLegacyLopRaw += Number(a.lopDays);
        unallocatedLegacyCount += 1;
      }
    }

    const regularizedLop = Math.round(regularizedLopRaw * 100) / 100;
    const unallocatedLegacyLop =
      Math.round(unallocatedLegacyLopRaw * 100) / 100;
    const overallNetLop =
      Math.round((normalLeaveLop + regularizedLop) * 100) / 100;

    return {
      employeeId,
      year,
      month,
      clConsumed,
      normalLeaveLop,
      bridgedLop,
      regularizedLop,
      overallNetLop,
      unallocatedLegacyLop,
      unallocatedLegacyCount,
    };
  }

  async ensureAndLockBalance(
    tx: Prisma.TransactionClient,
    employeeId: string,
    year: number,
    month: number,
  ): Promise<LeaveBalance> {
    await tx.$executeRaw`
      INSERT INTO "LeaveBalance" ("id", "employeeId", "year", "month", "entitledCl", "consumedCl", "expiredCl", "restoredCl", "adjustedCl", "createdAt", "updatedAt")
      VALUES (gen_random_uuid()::text, ${employeeId}, ${year}, ${month}, 0, 0, 0, 0, 0, NOW(), NOW())
      ON CONFLICT ("employeeId", "year", "month") DO NOTHING
    `;

    const rows = await tx.$queryRaw<LeaveBalance[]>`
      SELECT * FROM "LeaveBalance"
      WHERE "employeeId" = ${employeeId} AND "year" = ${year} AND "month" = ${month}
      FOR UPDATE
    `;
    return rows[0];
  }

  async getAvailableCl(
    tx: Prisma.TransactionClient,
    employeeId: string,
    year: number,
    month: number,
  ): Promise<number> {
    const balance = await this.ensureAndLockBalance(tx, employeeId, year, month);
    return (
      Number(balance.entitledCl) -
      Number(balance.consumedCl) -
      Number(balance.expiredCl) +
      Number(balance.restoredCl) +
      Number(balance.adjustedCl)
    );
  }

  async recordLedgerEntry(
    tx: Prisma.TransactionClient,
    params: RecordLedgerParams,
  ): Promise<{ ledger: LeaveLedger; balance: LeaveBalance; deduplicated: boolean }> {
    const existing = await tx.leaveLedger.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    });
    if (existing) {
      const balance = await this.ensureAndLockBalance(
        tx,
        params.employeeId,
        params.year,
        params.month,
      );
      return { ledger: existing, balance, deduplicated: true };
    }

    if (params.reversedLedgerId) {
      const orig = await tx.leaveLedger.findUnique({
        where: { id: params.reversedLedgerId },
      });
      if (!orig || orig.transactionType !== 'CL_CONSUMPTION') {
        throw new BadRequestException(
          'Compensation must reference a valid CL_CONSUMPTION ledger entry',
        );
      }
      if (
        orig.employeeId !== params.employeeId ||
        orig.year !== params.year ||
        orig.month !== params.month ||
        Math.abs(Number(orig.quantity)) !== Math.abs(params.quantity)
      ) {
        throw new BadRequestException(
          'Compensation employee, period, and quantity must match the original CL_CONSUMPTION',
        );
      }
      const alreadyReversed = await tx.leaveLedger.findUnique({
        where: { reversedLedgerId: params.reversedLedgerId },
      });
      if (alreadyReversed) {
        throw new ConflictException('Original consumption has already been compensated');
      }
    }

    const balance = await this.ensureAndLockBalance(
      tx,
      params.employeeId,
      params.year,
      params.month,
    );

    const currentAvailable =
      Number(balance.entitledCl) -
      Number(balance.consumedCl) -
      Number(balance.expiredCl) +
      Number(balance.restoredCl) +
      Number(balance.adjustedCl);

    if (currentAvailable + params.quantity < 0) {
      throw new BadRequestException(
        `Insufficient CL balance for ${params.year}-${String(params.month).padStart(2, '0')}`,
      );
    }

    const ledger = await tx.leaveLedger.create({
      data: {
        employeeId: params.employeeId,
        year: params.year,
        month: params.month,
        transactionType: params.transactionType,
        quantity: params.quantity,
        effectiveDate: params.effectiveDate,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        reversedLedgerId: params.reversedLedgerId ?? null,
        idempotencyKey: params.idempotencyKey,
        remarks: params.remarks ?? null,
        createdById: params.createdById ?? null,
      },
    });

    const updateData = this.computeProjectionDelta(
      params.transactionType,
      params.quantity,
    );

    const updatedBalance = await tx.leaveBalance.update({
      where: { id: balance.id },
      data: updateData,
    });

    return { ledger, balance: updatedBalance, deduplicated: false };
  }

  private computeProjectionDelta(
    type: LeaveLedgerType,
    quantity: number,
  ): Prisma.LeaveBalanceUpdateInput {
    switch (type) {
      case 'MONTHLY_CREDIT':
        return { entitledCl: { increment: quantity } };
      case 'CL_CONSUMPTION':
      case 'REGULARIZATION':
        return { consumedCl: { increment: Math.abs(quantity) } };
      case 'MONTHLY_EXPIRY':
        return { expiredCl: { increment: Math.abs(quantity) } };
      case 'CANCELLATION_REVERSAL':
      case 'CL_RESTORATION':
        return { restoredCl: { increment: quantity } };
      case 'HR_ADJUSTMENT':
        return { adjustedCl: { increment: quantity } };
    }
  }

  async reconcileBalance(
    tx: Prisma.TransactionClient,
    employeeId: string,
    year: number,
    month: number,
  ): Promise<LeaveBalance> {
    const balance = await this.ensureAndLockBalance(tx, employeeId, year, month);
    const entries = await tx.leaveLedger.findMany({
      where: { employeeId, year, month },
    });

    let entitledCl = 0;
    let consumedCl = 0;
    let expiredCl = 0;
    let restoredCl = 0;
    let adjustedCl = 0;

    for (const entry of entries) {
      const qty = Number(entry.quantity);
      switch (entry.transactionType) {
        case 'MONTHLY_CREDIT':
          entitledCl += qty;
          break;
        case 'CL_CONSUMPTION':
        case 'REGULARIZATION':
          consumedCl += Math.abs(qty);
          break;
        case 'MONTHLY_EXPIRY':
          expiredCl += Math.abs(qty);
          break;
        case 'CANCELLATION_REVERSAL':
        case 'CL_RESTORATION':
          restoredCl += qty;
          break;
        case 'HR_ADJUSTMENT':
          adjustedCl += qty;
          break;
      }
    }

    return tx.leaveBalance.update({
      where: { id: balance.id },
      data: { entitledCl, consumedCl, expiredCl, restoredCl, adjustedCl },
    });
  }

  async getEmployeeBalance(employeeId: string, year: number, month: number) {
    const [balance, pendingAgg, approvedAgg] = await Promise.all([
      this.prisma.leaveBalance.findUnique({
        where: { employeeId_year_month: { employeeId, year, month } },
      }),
      this.prisma.leaveRequestAllocation.aggregate({
        where: {
          year,
          month,
          leaveRequest: { employeeId, status: 'PENDING' },
        },
        _sum: { clDays: true },
      }),
      this.prisma.leaveRequestAllocation.aggregate({
        where: {
          year,
          leaveRequest: { employeeId, status: 'APPROVED' },
        },
        _sum: { clDays: true, lopDays: true },
      }),
    ]);

    const reservedCl = Number(pendingAgg._sum.clDays ?? 0);
    const totalLeaveDaysTaken =
      Number(approvedAgg._sum.clDays ?? 0) +
      Number(approvedAgg._sum.lopDays ?? 0);

    if (!balance) {
      return {
        employeeId,
        year,
        month,
        entitledCl: 0,
        consumedCl: 0,
        expiredCl: 0,
        restoredCl: 0,
        adjustedCl: 0,
        availableCl: 0,
        reservedCl,
        effectiveAvailableCl: 0,
        totalLeaveDaysTaken,
      };
    }
    const availableCl =
      Number(balance.entitledCl) -
      Number(balance.consumedCl) -
      Number(balance.expiredCl) +
      Number(balance.restoredCl) +
      Number(balance.adjustedCl);
    return {
      employeeId,
      year,
      month,
      entitledCl: Number(balance.entitledCl),
      consumedCl: Math.max(
        0,
        Math.round(
          (Number(balance.consumedCl) - Number(balance.restoredCl)) * 100,
        ) / 100,
      ),
      expiredCl: Number(balance.expiredCl),
      restoredCl: Number(balance.restoredCl),
      adjustedCl: Number(balance.adjustedCl),
      availableCl,
      reservedCl,
      effectiveAvailableCl: Math.max(0, availableCl - reservedCl),
      totalLeaveDaysTaken,
    };
  }
}
