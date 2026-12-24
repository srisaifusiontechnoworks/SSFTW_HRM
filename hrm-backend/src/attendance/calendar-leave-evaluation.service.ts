import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AttendanceCalculationResult } from './attendance-calculation.service.js';
import type { ResolvedShiftContext } from './shift-resolution.service.js';
import { SundayWorkService } from './sunday-work.service.js';

export type CalendarDayType =
  | 'WORKING_DAY'
  | 'HOLIDAY'
  | 'WEEKLY_OFF'
  | 'APPROVED_SUNDAY_WORK';

export interface CalendarLeaveEvaluationResult {
  workDate: string | null;
  calendarDayType: CalendarDayType;
  holiday: { id: string; name: string; holidayType: string } | null;
  sundayWorkApproved: boolean;
  overtimeEligible: boolean;
  leave: {
    id: string;
    leaveTypeCode: string;
    leaveTypeName: string;
    isHalfDay: boolean;
    halfDaySession: string | null;
  } | null;
  effectiveOutcome:
    | 'HOLIDAY'
    | 'WEEKLY_OFF'
    | 'ON_LEAVE'
    | 'HALF_DAY_LEAVE'
    | 'WORKING_DAY_ATTENDANCE';
  needsHrReview: boolean;
  flags: string[];
}

@Injectable()
export class CalendarAndLeaveEvaluationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sundayWorkService: SundayWorkService,
  ) {}

  async evaluate(
    shiftContext: ResolvedShiftContext,
    calculation: AttendanceCalculationResult,
  ): Promise<CalendarLeaveEvaluationResult> {
    if (!shiftContext.workDate) {
      return {
        workDate: null,
        calendarDayType: 'WORKING_DAY',
        holiday: null,
        sundayWorkApproved: false,
        overtimeEligible: false,
        leave: null,
        effectiveOutcome: 'WORKING_DAY_ATTENDANCE',
        needsHrReview: calculation.needsHrReview,
        flags: [...calculation.exceptions],
      };
    }

    const workDate = shiftContext.workDate;
    const workDateStr = workDate.toISOString().slice(0, 10);
    const flags: string[] = [...calculation.exceptions];

    const holiday = await this.prisma.holidayCalendar.findFirst({
      where: { date: workDate, scope: 'COMPANY' },
      select: { id: true, name: true, holidayType: true },
    });

    const isSunday = workDate.getUTCDay() === 0;
    let sundayWorkApproved = false;
    if (isSunday && !holiday) {
      sundayWorkApproved = await this.sundayWorkService.isSundayWorkApprovedForEmployee(
        workDate,
        shiftContext.employee.departmentId,
      );
    }

    let calendarDayType: CalendarDayType = 'WORKING_DAY';
    if (holiday) {
      calendarDayType = 'HOLIDAY';
      flags.push('APPROVED_COMPANY_HOLIDAY');
    } else if (isSunday) {
      if (sundayWorkApproved) {
        calendarDayType = 'APPROVED_SUNDAY_WORK';
        flags.push('APPROVED_SUNDAY_WORKING');
      } else {
        calendarDayType = 'WEEKLY_OFF';
        flags.push('DEFAULT_SUNDAY_WEEKLY_OFF');
      }
    }

    const approvedLeave = await this.prisma.leaveRequest.findFirst({
      where: {
        employeeId: shiftContext.employee.id,
        status: 'APPROVED',
        startDate: { lte: workDate },
        endDate: { gte: workDate },
      },
    });

    const leaveInfo = approvedLeave
      ? {
          id: approvedLeave.id,
          leaveTypeCode: approvedLeave.leaveType,
          leaveTypeName: approvedLeave.leaveType,
          isHalfDay: approvedLeave.isHalfDay,
          halfDaySession: approvedLeave.halfDaySession ?? null,
        }
      : null;

    const hasRecordedPunches = Boolean(
      calculation.actualCheckIn || calculation.actualCheckOut,
    );

    if (leaveInfo && !leaveInfo.isHalfDay && hasRecordedPunches) {
      flags.push('LEAVE_PUNCH_CONFLICT_HR_REVIEW');
    }

    let effectiveOutcome: CalendarLeaveEvaluationResult['effectiveOutcome'] =
      'WORKING_DAY_ATTENDANCE';
    if (calendarDayType === 'HOLIDAY') {
      effectiveOutcome = 'HOLIDAY';
    } else if (calendarDayType === 'WEEKLY_OFF') {
      effectiveOutcome = 'WEEKLY_OFF';
    } else if (leaveInfo) {
      effectiveOutcome = leaveInfo.isHalfDay ? 'HALF_DAY_LEAVE' : 'ON_LEAVE';
    }

    const needsHrReview =
      calculation.needsHrReview || flags.includes('LEAVE_PUNCH_CONFLICT_HR_REVIEW');

    return {
      workDate: workDateStr,
      calendarDayType,
      holiday,
      sundayWorkApproved,
      overtimeEligible: calendarDayType === 'APPROVED_SUNDAY_WORK',
      leave: leaveInfo,
      effectiveOutcome,
      needsHrReview,
      flags: Array.from(new Set(flags)),
    };
  }
}
