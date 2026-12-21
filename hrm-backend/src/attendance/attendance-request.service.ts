import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import {
  AttendanceRequestStatus,
  AttendanceRequestType,
  AttendanceStatus,
  PunchSource,
  PunchType,
  UserCategory,
} from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CeoDecisionDto,
  CreateAttendanceRequestDto,
  ListAttendanceRequestsQueryDto,
  ProposeAttendanceCorrectionDto,
} from './dto/attendance-request.dto.js';

@Injectable()
export class AttendanceRequestService {
  constructor(private readonly prisma: PrismaService) {}

  private parseDateOnly(dateStr: string): Date {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      throw new BadRequestException('Date must be in YYYY-MM-DD format');
    }
    const parsed = new Date(`${dateStr}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('Invalid date');
    }
    return parsed;
  }

  private parseOptionalTimestamp(
    value: string | null | undefined,
    fieldName: string,
  ): Date | null | undefined {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`Invalid ${fieldName} timestamp`);
    }
    return parsed;
  }

  private async notifyCategoryUsers(
    category: UserCategory,
    type: string,
    referenceId: string,
    title: string,
    body: string,
  ) {
    try {
      const users = await this.prisma.user.findMany({
        where: { category, isActive: true },
        select: { id: true },
      });
      if (users.length === 0) return;

      const targetUrl = `/attendance?tab=regularization&requestId=${referenceId}`;
      const existing = await this.prisma.inAppNotification.findMany({
        where: {
          eventType: type,
          targetUrl,
          userId: { in: users.map((u) => u.id) },
        },
        select: { userId: true },
      });
      const existingSet = new Set(existing.map((e) => e.userId));
      const toCreate = users
        .filter((u) => !existingSet.has(u.id))
        .map((u) => ({
          outboxId: `att-req-${type}-${referenceId}-${u.id}`,
          userId: u.id,
          eventType: type,
          title,
          body,
          targetUrl,
        }));

      if (toCreate.length > 0) {
        await this.prisma.inAppNotification.createMany({ data: toCreate });
      }
    } catch {
      // Non-blocking: notification failure must not break attendance request workflow
    }
  }

  private async resolveEmployeeForUser(userId: string) {
    const employee = await this.prisma.employee.findFirst({
      where: { userId },
      select: { id: true, employeeCode: true, firstName: true, lastName: true },
    });
    if (!employee) {
      throw new ForbiddenException(
        'Your account is not linked to an employee record.',
      );
    }
    return employee;
  }

  async createMyRequest(
    actor: AuthenticatedUser,
    dto: CreateAttendanceRequestDto,
  ) {
    const employee = await this.resolveEmployeeForUser(actor.id);
    const date = this.parseDateOnly(dto.date);

    if (!Object.values(AttendanceRequestType).includes(dto.requestType)) {
      throw new BadRequestException('Invalid attendance request type');
    }

    const reason = dto.reason?.trim();
    if (!reason) {
      throw new BadRequestException('Reason is required');
    }

    const requestedCheckIn = this.parseOptionalTimestamp(
      dto.requestedCheckIn,
      'requestedCheckIn',
    );
    const requestedCheckOut = this.parseOptionalTimestamp(
      dto.requestedCheckOut,
      'requestedCheckOut',
    );

    const attendance = await this.prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId: employee.id, date } },
      include: { punches: { orderBy: { punchTime: 'asc' } } },
    });

    let punchId: string | null = null;
    if (dto.requestType === AttendanceRequestType.INCORRECT_PUNCH) {
      if (!dto.punchId?.trim()) {
        throw new BadRequestException(
          'punchId is required for INCORRECT_PUNCH requests',
        );
      }
      const punch = await this.prisma.attendancePunch.findUnique({
        where: { id: dto.punchId.trim() },
        include: { attendance: { select: { id: true, employeeId: true, date: true } } },
      });
      if (!punch) {
        throw new NotFoundException('Referenced punch record not found');
      }
      if (punch.attendance.employeeId !== employee.id) {
        throw new ForbiddenException(
          'You cannot submit a request for another employee punch record',
        );
      }
      if (
        punch.attendance.date.toISOString().slice(0, 10) !==
        date.toISOString().slice(0, 10)
      ) {
        throw new BadRequestException(
          'Selected punch does not belong to the specified attendance date',
        );
      }
      punchId = punch.id;
    }

    const duplicate = await this.prisma.attendanceRequest.findFirst({
      where: {
        employeeId: employee.id,
        date,
        requestType: dto.requestType,
        punchId,
        status: {
          in: [
            AttendanceRequestStatus.PENDING,
            AttendanceRequestStatus.HR_PROPOSED,
          ],
        },
      },
    });
    if (duplicate) {
      throw new ConflictException(
        'An active attendance request already exists for this date and type',
      );
    }

    const created = await this.prisma.attendanceRequest.create({
      data: {
        employeeId: employee.id,
        attendanceId: attendance?.id ?? null,
        punchId,
        date,
        requestType: dto.requestType,
        status: AttendanceRequestStatus.PENDING,
        requestedCheckIn: requestedCheckIn ?? null,
        requestedCheckOut: requestedCheckOut ?? null,
        reason,
      },
      include: {
        employee: {
          select: { id: true, employeeCode: true, firstName: true, lastName: true },
        },
        punch: true,
        attendance: {
          include: { punches: { orderBy: { punchTime: 'asc' } } },
        },
      },
    });

    await this.notifyCategoryUsers(
      UserCategory.HR,
      'ATTENDANCE_REQUEST_SUBMITTED',
      created.id,
      'New Attendance Regularization Request',
      `${employee.employeeCode} (${employee.firstName} ${employee.lastName}) submitted ${dto.requestType.replace(/_/g, ' ')} for ${dto.date}.`,
    );

    return created;
  }

  async findMyRequests(actor: AuthenticatedUser) {
    const employee = await this.resolveEmployeeForUser(actor.id);
    return this.prisma.attendanceRequest.findMany({
      where: { employeeId: employee.id },
      orderBy: { createdAt: 'desc' },
      include: {
        employee: {
          select: { id: true, employeeCode: true, firstName: true, lastName: true },
        },
        punch: true,
        attendance: {
          include: { punches: { orderBy: { punchTime: 'asc' } } },
        },
        hrReviewedBy: { select: { id: true, username: true } },
        ceoReviewedBy: { select: { id: true, username: true } },
      },
    });
  }

  async findAllRequests(
    actor: AuthenticatedUser,
    query: ListAttendanceRequestsQueryDto,
  ) {
    if (
      actor.category !== UserCategory.HR &&
      actor.category !== UserCategory.CEO
    ) {
      throw new ForbiddenException(
        'Only HR and CEO can view organization-wide attendance requests',
      );
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const where: Record<string, unknown> = {};

    if (query.status) {
      where.status = query.status;
    }

    if (query.search?.trim()) {
      const q = query.search.trim();
      where.employee = {
        OR: [
          { employeeCode: { contains: q, mode: 'insensitive' } },
          { firstName: { contains: q, mode: 'insensitive' } },
          { lastName: { contains: q, mode: 'insensitive' } },
        ],
      };
    }

    const [data, total] = await Promise.all([
      this.prisma.attendanceRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          employee: {
            select: {
              id: true,
              employeeCode: true,
              firstName: true,
              lastName: true,
              department: { select: { id: true, name: true } },
            },
          },
          punch: true,
          attendance: {
            include: { punches: { orderBy: { punchTime: 'asc' } } },
          },
          hrReviewedBy: { select: { id: true, username: true } },
          ceoReviewedBy: { select: { id: true, username: true } },
        },
      }),
      this.prisma.attendanceRequest.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findRequestById(actor: AuthenticatedUser, id: string) {
    const request = await this.prisma.attendanceRequest.findUnique({
      where: { id },
      include: {
        employee: {
          select: {
            id: true,
            userId: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
            department: { select: { id: true, name: true } },
          },
        },
        punch: true,
        attendance: {
          include: { punches: { orderBy: { punchTime: 'asc' } } },
        },
        hrReviewedBy: { select: { id: true, username: true } },
        ceoReviewedBy: { select: { id: true, username: true } },
      },
    });

    if (!request) {
      throw new NotFoundException('Attendance request not found');
    }

    const isOrgReviewer =
      actor.category === UserCategory.HR || actor.category === UserCategory.CEO;
    if (!isOrgReviewer && request.employee.userId !== actor.id) {
      throw new ForbiddenException('Access denied to this attendance request');
    }

    return request;
  }

  async proposeCorrection(
    actor: AuthenticatedUser,
    id: string,
    dto: ProposeAttendanceCorrectionDto,
  ) {
    if (actor.category !== UserCategory.HR) {
      throw new ForbiddenException(
        'Only HR can review and propose attendance corrections',
      );
    }

    const hrReason = dto.hrReason?.trim();
    if (!hrReason) {
      throw new BadRequestException('HR correction reason is required');
    }

    const existing = await this.prisma.attendanceRequest.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Attendance request not found');
    }
    if (existing.status !== AttendanceRequestStatus.PENDING) {
      throw new BadRequestException(
        `Cannot propose correction for request in ${existing.status} status`,
      );
    }

    const proposedCheckIn = this.parseOptionalTimestamp(
      dto.proposedCheckIn,
      'proposedCheckIn',
    );
    const proposedCheckOut = this.parseOptionalTimestamp(
      dto.proposedCheckOut,
      'proposedCheckOut',
    );

    if (
      dto.proposedStatus !== undefined &&
      !Object.values(AttendanceStatus).includes(dto.proposedStatus)
    ) {
      throw new BadRequestException('Invalid proposed attendance status');
    }

    const updated = await this.prisma.attendanceRequest.update({
      where: { id },
      data: {
        proposedCheckIn:
          proposedCheckIn !== undefined
            ? proposedCheckIn
            : existing.requestedCheckIn,
        proposedCheckOut:
          proposedCheckOut !== undefined
            ? proposedCheckOut
            : existing.requestedCheckOut,
        proposedStatus: dto.proposedStatus ?? AttendanceStatus.PRESENT,
        hrReason,
        hrReviewedById: actor.id,
        hrReviewedAt: new Date(),
        status: AttendanceRequestStatus.HR_PROPOSED,
      },
      include: {
        employee: {
          select: { id: true, employeeCode: true, firstName: true, lastName: true },
        },
        punch: true,
        attendance: {
          include: { punches: { orderBy: { punchTime: 'asc' } } },
        },
        hrReviewedBy: { select: { id: true, username: true } },
        ceoReviewedBy: { select: { id: true, username: true } },
      },
    });

    await this.notifyCategoryUsers(
      UserCategory.CEO,
      'ATTENDANCE_REQUEST_HR_PROPOSED',
      updated.id,
      'Attendance Correction Proposal Awaiting Approval',
      `${updated.employee.employeeCode} (${updated.employee.firstName} ${updated.employee.lastName}) — ${updated.requestType.replace(/_/g, ' ')} for ${updated.date.toISOString().slice(0, 10)} proposed by HR.`,
    );

    return updated;
  }

  async approveRequest(
    actor: AuthenticatedUser,
    id: string,
    dto: CeoDecisionDto,
  ) {
    if (actor.category !== UserCategory.CEO) {
      throw new ForbiddenException(
        'Only CEO can approve attendance correction proposals',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const request = await tx.attendanceRequest.findUnique({
        where: { id },
        include: {
          attendance: true,
          punch: true,
        },
      });

      if (!request) {
        throw new NotFoundException('Attendance request not found');
      }
      if (request.status !== AttendanceRequestStatus.HR_PROPOSED) {
        throw new BadRequestException(
          `Only HR_PROPOSED requests can be approved (current status: ${request.status})`,
        );
      }

      const targetCheckIn =
        request.proposedCheckIn ?? request.requestedCheckIn ?? undefined;
      const targetCheckOut =
        request.proposedCheckOut ?? request.requestedCheckOut ?? undefined;
      const targetStatus = request.proposedStatus ?? AttendanceStatus.PRESENT;

      let attendanceId = request.attendanceId;
      let beforeSnapshot: Record<string, unknown> | null = null;
      let afterSnapshot: Record<string, unknown>;

      if (attendanceId && request.attendance) {
        beforeSnapshot = {
          checkIn: request.attendance.checkIn,
          checkOut: request.attendance.checkOut,
          status: request.attendance.status,
          notes: request.attendance.notes,
        };

        const updatedAttendance = await tx.attendance.update({
          where: { id: attendanceId },
          data: {
            ...(targetCheckIn !== undefined ? { checkIn: targetCheckIn } : {}),
            ...(targetCheckOut !== undefined
              ? { checkOut: targetCheckOut }
              : {}),
            status: targetStatus,
          },
        });

        afterSnapshot = {
          checkIn: updatedAttendance.checkIn,
          checkOut: updatedAttendance.checkOut,
          status: updatedAttendance.status,
          notes: updatedAttendance.notes,
        };

        if (request.punchId && request.punch) {
          const newPunchTime =
            request.punch.punchType === PunchType.CHECK_IN
              ? targetCheckIn
              : targetCheckOut;
          if (newPunchTime) {
            await tx.attendancePunch.update({
              where: { id: request.punchId },
              data: {
                punchTime: newPunchTime,
                notes: request.punch.notes
                  ? `${request.punch.notes} [Regularized]`
                  : 'Regularized via CEO-approved request',
              },
            });
          }
        } else if (
          request.requestType === AttendanceRequestType.MISSING_CHECK_IN &&
          targetCheckIn
        ) {
          await tx.attendancePunch.create({
            data: {
              attendanceId,
              employeeId: request.employeeId,
              punchType: PunchType.CHECK_IN,
              punchTime: targetCheckIn,
              source: PunchSource.MANUAL,
              notes: 'Regularized via CEO-approved request',
            },
          });
        } else if (
          request.requestType === AttendanceRequestType.MISSING_CHECK_OUT &&
          targetCheckOut
        ) {
          await tx.attendancePunch.create({
            data: {
              attendanceId,
              employeeId: request.employeeId,
              punchType: PunchType.CHECK_OUT,
              punchTime: targetCheckOut,
              source: PunchSource.MANUAL,
              notes: 'Regularized via CEO-approved request',
            },
          });
        }
      } else {
        const createdAttendance = await tx.attendance.create({
          data: {
            employeeId: request.employeeId,
            date: request.date,
            checkIn: targetCheckIn ?? null,
            checkOut: targetCheckOut ?? null,
            status: targetStatus,
            notes: 'Regularized via CEO-approved request',
          },
        });
        attendanceId = createdAttendance.id;
        afterSnapshot = {
          checkIn: createdAttendance.checkIn,
          checkOut: createdAttendance.checkOut,
          status: createdAttendance.status,
          notes: createdAttendance.notes,
        };

        if (targetCheckIn) {
          await tx.attendancePunch.create({
            data: {
              attendanceId,
              employeeId: request.employeeId,
              punchType: PunchType.CHECK_IN,
              punchTime: targetCheckIn,
              source: PunchSource.MANUAL,
              notes: 'Regularized via CEO-approved request',
            },
          });
        }
        if (targetCheckOut) {
          await tx.attendancePunch.create({
            data: {
              attendanceId,
              employeeId: request.employeeId,
              punchType: PunchType.CHECK_OUT,
              punchTime: targetCheckOut,
              source: PunchSource.MANUAL,
              notes: 'Regularized via CEO-approved request',
            },
          });
        }
      }

      const ceoDecisionReason = dto.decisionReason?.trim() || null;

      const approvedRequest = await tx.attendanceRequest.update({
        where: { id },
        data: {
          status: AttendanceRequestStatus.APPROVED,
          attendanceId,
          ceoReviewedById: actor.id,
          ceoReviewedAt: new Date(),
          ceoDecisionReason,
        },
        include: {
          employee: {
            select: { id: true, employeeCode: true, firstName: true, lastName: true },
          },
          punch: true,
          attendance: {
            include: { punches: { orderBy: { punchTime: 'asc' } } },
          },
          hrReviewedBy: { select: { id: true, username: true } },
          ceoReviewedBy: { select: { id: true, username: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          userId: actor.id,
          action: 'ATTENDANCE_CORRECTION',
          resource: 'attendance',
          targetId: attendanceId,
          metadata: {
            requestId: request.id,
            requestType: request.requestType,
            employeeId: request.employeeId,
            employeeReason: request.reason,
            hrReviewerId: request.hrReviewedById,
            hrReason: request.hrReason,
            ceoApproverId: actor.id,
            ceoDecisionReason,
            before: beforeSnapshot as Prisma.InputJsonValue | null,
            after: afterSnapshot as Prisma.InputJsonValue,
          },
        },
      });

      return approvedRequest;
    });
  }

  async rejectRequest(
    actor: AuthenticatedUser,
    id: string,
    dto: CeoDecisionDto,
  ) {
    if (actor.category !== UserCategory.CEO) {
      throw new ForbiddenException(
        'Only CEO can reject attendance correction proposals',
      );
    }

    const decisionReason = dto.decisionReason?.trim();
    if (!decisionReason) {
      throw new BadRequestException('Rejection reason is required');
    }

    const existing = await this.prisma.attendanceRequest.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Attendance request not found');
    }
    if (existing.status !== AttendanceRequestStatus.HR_PROPOSED) {
      throw new BadRequestException(
        `Only HR_PROPOSED requests can be rejected (current status: ${existing.status})`,
      );
    }

    return this.prisma.attendanceRequest.update({
      where: { id },
      data: {
        status: AttendanceRequestStatus.REJECTED,
        ceoReviewedById: actor.id,
        ceoReviewedAt: new Date(),
        ceoDecisionReason: decisionReason,
      },
      include: {
        employee: {
          select: { id: true, employeeCode: true, firstName: true, lastName: true },
        },
        punch: true,
        attendance: {
          include: { punches: { orderBy: { punchTime: 'asc' } } },
        },
        hrReviewedBy: { select: { id: true, username: true } },
        ceoReviewedBy: { select: { id: true, username: true } },
      },
    });
  }
}
