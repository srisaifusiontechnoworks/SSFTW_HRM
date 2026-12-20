import { ConflictException, Injectable } from '@nestjs/common';
import type {
  CalendarDayType,
  HolidayType,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ResolvedCalendarDay {
  date: Date;
  calendarType: CalendarDayType;
  holidayName?: string;
}

@Injectable()
export class LeaveBridgingService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveEffectiveShift(
    employeeId: string,
    date: Date,
  ): Promise<string | null> {
    const assignment = await this.prisma.employeeShiftAssignment.findFirst({
      where: {
        employeeId,
        effectiveFrom: { lte: date },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: date } }],
      },
      orderBy: { effectiveFrom: 'desc' },
    });
    return assignment?.shiftCode ?? null;
  }

  async resolveCalendarDay(
    employeeId: string,
    departmentId: string | null,
    date: Date,
  ): Promise<ResolvedCalendarDay> {
    const holidays = await this.prisma.holidayCalendar.findMany({
      where: {
        date,
        isActive: true,
        OR: [
          { scope: 'EMPLOYEE', employeeId },
          ...(departmentId
            ? [{ scope: 'DEPARTMENT' as const, departmentId }]
            : []),
          { scope: 'COMPANY' },
        ],
      },
    });

    const holiday = this.pickPrecedence(holidays, 'HolidayCalendar');
    if (holiday) {
      const calendarType: CalendarDayType =
        holiday.holidayType === ('PUBLIC' satisfies HolidayType)
          ? 'PUBLIC_HOLIDAY'
          : 'GOVERNMENT_HOLIDAY';
      return { date, calendarType, holidayName: holiday.name };
    }

    const shiftCode = await this.resolveEffectiveShift(employeeId, date);
    const dayOfWeek = date.getUTCDay();

    const weeklyOffs = await this.prisma.weeklyOffRule.findMany({
      where: {
        dayOfWeek,
        isActive: true,
        OR: [
          { scope: 'EMPLOYEE', employeeId },
          ...(departmentId
            ? [{ scope: 'DEPARTMENT' as const, departmentId }]
            : []),
          { scope: 'COMPANY' },
        ],
      },
    });

    const matchingOffs = weeklyOffs.filter(
      (r) => r.shiftCode === null || r.shiftCode === shiftCode,
    );
    const weeklyOff = this.pickShiftPrecedence(matchingOffs, shiftCode);
    if (weeklyOff) {
      return { date, calendarType: 'WEEKLY_OFF' };
    }

    return { date, calendarType: 'WORKING' };
  }

  private pickPrecedence<T extends { scope: string }>(
    rules: T[],
    label: string,
  ): T | null {
    for (const scope of ['EMPLOYEE', 'DEPARTMENT', 'COMPANY'] as const) {
      const scoped = rules.filter((r) => r.scope === scope);
      if (scoped.length > 1) {
        throw new ConflictException(
          `Ambiguous ${label} configuration for scope ${scope}`,
        );
      }
      if (scoped.length === 1) return scoped[0];
    }
    return null;
  }

  private pickShiftPrecedence<
    T extends { scope: string; shiftCode: string | null },
  >(rules: T[], shiftCode: string | null): T | null {
    for (const scope of ['EMPLOYEE', 'DEPARTMENT', 'COMPANY'] as const) {
      const scoped = rules.filter((r) => r.scope === scope);
      if (scoped.length === 0) continue;

      if (shiftCode) {
        const shiftSpecific = scoped.filter((r) => r.shiftCode === shiftCode);
        if (shiftSpecific.length > 1) {
          throw new ConflictException(
            `Ambiguous WeeklyOffRule for scope ${scope} and shift ${shiftCode}`,
          );
        }
        if (shiftSpecific.length === 1) return shiftSpecific[0];
      }

      const generic = scoped.filter((r) => r.shiftCode === null);
      if (generic.length > 1) {
        throw new ConflictException(
          `Ambiguous generic WeeklyOffRule for scope ${scope}`,
        );
      }
      if (generic.length === 1) return generic[0];
    }
    return null;
  }

  /**
   * Checks if any non-working day (weekly off / public / government holiday)
   * inside or adjacent to [startDate, endDate] is bridged by absences on both sides
   * or forms a continuous absence block with surrounding working-day absences.
   */
  private getShiftMidpointUtcMinutes(shiftCode: string | null): number {
    if (process.env.SHIFT_MIDPOINTS_UTC) {
      try {
        const parsed = JSON.parse(process.env.SHIFT_MIDPOINTS_UTC) as Record<
          string,
          number
        >;
        if (shiftCode && typeof parsed[shiftCode] === 'number') {
          return parsed[shiftCode];
        }
      } catch {
        // ignore malformed env override
      }
    }
    if (shiftCode === 'SHIFT_2') {
      return 13 * 60 + 30; // 13:30 UTC (19:00 IST)
    }
    return 7 * 60 + 30; // 07:30 UTC (13:00 IST) default for SHIFT_1 / generic
  }

  private async hasVerifiedHalfDayAttendance(
    employeeId: string,
    date: Date,
    separatingSession: 'FIRST_HALF' | 'SECOND_HALF',
    tx?: Pick<PrismaService, 'leaveRequestDay' | 'attendance'>,
  ): Promise<'WORKED' | 'ABSENT' | 'PENDING_VERIFICATION'> {
    const db = (tx ?? this.prisma) as Partial<PrismaService>;
    if (!db.attendance?.findUnique) {
      return 'PENDING_VERIFICATION';
    }
    const record = await db.attendance.findUnique({
      where: { employeeId_date: { employeeId, date } },
      include: { punches: true },
    });
    if (!record) return 'PENDING_VERIFICATION';
    if (record.status === 'ABSENT') return 'ABSENT';
    if (record.status === 'PRESENT') return 'WORKED';

    if (record.status === 'HALF_DAY') {
      const shiftCode = await this.resolveEffectiveShift(employeeId, date);
      const midpointMinutes = this.getShiftMidpointUtcMinutes(shiftCode);
      const midpoint = new Date(date);
      midpoint.setUTCHours(
        Math.floor(midpointMinutes / 60),
        midpointMinutes % 60,
        0,
        0,
      );

      const times: Date[] = (record.punches ?? []).map((p) => p.punchTime);
      if (times.length === 0 && record.checkIn) {
        times.push(record.checkIn);
      }

      const hasSessionPunch = times.some((t) =>
        separatingSession === 'SECOND_HALF' ? t >= midpoint : t < midpoint,
      );
      return hasSessionPunch ? 'WORKED' : 'PENDING_VERIFICATION';
    }
    return 'PENDING_VERIFICATION';
  }

  async detectBridgedDates(
    employeeId: string,
    departmentId: string | null,
    startDate: Date,
    endDate: Date,
    isHalfDay = false,
    halfDaySession?: 'FIRST_HALF' | 'SECOND_HALF' | null,
    tx?: Pick<PrismaService, 'leaveRequestDay' | 'attendance'>,
    excludeLeaveRequestId?: string,
  ): Promise<{
    days: ResolvedCalendarDay[];
    hasBridging: boolean;
    bridgedDates: Set<string>;
    hasHolidayInCheckedRange: boolean;
    boundaryBridgedDays: ResolvedCalendarDay[];
  }> {
    const requestedDays: ResolvedCalendarDay[] = [];
    const cursor = new Date(startDate);
    while (cursor <= endDate) {
      requestedDays.push(
        await this.resolveCalendarDay(employeeId, departmentId, new Date(cursor)),
      );
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    if (isHalfDay) {
      return {
        days: requestedDays,
        hasBridging: false,
        bridgedDates: new Set<string>(),
        hasHolidayInCheckedRange: false,
        boundaryBridgedDays: [],
      };
    }

    const db = tx ?? this.prisma;
    const hasAttendanceOnDate = async (date: Date): Promise<boolean> => {
      if (!db.attendance?.findUnique) return false;
      const record = await db.attendance.findUnique({
        where: { employeeId_date: { employeeId, date } },
        include: { punches: true },
      });
      if (!record) return false;
      if (record.status === 'PRESENT' || record.status === 'HALF_DAY') {
        return true;
      }
      return record.checkIn !== null || (record.punches?.length ?? 0) > 0;
    };

    const prevDate = new Date(startDate);
    prevDate.setUTCDate(prevDate.getUTCDate() - 1);
    const nextDate = new Date(endDate);
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);

    const prevDay = await this.resolveCalendarDay(
      employeeId,
      departmentId,
      prevDate,
    );
    const nextDay = await this.resolveCalendarDay(
      employeeId,
      departmentId,
      nextDate,
    );

    const bridgedDates = new Set<string>();

    // 1. Internal holidays/weekly-offs surrounded by continuous full-day absence
    for (let i = 1; i < requestedDays.length - 1; i++) {
      if (requestedDays[i].calendarType !== 'WORKING') {
        const prevWorking = requestedDays
          .slice(0, i)
          .filter((d) => d.calendarType === 'WORKING');
        const nextWorking = requestedDays
          .slice(i + 1)
          .filter((d) => d.calendarType === 'WORKING');
        if (prevWorking.length > 0 && nextWorking.length > 0) {
          let broken = false;
          for (const w of [...prevWorking, ...nextWorking]) {
            if (await hasAttendanceOnDate(w.date)) {
              broken = true;
              break;
            }
          }
          if (!broken) {
            bridgedDates.add(requestedDays[i].date.toISOString().slice(0, 10));
          }
        }
      }
    }

    // 2. Boundary holidays (startDate - 1 and endDate + 1): bridged only when
    // continuous full-day absence exists on the other side of the holiday
    const boundaryCandidates: ResolvedCalendarDay[] = [];
    const first = requestedDays[0];
    const last = requestedDays[requestedDays.length - 1];

    const hasFullDayLeaveOn = async (date: Date): Promise<boolean> => {
      if (!db.leaveRequestDay?.findMany) return false;
      const rows = await db.leaveRequestDay.findMany({
        where: {
          date,
          deductionType: { in: ['CL', 'LOP'] },
          quantity: 1,
          leaveRequest: {
            employeeId,
            isHalfDay: false,
            status: { in: ['PENDING', 'APPROVED'] },
            ...(excludeLeaveRequestId
              ? { id: { not: excludeLeaveRequestId } }
              : {}),
          },
        },
        select: { id: true },
      });
      return rows.length > 0;
    };

    const collectBoundaryHolidays = async (
      anchorDate: Date,
      stepDays: -1 | 1,
    ): Promise<ResolvedCalendarDay[]> => {
      const holidays: ResolvedCalendarDay[] = [];
      const cursorDate = new Date(anchorDate);
      for (let step = 0; step < 31; step++) {
        cursorDate.setUTCDate(cursorDate.getUTCDate() + stepDays);
        const resolved = await this.resolveCalendarDay(
          employeeId,
          departmentId,
          new Date(cursorDate),
        );
        if (resolved.calendarType !== 'WORKING') {
          if (await hasAttendanceOnDate(resolved.date)) {
            return [];
          }
          holidays.push(resolved);
        } else {
          if (
            holidays.length > 0 &&
            (await hasFullDayLeaveOn(resolved.date)) &&
            !(await hasAttendanceOnDate(resolved.date))
          ) {
            return holidays;
          }
          return [];
        }
      }
      return [];
    };

    if (
      first &&
      first.calendarType === 'WORKING' &&
      prevDay.calendarType !== 'WORKING' &&
      !(await hasAttendanceOnDate(first.date))
    ) {
      boundaryCandidates.push(
        ...(await collectBoundaryHolidays(startDate, -1)),
      );
    }

    if (
      last &&
      last.calendarType === 'WORKING' &&
      nextDay.calendarType !== 'WORKING' &&
      !(await hasAttendanceOnDate(last.date))
    ) {
      boundaryCandidates.push(...(await collectBoundaryHolidays(endDate, 1)));
    }

    const effectiveHasHolidayInCheckedRange = bridgedDates.size > 0 || boundaryCandidates.length > 0;

    // 3. Duplicate holiday deduction prevention: never deduct the same holiday twice
    const candidateIsoDates = new Set<string>([
      ...bridgedDates,
      ...boundaryCandidates.map((d) => d.date.toISOString().slice(0, 10)),
    ]);

    if (candidateIsoDates.size > 0 && db.leaveRequestDay?.findMany) {
      const candidateDates = Array.from(candidateIsoDates).map(
        (iso) => new Date(`${iso}T00:00:00.000Z`),
      );
      const existingBridged = await db.leaveRequestDay.findMany({
        where: {
          date: { in: candidateDates },
          deductionType: 'BRIDGED_LOP',
          leaveRequest: {
            employeeId,
            status: { in: ['PENDING', 'APPROVED'] },
            ...(excludeLeaveRequestId
              ? { id: { not: excludeLeaveRequestId } }
              : {}),
          },
        },
        select: { date: true },
      });

      const alreadyDeducted = new Set(
        existingBridged.map((d) => d.date.toISOString().slice(0, 10)),
      );
      for (const iso of alreadyDeducted) {
        bridgedDates.delete(iso);
      }
      for (let i = boundaryCandidates.length - 1; i >= 0; i--) {
        const iso = boundaryCandidates[i].date.toISOString().slice(0, 10);
        if (alreadyDeducted.has(iso)) {
          boundaryCandidates.splice(i, 1);
        }
      }
    }

    for (const bd of boundaryCandidates) {
      bridgedDates.add(bd.date.toISOString().slice(0, 10));
    }

    return {
      days: requestedDays,
      hasBridging: bridgedDates.size > 0,
      bridgedDates,
      hasHolidayInCheckedRange: effectiveHasHolidayInCheckedRange,
      boundaryBridgedDays: boundaryCandidates,
    };
  }
}
