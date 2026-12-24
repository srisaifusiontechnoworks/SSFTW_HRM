import { Injectable } from '@nestjs/common';
import type { AttendanceCalculationResult } from './attendance-calculation.service.js';
import type { CalendarLeaveEvaluationResult } from './calendar-leave-evaluation.service.js';
import type { ResolvedShiftContext } from './shift-resolution.service.js';

export interface OvertimeIntegrationPayload {
  employeeId: string;
  workDate: string | null;
  shiftCode: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  actualCheckIn: string | null;
  actualCheckOut: string | null;
  actualWorkingMinutes: number | null;
  calendarDayType: CalendarLeaveEvaluationResult['calendarDayType'];
  sundayWorkApproved: boolean;
  isOvertimeEligibleInput: boolean;
  ineligibilityReasons: string[];
}

@Injectable()
export class OvertimeEligibilityService {
  prepareOvertimeInput(
    shiftContext: ResolvedShiftContext,
    calculation: AttendanceCalculationResult,
    calendarLeave: CalendarLeaveEvaluationResult,
  ): OvertimeIntegrationPayload {
    const reasons: string[] = [];

    if (calculation.status !== 'PRESENT') {
      reasons.push(`ATTENDANCE_STATUS_${calculation.status}`);
    }
    if (!calculation.actualCheckIn || !calculation.actualCheckOut) {
      reasons.push('MISSING_CHECK_IN_OR_CHECK_OUT');
    }
    if (calendarLeave.calendarDayType === 'WEEKLY_OFF') {
      reasons.push('SUNDAY_WEEKLY_OFF_NOT_DECLARED_WORKING');
    }
    if (calendarLeave.calendarDayType === 'HOLIDAY') {
      reasons.push('APPROVED_COMPANY_HOLIDAY');
    }
    if (calendarLeave.effectiveOutcome === 'ON_LEAVE') {
      reasons.push('APPROVED_FULL_DAY_LEAVE');
    }

    return {
      employeeId: shiftContext.employee.id,
      workDate: calendarLeave.workDate,
      shiftCode: shiftContext.shift?.code ?? null,
      scheduledStartTime: shiftContext.shift?.startTime ?? null,
      scheduledEndTime: shiftContext.shift?.endTime ?? null,
      actualCheckIn: calculation.actualCheckIn,
      actualCheckOut: calculation.actualCheckOut,
      actualWorkingMinutes: calculation.actualWorkingMinutes,
      calendarDayType: calendarLeave.calendarDayType,
      sundayWorkApproved: calendarLeave.sundayWorkApproved,
      isOvertimeEligibleInput: reasons.length === 0,
      ineligibilityReasons: reasons,
    };
  }
}
