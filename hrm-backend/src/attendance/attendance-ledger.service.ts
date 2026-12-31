<<<<<<< HEAD
import { Injectable, Optional } from '@nestjs/common';
=======
import { BadRequestException, Injectable } from '@nestjs/common';
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
import { PrismaService } from '../prisma/prisma.service.js';
import { AttendanceCalculationService } from './attendance-calculation.service.js';
import { ShiftResolutionService } from './shift-resolution.service.js';
import { SundayWorkService } from './sunday-work.service.js';

export interface DailyLedgerRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string | null;
  designationName: string | null;
  workDate: string;
  shiftCode: string | null;
  shiftName: string | null;
  scheduledStart: string | null;
  actualCheckIn: string | null;
  actualCheckOut: string | null;
  scheduledMinutes: number;
  actualWorkingMinutes: number;
  lateCheckInMinutes: number | null;
  breakMinutes: number;
  status: string;
  calendarContext: 'WORKING_DAY' | 'HOLIDAY' | 'WEEKLY_OFF' | 'APPROVED_SUNDAY_WORK';
  holidayName: string | null;
  leaveContext: {
    id: string;
    leaveType: string;
    isHalfDay: boolean;
    halfDaySession: string | null;
    isPaid: boolean | null;
  } | null;
  verificationStatus: 'VERIFIED' | 'UNVERIFIED';
  lockStatus: 'UNLOCKED';
  version: number;
  correctionReference: string | null;
  sourcePunchCount: number;
}

export interface MonthlyLedgerRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string | null;
  designationName: string | null;
  month: string;
  calendarDays: number;
  scheduledWorkingDays: number;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  holidays: number;
  weeklyOffs: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  missingPunchOrIncompleteDays: number;
  verifiedCount: number;
  unverifiedCount: number;
  lockedCount: number;
  unlockedCount: number;
  totalScheduledMinutes: number;
  totalActualWorkingMinutes: number;
  correctionCount: number;
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

