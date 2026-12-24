import { Injectable } from '@nestjs/common';
import * as crypto from 'node:crypto';

@Injectable()
export class PiiCryptoService {
  private getEncryptionKey(): Buffer {
    const raw = process.env.PII_ENCRYPTION_KEY?.trim();
    if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
      throw new Error(
        'PII_ENCRYPTION_KEY must be configured as a 64-character hex string (32 bytes)',
      );
    }
    return Buffer.from(raw, 'hex');
  }

  private getHmacKey(): Buffer {
    const raw = process.env.PII_HMAC_KEY?.trim();
    if (!raw || raw.length < 32) {
      throw new Error(
        'PII_HMAC_KEY must be configured with at least 32 characters',
      );
    }
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
    return Buffer.from(raw, 'utf8');
  }

  validateKeys(): void {
    this.getEncryptionKey();
    this.getHmacKey();
  }

  encrypt(plaintext: string): string {
    const key = this.getEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();
    return `v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  decrypt(payload: string): string {
    const parts = payload.split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') {
      throw new Error('Invalid encrypted PII payload format');
    }
    const [, ivHex, tagHex, dataHex] = parts;
    const key = this.getEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivHex, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  hmac(normalizedValue: string): string {
    const key = this.getHmacKey();
    return crypto
      .createHmac('sha256', key)
      .update(normalizedValue, 'utf8')
      .digest('hex');
  }

  maskPan(pan: string): string {
    if (pan.length !== 10) return '**********';
    return `${pan.slice(0, 2)}******${pan.slice(8)}`;
  }

  maskAadhaar(aadhaar: string): string {
    if (aadhaar.length !== 12) return 'XXXX-XXXX-XXXX';
    return `XXXX-XXXX-${aadhaar.slice(8)}`;
  }
}
