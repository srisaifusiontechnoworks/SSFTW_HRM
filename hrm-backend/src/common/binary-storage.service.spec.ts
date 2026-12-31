import {
  BadRequestException,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BinaryStorageService } from './binary-storage.service.js';

describe('BinaryStorageService', () => {
  const originalKey = process.env.FILE_ENCRYPTION_KEY;
  const originalKeys = process.env.FILE_ENCRYPTION_KEYS;
  const originalActiveId = process.env.FILE_ENCRYPTION_ACTIVE_KEY_ID;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.FILE_ENCRYPTION_KEY;
    else process.env.FILE_ENCRYPTION_KEY = originalKey;

    if (originalKeys === undefined) delete process.env.FILE_ENCRYPTION_KEYS;
    else process.env.FILE_ENCRYPTION_KEYS = originalKeys;

    if (originalActiveId === undefined) {
      delete process.env.FILE_ENCRYPTION_ACTIVE_KEY_ID;
    } else {
      process.env.FILE_ENCRYPTION_ACTIVE_KEY_ID = originalActiveId;
    }
  });

  it('encrypts and decrypts binary content with AES-256-GCM', () => {
    process.env.FILE_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const service = new BinaryStorageService({} as any);
    const plain = Buffer.from('%PDF-1.4 synthetic test content');

    const enc = service.encryptBuffer(plain);
    expect(enc.encryptionAlg).toBe('AES-256-GCM');
    expect(enc.content.equals(plain)).toBe(false);

    const dec = service.decryptBuffer(enc.content, enc.iv, enc.authTag);
    expect(dec.equals(plain)).toBe(true);
  });

  it('fails closed when FILE_ENCRYPTION_KEY is missing', () => {
    delete process.env.FILE_ENCRYPTION_KEY;
    delete process.env.FILE_ENCRYPTION_KEYS;
    const service = new BinaryStorageService({} as any);
    expect(() => service.encryptBuffer(Buffer.from('secret'))).toThrow(
      ServiceUnavailableException,
    );
  });

  it('rejects unsupported ownerModule names', async () => {
    const service = new BinaryStorageService({} as any);
    await expect(
      service.storeOwnedBinary({} as any, {
        ownerModule: 'ARBITRARY_MODULE',
        ownerRecordId: 'rec_1',
        buffer: Buffer.from('abc'),
        mimeType: 'application/pdf',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('stores and reads back owned binary content with SHA-256 verification', async () => {
    const plain = Buffer.from('synthetic png bytes');
    let storedBinary: any = null;
    let storedOwner: any = null;
    const prismaMock = {
      storedBinaryContent: {
        create: vi.fn(async ({ data }) => {
          storedBinary = { id: 'bin_1', ...data };
          return storedBinary;
        }),
      },
      binaryContentOwner: {
        create: vi.fn(async ({ data }) => {
          storedOwner = { id: 'own_1', ...data };
          return storedOwner;
        }),
        findFirst: vi.fn(async () =>
          storedOwner ? { ...storedOwner, binaryContent: storedBinary } : null,
        ),
      },
    };
    const service = new BinaryStorageService(prismaMock as any);

    await service.storeOwnedBinary(prismaMock, {
      ownerModule: 'EMPLOYEE_DOCUMENT',
      ownerRecordId: 'doc_1',
      purpose: 'PAN',
      buffer: plain,
      mimeType: 'image/png',
      encrypt: false,
    });

    const read = await service.readOwnedBinary({
      ownerModule: 'EMPLOYEE_DOCUMENT',
      ownerRecordId: 'doc_1',
    });
    expect(read?.buffer.equals(plain)).toBe(true);
    expect(read?.checksumSha256).toBe(service.computeSha256(plain));
  });

  it('throws InternalServerErrorException when checksum mismatches', async () => {
    const prismaMock = {
      binaryContentOwner: {
        findFirst: vi.fn(async () => ({
          binaryContent: {
            content: Uint8Array.from(Buffer.from('tampered')),
            checksumSha256: 'deadbeef',
            sizeBytes: 8,
            mimeType: 'application/pdf',
            encryptionAlg: 'NONE',
            iv: null,
            authTag: null,
          },
        })),
      },
    };
    const service = new BinaryStorageService(prismaMock as any);
    await expect(
      service.readOwnedBinary({
        ownerModule: 'EMPLOYEE_DOCUMENT',
        ownerRecordId: 'doc_1',
      }),
    ).rejects.toThrow(InternalServerErrorException);
  });

  it('rejects tampered authentication tag during AES-256-GCM decryption', () => {
    process.env.FILE_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const service = new BinaryStorageService({} as any);
    const enc = service.encryptBuffer(Buffer.from('sensitive data'));
    const badTag = Buffer.from(enc.authTag);
    badTag[0] ^= 0xff;
    expect(() => service.decryptBuffer(enc.content, enc.iv, badTag)).toThrow();
  });

  it('supports multi-key historical decryption and fails closed on unknown keyId', () => {
    process.env.FILE_ENCRYPTION_KEYS = JSON.stringify({
      v1: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      v2: 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
    });
    process.env.FILE_ENCRYPTION_ACTIVE_KEY_ID = 'v1';
    const service = new BinaryStorageService({} as any);
    const encV1 = service.encryptBuffer(Buffer.from('historical v1'));
    expect(encV1.encryptionKeyId).toBe('v1');

    // Rotate active key to v2
    process.env.FILE_ENCRYPTION_ACTIVE_KEY_ID = 'v2';
    const encV2 = service.encryptBuffer(Buffer.from('new v2'));
    expect(encV2.encryptionKeyId).toBe('v2');

    // Both v1 and v2 decrypt with their respective keyIds
    expect(
      service.decryptBuffer(encV1.content, encV1.iv, encV1.authTag, 'v1').toString(),
    ).toBe('historical v1');
    expect(
      service.decryptBuffer(encV2.content, encV2.iv, encV2.authTag, 'v2').toString(),
    ).toBe('new v2');

    // Unknown keyId fails closed
    expect(() =>
      service.decryptBuffer(encV1.content, encV1.iv, encV1.authTag, 'v99'),
    ).toThrow(ServiceUnavailableException);
  });

  it('rejects invalid key length, invalid encoding, malformed JSON, and empty keyId', () => {
    const service = new BinaryStorageService({} as any);
    delete process.env.FILE_ENCRYPTION_KEYS;

    process.env.FILE_ENCRYPTION_KEY = 'short-key';
    expect(() => service.encryptBuffer(Buffer.from('x'))).toThrow(
      ServiceUnavailableException,
    );

    process.env.FILE_ENCRYPTION_KEY = 'z'.repeat(64);
    expect(() => service.encryptBuffer(Buffer.from('x'))).toThrow(
      ServiceUnavailableException,
    );

    delete process.env.FILE_ENCRYPTION_KEY;
    process.env.FILE_ENCRYPTION_KEYS = '{not-json';
    expect(() => service.encryptBuffer(Buffer.from('x'))).toThrow(
      ServiceUnavailableException,
    );

    process.env.FILE_ENCRYPTION_KEYS = JSON.stringify({
      '': '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    });
    expect(() => service.encryptBuffer(Buffer.from('x'))).toThrow(
      ServiceUnavailableException,
    );
  });

  it('reports orphaned binaries read-only without deleting', async () => {
    const findMany = vi.fn(async () => [
      { id: 'bin_orphan_1', createdAt: new Date('2026-12-30T00:00:00Z') },
    ]);
    const service = new BinaryStorageService({
      storedBinaryContent: { findMany },
    } as any);

    const orphans = await service.findOrphanedBinaries();
    expect(orphans).toHaveLength(1);
    expect(orphans[0].id).toBe('bin_orphan_1');
    expect(findMany).toHaveBeenCalledWith({
      where: { owner: { is: null } },
      select: { id: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  });
});
