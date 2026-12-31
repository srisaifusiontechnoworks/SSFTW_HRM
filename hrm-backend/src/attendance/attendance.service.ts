import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { parseIstDateTime } from '../common/ist-time.js';
import {
  AttendanceStatus,
  type Prisma,
  PunchSource,
  PunchType,
  UserCategory,
  UserStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LeavesService } from '../leaves/leaves.service.js';
import {
  AttendanceIngestionService,
  normalizeUtcDate,
} from './attendance-ingestion.service.js';
import { AttendanceCalculationService } from './attendance-calculation.service.js';
import { ShiftResolutionService } from './shift-resolution.service.js';

export interface ListAttendanceQueryDto {
  page?: string | number;
  limit?: string | number;
  date?: string;
  from?: string;
  to?: string;
  sundayOnly?: string | boolean;
  sundayWorkStatus?: string;
  employeeId?: string;
  departmentId?: string;
  status?: string;
}

export interface PunchDto {
  employeeId: string;
  punchTime?: string;
  notes?: string;
}

export interface ManualAttendanceDto {
  employeeId: string;
  date: string;
  checkIn?: string;
  checkOut?: string;
  status?: AttendanceStatus;
  notes?: string;
}

export interface CorrectAttendanceDto {
  checkIn?: string | null;
  checkOut?: string | null;
  status?: AttendanceStatus;
  notes?: string | null;
}

