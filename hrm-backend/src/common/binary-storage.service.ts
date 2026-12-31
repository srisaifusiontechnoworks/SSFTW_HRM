import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as crypto from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

export const ALLOWED_OWNER_MODULES = new Set(['EMPLOYEE_DOCUMENT'] as const);
export type BinaryOwnerModule = 'EMPLOYEE_DOCUMENT';

export interface StoredBinaryPayload {
  buffer: Buffer;
  mimeType: string;
  checksumSha256: string;
  sizeBytes: number;
}

@Injectable()
export class BinaryStorageService {
  constructor(private readonly prisma: PrismaService) {}

  private assertAllowedModule(ownerModule: string): BinaryOwnerModule {
    if (!ALLOWED_OWNER_MODULES.has(ownerModule as BinaryOwnerModule)) {
      throw new BadRequestException(
        `Unsupported binary owner module: ${ownerModule}`,
      );
    }
    return ownerModule as BinaryOwnerModule;
  }

  computeSha256(buffer: Buffer): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  private normalizeKey(raw: string): Buffer {
    const trimmed = raw.trim();
    if (!/^[0-9a-fA-F]{64}$/.test(trimmed)) {
      throw new ServiceUnavailableException(
        'Encryption key must be a 64-character hexadecimal string (256 bits)',
      );
    }
    return Buffer.from(trimmed, 'hex');
  }

  private getKeyRing(): { activeKeyId: string; keys: Map<string, Buffer> } {
    const keys = new Map<string, Buffer>();
    const activeKeyId =
      process.env.FILE_ENCRYPTION_ACTIVE_KEY_ID?.trim() ||
      process.env.FILE_ENCRYPTION_KEY_ID?.trim() ||
      'v1';

    const keysJson = process.env.FILE_ENCRYPTION_KEYS?.trim();
    if (keysJson) {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(keysJson) as Record<string, unknown>;
      } catch {
        throw new ServiceUnavailableException(
          'FILE_ENCRYPTION_KEYS is not valid JSON',
        );
      }
      for (const [id, val] of Object.entries(parsed)) {
        const trimmedId = id.trim();
        if (!trimmedId) {
          throw new ServiceUnavailableException(
            'FILE_ENCRYPTION_KEYS contains an empty key ID',
          );
        }
        if (typeof val !== 'string') {
          throw new ServiceUnavailableException(
            `Encryption key "${trimmedId}" must be a string`,
          );
        }
        keys.set(trimmedId, this.normalizeKey(val));
      }
    }

    const singleKey = process.env.FILE_ENCRYPTION_KEY?.trim();
    if (singleKey && !keys.has(activeKeyId)) {
      keys.set(activeKeyId, this.normalizeKey(singleKey));
    }

    return { activeKeyId, keys };
  }

  private getEncryptionKey(requestedKeyId?: string | null): {
    key: Buffer;
    keyId: string;
  } {
    const { activeKeyId, keys } = this.getKeyRing();
    const keyId = requestedKeyId?.trim() || activeKeyId;
    const key = keys.get(keyId);
    if (!key) {
      throw new ServiceUnavailableException(
        `Encryption key "${keyId}" is not configured; cannot encrypt/decrypt sensitive binary content`,
      );
    }
    return { key, keyId };
  }

  encryptBuffer(buffer: Buffer): {
    content: Buffer;
    encryptionAlg: string;
    encryptionKeyId: string;
    iv: Buffer;
    authTag: Buffer;
  } {
    const { key, keyId } = this.getEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return {
      content: encrypted,
      encryptionAlg: 'AES-256-GCM',
      encryptionKeyId: keyId,
      iv,
      authTag,
    };
  }

  decryptBuffer(
    encrypted: Buffer,
    iv: Buffer,
    authTag: Buffer,
    keyId?: string | null,
  ): Buffer {
    const { key } = this.getEncryptionKey(keyId);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
  }

  async storeOwnedBinary(
    tx: any,
    params: {
      ownerModule: BinaryOwnerModule | string;
      ownerRecordId: string;
      purpose?: string | null;
      version?: number;
      buffer: Buffer;
      mimeType: string;
      encrypt?: boolean;
    },
  ) {
    const ownerModule = this.assertAllowedModule(params.ownerModule);
    const checksumSha256 = this.computeSha256(params.buffer);
    const sizeBytes = params.buffer.length;

    let content: Buffer = params.buffer;
    let encryptionAlg = 'NONE';
    let encryptionKeyId: string | null = null;
    let iv: Buffer | null = null;
    let authTag: Buffer | null = null;

    if (params.encrypt) {
      const enc = this.encryptBuffer(params.buffer);
      content = enc.content;
      encryptionAlg = enc.encryptionAlg;
      encryptionKeyId = enc.encryptionKeyId;
      iv = enc.iv;
      authTag = enc.authTag;
    }

    const binary = await tx.storedBinaryContent.create({
      data: {
        content: new Uint8Array(content),
        checksumSha256,
        sizeBytes,
        mimeType: params.mimeType,
        encryptionAlg,
        encryptionKeyId,
        iv: iv ? new Uint8Array(iv) : null,
        authTag: authTag ? new Uint8Array(authTag) : null,
      },
    });

    const owner = await tx.binaryContentOwner.create({
      data: {
        binaryContentId: binary.id,
        ownerModule,
        ownerRecordId: params.ownerRecordId,
        purpose: params.purpose ?? null,
        version: params.version ?? 1,
        isActive: true,
      },
    });

    return { binary, owner };
  }

  async readOwnedBinary(params: {
    ownerModule: BinaryOwnerModule | string;
    ownerRecordId: string;
  }): Promise<StoredBinaryPayload | null> {
    const ownerModule = this.assertAllowedModule(params.ownerModule);
    const owner = await this.prisma.binaryContentOwner?.findFirst({
      where: {
        ownerModule,
        ownerRecordId: params.ownerRecordId,
        isActive: true,
      },
      orderBy: { version: 'desc' },
      include: { binaryContent: true },
    });
    const record = owner?.binaryContent;
    if (!record) return null;

    let buffer: Buffer = Buffer.from(record.content);
    if (record.encryptionAlg === 'AES-256-GCM') {
      if (!record.iv || !record.authTag) {
        throw new InternalServerErrorException(
          'Corrupted encrypted binary metadata',
        );
      }
      buffer = this.decryptBuffer(
        buffer,
        Buffer.from(record.iv),
        Buffer.from(record.authTag),
        record.encryptionKeyId,
      );
    }

    const actualChecksum = this.computeSha256(buffer);
    if (actualChecksum !== record.checksumSha256) {
      throw new InternalServerErrorException(
        'Binary content checksum verification failed',
      );
    }

    return {
      buffer,
      mimeType: record.mimeType,
      checksumSha256: record.checksumSha256,
      sizeBytes: record.sizeBytes,
    };
  }

  async retireOwnedBinary(
    tx: any,
    params: { ownerModule: BinaryOwnerModule | string; ownerRecordId: string },
  ) {
    const ownerModule = this.assertAllowedModule(params.ownerModule);
    return tx.binaryContentOwner.updateMany({
      where: {
        ownerModule,
        ownerRecordId: params.ownerRecordId,
        isActive: true,
      },
      data: { isActive: false, retiredAt: new Date() },
    });
  }

  async findOrphanedBinaries(): Promise<Array<{ id: string; createdAt: Date }>> {
    return (
      (await this.prisma.storedBinaryContent?.findMany({
        where: { owner: { is: null } },
        select: { id: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      })) ?? []
    );
  }
}
