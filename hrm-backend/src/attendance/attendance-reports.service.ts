import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import {
  AttendanceStatus,
  PunchType,
  UserCategory,
} from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type AttendanceReportType =
  | 'DAILY'
  | 'MONTHLY'
  | 'EMPLOYEE_WISE'
  | 'DEPARTMENT_WISE'
  | 'MUSTER_ROLL'
  | 'WORKING_HOURS'
  | 'MISSING_PUNCH'
  | 'DISCREPANCY';

export interface AttendanceReportQuery {
  reportType: AttendanceReportType;
  date?: string;
  month?: string;
  from?: string;
  to?: string;
  sundayOnly?: string | boolean;
  sundayWorkStatus?: string;
  employeeId?: string;
  departmentId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class AttendanceReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private getSupervisorScope(actor?: AuthenticatedUser): string[] | null {
    if (!actor || actor.category !== UserCategory.SUPERVISOR) return null;
    return actor.departmentScopeIds ?? [];
  }

  private parseDateOnly(dateStr: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      throw new BadRequestException('Date must be in YYYY-MM-DD format');
    }
    const d = new Date(`${dateStr}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime())) {
      throw new BadRequestException('Invalid date');
    }
    return d;
  }

  private getMonthRange(monthStr?: string): {
    month: string;
    from: Date;
    to: Date;
    dates: string[];
  } {
    const month =
      monthStr && /^\d{4}-\d{2}$/.test(monthStr)
        ? monthStr
        : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })
            .format(new Date())
            .slice(0, 7);
    const [year, mon] = month.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
    const from = new Date(`${month}-01T00:00:00.000Z`);
    const to = new Date(
      `${month}-${String(lastDay).padStart(2, '0')}T00:00:00.000Z`,
    );
    const dates: string[] = [];
    for (let d = 1; d <= lastDay; d++) {
      dates.push(`${month}-${String(d).padStart(2, '0')}`);
    }
    return { month, from, to, dates };
  }

  private async buildEmployeeWhere(
    actor: AuthenticatedUser | undefined,
    query: AttendanceReportQuery,
  ) {
    const where: Record<string, unknown> = {};

    if (actor?.category === UserCategory.EMPLOYEE) {
      const own = await this.prisma.employee.findFirst({
        where: { userId: actor.id },
        select: { id: true },
      });
      if (!own) {
        throw new ForbiddenException(
          'Your account is not linked to an employee record.',
        );
      }
      if (query.employeeId && query.employeeId !== own.id) {
        throw new ForbiddenException(
          'Employees can only view their own attendance reports',
        );
      }
      where.id = own.id;
      return where;
    }

    const scopeIds = this.getSupervisorScope(actor);

    if (scopeIds !== null) {
      if (query.departmentId && !scopeIds.includes(query.departmentId)) {
        throw new ForbiddenException(
          'Access denied outside assigned department scope',
        );
      }
      where.departmentId = query.departmentId
        ? query.departmentId
        : { in: scopeIds };
    } else if (query.departmentId) {
      where.departmentId = query.departmentId;
    }

    if (query.employeeId) {
      where.id = query.employeeId;
    }

    if (query.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { employeeCode: { contains: q, mode: 'insensitive' } },
        { firstName: { contains: q, mode: 'insensitive' } },
        { lastName: { contains: q, mode: 'insensitive' } },
      ];
    }

    return where;
  }

  async generateReport(
    query: AttendanceReportQuery,
    actor?: AuthenticatedUser,
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(query.limit) || 50));
    const empWhere = await this.buildEmployeeWhere(actor, query);

    switch (query.reportType) {
      case 'DAILY':
        return this.dailyReport(query, empWhere, page, limit);
      case 'MONTHLY':
        return this.monthlyReport(query, empWhere, page, limit);
      case 'EMPLOYEE_WISE':
        return this.dateRangeReport(query, empWhere, page, limit);
      case 'DEPARTMENT_WISE':
        return this.dateRangeReport(query, empWhere, page, limit);
      case 'MUSTER_ROLL':
        return this.musterRollReport(query, empWhere, page, limit);
      case 'WORKING_HOURS':
        return this.workingHoursReport(query, empWhere, page, limit);
      case 'MISSING_PUNCH':
        return this.missingPunchReport(query, empWhere, page, limit);
      case 'DISCREPANCY':
        return this.discrepancyReport(query, empWhere, page, limit);
      default:
        throw new BadRequestException('Invalid reportType');
    }
  }

  private async dailyReport(
    query: AttendanceReportQuery,
    empWhere: Record<string, unknown>,
    page: number,
    limit: number,
  ) {
    const dateStr =
      query.date ||
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
        new Date(),
      );
    const date = this.parseDateOnly(dateStr);

    const [employees, total] = await Promise.all([
      this.prisma.employee.findMany({
        where: empWhere,
        orderBy: { employeeCode: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          department: { select: { id: true, name: true } },
          attendances: {
            where: { date },
            take: 1,
            select: {
              id: true,
              date: true,
              checkIn: true,
              checkOut: true,
              status: true,
            },
          },
        },
      }),
      this.prisma.employee.count({ where: empWhere }),
    ]);

    const data = employees.map((emp) => {
      const att = emp.attendances[0] ?? null;
      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        employeeName: `${emp.firstName} ${emp.lastName}`,
        departmentName: emp.department?.name ?? '—',
        date: dateStr,
        checkIn: att?.checkIn ?? null,
        checkOut: att?.checkOut ?? null,
        status: att?.status ?? 'NO_RECORD',
      };
    });

    return { reportType: 'DAILY', date: dateStr, data, total, page, limit };
  }

  private async monthlyReport(
    query: AttendanceReportQuery,
    empWhere: Record<string, unknown>,
    page: number,
    limit: number,
  ) {
    const { month, from, to } = this.getMonthRange(query.month);

    const [employees, total] = await Promise.all([
      this.prisma.employee.findMany({
        where: empWhere,
        orderBy: { employeeCode: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          department: { select: { id: true, name: true } },
          attendances: {
            where: { date: { gte: from, lte: to } },
            select: { status: true },
          },
        },
      }),
      this.prisma.employee.count({ where: empWhere }),
    ]);

    const data = employees.map((emp) => {
      let present = 0;
      let absent = 0;
      let halfDay = 0;
      let onLeave = 0;
      for (const a of emp.attendances) {
        if (a.status === AttendanceStatus.PRESENT) present++;
        else if (a.status === AttendanceStatus.ABSENT) absent++;
        else if (a.status === AttendanceStatus.HALF_DAY) halfDay++;
        else if (a.status === AttendanceStatus.ON_LEAVE) onLeave++;
      }
      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        employeeName: `${emp.firstName} ${emp.lastName}`,
        departmentName: emp.department?.name ?? '—',
        month,
        present,
        absent,
        halfDay,
        onLeave,
        totalRecords: emp.attendances.length,
      };
    });

    return { reportType: 'MONTHLY', month, data, total, page, limit };
  }

  private async dateRangeReport(
    query: AttendanceReportQuery,
    empWhere: Record<string, unknown>,
    page: number,
    limit: number,
  ) {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());
    const from = this.parseDateOnly(query.from || today);
    const to = this.parseDateOnly(query.to || today);

    const sundayOnly =
      query.sundayOnly === true || query.sundayOnly === 'true';
    const sundayWorkStatus =
      typeof query.sundayWorkStatus === 'string'
        ? query.sundayWorkStatus.trim().toUpperCase()
        : '';

    const where: Record<string, unknown> = {
      date: { gte: from, lte: to },
      employee: empWhere,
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

    const [records, total] = await Promise.all([
      this.prisma.attendance.findMany({
        where,
        orderBy: [{ date: 'desc' }, { employee: { employeeCode: 'asc' } }],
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
        },
      }),
      this.prisma.attendance.count({ where }),
    ]);

    const data = records.map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      employeeCode: r.employee.employeeCode,
      employeeName: `${r.employee.firstName} ${r.employee.lastName}`,
      departmentName: r.employee.department?.name ?? '—',
      date: r.date.toISOString().slice(0, 10),
      checkIn: r.checkIn,
      checkOut: r.checkOut,
      status: r.status,
    }));

    return { reportType: query.reportType, data, total, page, limit };
  }

  private async musterRollReport(
    query: AttendanceReportQuery,
    empWhere: Record<string, unknown>,
    page: number,
    limit: number,
  ) {
    const { month, from, to, dates } = this.getMonthRange(query.month);

    const [employees, total] = await Promise.all([
      this.prisma.employee.findMany({
        where: empWhere,
        orderBy: { employeeCode: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          department: { select: { id: true, name: true } },
          attendances: {
            where: { date: { gte: from, lte: to } },
            select: { date: true, status: true },
          },
        },
      }),
      this.prisma.employee.count({ where: empWhere }),
    ]);

    const data = employees.map((emp) => {
      const days: Record<string, string> = {};
      for (const d of dates) days[d] = '-';
      for (const a of emp.attendances) {
        const key = a.date.toISOString().slice(0, 10);
        days[key] = a.status;
      }
      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        employeeName: `${emp.firstName} ${emp.lastName}`,
        departmentName: emp.department?.name ?? '—',
        days,
      };
    });

    return { reportType: 'MUSTER_ROLL', month, dates, data, total, page, limit };
  }

  private async workingHoursReport(
    query: AttendanceReportQuery,
    empWhere: Record<string, unknown>,
    page: number,
    limit: number,
  ) {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());
    const from = this.parseDateOnly(query.from || today);
    const to = this.parseDateOnly(query.to || today);

    const sundayOnly =
      query.sundayOnly === true || query.sundayOnly === 'true';
    const sundayWorkStatus =
      typeof query.sundayWorkStatus === 'string'
        ? query.sundayWorkStatus.trim().toUpperCase()
        : '';

    const where: Record<string, unknown> = {
      date: { gte: from, lte: to },
      employee: empWhere,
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

    const [records, total] = await Promise.all([
      this.prisma.attendance.findMany({
        where,
        orderBy: [{ date: 'desc' }, { employee: { employeeCode: 'asc' } }],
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
          punches: { orderBy: { punchTime: 'asc' } },
        },
      }),
      this.prisma.attendance.count({ where }),
    ]);

    const data = records.map((r) => {
      let totalMinutes = 0;
      let openIn: Date | null = null;
      let cycles = 0;

      if (r.punches.length > 0) {
        for (const p of r.punches) {
          if (p.punchType === PunchType.CHECK_IN) {
            if (!openIn) openIn = p.punchTime;
          } else if (p.punchType === PunchType.CHECK_OUT && openIn) {
            const diffMs = p.punchTime.getTime() - openIn.getTime();
            if (diffMs > 0) {
              totalMinutes += Math.floor(diffMs / 60000);
              cycles++;
            }
            openIn = null;
          }
        }
      } else if (r.checkIn && r.checkOut) {
        const diffMs = r.checkOut.getTime() - r.checkIn.getTime();
        if (diffMs > 0) {
          totalMinutes = Math.floor(diffMs / 60000);
          cycles = 1;
        }
      }

      const hours = Math.floor(totalMinutes / 60);
      const mins = totalMinutes % 60;

      return {
        id: r.id,
        employeeCode: r.employee.employeeCode,
        employeeName: `${r.employee.firstName} ${r.employee.lastName}`,
        departmentName: r.employee.department?.name ?? '—',
        date: r.date.toISOString().slice(0, 10),
        checkIn: r.checkIn,
        checkOut: r.checkOut,
        cycles,
        incomplete: Boolean(openIn) || (Boolean(r.checkIn) && !r.checkOut),
        durationMinutes: totalMinutes,
        durationFormatted: `${hours}h ${String(mins).padStart(2, '0')}m`,
        status: r.status,
      };
    });

    return { reportType: 'WORKING_HOURS', data, total, page, limit };
  }

  private async missingPunchReport(
    query: AttendanceReportQuery,
    empWhere: Record<string, unknown>,
    page: number,
    limit: number,
  ) {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());
    const from = this.parseDateOnly(query.from || today);
    const to = this.parseDateOnly(query.to || today);

    const where = {
      date: { gte: from, lte: to },
      employee: empWhere,
      OR: [{ checkIn: null }, { checkOut: null }],
    };

    const [records, total] = await Promise.all([
      this.prisma.attendance.findMany({
        where,
        orderBy: [{ date: 'desc' }, { employee: { employeeCode: 'asc' } }],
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
        },
      }),
      this.prisma.attendance.count({ where }),
    ]);

    const data = records.map((r) => ({
      id: r.id,
      employeeCode: r.employee.employeeCode,
      employeeName: `${r.employee.firstName} ${r.employee.lastName}`,
      departmentName: r.employee.department?.name ?? '—',
      date: r.date.toISOString().slice(0, 10),
      checkIn: r.checkIn,
      checkOut: r.checkOut,
      missingType:
        !r.checkIn && !r.checkOut
          ? 'BOTH_MISSING'
          : !r.checkIn
            ? 'MISSING_CHECK_IN'
            : 'MISSING_CHECK_OUT',
      status: r.status,
    }));

    return { reportType: 'MISSING_PUNCH', data, total, page, limit };
  }

  private async discrepancyReport(
    query: AttendanceReportQuery,
    empWhere: Record<string, unknown>,
    page: number,
    limit: number,
  ) {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());
    const from = this.parseDateOnly(query.from || today);
    const to = this.parseDateOnly(query.to || today);

    const records = await this.prisma.attendance.findMany({
      where: {
        date: { gte: from, lte: to },
        employee: empWhere,
      },
      orderBy: [{ date: 'desc' }, { employee: { employeeCode: 'asc' } }],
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
        punches: { select: { id: true } },
      },
    });

    const discrepancies = records
      .map((r) => {
        const issues: string[] = [];
        if (r.checkIn && !r.checkOut) issues.push('Missing Check-Out');
        if (!r.checkIn && r.checkOut) issues.push('Missing Check-In');
        if (r.checkIn && r.checkOut && r.checkOut < r.checkIn) {
          issues.push('Check-Out Earlier Than Check-In');
        }
        if (r.status === AttendanceStatus.PRESENT && r.punches.length === 0 && !r.checkIn) {
          issues.push('Present Without Punch');
        }
        if (issues.length === 0) return null;
        return {
          id: r.id,
          employeeCode: r.employee.employeeCode,
          employeeName: `${r.employee.firstName} ${r.employee.lastName}`,
          departmentName: r.employee.department?.name ?? '—',
          date: r.date.toISOString().slice(0, 10),
          checkIn: r.checkIn,
          checkOut: r.checkOut,
          status: r.status,
          discrepancy: issues.join('; '),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const total = discrepancies.length;
    const data = discrepancies.slice((page - 1) * limit, page * limit);

    return { reportType: 'DISCREPANCY', data, total, page, limit };
  }
}