export interface CsvImportDto {
  csv: string;
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ingestionService: AttendanceIngestionService,
    @Optional() private readonly leavesService?: LeavesService,
    @Optional() private readonly shiftResolutionService?: ShiftResolutionService,
    @Optional() private readonly attendanceCalculationService?: AttendanceCalculationService,
  ) {}

  private getSupervisorScope(actor?: AuthenticatedUser): string[] | null {
    if (actor?.category !== UserCategory.SUPERVISOR) {
      return null;
    }
    const scopeIds = actor.departmentScopeIds ?? [];
    if (scopeIds.length === 0) {
      throw new ForbiddenException('No department scope assigned');
    }
    return scopeIds;
  }

  async findAll(query: ListAttendanceQueryDto, actor?: AuthenticatedUser) {
    const scopeIds = this.getSupervisorScope(actor);
    const page =
      query?.page !== undefined ? Number(query.page) : DEFAULT_PAGE;
    const limit =
      query?.limit !== undefined ? Number(query.limit) : DEFAULT_LIMIT;

    if (!Number.isInteger(page) || page < 1) {
      throw new BadRequestException('page must be a positive integer');
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw new BadRequestException(
        `limit must be an integer between 1 and ${MAX_LIMIT}`,
      );
    }

    let dateFilter: Date | undefined;
    if (query?.date) {
      const parsed = new Date(query.date);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('Invalid date filter');
      }
      dateFilter = normalizeUtcDate(parsed);
    }

    let fromDate: Date | undefined;
    if (query?.from) {
      const parsed = new Date(query.from);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('Invalid from date filter');
      }
      fromDate = normalizeUtcDate(parsed);
    }

    let toDate: Date | undefined;
    if (query?.to) {
      const parsed = new Date(query.to);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('Invalid to date filter');
      }
      toDate = normalizeUtcDate(parsed);
    }

    const sundayOnly =
      query?.sundayOnly === true || query?.sundayOnly === 'true';
    const sundayWorkStatus =
      typeof query?.sundayWorkStatus === 'string'
        ? query.sundayWorkStatus.trim().toUpperCase()
        : '';
    if (
      sundayWorkStatus &&
      !['APPROVED', 'UNAPPROVED', 'UNEXPECTED_PUNCH'].includes(sundayWorkStatus)
    ) {
      throw new BadRequestException('Invalid sundayWorkStatus filter');
    }

    let statusFilter: AttendanceStatus | undefined;
    if (query?.status) {
      if (
        !Object.values(AttendanceStatus).includes(
          query.status as AttendanceStatus,
        )
      ) {
        throw new BadRequestException('Invalid attendance status');
      }
      statusFilter = query.status as AttendanceStatus;
    }

    const employeeId =
      typeof query?.employeeId === 'string' ? query.employeeId.trim() : '';
    const departmentId =
      typeof query?.departmentId === 'string' ? query.departmentId.trim() : '';

    if (scopeIds && departmentId && !scopeIds.includes(departmentId)) {
      throw new ForbiddenException('Access denied for the requested department');
    }

    const employeeDeptFilter: Prisma.EmployeeWhereInput | undefined = scopeIds
      ? { departmentId: departmentId ? departmentId : { in: scopeIds } }
      : departmentId
        ? { departmentId }
        : undefined;

    const where: Prisma.AttendanceWhereInput = {
      ...(dateFilter
        ? { date: dateFilter }
        : fromDate || toDate
          ? {
              date: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
      ...(employeeId ? { employeeId } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(employeeDeptFilter ? { employee: employeeDeptFilter } : {}),
      ...(sundayWorkStatus === 'UNEXPECTED_PUNCH'
        ? { isUnexpectedSundayPunch: true }
        : {}),
    };

    if ((sundayOnly || sundayWorkStatus === 'APPROVED' || sundayWorkStatus === 'UNAPPROVED') && this.prisma.$queryRaw) {
      const sundayIds = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Attendance" WHERE EXTRACT(DOW FROM "date") = 0
      `;
      const idSet = new Set(sundayIds.map((r) => r.id));
      if (sundayWorkStatus === 'APPROVED' || sundayWorkStatus === 'UNAPPROVED') {
        const candidates = await this.prisma.attendance.findMany({
          where: { ...where, id: { in: Array.from(idSet) } },
          select: { id: true, date: true, employee: { select: { departmentId: true } } },
        });
        const approvedProposals =
          (await this.prisma.sundayWorkProposal?.findMany?.({
            where: { status: 'APPROVED' },
            select: {
              date: true,
              scope: true,
              departments: { select: { departmentId: true } },
            },
          })) ?? [];
        const filteredIds = candidates
          .filter((c) => {
            const iso = c.date.toISOString().slice(0, 10);
            const deptId = c.employee?.departmentId;
            const isApproved = approvedProposals.some(
              (p) =>
                p.date.toISOString().slice(0, 10) === iso &&
                (p.scope === 'ALL_EMPLOYEES' ||
                  (deptId && p.departments.some((d) => d.departmentId === deptId))),
            );
            return sundayWorkStatus === 'APPROVED' ? isApproved : !isApproved;
          })
          .map((c) => c.id);
        where.id = { in: filteredIds };
      } else {
        where.id = { in: Array.from(idSet) };
      }
    }

    const skip = (page - 1) * limit;

    const [data, total] = await this.prisma.$transaction([
      this.prisma.attendance.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        include: {
          employee: {
            select: {
              id: true,
              employeeCode: true,
              firstName: true,
              lastName: true,
              departmentId: true,
              department: { select: { id: true, name: true } },
            },
          },
        },
      }),
      this.prisma.attendance.count({ where }),
    ]);

    const enrichedData =
      this.shiftResolutionService && this.attendanceCalculationService
        ? await Promise.all(
            data.map(async (rec) => {
              const lateInfo =
                await this.attendanceCalculationService!.computeDisplayLateForRecord(
                  this.shiftResolutionService!,
                  rec.employeeId,
                  rec.checkIn,
                  rec.status,
                  rec.notes ?? null,
                );
              return {
                ...rec,
                shiftCode: lateInfo.shiftCode,
                shiftName: lateInfo.shiftName,
                scheduledStart: lateInfo.scheduledStart,
                lateCheckInMinutes: lateInfo.lateCheckInMinutes,
              };
            }),
          )
        : data;

    return {
      data: enrichedData,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string, actor?: AuthenticatedUser) {
    const scopeIds = this.getSupervisorScope(actor);
    const attendance = await this.prisma.attendance.findUnique({
      where: { id },
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
            departmentId: true,
            department: { select: { id: true, name: true } },
          },
        },
        punches: {
          orderBy: { punchTime: 'asc' },
        },
      },
    });

    if (!attendance) {
      throw new NotFoundException('Attendance record not found');
    }

    if (
      scopeIds &&
      (!attendance.employee.departmentId ||
        !scopeIds.includes(attendance.employee.departmentId))
    ) {
      throw new ForbiddenException(
        'Access denied outside assigned department scope',
      );
    }

    const adjustments = await this.prisma.auditLog.findMany({
      where: {
        resource: 'attendance',
        targetId: id,
        action: 'ATTENDANCE_CORRECTION',
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        action: true,
        createdAt: true,
        metadata: true,
        user: { select: { id: true, username: true } },
      },
    });

    return {
      ...attendance,
      adjustments,
    };
  }

  async findByEmployee(
    employeeId: string,
    query: ListAttendanceQueryDto,
    actor?: AuthenticatedUser,
  ) {
    const scopeIds = this.getSupervisorScope(actor);
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, departmentId: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }
    if (
      scopeIds &&
      (!employee.departmentId || !scopeIds.includes(employee.departmentId))
    ) {
      throw new ForbiddenException(
        'Access denied outside assigned department scope',
      );
    }
    return this.findAll({ ...query, employeeId }, actor);
  }

  async findMyAttendance(userId: string, query: ListAttendanceQueryDto) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee profile not found');
    }
    return this.findAll({ ...query, employeeId: employee.id });
  }

  async findMyAttendanceById(userId: string, id: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee profile not found');
    }
    const record = await this.findOne(id);
    if (record.employeeId !== employee.id) {
      throw new ForbiddenException(
        'Employees can only view their own attendance details',
      );
    }
    return record;
  }

  async getDailySummary(dateStr?: string, actor?: AuthenticatedUser) {
    const scopeIds = this.getSupervisorScope(actor);
    const targetDate = dateStr ? new Date(dateStr) : new Date();
    if (Number.isNaN(targetDate.getTime())) {
      throw new BadRequestException('Invalid date parameter');
    }
    const dateOnly = normalizeUtcDate(targetDate);

    const records = await this.prisma.attendance.findMany({
      where: {
        date: dateOnly,
        ...(scopeIds
          ? { employee: { departmentId: { in: scopeIds } } }
          : {}),
      },
      select: {
        status: true,
        employee: {
          select: {
            department: {
              select: { id: true, name: true },
            },
          },
        },
      },
    });

    const totals: Record<AttendanceStatus, number> = {
      PRESENT: 0,
      ABSENT: 0,
      LATE: 0,
      HALF_DAY: 0,
      ON_LEAVE: 0,
      CANCELLED: 0,
    };

    const deptMap = new Map<
      string,
      { departmentName: string; total: number } & Record<
        AttendanceStatus,
        number
      >
    >();

    for (const rec of records) {
      totals[rec.status] += 1;
      const deptName = rec.employee.department?.name ?? 'Unassigned';
      if (!deptMap.has(deptName)) {
        deptMap.set(deptName, {
          departmentName: deptName,
          total: 0,
          PRESENT: 0,
          ABSENT: 0,
          LATE: 0,
          HALF_DAY: 0,
          ON_LEAVE: 0,
          CANCELLED: 0,
        });
      }
      const entry = deptMap.get(deptName)!;
      entry.total += 1;
      entry[rec.status] += 1;
    }

    return {
      date: dateOnly.toISOString().slice(0, 10),
      totalRecords: records.length,
      totals,
      departments: Array.from(deptMap.values()),
    };
  }

  private formatTestNotes(notes?: string | null): string | undefined {
    const trimmed = notes?.trim() || '';
    const isTestEnabled =
      process.env.NODE_ENV !== 'production' &&
      process.env.ALLOW_TEST_ATTENDANCE_DATA === 'true';
    if (!isTestEnabled) {
      return trimmed || undefined;
    }
    if (trimmed.includes('[DEV_TEST_DATA]')) {
      return trimmed;
    }
    return trimmed ? `[DEV_TEST_DATA] ${trimmed}` : '[DEV_TEST_DATA]';
  }

  private assertSelfAttendanceOnly(): never {
    throw new ForbiddenException(
      'Recording attendance on behalf of another employee is not permitted. Use /attendance/me/check-in or /attendance/me/check-out.',
    );
  }

  private async recordHrManualPunch(
    punchType: PunchType,
    dto: PunchDto,
    actor?: AuthenticatedUser,
  ) {
    if (!actor || actor.category !== UserCategory.HR) {
      this.assertSelfAttendanceOnly();
    }
    if (!dto?.employeeId || !dto.employeeId.trim()) {
      throw new BadRequestException('employeeId is required');
    }

    const punchTime = dto.punchTime ? new Date(dto.punchTime) : new Date();
    if (Number.isNaN(punchTime.getTime())) {
      throw new BadRequestException('Invalid punchTime timestamp');
    }

    const notes = dto.notes?.trim() || undefined;
    const result = await this.ingestionService.ingestRawPunch(
      {
        employeeId: dto.employeeId.trim(),
        punchTimestamp: punchTime,
        punchType,
        source: PunchSource.MANUAL,
        notes,
        actorUserId: actor.id,
      },
      actor,
    );

    if (this.prisma.auditLog?.create) {
      await this.prisma.auditLog.create({
        data: {
          userId: actor.id,
          action: 'HR_MANUAL_PUNCH',
          resource: 'attendance_punch',
          targetId: result.punch.id,
          metadata: {
            employeeId: dto.employeeId.trim(),
            punchType,
            punchTime: punchTime.toISOString(),
            source: PunchSource.MANUAL,
            exception: result.exception,
            notes: notes ?? null,
          },
        },
      });
    }

    return result;
  }

  async checkIn(dto: PunchDto, actor?: AuthenticatedUser) {
    return this.recordHrManualPunch(PunchType.CHECK_IN, dto, actor);
  }

  async checkOut(dto: PunchDto, actor?: AuthenticatedUser) {
    return this.recordHrManualPunch(PunchType.CHECK_OUT, dto, actor);
  }

  async selfCheckIn(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true, departmentId: true, user: { select: { status: true } } },
    });
    if (!employee) {
      throw new NotFoundException('Employee profile not found');
    }
    if (employee.user && employee.user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException(
        'Cannot record attendance for an INACTIVE or SUSPENDED employee',
      );
    }

    const now = new Date();
    const dateOnly = normalizeUtcDate(now);
    const existing = await this.prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId: employee.id, date: dateOnly } },
    });
    if (existing?.checkIn && (process.env.NODE_ENV === 'production' || !existing.checkOut)) {
      throw new ConflictException('Employee has already checked in for this date');
    }

    return this.ingestionService.ingestRawPunch({
      employeeId: employee.id,
      punchTimestamp: now,
      punchType: PunchType.CHECK_IN,
      source: PunchSource.MANUAL,
      notes: this.formatTestNotes(),
      actorUserId: userId,
    });
  }

  async selfCheckOut(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true, departmentId: true, user: { select: { status: true } } },
    });
    if (!employee) {
      throw new NotFoundException('Employee profile not found');
    }
    if (employee.user && employee.user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException(
        'Cannot record attendance for an INACTIVE or SUSPENDED employee',
      );
    }

    const now = new Date();
    const dateOnly = normalizeUtcDate(now);
    const existing = await this.prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId: employee.id, date: dateOnly } },
    });
    if (
      !existing ||
      !existing.checkIn ||
      (process.env.NODE_ENV !== 'production' && existing.checkOut)
    ) {
      throw new BadRequestException(
        'Cannot check out without a valid check-in for this date',
      );
    }

    return this.ingestionService.ingestRawPunch({
      employeeId: employee.id,
      punchTimestamp: now,
      punchType: PunchType.CHECK_OUT,
      source: PunchSource.MANUAL,
      notes: this.formatTestNotes(),
      actorUserId: userId,
    });
  }

  async createManual(
    _dto: ManualAttendanceDto,
    _actorUserId: string,
    _actor?: AuthenticatedUser,
  ) {
    this.assertSelfAttendanceOnly();
  }

  async correctAttendance(
    id: string,
    dto: CorrectAttendanceDto,
    actorUserId: string,
    actor?: AuthenticatedUser,
  ) {
    const scopeIds = this.getSupervisorScope(actor);
    const existing = await this.prisma.attendance.findUnique({
      where: { id },
      include: { employee: { select: { departmentId: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Attendance record not found');
    }
    if (
      scopeIds &&
      (!existing.employee?.departmentId ||
        !scopeIds.includes(existing.employee.departmentId))
    ) {
      throw new ForbiddenException(
        'Access denied outside assigned department scope',
      );
    }

    const hasAnyField =
      dto &&
      (dto.checkIn !== undefined ||
        dto.checkOut !== undefined ||
        dto.status !== undefined ||
        dto.notes !== undefined);
    if (!hasAnyField) {
      throw new BadRequestException('At least one field to correct is required');
    }

    const data: Prisma.AttendanceUpdateInput = {};
    if (dto.checkIn !== undefined) {
      if (dto.checkIn === null) {
        data.checkIn = null;
      } else {
        const d = new Date(dto.checkIn);
        if (Number.isNaN(d.getTime())) {
          throw new BadRequestException('Invalid checkIn timestamp');
        }
        data.checkIn = d;
      }
    }

    if (dto.checkOut !== undefined) {
      if (dto.checkOut === null) {
        data.checkOut = null;
      } else {
        const d = new Date(dto.checkOut);
        if (Number.isNaN(d.getTime())) {
          throw new BadRequestException('Invalid checkOut timestamp');
        }
        data.checkOut = d;
      }
    }

    if (dto.status !== undefined) {
      if (!Object.values(AttendanceStatus).includes(dto.status)) {
        throw new BadRequestException('Invalid attendance status');
      }
      data.status = dto.status;
    }

    if (dto.notes !== undefined) {
      data.notes =
        typeof dto.notes === 'string' ? dto.notes.trim() || null : null;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.attendance.update({
        where: { id },
        data,
      });

      await tx.auditLog.create({
        data: {
          userId: actorUserId,
          action: 'ATTENDANCE_CORRECTION',
          resource: 'attendance',
          targetId: id,
          metadata: {
            before: {
              checkIn: existing.checkIn,
              checkOut: existing.checkOut,
              status: existing.status,
              notes: existing.notes,
            },
            after: {
              checkIn: updated.checkIn,
              checkOut: updated.checkOut,
              status: updated.status,
              notes: updated.notes,
            },
          },
        },
      });

      return updated;
    });
    await this.triggerLeaveRecalculation(
      updated.employeeId,
      updated.date,
      actorUserId,
    );
    return updated;
  }

  async importCsv(csvContent: string, actorUserId?: string | null) {
    if (typeof csvContent !== 'string' || !csvContent.trim()) {
      throw new BadRequestException('csv content is required');
    }

    const lines = csvContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) {
      throw new BadRequestException('CSV contains no rows');
    }

    // Skip header row if present
    const startIndex = lines[0].toLowerCase().startsWith('employeecode') ? 1 : 0;
    let imported = 0;
    let skipped = 0;
    let failed = 0;
    const errors: Array<{ row: number; message: string }> = [];
    const recalcTargets = new Map<string, { employeeId: string; date: Date }>();

    for (let i = startIndex; i < lines.length; i++) {
      const rowNum = i + 1;
      const cols = lines[i].split(',').map((c) => c.trim());
      if (cols.length < 3) {
        failed += 1;
        errors.push({
          row: rowNum,
          message: 'Expected format: employeeCode,punchTime,punchType',
        });
        continue;
      }

      const [employeeCode, punchTimeStr, punchTypeStr] = cols;
      let punchTime: Date;
      const naiveMatch = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2})?$/.exec(
        punchTimeStr,
      );
      if (naiveMatch) {
        punchTime = parseIstDateTime(naiveMatch[1], naiveMatch[2]);
      } else {
        punchTime = new Date(punchTimeStr);
      }
      if (Number.isNaN(punchTime.getTime())) {
        failed += 1;
        errors.push({ row: rowNum, message: 'Invalid punchTime' });
        continue;
      }

      if (
        punchTypeStr !== PunchType.CHECK_IN &&
        punchTypeStr !== PunchType.CHECK_OUT
      ) {
        failed += 1;
        errors.push({
          row: rowNum,
          message: 'punchType must be CHECK_IN or CHECK_OUT',
        });
        continue;
      }

      try {
        const ingested = (await this.ingestionService.ingestPunch({
          employeeCode,
          punchTime,
          punchType: punchTypeStr as PunchType,
          source: PunchSource.CSV_IMPORT,
        })) as unknown as { attendance?: { employeeId: string; date: Date } };
        if (ingested?.attendance?.employeeId && ingested.attendance.date) {
          const dIso = ingested.attendance.date.toISOString().slice(0, 10);
          recalcTargets.set(
            `${ingested.attendance.employeeId}:${dIso}`,
            {
              employeeId: ingested.attendance.employeeId,
              date: ingested.attendance.date,
            },
          );
        }
        imported += 1;
      } catch (err) {
        if (err instanceof ConflictException) {
          skipped += 1;
        } else {
          failed += 1;
          errors.push({
            row: rowNum,
            message: err instanceof Error ? err.message : 'Import failed',
          });
        }
      }
    }

    for (const target of recalcTargets.values()) {
      await this.triggerLeaveRecalculation(
        target.employeeId,
        target.date,
        actorUserId ?? null,
      );
    }

    return {
      totalRows: lines.length - startIndex,
      imported,
      skipped,
      failed,
      errors,
    };
  }

  private async triggerLeaveRecalculation(
    employeeId: string,
    date: Date,
    actorUserId: string | null,
  ) {
    if (!this.leavesService) return;
    try {
      await this.leavesService.recalculateForAttendanceDate(
        employeeId,
        date,
        actorUserId,
      );
    } catch {
      const dateIso = date.toISOString().slice(0, 10);
      await this.prisma.notificationOutbox?.create?.({
        data: {
          eventType: 'LEAVE_ATTENDANCE_RECALCULATION',
          recipientUserId: actorUserId ?? employeeId,
          payload: { employeeId, dateIso, actorUserId },
          idempotencyKey: `ATT_RECALC_RETRY:${employeeId}:${dateIso}:${Date.now()}`,
        },
      });
    }
  }
}
