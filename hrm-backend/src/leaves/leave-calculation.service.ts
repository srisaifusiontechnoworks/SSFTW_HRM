import { Injectable } from '@nestjs/common';
import type {
  CalendarDayType,
  LeaveDeductionType,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LeaveBridgingService } from './leave-bridging.service.js';

export interface CalculatedDay {
  date: Date;
  year: number;
  month: number;
  calendarType: CalendarDayType;
  deductionType: LeaveDeductionType;
  quantity: number;
  isBridged: boolean;
}

export interface MonthlyAllocation {
  year: number;
  month: number;
  clDays: number;
  lopDays: number;
  bridgedDays: number;
}

export interface LeaveCalculationResult {
  durationDays: number;
  clDays: number;
  lopDays: number;
  bridgedDays: number;
  days: CalculatedDay[];
  allocations: MonthlyAllocation[];
  bridgingReason: string | null;
}

@Injectable()
export class LeaveCalculationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bridgingService: LeaveBridgingService,
  ) {}

  async calculateLeave(
    employeeId: string,
    departmentId: string | null,
    startDate: Date,
    endDate: Date,
    isHalfDay: boolean,
    availableClByMonth: Map<string, number>,
    halfDaySession?: 'FIRST_HALF' | 'SECOND_HALF' | null,
    tx?: Pick<PrismaService, 'leaveRequestDay' | 'attendance'>,
    excludeLeaveRequestId?: string,
  ): Promise<LeaveCalculationResult> {
    const {
      days: calendarDays,
      hasBridging,
      bridgedDates,
      hasHolidayInCheckedRange,
      boundaryBridgedDays,
    } = await this.bridgingService.detectBridgedDates(
      employeeId,
      departmentId,
      startDate,
      endDate,
      isHalfDay,
      halfDaySession,
      tx,
      excludeLeaveRequestId,
    );

    const calculatedDays: CalculatedDay[] = [];
    const remainingCl = new Map(availableClByMonth);

    for (const calDay of calendarDays) {
      const iso = calDay.date.toISOString().slice(0, 10);
      const year = calDay.date.getUTCFullYear();
      const month = calDay.date.getUTCMonth() + 1;
      const key = `${year}-${month}`;

      if (calDay.calendarType !== 'WORKING') {
        if (bridgedDates.has(iso)) {
          calculatedDays.push({
            date: calDay.date,
            year,
            month,
            calendarType: calDay.calendarType,
            deductionType: 'BRIDGED_LOP',
            quantity: 1,
            isBridged: true,
          });
        } else {
          calculatedDays.push({
            date: calDay.date,
            year,
            month,
            calendarType: calDay.calendarType,
            deductionType: 'NONE',
            quantity: 0,
            isBridged: false,
          });
        }
        continue;
      }

      const qty = isHalfDay ? 0.5 : 1;
      if (hasBridging) {
        // Bridged continuous full-day absence: zero CL consumed, entire period is LOP
        calculatedDays.push({
          date: calDay.date,
          year,
          month,
          calendarType: calDay.calendarType,
          deductionType: 'LOP',
          quantity: qty,
          isBridged: false,
        });
        continue;
      }

      const avail = remainingCl.get(key) ?? 0;
      if (avail >= qty) {
        remainingCl.set(key, avail - qty);
        calculatedDays.push({
          date: calDay.date,
          year,
          month,
          calendarType: calDay.calendarType,
          deductionType: 'CL',
          quantity: qty,
          isBridged: false,
        });
      } else if (avail > 0) {
        remainingCl.set(key, 0);
        calculatedDays.push(
          {
            date: calDay.date,
            year,
            month,
            calendarType: calDay.calendarType,
            deductionType: 'CL',
            quantity: avail,
            isBridged: false,
          },
          {
            date: calDay.date,
            year,
            month,
            calendarType: calDay.calendarType,
            deductionType: 'LOP',
            quantity: qty - avail,
            isBridged: false,
          },
        );
      } else {
        calculatedDays.push({
          date: calDay.date,
          year,
          month,
          calendarType: calDay.calendarType,
          deductionType: 'LOP',
          quantity: qty,
          isBridged: false,
        });
      }
    }

    for (const bd of boundaryBridgedDays) {
      calculatedDays.push({
        date: bd.date,
        year: bd.date.getUTCFullYear(),
        month: bd.date.getUTCMonth() + 1,
        calendarType: bd.calendarType,
        deductionType: 'BRIDGED_LOP',
        quantity: 1,
        isBridged: true,
      });
    }
    calculatedDays.sort((a, b) => a.date.getTime() - b.date.getTime());

    const allocMap = new Map<string, MonthlyAllocation>();
    let clDays = 0;
    let lopDays = 0;
    let bridgedDays = 0;
    let durationDays = 0;

    for (const d of calculatedDays) {
      if (d.deductionType !== 'BRIDGED_LOP') {
        durationDays += d.quantity;
      }
      const key = `${d.year}-${d.month}`;
      const alloc = allocMap.get(key) ?? {
        year: d.year,
        month: d.month,
        clDays: 0,
        lopDays: 0,
        bridgedDays: 0,
      };

      if (d.deductionType === 'CL') {
        clDays += d.quantity;
        alloc.clDays += d.quantity;
      } else if (d.deductionType === 'LOP') {
        lopDays += d.quantity;
        alloc.lopDays += d.quantity;
      } else if (d.deductionType === 'BRIDGED_LOP') {
        lopDays += d.quantity;
        bridgedDays += d.quantity;
        alloc.lopDays += d.quantity;
        alloc.bridgedDays += d.quantity;
      }
      allocMap.set(key, alloc);
    }

    return {
      durationDays,
      clDays,
      lopDays,
      bridgedDays,
      days: calculatedDays,
      allocations: Array.from(allocMap.values()),
      bridgingReason: hasBridging
        ? 'Continuous absence bridged across weekly off or holiday; CL not consumed'
        : null,
    };
  }

  /**
   * Payroll integration contract:
   * Preserves 31 (no CL), 29.5 (half-day CL), 29 (full-day CL) salary-day base
   * separately from additional LOP and bridged days.
   */
  async getPayrollLeaveSummary(
    employeeId: string,
    year: number,
    month: number,
  ) {
    const balance = await this.prisma.leaveBalance.findUnique({
      where: { employeeId_year_month: { employeeId, year, month } },
    });
    const policy = await this.prisma.leavePolicy.findFirst({
      where: { isActive: true },
      orderBy: { effectiveFrom: 'desc' },
    });

    const noClDays = policy ? Number(policy.noClSalaryDays) : 31;
    const halfClDays = policy ? Number(policy.halfDayClSalaryDays) : 29.5;
    const fullClDays = policy ? Number(policy.fullDayClSalaryDays) : 29;

    const consumedCl = balance ? Number(balance.consumedCl) : 0;
    let salaryDayBase = noClDays;
    if (consumedCl > 0 && consumedCl <= 0.5) {
      salaryDayBase = halfClDays;
    } else if (consumedCl > 0.5) {
      salaryDayBase = fullClDays;
    }

    const allocations = await this.prisma.leaveRequestAllocation.findMany({
      where: {
        year,
        month,
        leaveRequest: { employeeId, status: 'APPROVED' },
      },
    });

    const approvedLopDays = allocations.reduce(
      (sum, a) => sum + Number(a.lopDays),
      0,
    );
    const bridgedHolidayLopDays = allocations.reduce(
      (sum, a) => sum + Number(a.bridgedDays),
      0,
    );

    return {
      employeeId,
      year,
      month,
      entitledCl: balance ? Number(balance.entitledCl) : 0,
      consumedCl,
      expiredCl: balance ? Number(balance.expiredCl) : 0,
      restoredCl: balance ? Number(balance.restoredCl) : 0,
      salaryDayBase,
      approvedLopDays,
      bridgedHolidayLopDays,
    };
  }
}
