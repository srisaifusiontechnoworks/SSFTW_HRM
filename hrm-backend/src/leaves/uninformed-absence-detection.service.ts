import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  EmploymentStatus,
  UninformedAbsenceSource,
  UninformedAbsenceStatus,
  UserCategory,
  UserStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function toIstDateString(instant: Date): string {
  const ist = new Date(instant.getTime() + IST_OFFSET_MS);
  return ist.toISOString().slice(0, 10);
}

export function computeShiftMidpointUtc(
  businessDateStr: string,
  startTime: string,
  endTime: string,
  isOvernight: boolean,
): Date | null {
  const startMatch = /^(\d{2}):(\d{2})$/.exec(startTime.trim());
  const endMatch = /^(\d{2}):(\d{2})$/.exec(endTime.trim());
  if (!startMatch || !endMatch) return null;

  const startHour = Number(startMatch[1]);
  const startMin = Number(startMatch[2]);
  const endHour = Number(endMatch[1]);
  const endMin = Number(endMatch[2]);
  if (
    startHour > 23 ||
    startMin > 59 ||
    endHour > 23 ||
    endMin > 59
  ) {
    return null;
  }

  const startIstMs = Date.parse(
    `${businessDateStr}T${startMatch[1]}:${startMatch[2]}:00.000+05:30`,
  );
  let endIstMs = Date.parse(
    `${businessDateStr}T${endMatch[1]}:${endMatch[2]}:00.000+05:30`,
  );
  if (Number.isNaN(startIstMs) || Number.isNaN(endIstMs)) return null;

  if (isOvernight || endIstMs <= startIstMs) {
    endIstMs += 24 * 60 * 60 * 1000;
  }

  return new Date(startIstMs + (endIstMs - startIstMs) / 2);
}

