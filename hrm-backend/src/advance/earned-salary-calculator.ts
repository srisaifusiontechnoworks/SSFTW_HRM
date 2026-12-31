import { BadRequestException } from '@nestjs/common';

export interface SalaryBasisProvider {
  getMonthlySalaryBasis(
    employeeId: string,
    salaryComponent: string,
    asOfDate: string,
  ): Promise<number | null>;
}

export interface AttendanceAdapter {
  getMonthAttendanceSummary(
    employeeId: string,
    asOfDate: string,
  ): Promise<{
    scheduledWorkingDays: number;
    fullDaysPresent: number;
    halfDaysPresent: number;
  } | null>;
}

export interface EarnedSalaryInput {
  monthlySalaryBasis: number;
  scheduledWorkingDays: number;
  fullDaysPresent: number;
  halfDaysPresent: number;
  approvedLeaveDays: number;
  salaryComponent: string;
  applicationDate: string;
}

export interface EarnedSalaryBreakdown {
  salaryComponent: string;
  applicationDate: string;
  monthlySalaryBasis: number;
  scheduledWorkingDays: number;
  fullDaysPresent: number;
  halfDaysPresent: number;
  approvedLeaveDays: number;
  eligibleEarnedDays: number;
  earnedSalary: number;
}

export function calculateEarnedSalary(
  input: EarnedSalaryInput,
): EarnedSalaryBreakdown {
  if (input.monthlySalaryBasis <= 0) {
    throw new BadRequestException(
      'Monthly salary basis must be greater than zero',
    );
  }
  if (input.scheduledWorkingDays <= 0) {
    throw new BadRequestException(
      'Scheduled working days must be greater than zero',
    );
  }
  if (
    input.fullDaysPresent < 0 ||
    input.halfDaysPresent < 0 ||
    input.approvedLeaveDays < 0
  ) {
    throw new BadRequestException('Attendance and leave days cannot be negative');
  }

  const rawWorked = input.fullDaysPresent + input.halfDaysPresent * 0.5;
  const eligibleEarnedDays = Math.max(0, rawWorked - input.approvedLeaveDays);
  const earnedSalary =
    Math.round(
      input.monthlySalaryBasis *
        (eligibleEarnedDays / input.scheduledWorkingDays) *
        100,
    ) / 100;

  return {
    salaryComponent: input.salaryComponent,
    applicationDate: input.applicationDate,
    monthlySalaryBasis: input.monthlySalaryBasis,
    scheduledWorkingDays: input.scheduledWorkingDays,
    fullDaysPresent: input.fullDaysPresent,
    halfDaysPresent: input.halfDaysPresent,
    approvedLeaveDays: input.approvedLeaveDays,
    eligibleEarnedDays,
    earnedSalary,
  };
}
