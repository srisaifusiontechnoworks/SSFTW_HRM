import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export type ShiftResolutionStatus = 'RESOLVED' | 'UNASSIGNED' | 'AMBIGUOUS';

export interface ResolvedShiftContext {
  status: ShiftResolutionStatus;
  reason?: string;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    departmentId: string | null;
  };
  originalTimestamp: Date;
  workDate: Date | null;
  assignmentSource: 'INDIVIDUAL' | 'DEFAULT' | null;
  assignment: {
    id: string;
    effectiveFrom: Date;
    effectiveTo: Date | null;
  } | null;
  shift: {
    id: string;
    code: string;
    name: string;
    shiftType: string;
    startTime: string;
    endTime: string;
    isOvernight: boolean;
    paidBreakMinutes: number;
  } | null;
}

function normalizeUtcDate(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function addUtcDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function formatUtcHHMM(d: Date): string {
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

@Injectable()
export class ShiftResolutionService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveForPunch(
    employeeId: string,
    punchTimestamp: Date,
  ): Promise<ResolvedShiftContext> {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        departmentId: true,
      },
    });
    if (!employee) {
      throw new NotFoundException(`Employee ${employeeId} not found`);
    }

    const punchDate = normalizeUtcDate(punchTimestamp);
    const previousDate = addUtcDays(punchDate, -1);
    const punchHHMM = formatUtcHHMM(punchTimestamp);

    // Check if punch belongs to an overnight shift that started on previousDate
    const prevCandidate = await this.resolveForWorkDate(employeeId, previousDate);
    if (
      prevCandidate.status === 'RESOLVED' &&
      prevCandidate.shift?.isOvernight &&
      punchHHMM <= prevCandidate.shift.endTime
    ) {
      return {
        status: 'RESOLVED',
        employee,
        originalTimestamp: punchTimestamp,
        workDate: previousDate,
        assignmentSource: prevCandidate.assignmentSource,
        assignment: prevCandidate.assignment,
        shift: prevCandidate.shift,
      };
    }

    const currentCandidate = await this.resolveForWorkDate(employeeId, punchDate);
    return {
      status: currentCandidate.status,
      reason: currentCandidate.reason,
      employee,
      originalTimestamp: punchTimestamp,
      workDate: currentCandidate.status === 'RESOLVED' ? punchDate : null,
      assignmentSource: currentCandidate.assignmentSource,
      assignment: currentCandidate.assignment,
      shift: currentCandidate.shift,
    };
  }

  private async resolveForWorkDate(employeeId: string, workDate: Date) {
    const assignments = await this.prisma.shiftAssignmentRecord.findMany({
      where: {
        employeeId,
        isActive: true,
        effectiveFrom: { lte: workDate },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: workDate } }],
      },
      include: { shift: true },
    });

    if (assignments.length > 1) {
      return {
        status: 'AMBIGUOUS' as const,
        reason: 'Multiple active shift assignments found for work date',
        assignmentSource: null,
        assignment: null,
        shift: null,
      };
    }

    if (assignments.length === 1) {
      const a = assignments[0];
      if (!a.shift.isActive) {
        return {
          status: 'UNASSIGNED' as const,
          reason: 'Assigned shift definition is inactive',
          assignmentSource: null,
          assignment: null,
          shift: null,
        };
      }
      return {
        status: 'RESOLVED' as const,
        assignmentSource: 'INDIVIDUAL' as const,
        assignment: {
          id: a.id,
          effectiveFrom: a.effectiveFrom,
          effectiveTo: a.effectiveTo,
        },
        shift: {
          id: a.shift.id,
          code: a.shift.code,
          name: a.shift.name,
          shiftType: a.shift.shiftType,
          startTime: a.shift.startTime,
          endTime: a.shift.endTime,
          isOvernight: a.shift.isOvernight,
          paidBreakMinutes: a.shift.paidBreakMinutes,
        },
      };
    }

    const defaults = await this.prisma.shiftDefinition.findMany({
      where: { isDefault: true, isActive: true },
    });

    if (defaults.length > 1) {
      return {
        status: 'AMBIGUOUS' as const,
        reason: 'Multiple active default shifts configured',
        assignmentSource: null,
        assignment: null,
        shift: null,
      };
    }

    if (defaults.length === 1) {
      const s = defaults[0];
      return {
        status: 'RESOLVED' as const,
        assignmentSource: 'DEFAULT' as const,
        assignment: null,
        shift: {
          id: s.id,
          code: s.code,
          name: s.name,
          shiftType: s.shiftType,
          startTime: s.startTime,
          endTime: s.endTime,
          isOvernight: s.isOvernight,
          paidBreakMinutes: s.paidBreakMinutes,
        },
      };
    }

    return {
      status: 'UNASSIGNED' as const,
      reason: 'No individual or default shift assigned',
      assignmentSource: null,
      assignment: null,
      shift: null,
    };
  }
}
