import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SCRYPT_PARAMS = {
  N: 16384,
  r: 8,
  p: 1,
} as const;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

/**
 * Hashes a plaintext password using scrypt with a random 16-byte salt.
 * Format: scrypt$<hex_salt>$<hex_derived_key>
 */
export function hashPassword(plainPassword: string): string {
  const salt = randomBytes(SALT_BYTES).toString('hex');
  const derivedKey = scryptSync(
    plainPassword,
    salt,
    KEY_LENGTH,
    SCRYPT_PARAMS,
  ).toString('hex');
  return `scrypt$${salt}$${derivedKey}`;
}

/**
 * Verifies a plaintext password against a stored `scrypt$<salt>$<hash>` string
 * using constant-time comparison.
 */
export function verifyPassword(
  plainPassword: string,
  storedHash: string,
): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }

  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }

  const expectedBuffer = Buffer.from(expectedHex, 'hex');
  if (expectedBuffer.length !== KEY_LENGTH) {
    return false;
  }

  const derivedBuffer = scryptSync(
    plainPassword,
    salt,
    KEY_LENGTH,
    SCRYPT_PARAMS,
  );

  return timingSafeEqual(derivedBuffer, expectedBuffer);
}
