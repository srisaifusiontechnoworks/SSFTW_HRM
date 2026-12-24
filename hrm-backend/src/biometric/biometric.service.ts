import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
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
}
