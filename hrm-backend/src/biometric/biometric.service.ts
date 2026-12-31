import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { BiometricSyncStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { parseAttlogPayload } from './adms-parser.js';

@Injectable()
export class BiometricService {
  private readonly logger = new Logger(BiometricService.name);

  constructor(private readonly prisma: PrismaService) {}

  private getAllowedSerials(): Set<string> {
    const raw = process.env.BIOMETRIC_ALLOWED_SERIALS ?? '';
    return new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    );
  }

  private getTimezoneOffset(): string {
    return process.env.BIOMETRIC_TIMEZONE_OFFSET?.trim() || '+05:30';
  }

  assertAllowedSerial(serialNumber: string | undefined): string {
    const sn = serialNumber?.trim();
    if (!sn || !/^[a-zA-Z0-9_-]{3,64}$/.test(sn)) {
      throw new BadRequestException('Valid device serial number (SN) is required');
    }

    const allowed = this.getAllowedSerials();
    if (!allowed.has(sn)) {
      this.logger.warn(`Rejected biometric request from unauthorized SN=${sn}`);
      throw new ForbiddenException('Device serial number is not authorized');
    }

    return sn;
  }

  async handleHandshake(
    serialNumber: string | undefined,
    query: Record<string, string | undefined>,
    sourceIp?: string,
  ): Promise<string> {
    const sn = this.assertAllowedSerial(serialNumber);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const device = await tx.biometricDevice.upsert({
        where: { serialNumber: sn },
        create: {
          serialNumber: sn,
          ipAddress: sourceIp ?? null,
          pushVersion: query.pushver ?? null,
          lastSeenAt: now,
        },
        update: {
          ipAddress: sourceIp ?? undefined,
          pushVersion: query.pushver ?? undefined,
          lastSeenAt: now,
        },
      });

      await tx.biometricSyncLog.create({
        data: {
          deviceId: device.id,
          serialNumber: sn,
          endpoint: 'GET /iclock/cdata',
          tableType: 'HANDSHAKE',
          status: BiometricSyncStatus.RECEIVED,
          sourceIp: sourceIp ?? null,
        },
      });
    });

    this.logger.log(`ADMS handshake completed for SN=${sn}`);

    const attlogStamp = process.env.BIOMETRIC_ATTLOG_STAMP?.trim() || '0';
    const transTimes = process.env.BIOMETRIC_TRANS_TIMES?.trim() || '00:00;14:05';
    const transFlag = process.env.BIOMETRIC_TRANS_FLAG?.trim() || '1111000000';
    const realtime = process.env.BIOMETRIC_REALTIME?.trim() || '1';

    return [
      `GET OPTION FROM: ${sn}`,
      `ATTLOGStamp=${attlogStamp}`,
      'OPERLOGStamp=0',
      'ATTPHOTOStamp=0',
      'ErrorDelay=30',
      'Delay=10',
      `TransTimes=${transTimes}`,
      'TransInterval=1',
      `TransFlag=${transFlag}`,
      `Realtime=${realtime}`,
      'Encrypt=0',
    ].join('\n');
  }

  async handleCdataUpload(
    serialNumber: string | undefined,
    table: string | undefined,
    rawBody: string,
    sourceIp?: string,
  ): Promise<string> {
    const sn = this.assertAllowedSerial(serialNumber);
    const normalizedTable = (table ?? '').trim().toUpperCase();

    if (normalizedTable !== 'ATTLOG') {
      this.logger.warn(
        `Ignored unsupported/template ADMS table=${normalizedTable || 'NONE'} from SN=${sn}`,
      );
      return 'OK';
    }

    const parsed = parseAttlogPayload(rawBody, this.getTimezoneOffset());
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const device = await tx.biometricDevice.upsert({
        where: { serialNumber: sn },
        create: {
          serialNumber: sn,
          ipAddress: sourceIp ?? null,
          lastSeenAt: now,
          lastSyncAt: now,
        },
        update: {
          ipAddress: sourceIp ?? undefined,
          lastSeenAt: now,
          lastSyncAt: now,
        },
      });

      let insertedCount = 0;
      let duplicateCount = 0;

      for (const record of parsed.valid) {
        const rawHash = createHash('sha256')
          .update(record.rawLine.trim())
          .digest('hex')
          .slice(0, 16);
        const idempotencyKey = `${sn}:${record.deviceUserPin}:${record.rawTimestamp}:${rawHash}`;
        const existing = await tx.biometricRawPunch.findUnique({
          where: { idempotencyKey },
          select: { id: true },
        });

        if (existing) {
          duplicateCount++;
          continue;
        }

        await tx.biometricRawPunch.create({
          data: {
            deviceId: device.id,
            serialNumber: sn,
            deviceUserPin: record.deviceUserPin,
            punchTime: record.punchTime,
            rawTimestamp: record.rawTimestamp,
            verifyMode: record.verifyMode,
            attState: record.attState,
            workCode: record.workCode,
            rawLine: record.rawLine,
            idempotencyKey,
          },
        });
        insertedCount++;
      }

      const totalRecords = parsed.valid.length + parsed.malformed.length;
      const status =
        parsed.malformed.length > 0
          ? parsed.valid.length > 0
            ? BiometricSyncStatus.PARTIAL
            : BiometricSyncStatus.FAILED
          : BiometricSyncStatus.PARSED;

      await tx.biometricSyncLog.create({
        data: {
          deviceId: device.id,
          serialNumber: sn,
          endpoint: 'POST /iclock/cdata',
          tableType: 'ATTLOG',
          totalRecords,
          insertedCount,
          duplicateCount,
          malformedCount: parsed.malformed.length,
          status,
          errorMessage:
            parsed.malformed.length > 0
              ? `${parsed.malformed.length} malformed record(s) skipped`
              : null,
          sourceIp: sourceIp ?? null,
        },
      });

      return { insertedCount, duplicateCount, malformedCount: parsed.malformed.length };
    });

    this.logger.log(
      `ADMS ATTLOG SN=${sn}: inserted=${result.insertedCount}, duplicates=${result.duplicateCount}, malformed=${result.malformedCount}`,
    );

    if (result.insertedCount > 0 && Boolean(this.prisma.biometricUserMapping?.findMany)) {
      const istDates = Array.from(
        new Set(
          parsed.valid.map((r) => {
            const ist = new Date(r.punchTime.getTime() + 5.5 * 60 * 60 * 1000);
            return ist.toISOString().slice(0, 10);
          }),
        ),
      );
      for (const d of istDates) {
        try {
          await this.processRawPunchesForDate(d);
        } catch (err) {
          this.logger.warn(
            `Auto biometric processing failed for ${d}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    return `OK: ${result.insertedCount}`;
  }

  async handleGetRequest(
    serialNumber: string | undefined,
    sourceIp?: string,
  ): Promise<string> {
    const sn = this.assertAllowedSerial(serialNumber);
    await this.prisma.biometricDevice.upsert({
      where: { serialNumber: sn },
      create: {
        serialNumber: sn,
        ipAddress: sourceIp ?? null,
        lastSeenAt: new Date(),
      },
      update: {
        ipAddress: sourceIp ?? undefined,
        lastSeenAt: new Date(),
      },
    });
    return 'OK';
  }

  async handleDeviceCmd(serialNumber: string | undefined): Promise<string> {
    this.assertAllowedSerial(serialNumber);
    return 'OK';
  }

  handlePing(): string {
    return 'OK';
  }

  /**
   * Interprets BiometricRawPunch records for a given IST date (YYYY-MM-DD)
   * using BiometricUserMapping:
   * - attState = 255: first punch = CHECK_IN, last punch = CHECK_OUT, intermediate preserved.
   * - Idempotent: skips already-created BIOMETRIC AttendancePunch records.
   * - Preserves existing MANUAL attendance records without overwriting.
   */
  async processRawPunchesForDate(dateStr: string) {
    const startUtc = new Date(`${dateStr}T00:00:00+05:30`);
    const endUtc = new Date(`${dateStr}T23:59:59.999+05:30`);
    const attendanceDate = new Date(`${dateStr}T00:00:00.000Z`);

    const rawPunches = await this.prisma.biometricRawPunch.findMany({
      where: { punchTime: { gte: startUtc, lte: endUtc } },
      orderBy: { punchTime: 'asc' },
    });

    const mappings = await this.prisma.biometricUserMapping.findMany({
      where: { isActive: true },
      select: { serialNumber: true, deviceUserPin: true, employeeId: true },
    });
    const mapByKey = new Map(
      mappings.map((m) => [`${m.serialNumber}:${m.deviceUserPin}`, m.employeeId]),
    );

    const byEmployee = new Map<string, typeof rawPunches>();
    let unmappedCount = 0;
    for (const raw of rawPunches) {
      const empId = mapByKey.get(`${raw.serialNumber}:${raw.deviceUserPin}`);
      if (!empId) {
        unmappedCount++;
        continue;
      }
      const list = byEmployee.get(empId) ?? [];
      list.push(raw);
      byEmployee.set(empId, list);
    }

    let createdPunches = 0;
    let skippedDuplicates = 0;

    for (const [employeeId, punches] of byEmployee.entries()) {
      if (punches.length === 0) continue;
      const first = punches[0];
      const last = punches.length > 1 ? punches[punches.length - 1] : null;
      const candidates: Array<{ punchTime: Date; type: 'CHECK_IN' | 'CHECK_OUT' }> = [
        { punchTime: first.punchTime, type: 'CHECK_IN' },
      ];
      if (last) {
        candidates.push({ punchTime: last.punchTime, type: 'CHECK_OUT' });
      }

      await this.prisma.$transaction(async (tx) => {
        let att = await tx.attendance.findUnique({
          where: { employeeId_date: { employeeId, date: attendanceDate } },
        });
        if (!att) {
          att = await tx.attendance.create({
            data: {
              employeeId,
              date: attendanceDate,
              checkIn: first.punchTime,
              checkOut: last ? last.punchTime : null,
              status: 'PRESENT',
            },
          });
        } else if (last && tx.attendancePunch.findFirst) {
          const hasManual = await tx.attendancePunch.findFirst({
            where: { attendanceId: att.id, source: 'MANUAL' },
            select: { id: true },
          });
          if (!hasManual && (!att.checkOut || last.punchTime > att.checkOut)) {
            att = await tx.attendance.update({
              where: { id: att.id },
              data: { checkOut: last.punchTime },
            });
          }
        }

        for (const c of candidates) {
          const existing = await tx.attendancePunch.findFirst({
            where: {
              employeeId,
              punchTime: c.punchTime,
              source: 'BIOMETRIC',
            },
            select: { id: true },
          });
          if (existing) {
            skippedDuplicates++;
            continue;
          }
          await tx.attendancePunch.create({
            data: {
              attendanceId: att.id,
              employeeId,
              punchTime: c.punchTime,
              punchType: c.type,
              source: 'BIOMETRIC',
            },
          });
          createdPunches++;
        }
      });
    }

    return {
      date: dateStr,
      totalRaw: rawPunches.length,
      mappedEmployees: byEmployee.size,
      unmappedCount,
      createdPunches,
      skippedDuplicates,
    };
  }

  async listEmployeeMappings(actor: AuthenticatedUser, employeeId: string) {
    if (actor.category !== 'HR' && actor.category !== 'CEO' && actor.category !== 'CIO') {
      throw new ForbiddenException('Insufficient permissions to view biometric mappings');
    }
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }
    const [mappings, devices] = await Promise.all([
      this.prisma.biometricUserMapping.findMany({
        where: { employeeId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.biometricDevice.findMany({
        where: { isActive: true },
        select: { id: true, serialNumber: true, deviceName: true },
        orderBy: { serialNumber: 'asc' },
      }),
    ]);
    const currentPin = mappings.find((m) => m.isActive)?.deviceUserPin ?? null;
    return {
      mappings,
      devices: devices.map((d) => ({
        id: d.id,
        serialNumber: d.serialNumber,
        name: d.deviceName,
      })),
      currentPin,
    };
  }

  async upsertEmployeeMapping(
    actor: AuthenticatedUser,
    employeeId: string,
    dto: { serialNumber?: string; deviceUserPin: string },
  ) {
    if (actor.category !== 'HR') {
      throw new ForbiddenException('Only HR can manage biometric mappings');
    }
    const pin = dto.deviceUserPin?.trim();
    if (!pin) {
      throw new BadRequestException('Biometric ID (deviceUserPin) is required');
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    const requestedSn = dto.serialNumber?.trim();
    const device = requestedSn
      ? await this.prisma.biometricDevice.findUnique({
          where: { serialNumber: requestedSn },
          select: { id: true, serialNumber: true, isActive: true },
        })
      : await this.prisma.biometricDevice.findFirst({
          where: { isActive: true },
          select: { id: true, serialNumber: true, isActive: true },
          orderBy: { serialNumber: 'asc' },
        });
    if (!device || !device.isActive) {
      throw new BadRequestException('No active biometric device is configured');
    }
    const sn = device.serialNumber;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existingPin = await tx.biometricUserMapping.findFirst({
          where: { serialNumber: sn, deviceUserPin: pin },
        });
        if (existingPin && existingPin.employeeId !== employeeId && existingPin.isActive) {
          throw new ConflictException(
            `Biometric ID ${pin} is already assigned to another employee`,
          );
        }
        if (existingPin && existingPin.employeeId === employeeId && existingPin.isActive) {
          return existingPin;
        }

        const currentMapping = await tx.biometricUserMapping.findFirst({
          where: { serialNumber: sn, employeeId, isActive: true },
          orderBy: { createdAt: 'desc' },
        });

        // Remove any stale inactive row holding the target PIN so update/create never hits P2002
        if (existingPin && !existingPin.isActive) {
          await tx.biometricUserMapping.delete({ where: { id: existingPin.id } });
        }

        const saved = currentMapping
          ? await tx.biometricUserMapping.update({
              where: { id: currentMapping.id },
              data: { deviceUserPin: pin },
            })
          : await tx.biometricUserMapping.create({
              data: {
                serialNumber: sn,
                deviceUserPin: pin,
                employeeId,
                isActive: true,
              },
            });

        if (tx.auditLog?.create) {
          await tx.auditLog.create({
            data: {
              userId: actor.id,
              action: currentMapping
                ? 'BIOMETRIC_MAPPING_UPDATED'
                : 'BIOMETRIC_MAPPING_CREATED',
              resource: 'BiometricUserMapping',
              targetId: saved.id,
              metadata: {
                employeeId,
                serialNumber: sn,
                previousPin: currentMapping?.deviceUserPin ?? null,
                newPin: pin,
              },
            },
          });
        }
        return saved;
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Biometric ID ${pin} is already assigned to another employee`,
        );
      }
      throw err;
    }
  }

  async listInputLogs(
    actor: AuthenticatedUser,
    query: {
      page?: number;
      limit?: number;
      date?: string;
      deviceUserPin?: string;
      mappingStatus?: string;
    },
  ) {
    if (
      actor.category !== 'HR' &&
      actor.category !== 'CEO' &&
      actor.category !== 'CIO'
    ) {
      throw new ForbiddenException(
        'Insufficient permissions to view biometric input logs',
      );
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const where: Record<string, unknown> = {};

    if (query.date) {
      const start = new Date(`${query.date}T00:00:00+05:30`);
      const end = new Date(`${query.date}T23:59:59.999+05:30`);
      if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
        where.punchTime = { gte: start, lte: end };
      }
    }
    if (query.deviceUserPin?.trim()) {
      where.deviceUserPin = query.deviceUserPin.trim();
    }

    const [rawPunches, mappings] = await Promise.all([
      this.prisma.biometricRawPunch.findMany({
        where,
        orderBy: { punchTime: 'desc' },
        take: 500,
        select: {
          id: true,
          serialNumber: true,
          deviceUserPin: true,
          punchTime: true,
          attState: true,
        },
      }),
      this.prisma.biometricUserMapping.findMany({
        where: { isActive: true },
        select: { serialNumber: true, deviceUserPin: true, employeeId: true },
      }),
    ]);

    const mapByKey = new Map(
      mappings.map((m) => [`${m.serialNumber}:${m.deviceUserPin}`, m.employeeId]),
    );
    const empIds = Array.from(new Set(mappings.map((m) => m.employeeId)));
    const employees = empIds.length
      ? await this.prisma.employee.findMany({
          where: { id: { in: empIds } },
          select: { id: true, employeeCode: true, firstName: true, lastName: true },
        })
      : [];
    const empById = new Map(employees.map((e) => [e.id, e]));

    let items = rawPunches.map((raw) => {
      const employeeId =
        mapByKey.get(`${raw.serialNumber}:${raw.deviceUserPin}`) ?? null;
      const emp = employeeId ? empById.get(employeeId) : undefined;
      const mappingStatus = employeeId ? 'MAPPED' : 'UNMAPPED';
      const processingStatus =
        raw.attState === 255
          ? 'UNINTERPRETED_ATT_STATE_255'
          : employeeId
            ? 'MAPPED_READY'
            : 'UNMAPPED';
      return {
        id: raw.id,
        serialNumber: raw.serialNumber,
        deviceUserPin: raw.deviceUserPin,
        punchTime: raw.punchTime,
        attState: raw.attState,
        mappingStatus,
        processingStatus,
        employeeId,
        employeeCode: emp?.employeeCode ?? null,
        employeeName: emp ? `${emp.firstName} ${emp.lastName}`.trim() : null,
      };
    });

    if (query.mappingStatus === 'MAPPED' || query.mappingStatus === 'UNMAPPED') {
      items = items.filter((item) => item.mappingStatus === query.mappingStatus);
    }

    const total = items.length;
    const paged = items.slice((page - 1) * limit, page * limit);
    return { items: paged, total, page, limit };
  }
}
