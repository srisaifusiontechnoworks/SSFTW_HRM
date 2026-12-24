import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import {
  AttendanceStatus,
  PunchSource,
  PunchType,
  SundayWorkScope,
  SundayWorkStatus,
  UserCategory,
  UserStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface NormalizedPunchEvent {
  employeeId?: string;
  employeeCode?: string;
  punchTime: Date;
  punchType: PunchType;
  source: PunchSource;
  deviceId?: string;
  notes?: string;
}

export function normalizeUtcDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

@Injectable()
export class AttendanceIngestionService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Device-independent punch ingestion used by manual check-in/out, CSV import,
   * and future biometric (e.g. ZKTeco) adapters.
   */
  async ingestPunch(event: NormalizedPunchEvent, actor?: AuthenticatedUser) {
    if (!event.employeeId && !event.employeeCode) {
      throw new BadRequestException('employeeId or employeeCode is required');
    }

    if (Number.isNaN(event.punchTime.getTime())) {
      throw new BadRequestException('Valid punchTime is required');
    }

    const employee = await this.prisma.employee.findUnique({
      where: event.employeeId
        ? { id: event.employeeId }
        : { employeeCode: event.employeeCode },
      select: {
        id: true,
        employeeCode: true,
        departmentId: true,
        user: {
          select: {
            status: true,
          },
        },
      },
    });

    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (actor?.category === UserCategory.SUPERVISOR) {
      const scopeIds = actor.departmentScopeIds ?? [];
      if (
        scopeIds.length === 0 ||
        !employee.departmentId ||
        !scopeIds.includes(employee.departmentId)
      ) {
        throw new ForbiddenException(
          'Access denied outside assigned department scope',
        );
      }
    }

    if (employee.user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException(
        'Cannot record attendance for an INACTIVE or SUSPENDED employee',
      );
    }

    const dateOnly = normalizeUtcDate(event.punchTime);
    const isSunday = dateOnly.getUTCDay() === 0;

    return this.prisma.$transaction(async (tx) => {
      let isUnexpectedSundayPunch = false;
      if (isSunday && tx.sundayWorkProposal?.findFirst) {
        const approvedSunday = await tx.sundayWorkProposal.findFirst({
          where: {
            date: dateOnly,
            status: SundayWorkStatus.APPROVED,
            OR: [
              { scope: SundayWorkScope.ALL_EMPLOYEES },
              ...(employee.departmentId
                ? [
                    {
                      scope: SundayWorkScope.SELECTED_DEPARTMENTS,
                      departments: { some: { departmentId: employee.departmentId } },
                    },
                  ]
                : []),
            ],
          },
          select: { id: true },
        });
        isUnexpectedSundayPunch = !approvedSunday;
      } else if (isSunday) {
        isUnexpectedSundayPunch = true;
      }
      let attendance = await tx.attendance.findUnique({
        where: {
          employeeId_date: {
            employeeId: employee.id,
            date: dateOnly,
          },
        },
      });

      const existingExactPunch = await tx.attendancePunch.findUnique({
        where: {
          employeeId_punchTime_punchType: {
            employeeId: employee.id,
            punchTime: event.punchTime,
            punchType: event.punchType,
          },
        },
      });

      if (existingExactPunch) {
        throw new ConflictException('Duplicate attendance punch');
      }

      const allowRepeatedDev = process.env.NODE_ENV !== 'production';

      if (event.punchType === PunchType.CHECK_IN) {
        if (attendance?.checkIn && (!allowRepeatedDev || !attendance.checkOut)) {
          throw new ConflictException(
            'Employee has already checked in for this date',
          );
        }

        if (!attendance) {
          attendance = await tx.attendance.create({
            data: {
              employeeId: employee.id,
              date: dateOnly,
              checkIn: event.punchTime,
              status: AttendanceStatus.PRESENT,
              ...(isUnexpectedSundayPunch
                ? {
                    isUnexpectedSundayPunch: true,
                    notes:
                      event.notes ??
                      '[Unexpected Sunday Punch - Review Required]',
                  }
                : {}),
            },
          });
        } else {
          attendance = await tx.attendance.update({
            where: { id: attendance.id },
            data: {
              checkOut: null,
              ...(isUnexpectedSundayPunch ? { isUnexpectedSundayPunch: true } : {}),
            },
          });
        }
      } else {
        if (
          !attendance ||
          !attendance.checkIn ||
          (allowRepeatedDev && attendance.checkOut)
        ) {
          throw new BadRequestException(
            'Cannot check out without a valid check-in for this date',
          );
        }

        if (event.punchTime < attendance.checkIn) {
          throw new BadRequestException(
            'Check-out time cannot be earlier than check-in time',
          );
        }

        attendance = await tx.attendance.update({
          where: { id: attendance.id },
          data: { checkOut: event.punchTime },
        });
      }

      const punch = await tx.attendancePunch.create({
        data: {
          attendanceId: attendance.id,
          employeeId: employee.id,
          punchTime: event.punchTime,
          punchType: event.punchType,
          source: event.source,
          deviceId: event.deviceId ?? null,
          notes: event.notes ?? null,
        },
      });

      return { attendance, punch };
    });
  }
}
