import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { LeaveBalanceService } from './leave-balance.service.js';

@Injectable()
export class LeaveEntitlementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balanceService: LeaveBalanceService,
  ) {}

  async isProbationEligible(employeeId: string, asOfDate: Date): Promise<boolean> {
    const latest = await this.prisma.probationEligibilityHistory.findFirst({
      where: { employeeId, effectiveFrom: { lte: asOfDate } },
      orderBy: [{ effectiveFrom: 'desc' }, { changedAt: 'desc' }],
    });
    return latest ? latest.eligible : true; // Default: probationary employees are CL-eligible
  }

  async creditMonthlyEntitlement(
    employeeId: string,
    year: number,
    month: number,
    actorId?: string,
  ) {
    const effectiveDate = new Date(Date.UTC(year, month - 1, 1));
    const eligible = await this.isProbationEligible(employeeId, effectiveDate);
    if (!eligible) {
      return { credited: false, reason: 'CEO_PROBATION_INELIGIBLE' };
    }

    const policy = await this.prisma.leavePolicy.findFirst({
      where: {
        isActive: true,
        effectiveFrom: { lte: effectiveDate },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: effectiveDate } }],
      },
      orderBy: { effectiveFrom: 'desc' },
    });
    const entitlement = policy ? Number(policy.monthlyClEntitlement) : 1;

    return this.prisma.$transaction(async (tx) => {
      const result = await this.balanceService.recordLedgerEntry(tx, {
        employeeId,
        year,
        month,
        transactionType: 'MONTHLY_CREDIT',
        quantity: entitlement,
        effectiveDate,
        referenceType: 'MONTHLY_ENTITLEMENT',
        referenceId: `${employeeId}:${year}-${month}`,
        idempotencyKey: `MONTHLY_CREDIT:${employeeId}:${year}-${month}`,
        remarks: `Monthly CL entitlement for ${year}-${String(month).padStart(2, '0')}`,
        createdById: actorId,
      });
      return { credited: !result.deduplicated, ...result };
    });
  }

  async expireMonthlyUnusedCl(
    employeeId: string,
    year: number,
    month: number,
    actorId?: string,
  ) {
    const effectiveDate = new Date(Date.UTC(year, month, 0)); // Last day of month
    return this.prisma.$transaction(async (tx) => {
      const available = await this.balanceService.getAvailableCl(
        tx,
        employeeId,
        year,
        month,
      );
      if (available <= 0) {
        return { expired: false, expiredAmount: 0 };
      }
      const result = await this.balanceService.recordLedgerEntry(tx, {
        employeeId,
        year,
        month,
        transactionType: 'MONTHLY_EXPIRY',
        quantity: -available,
        effectiveDate,
        referenceType: 'MONTHLY_EXPIRY',
        referenceId: `${employeeId}:${year}-${month}`,
        idempotencyKey: `MONTHLY_EXPIRY:${employeeId}:${year}-${month}`,
        remarks: `Month-end CL expiry for ${year}-${String(month).padStart(2, '0')}`,
        createdById: actorId,
      });
      return { expired: !result.deduplicated, expiredAmount: available, ...result };
    });
  }
}
