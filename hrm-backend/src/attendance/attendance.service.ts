import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { type AuthenticatedUser, isManager } from '../auth/auth.types.js';
import {
  AttendanceStatus,
  type Prisma,
  PunchSource,
  PunchType,
  UserStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LeavesService } from '../leaves/leaves.service.js';
import {
  AttendanceIngestionService,
  normalizeUtcDate,
} from './attendance-ingestion.service.js';

export interface ListAttendanceQueryDto {
  page?: string | number;
  limit?: string | number;
  date?: string;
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
  ) {}

  private async getManagerDepartmentIds(userId: string): Promise<string[]> {
    const scopes = await this.prisma.userDepartmentScope.findMany({
      where: { userId },
      select: { departmentId: true },
    });
    const ids = scopes.map((s) => s.departmentId);
    if (ids.length === 0) {
      throw new ForbiddenException(
        'Manager has no assigned department scope',
      );
    }
    return ids;
  }

  async findAll(query: ListAttendanceQueryDto, user?: AuthenticatedUser) {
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

    let scopedDepartmentFilter: string | { in: string[] } | undefined =
      departmentId || undefined;
    if (isManager(user)) {
      const scopedDeptIds = await this.getManagerDepartmentIds(user!.id);
      if (departmentId && !scopedDeptIds.includes(departmentId)) {
        throw new ForbiddenException(
          'Access denied outside your assigned department scope',
        );
      }
      scopedDepartmentFilter = departmentId
        ? departmentId
        : { in: scopedDeptIds };
    }

    const where: Prisma.AttendanceWhereInput = {
      ...(dateFilter ? { date: dateFilter } : {}),
      ...(employeeId ? { employeeId } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(scopedDepartmentFilter
        ? { employee: { departmentId: scopedDepartmentFilter } }
        : {}),
    };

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

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string, user?: AuthenticatedUser) {
    const attendance = await this.prisma.attendance.findUnique({
      where: { id },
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
        punches: {
          orderBy: { punchTime: 'asc' },
        },
      },
    });

    if (!attendance) {
      throw new NotFoundException('Attendance record not found');
    }

    if (isManager(user)) {
      const scopedDeptIds = await this.getManagerDepartmentIds(user!.id);
      const deptId = attendance.employee?.department?.id ?? null;
      if (!deptId || !scopedDeptIds.includes(deptId)) {
        throw new ForbiddenException(
          'Access denied outside your assigned department scope',
        );
      }
    }

    return attendance;
  }

  async findByEmployee(
    employeeId: string,
    query: ListAttendanceQueryDto,
    user?: AuthenticatedUser,
  ) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, departmentId: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }
    if (isManager(user)) {
      const scopedDeptIds = await this.getManagerDepartmentIds(user!.id);
      if (
        !employee.departmentId ||
        !scopedDeptIds.includes(employee.departmentId)
      ) {
        throw new ForbiddenException(
          'Access denied outside your assigned department scope',
        );
      }
    }
    return this.findAll({ ...query, employeeId }, user);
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

  async getDailySummary(dateStr?: string, user?: AuthenticatedUser) {
    let scopedDeptIds: string[] | undefined;
    if (isManager(user)) {
      scopedDeptIds = await this.getManagerDepartmentIds(user!.id);
    }
    const targetDate = dateStr ? new Date(dateStr) : new Date();
    if (Number.isNaN(targetDate.getTime())) {
      throw new BadRequestException('Invalid date parameter');
    }
    const dateOnly = normalizeUtcDate(targetDate);

    const records = await this.prisma.attendance.findMany({
      where: {
        date: dateOnly,
        ...(scopedDeptIds
          ? { employee: { departmentId: { in: scopedDeptIds } } }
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

  checkIn(dto: PunchDto) {
    const employeeId =
      typeof dto?.employeeId === 'string' ? dto.employeeId.trim() : '';
    const punchTime = dto?.punchTime ? new Date(dto.punchTime) : new Date();
    return this.ingestionService.ingestPunch({
      employeeId,
      punchTime,
      punchType: PunchType.CHECK_IN,
      source: PunchSource.MANUAL,
      notes: dto?.notes?.trim() || undefined,
    });
  }

  checkOut(dto: PunchDto) {
    const employeeId =
      typeof dto?.employeeId === 'string' ? dto.employeeId.trim() : '';
    const punchTime = dto?.punchTime ? new Date(dto.punchTime) : new Date();
    return this.ingestionService.ingestPunch({
      employeeId,
      punchTime,
      punchType: PunchType.CHECK_OUT,
      source: PunchSource.MANUAL,
      notes: dto?.notes?.trim() || undefined,
    });
  }

  async createManual(dto: ManualAttendanceDto, actorUserId: string) {
    const employeeId =
      typeof dto?.employeeId === 'string' ? dto.employeeId.trim() : '';
    if (!employeeId || !dto?.date) {
      throw new BadRequestException('employeeId and date are required');
    }

    const parsedDate = new Date(dto.date);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new BadRequestException('Valid date is required');
    }
    const dateOnly = normalizeUtcDate(parsedDate);

    const status = dto?.status ?? AttendanceStatus.PRESENT;
    if (!Object.values(AttendanceStatus).includes(status)) {
      throw new BadRequestException('Invalid attendance status');
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, user: { select: { status: true } } },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }
    if (employee.user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException(
        'Cannot record attendance for an INACTIVE or SUSPENDED employee',
      );
    }

    const existing = await this.prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId, date: dateOnly } },
    });
    if (existing) {
      throw new ConflictException(
        'Attendance record already exists for this employee and date',
      );
    }

    const checkIn = dto.checkIn ? new Date(dto.checkIn) : null;
    const checkOut = dto.checkOut ? new Date(dto.checkOut) : null;
    if (checkIn && Number.isNaN(checkIn.getTime())) {
      throw new BadRequestException('Invalid checkIn timestamp');
    }
    if (checkOut && Number.isNaN(checkOut.getTime())) {
      throw new BadRequestException('Invalid checkOut timestamp');
    }
    if (checkIn && checkOut && checkOut < checkIn) {
      throw new BadRequestException(
        'checkOut cannot be earlier than checkIn',
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const created = await tx.attendance.create({
        data: {
          employeeId,
          date: dateOnly,
          checkIn,
          checkOut,
          status,
          notes: dto.notes?.trim() || null,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: actorUserId,
          action: 'ATTENDANCE_MANUAL_CREATE',
          resource: 'attendance',
          targetId: created.id,
          metadata: { status, date: dateOnly.toISOString().slice(0, 10) },
        },
      });

      return created;
    });
    await this.triggerLeaveRecalculation(
      created.employeeId,
      created.date,
      actorUserId,
    );
    return created;
  }

  async correctAttendance(
    id: string,
    dto: CorrectAttendanceDto,
    actorUserId: string,
  ) {
    const existing = await this.prisma.attendance.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Attendance record not found');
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
      const punchTime = new Date(punchTimeStr);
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