@Injectable()
export class AttendanceLedgerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sundayWorkService: SundayWorkService,
    @Optional()
    private readonly shiftResolutionService?: ShiftResolutionService,
    @Optional()
    private readonly attendanceCalculationService?: AttendanceCalculationService,
  ) {}

  async getDailyLedger(params: {
    date: string;
    departmentId?: string;
    employeeId?: string;
    status?: string;
  }): Promise<DailyLedgerRow[]> {
    const workDate = new Date(`${params.date}T00:00:00.000Z`);

    const [records, holiday, leaves] = await Promise.all([
      this.prisma.attendance.findMany({
        where: {
          date: workDate,
          ...(params.employeeId ? { employeeId: params.employeeId } : {}),
          ...(params.status ? { status: params.status as never } : {}),
          ...(params.departmentId
            ? { employee: { departmentId: params.departmentId } }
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
              designation: true,
            },
          },
          punches: { select: { id: true } },
        },
        orderBy: { employee: { employeeCode: 'asc' } },
      }),
      this.prisma.holidayCalendar.findFirst({
        where: { date: workDate, scope: 'COMPANY' },
        select: { name: true },
      }),
      this.prisma.leaveRequest.findMany({
        where: {
          status: 'APPROVED',
          startDate: { lte: workDate },
          endDate: { gte: workDate },
        },
        select: {
          id: true,
          employeeId: true,
          leaveType: true,
          isHalfDay: true,
          halfDaySession: true,
        },
      }),
    ]);

    const leaveByEmp = new Map(leaves.map((l) => [l.employeeId, l]));
    const isSunday = workDate.getUTCDay() === 0;

    const rows: DailyLedgerRow[] = [];
    for (const r of records) {
      let calendarContext: DailyLedgerRow['calendarContext'] = 'WORKING_DAY';
      if (holiday) {
        calendarContext = 'HOLIDAY';
      } else if (isSunday) {
        const approvedSun =
          await this.sundayWorkService.isSundayWorkApprovedForEmployee(
            workDate,
            r.employee.departmentId,
          );
        calendarContext = approvedSun ? 'APPROVED_SUNDAY_WORK' : 'WEEKLY_OFF';
      }

      const lv = leaveByEmp.get(r.employeeId);
      const isPaid = lv ? lv.leaveType !== 'LWP' : null;
      const workingMinutes =
        r.checkIn && r.checkOut
          ? Math.max(0, Math.round((r.checkOut.getTime() - r.checkIn.getTime()) / 60000))
          : 0;

      const lateInfo =
        this.shiftResolutionService && this.attendanceCalculationService
          ? await this.attendanceCalculationService.computeDisplayLateForRecord(
              this.shiftResolutionService,
              r.employeeId,
              r.checkIn,
              r.status,
              r.notes ?? null,
            )
          : {
              shiftCode: null,
              shiftName: null,
              scheduledStart: null,
              scheduledMinutes: null,
              lateCheckInMinutes: null,
            };

      rows.push({
        employeeId: r.employee.id,
        employeeCode: r.employee.employeeCode,
        employeeName: `${r.employee.firstName} ${r.employee.lastName}`.trim(),
        departmentName: r.employee.department?.name ?? null,
        designationName: r.employee.designation ?? null,
        workDate: params.date,
        shiftCode: lateInfo.shiftCode,
        shiftName: lateInfo.shiftName,
        scheduledStart: lateInfo.scheduledStart,
        actualCheckIn: r.checkIn ? r.checkIn.toISOString() : null,
        actualCheckOut: r.checkOut ? r.checkOut.toISOString() : null,
        scheduledMinutes: lateInfo.scheduledMinutes ?? 540,
        actualWorkingMinutes: workingMinutes,
        lateCheckInMinutes: lateInfo.lateCheckInMinutes,
        breakMinutes: 0,
        status: r.status,
        calendarContext,
        holidayName: holiday?.name ?? null,
        leaveContext: lv
          ? {
              id: lv.id,
              leaveType: lv.leaveType,
              isHalfDay: lv.isHalfDay,
              halfDaySession: lv.halfDaySession ?? null,
              isPaid,
            }
          : null,
        verificationStatus: r.checkIn && r.checkOut ? 'VERIFIED' : 'UNVERIFIED',
        lockStatus: 'UNLOCKED',
        version: 1,
        correctionReference: null,
        sourcePunchCount: r.punches.length,
      });
    }

    return rows;
  }

  async getMonthlyLedger(params: {
    month: string; // YYYY-MM
    departmentId?: string;
    employeeId?: string;
  }): Promise<MonthlyLedgerRow[]> {
    const [yearStr, monthStr] = params.month.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const totalCalendarDays = daysInMonth(year, month);
    const startDate = new Date(Date.UTC(year, month - 1, 1));
    const endDate = new Date(Date.UTC(year, month - 1, totalCalendarDays));

    const [employees, records, holidays, leaves] = await Promise.all([
      this.prisma.employee.findMany({
        where: {
          user: { status: 'ACTIVE' },
          ...(params.employeeId ? { id: params.employeeId } : {}),
          ...(params.departmentId ? { departmentId: params.departmentId } : {}),
        },
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          departmentId: true,
          department: { select: { name: true } },
          designation: true,
        },
        orderBy: { employeeCode: 'asc' },
      }),
      this.prisma.attendance.findMany({
        where: {
          date: { gte: startDate, lte: endDate },
          ...(params.employeeId ? { employeeId: params.employeeId } : {}),
          ...(params.departmentId
            ? { employee: { departmentId: params.departmentId } }
            : {}),
        },
      }),
      this.prisma.holidayCalendar.findMany({
        where: { date: { gte: startDate, lte: endDate }, scope: 'COMPANY' },
        select: { date: true },
      }),
      this.prisma.leaveRequest.findMany({
        where: {
          status: 'APPROVED',
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
        select: {
          id: true,
          employeeId: true,
          leaveType: true,
          startDate: true,
          endDate: true,
          durationDays: true,
          clDays: true,
          lopDays: true,
          isHalfDay: true,
          days: {
            select: {
              year: true,
              month: true,
              date: true,
              deductionType: true,
              quantity: true,
            },
          },
        },
      }),
    ]);

    const holidayCount = holidays.length;
    let sundayCount = 0;
    for (let d = 1; d <= totalCalendarDays; d++) {
      if (new Date(Date.UTC(year, month - 1, d)).getUTCDay() === 0) {
        sundayCount++;
      }
    }
    const scheduledWorkingDays = Math.max(
      0,
      totalCalendarDays - sundayCount - holidayCount,
    );

    return employees.map((emp) => {
      const empRecs = records.filter((r) => r.employeeId === emp.id);
      const empLeaves = leaves.filter((l) => l.employeeId === emp.id);

      const presentDays = empRecs.filter(
        (r) => r.status === 'PRESENT' || r.status === 'LATE',
      ).length;
      const absentDays = empRecs.filter((r) => r.status === 'ABSENT').length;
      const halfDays = empRecs.filter((r) => r.status === 'HALF_DAY').length;
      const missingPunchOrIncompleteDays = empRecs.filter(
        (r) => !r.checkIn || !r.checkOut,
      ).length;
      const verifiedCount = empRecs.filter(
        (r) => r.checkIn && r.checkOut,
      ).length;
      const unverifiedCount = empRecs.length - verifiedCount;
      const totalActualWorkingMinutes = empRecs.reduce(
        (sum, r) =>
          sum +
          (r.checkIn && r.checkOut
            ? Math.max(0, Math.round((r.checkOut.getTime() - r.checkIn.getTime()) / 60000))
            : 0),
        0,
      );
      const correctionCount = 0;
      const seenPaidKeys = new Set<string>();
      const seenUnpaidKeys = new Set<string>();
      const isSingleMonth = (l: any) =>
        (!l.startDate || l.startDate >= startDate) &&
        (!l.endDate || l.endDate <= endDate);

      for (const l of empLeaves) {
        const allDays: any[] = Array.isArray((l as any).days) ? (l as any).days : [];
        if (
          allDays.length > 0 &&
          (l.clDays !== null && l.clDays !== undefined ||
            l.lopDays !== null && l.lopDays !== undefined)
        ) {
          const totalCl = allDays
            .filter((d) => d.deductionType === 'CL')
            .reduce((s, d) => s + Number(d.quantity ?? 0), 0);
          const totalLop = allDays
            .filter((d) => d.deductionType === 'LOP')
            .reduce((s, d) => s + Number(d.quantity ?? 0), 0);
          const expectedCl = Number(l.clDays ?? 0);
          const expectedLop = Number(l.lopDays ?? 0);
          if (
            Math.abs(totalCl - expectedCl) > 0.001 ||
            Math.abs(totalLop - expectedLop) > 0.001
          ) {
            throw new BadRequestException(
              `Partially incomplete day-level leave allocation for LeaveRequest ${l.id ?? 'unknown'} (employee ${emp.employeeCode}, month ${params.month}).`,
            );
          }
        }
      }

      const paidLeaveDays = empLeaves.reduce((sum, l) => {
        const allDays: any[] = Array.isArray((l as any).days) ? (l as any).days : [];
        if (allDays.length > 0) {
          const monthDays = allDays.filter(
            (d) =>
              (d.year === undefined || d.year === year) &&
              (d.month === undefined || d.month === month),
          );
          let add = 0;
          for (const d of monthDays) {
            if (d.deductionType !== 'CL') continue;
            const key = `${d.date instanceof Date ? d.date.toISOString().slice(0, 10) : String(d.date)}:CL`;
            if (!seenPaidKeys.has(key)) {
              seenPaidKeys.add(key);
              add += Number(d.quantity ?? 0);
            }
          }
          return sum + add;
        }
        if (!isSingleMonth(l)) {
          throw new BadRequestException(
            `Incomplete day-level leave allocation for cross-month approved LeaveRequest ${l.id ?? 'unknown'} (employee ${emp.employeeCode}, month ${params.month}).`,
          );
        }
        if (l.clDays !== null && l.clDays !== undefined) {
          return sum + Number(l.clDays);
        }
        return l.leaveType !== 'LWP' ? sum + Number(l.durationDays ?? 0) : sum;
      }, 0);
      let historicalClDays = 0;
      for (const r of empRecs) {
        if (
          r.status === 'ON_LEAVE' &&
          typeof (r as { notes?: string | null }).notes === 'string' &&
          (r as { notes?: string | null }).notes?.includes('(CL)')
        ) {
          const dateStr =
            r.date instanceof Date
              ? r.date.toISOString().slice(0, 10)
              : String(r.date).slice(0, 10);
          const key = `${dateStr}:CL`;
          if (!seenPaidKeys.has(key)) {
            seenPaidKeys.add(key);
            historicalClDays += 1;
          }
        }
      }
      const totalPaidLeaveDays = paidLeaveDays + historicalClDays;

      const unpaidLeaveDays = empLeaves.reduce((sum, l) => {
        const allDays: any[] = Array.isArray((l as any).days) ? (l as any).days : [];
        if (allDays.length > 0) {
          const monthDays = allDays.filter(
            (d) =>
              (d.year === undefined || d.year === year) &&
              (d.month === undefined || d.month === month),
          );
          let add = 0;
          for (const d of monthDays) {
            if (d.deductionType !== 'LOP') continue;
            const key = `${d.date instanceof Date ? d.date.toISOString().slice(0, 10) : String(d.date)}:LOP`;
            if (!seenUnpaidKeys.has(key)) {
              seenUnpaidKeys.add(key);
              add += Number(d.quantity ?? 0);
            }
          }
          return sum + add;
        }
        if (!isSingleMonth(l)) {
          throw new BadRequestException(
            `Incomplete day-level leave allocation for cross-month approved LeaveRequest ${l.id ?? 'unknown'} (employee ${emp.employeeCode}, month ${params.month}).`,
          );
        }
        if (l.lopDays !== null && l.lopDays !== undefined) {
          return sum + Number(l.lopDays);
        }
        return l.leaveType === 'LWP' ? sum + Number(l.durationDays ?? 0) : sum;
      }, 0);

      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        employeeName: `${emp.firstName} ${emp.lastName}`.trim(),
        departmentName: emp.department?.name ?? null,
        designationName: emp.designation ?? null,
        month: params.month,
        calendarDays: totalCalendarDays,
        scheduledWorkingDays,
        presentDays,
        absentDays,
        halfDays,
        holidays: holidayCount,
        weeklyOffs: sundayCount,
        paidLeaveDays: totalPaidLeaveDays,
        unpaidLeaveDays,
        missingPunchOrIncompleteDays,
        verifiedCount,
        unverifiedCount,
        lockedCount: 0,
        unlockedCount: empRecs.length,
        totalScheduledMinutes: scheduledWorkingDays * 540,
        totalActualWorkingMinutes,
        correctionCount,
      };
    });
  }

  async getEmployeePeriodSummary(params: {
    employeeId: string;
    from: Date;
    to: Date;
  }): Promise<{
    scheduledWorkingDays: number;
    fullDaysPresent: number;
    halfDaysPresent: number;
    approvedLeaveDays: number;
    holidays: number;
    weeklyOffs: number;
    cutoffDate: string;
  }> {
    const start = new Date(
      Date.UTC(params.from.getUTCFullYear(), params.from.getUTCMonth(), params.from.getUTCDate()),
    );
    const end = new Date(
      Date.UTC(params.to.getUTCFullYear(), params.to.getUTCMonth(), params.to.getUTCDate()),
    );

    const [records, holidays, sundayApprovals] = await Promise.all([
      this.prisma.attendance.findMany({
        where: {
          employeeId: params.employeeId,
          date: { gte: start, lte: end },
        },
        select: { date: true, status: true },
      }),
      this.prisma.holidayCalendar.findMany({
        where: { date: { gte: start, lte: end }, scope: 'COMPANY' },
        select: { date: true },
      }),
      this.prisma.sundayWorkProposal
        ? this.prisma.sundayWorkProposal.findMany({
            where: {
              employeeId: params.employeeId,
              date: { gte: start, lte: end },
              status: 'APPROVED',
            },
            select: { date: true },
          })
        : Promise.resolve([]),
    ]);

    const attByDate = new Map(
      records.map((r) => [r.date.toISOString().slice(0, 10), r.status]),
    );
    const holidaySet = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));
    const approvedSundaySet = new Set(
      sundayApprovals.map((s) => s.date.toISOString().slice(0, 10)),
    );

    let scheduledWorkingDays = 0;
    let fullDaysPresent = 0;
    let halfDaysPresent = 0;
    let approvedLeaveDays = 0;
    let holidayCount = 0;
    let weeklyOffs = 0;

    for (
      let cursor = new Date(start);
      cursor <= end;
      cursor = new Date(cursor.getTime() + 86_400_000)
    ) {
      const dateStr = cursor.toISOString().slice(0, 10);
      const status = attByDate.get(dateStr);

      if (holidaySet.has(dateStr)) {
        holidayCount++;
        continue;
      }

      const isSunday = cursor.getUTCDay() === 0;
      if (isSunday && !approvedSundaySet.has(dateStr)) {
        weeklyOffs++;
        continue;
      }

      scheduledWorkingDays++;
      if (status === 'PRESENT') {
        fullDaysPresent++;
      } else if (status === 'HALF_DAY') {
        halfDaysPresent++;
      } else if (status === 'ON_LEAVE') {
        approvedLeaveDays++;
      }
    }

    return {
      scheduledWorkingDays,
      fullDaysPresent,
      halfDaysPresent,
      approvedLeaveDays,
      holidays: holidayCount,
      weeklyOffs,
      cutoffDate: end.toISOString().slice(0, 10),
    };
  }
}
