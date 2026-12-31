import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BiometricService } from './biometric.service.js';

describe('BiometricService (ZKTeco ADMS / TA Push)', () => {
  let service: BiometricService;
  let mockPrisma: any;
  let storedPunches: Map<string, any>;
  let syncLogs: any[];

  beforeEach(() => {
    process.env.BIOMETRIC_ALLOWED_SERIALS = 'ZK-F09-001,ZK-F09-002';
    process.env.BIOMETRIC_TIMEZONE_OFFSET = '+05:30';
    storedPunches = new Map();
    syncLogs = [];

    mockPrisma = {
      biometricDevice: {
        upsert: vi.fn(async ({ where, create, update }: any) => ({
          id: 'dev-1',
          serialNumber: where.serialNumber,
          ...(create ?? {}),
          ...(update ?? {}),
        })),
      },
      biometricRawPunch: {
        findUnique: vi.fn(async ({ where }: any) => {
          return storedPunches.get(where.idempotencyKey) ?? null;
        }),
        create: vi.fn(async ({ data }: any) => {
          const record = { id: `punch-${storedPunches.size + 1}`, ...data };
          storedPunches.set(data.idempotencyKey, record);
          return record;
        }),
      },
      biometricSyncLog: {
        create: vi.fn(async ({ data }: any) => {
          const log = { id: `log-${syncLogs.length + 1}`, ...data };
          syncLogs.push(log);
          return log;
        }),
      },
      $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
    };

    service = new BiometricService(mockPrisma);
  });

  it('1. handles device registration handshake and returns ADMS options', async () => {
    const res = await service.handleHandshake(
      'ZK-F09-001',
      { pushver: '2.4.1' },
      '192.168.1.122',
    );

    expect(res).toContain('GET OPTION FROM: ZK-F09-001');
    expect(res).toContain('ATTLOGStamp=0');
    expect(res).toContain('Realtime=1');
    expect(mockPrisma.biometricDevice.upsert).toHaveBeenCalledTimes(1);
    expect(syncLogs[0].tableType).toBe('HANDSHAKE');
  });

  it('2. ingests a valid ATTLOG punch upload and returns OK: 1', async () => {
    const body = '1001\t2026-12-23 09:05:12\t0\t1\t0\t0\t0\n';
    const res = await service.handleCdataUpload(
      'ZK-F09-001',
      'ATTLOG',
      body,
      '192.168.1.122',
    );

    expect(res).toBe('OK: 1');
    expect(storedPunches.size).toBe(1);
    const punch = Array.from(storedPunches.values())[0];
    expect(punch.deviceUserPin).toBe('1001');
    expect(punch.rawTimestamp).toBe('2026-12-23 09:05:12');
    expect(punch.attState).toBe(0);
    expect(punch.verifyMode).toBe(1);
    expect(punch.workCode).toBe('0');
  });

  it('3. ingests multiple punches in a single batch request', async () => {
    const body = [
      '1001\t2026-12-23 09:00:00\t0\t1\t0',
      '1002\t2026-12-23 09:02:15\t0\t15\t0',
      '1001\t2026-12-23 18:05:00\t1\t1\t0',
    ].join('\r\n');

    const res = await service.handleCdataUpload('ZK-F09-001', 'ATTLOG', body);
    expect(res).toBe('OK: 3');
    expect(storedPunches.size).toBe(3);
  });

  it('4. handles duplicate delivery idempotently without overwriting', async () => {
    const body = '1001\t2026-12-23 09:05:12\t0\t1\t0\n';
    await service.handleCdataUpload('ZK-F09-001', 'ATTLOG', body);
    const second = await service.handleCdataUpload('ZK-F09-001', 'ATTLOG', body);

    expect(second).toBe('OK: 0');
    expect(storedPunches.size).toBe(1);
    expect(syncLogs[1].duplicateCount).toBe(1);
  });

  it('5. skips malformed records without discarding valid records in the same batch', async () => {
    const body = [
      '1001\t2026-12-23 09:00:00\t0\t1\t0',
      'BAD_LINE_WITHOUT_TABS',
      '1002\t2026-12-23 09:10:00\t0\t1\t0',
    ].join('\n');

    const res = await service.handleCdataUpload('ZK-F09-001', 'ATTLOG', body);
    expect(res).toBe('OK: 2');
    expect(storedPunches.size).toBe(2);
    expect(syncLogs[0].malformedCount).toBe(1);
    expect(syncLogs[0].status).toBe('PARTIAL');
  });

  it('6. rejects unknown or unauthorized device serial numbers', async () => {
    await expect(
      service.handleHandshake('UNKNOWN-SN-999', {}, '192.168.1.200'),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.handleCdataUpload('', 'ATTLOG', '1001\t2026-12-23 09:00:00\t0\t1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('7. preserves raw punch events even when employee mapping is not present', async () => {
    const body = 'UNMAPPED-PIN-77\t2026-12-23 09:15:00\t0\t1\t0\n';
    const res = await service.handleCdataUpload('ZK-F09-001', 'ATTLOG', body);

    expect(res).toBe('OK: 1');
    const punch = Array.from(storedPunches.values())[0];
    expect(punch.deviceUserPin).toBe('UNMAPPED-PIN-77');
    expect(punch.processingStatus).toBeUndefined(); // DB default PENDING
  });

  it('8. propagates database transaction failure so device can retry safely', async () => {
    mockPrisma.$transaction.mockRejectedValueOnce(new Error('DB connection lost'));
    const body = '1001\t2026-12-23 09:05:12\t0\t1\t0\n';

    await expect(
      service.handleCdataUpload('ZK-F09-001', 'ATTLOG', body),
    ).rejects.toThrow('DB connection lost');
    expect(storedPunches.size).toBe(0);

    // Retry succeeds
    const retryRes = await service.handleCdataUpload('ZK-F09-001', 'ATTLOG', body);
    expect(retryRes).toBe('OK: 1');
    expect(storedPunches.size).toBe(1);
  });

  it('9. rejects invalid calendar timestamps (e.g. Feb 30 or hour 99)', async () => {
    const body = [
      '1001\t2026-02-30 09:00:00\t0\t1',
      '1002\t2026-12-23 99:00:00\t0\t1',
    ].join('\n');

    const res = await service.handleCdataUpload('ZK-F09-001', 'ATTLOG', body);
    expect(res).toBe('OK: 0');
    expect(storedPunches.size).toBe(0);
    expect(syncLogs[0].malformedCount).toBe(2);
    expect(syncLogs[0].status).toBe('FAILED');
  });

  it('10. ignores unsupported payload types and biometric templates (BIODATA/FINGERTMP/FACE)', async () => {
    const res = await service.handleCdataUpload(
      'ZK-F09-001',
      'FINGERTMP',
      'PIN=1001\tFID=0\tTMP=BASE64DATA',
    );
    expect(res).toBe('OK');
    expect(storedPunches.size).toBe(0);
  });

  it('11. handles device polling (getrequest), devicecmd, and ping', async () => {
    expect(await service.handleGetRequest('ZK-F09-001', '192.168.1.122')).toBe('OK');
    expect(await service.handleDeviceCmd('ZK-F09-001')).toBe('OK');
    expect(service.handlePing()).toBe('OK');
  });

  it('12. distinguishes same-second punches with different attState via raw-record hash', async () => {
    const body = [
      '1001\t2026-12-23 09:05:12\t0\t1\t0',
      '1001\t2026-12-23 09:05:12\t1\t1\t0',
    ].join('\n');

    const res = await service.handleCdataUpload('ZK-F09-001', 'ATTLOG', body);
    expect(res).toBe('OK: 2');
    expect(storedPunches.size).toBe(2);
  });

  it('13. uses configurable handshake constants when env vars are set', async () => {
    process.env.BIOMETRIC_ATTLOG_STAMP = '1700000000';
    process.env.BIOMETRIC_TRANS_TIMES = '08:00;20:00';
    process.env.BIOMETRIC_TRANS_FLAG = '1111111111';

    const res = await service.handleHandshake('ZK-F09-001', {}, '192.168.1.122');
    expect(res).toContain('ATTLOGStamp=1700000000');
    expect(res).toContain('TransTimes=08:00;20:00');
    expect(res).toContain('TransFlag=1111111111');
  });

  it('14. processRawPunchesForDate interprets attState=255 (first=CHECK_IN, last=CHECK_OUT), skips unmapped, and is idempotent', async () => {
    const createdPunches: any[] = [];
    mockPrisma.biometricRawPunch.findMany = vi.fn().mockResolvedValue([
      {
        id: 'r1',
        serialNumber: 'ZK-F09-001',
        deviceUserPin: '10',
        punchTime: new Date('2026-12-30T03:25:00Z'),
        attState: 255,
      },
      {
        id: 'r2',
        serialNumber: 'ZK-F09-001',
        deviceUserPin: '10',
        punchTime: new Date('2026-12-30T07:30:00Z'),
        attState: 255,
      },
      {
        id: 'r3',
        serialNumber: 'ZK-F09-001',
        deviceUserPin: '10',
        punchTime: new Date('2026-12-30T12:40:00Z'),
        attState: 255,
      },
      {
        id: 'r4',
        serialNumber: 'ZK-F09-001',
        deviceUserPin: '999',
        punchTime: new Date('2026-12-30T04:00:00Z'),
        attState: 255,
      },
    ]);
    mockPrisma.biometricUserMapping = {
      findMany: vi.fn().mockResolvedValue([
        {
          serialNumber: 'ZK-F09-001',
          deviceUserPin: '10',
          employeeId: 'emp-10',
        },
      ]),
    };
    mockPrisma.$transaction = vi.fn(async (cb: any) =>
      cb({
        attendancePunch: {
          findFirst: vi.fn(async ({ where }: any) =>
            createdPunches.find(
              (p) =>
                p.employeeId === where.employeeId &&
                p.punchTime.getTime() === where.punchTime.getTime(),
            ) ?? null,
          ),
          create: vi.fn(async ({ data }: any) => {
            createdPunches.push(data);
            return data;
          }),
        },
        attendance: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: 'att-1' }),
        },
      }),
    );

    const firstRun = await service.processRawPunchesForDate('2026-12-30');
    expect(firstRun.mappedEmployees).toBe(1);
    expect(firstRun.unmappedCount).toBe(1);
    expect(firstRun.createdPunches).toBe(2);
    expect(createdPunches[0].punchType).toBe('CHECK_IN');
    expect(createdPunches[1].punchType).toBe('CHECK_OUT');

    const secondRun = await service.processRawPunchesForDate('2026-12-30');
    expect(secondRun.createdPunches).toBe(0);
    expect(secondRun.skippedDuplicates).toBe(2);
  });
});