@Injectable()
export class UninformedAbsenceDetectionService {
  private readonly logger = new Logger(UninformedAbsenceDetectionService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('*/15 * * * *', { timeZone: 'Asia/Kolkata' })
  async handleScheduledDetection() {
    return this.detectMidpointAbsences(new Date());
  }

  async detectMidpointAbsences(now: Date = new Date()) {
    const businessDateStr = toIstDateString(now);
    const businessDate = new Date(`${businessDateStr}T00:00:00.000Z`);

    const employees = await this.prisma.employee.findMany({
      where: {
        employmentStatus: EmploymentStatus.ACTIVE,
        user: { status: UserStatus.ACTIVE },
      },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        departmentId: true,
        assignedHrId: true,
        assignedHr: {
          select: {
            id: true,
            category: true,
            status: true,
          },
        },
      },
    });

    const defaultShift = await this.prisma.shiftDefinition.findFirst({
      where: { isDefault: true, isActive: true },
      select: {
        id: true,
        startTime: true,
        endTime: true,
        isOvernight: true,
      },
    });

    let createdCount = 0;
    let dismissedCount = 0;
    let skippedCount = 0;

    for (const emp of employees) {
      const assignment = await this.prisma.shiftAssignmentRecord.findFirst({
        where: {
          employeeId: emp.id,
          isActive: true,
          effectiveFrom: { lte: businessDate },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: businessDate } }],
        },
        orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
        select: {
          shift: {
            select: {
              id: true,
              startTime: true,
              endTime: true,
              isOvernight: true,
              isActive: true,
            },
          },
        },
      });

      const shift = assignment?.shift?.isActive
        ? assignment.shift
        : defaultShift;

      if (!shift) {
        skippedCount++;
        this.logger.debug(
          `Skipping uninformed absence detection for ${emp.employeeCode} on ${businessDateStr}: no active or default shift`,
        );
        continue;
      }

      const midpoint = computeShiftMidpointUtc(
        businessDateStr,
        shift.startTime,
        shift.endTime,
        shift.isOvernight,
      );
      if (!midpoint) {
        skippedCount++;
        this.logger.warn(
          `Invalid shift timing for ${emp.employeeCode} (${shift.startTime}-${shift.endTime})`,
        );
        continue;
      }

      if (now < midpoint) {
        continue;
      }

      const exemptionReason = await this.findExemptionReason(
        emp.id,
        emp.departmentId,
        businessDate,
      );

      const result = await this.prisma.$transaction(async (tx) => {
        if (typeof tx.$executeRaw === 'function') {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`uninformed-absence-detect:${emp.id}:${businessDateStr}`}))`;
        }

        const existing = await tx.uninformedAbsence.findFirst({
          where: {
            employeeId: emp.id,
            startDate: { lte: businessDate },
            endDate: { gte: businessDate },
            status: {
              in: [
                UninformedAbsenceStatus.PENDING,
                UninformedAbsenceStatus.RESOLVED,
              ],
            },
          },
          select: { id: true, status: true },
        });

        if (exemptionReason) {
          if (existing?.status === UninformedAbsenceStatus.PENDING) {
            await tx.uninformedAbsence.update({
              where: { id: existing.id },
              data: {
                status: UninformedAbsenceStatus.DISMISSED,
                dismissalReason: exemptionReason,
                decidedAt: now,
              },
            });
            return 'dismissed' as const;
          }
          return 'skipped' as const;
        }

        if (existing) {
          return 'skipped' as const;
        }

        const hrValid =
          emp.assignedHr &&
          emp.assignedHr.category === UserCategory.HR &&
          emp.assignedHr.status === UserStatus.ACTIVE;

        const routingStatus = hrValid ? 'SENT' : 'FAILED';
        const routingError = hrValid
          ? null
          : emp.assignedHrId
            ? 'Assigned HR user is inactive or not in HR category'
            : 'No primary Assigned HR configured for employee';

        const absence = await tx.uninformedAbsence.create({
          data: {
            employeeId: emp.id,
            startDate: businessDate,
            endDate: businessDate,
            status: UninformedAbsenceStatus.PENDING,
            source: UninformedAbsenceSource.AUTO_MIDPOINT,
            investigationReason: `No check-in punch by shift midpoint (${businessDateStr})`,
            shiftId: shift.id,
            midpointAt: midpoint,
            routingStatus,
            routingError,
          },
        });

        if (hrValid && emp.assignedHr && tx.notificationOutbox?.create) {
          await tx.notificationOutbox.create({
            data: {
              recipientUserId: emp.assignedHr.id,
              eventType: 'UNINFORMED_ABSENCE_PENDING',
              channel: 'IN_APP',
              idempotencyKey: `UNINFORMED_ABSENCE:${absence.id}:${emp.assignedHr.id}`,
              payload: {
                absenceId: absence.id,
                employeeId: emp.id,
                employeeCode: emp.employeeCode,
                employeeName: `${emp.firstName} ${emp.lastName}`.trim(),
                absenceDate: businessDateStr,
                midpointAt: midpoint.toISOString(),
              },
            },
          });
        }

        return 'created' as const;
      });

      if (result === 'created') createdCount++;
      else if (result === 'dismissed') dismissedCount++;
      else skippedCount++;
    }

    return {
      businessDate: businessDateStr,
      createdCount,
      dismissedCount,
      skippedCount,
    };
  }

  private async findExemptionReason(
    employeeId: string,
    departmentId: string | null,
    businessDate: Date,
  ): Promise<string | null> {
    const attendance = await this.prisma.attendance.findFirst({
      where: {
        employeeId,
        date: businessDate,
      },
      select: { checkIn: true, status: true },
    });
    if (
      attendance &&
      (attendance.checkIn !== null ||
        attendance.status === 'PRESENT' ||
        attendance.status === 'LATE' ||
        attendance.status === 'HALF_DAY')
    ) {
      return 'Valid attendance or check-in recorded';
    }

    const attReq = await this.prisma.attendanceRequest.findFirst({
      where: {
        employeeId,
        date: businessDate,
        status: { in: ['PENDING', 'APPROVED'] },
      },
      select: { id: true, status: true },
    });
    if (attReq) {
      return `Attendance regularization request is ${attReq.status}`;
    }

    const leaveDay = await this.prisma.leaveRequestDay.findFirst({
      where: {
        date: businessDate,
        leaveRequest: {
          employeeId,
          status: { in: ['PENDING', 'APPROVED'] },
        },
      },
      select: {
        leaveRequest: { select: { status: true } },
      },
    });
    if (leaveDay) {
      return `Leave request is ${leaveDay.leaveRequest.status}`;
    }

    if (this.prisma.holidayCalendar?.findFirst) {
      const holiday = await this.prisma.holidayCalendar.findFirst({
        where: {
          date: businessDate,
          OR: [
            { employeeId },
            ...(departmentId ? [{ departmentId }] : []),
            { employeeId: null, departmentId: null },
          ],
        },
        select: { name: true },
      });
      if (holiday) {
        return `Company holiday: ${holiday.name}`;
      }
    }

    return null;
  }
}
