import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserCategory, UserStatus } from '../generated/prisma/client.js';
import { PiiCryptoService } from '../common/pii-crypto.service.js';
import { EmployeeIdentityService } from './employee-identity.service.js';

describe('EmployeeIdentityService (Phase 2.6)', () => {
  const TEST_ENC_KEY =
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const TEST_HMAC_KEY =
    'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

  let piiCrypto: PiiCryptoService;
  let service: EmployeeIdentityService;
  let prismaMock: {
    employee: { findUnique: ReturnType<typeof vi.fn> };
    employeeIdentity: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    auditLog: { create: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };

  const hrActor = {
    id: 'hr-1',
    username: 'hr_admin',
    email: null,
    category: UserCategory.HR,
    status: UserStatus.ACTIVE,
    mustChangePassword: false,
    roles: ['HR_EMPLOYEE_ADMIN'],
  };

  const supervisorActor = {
    id: 'sup-1',
    username: 'sup1',
    email: null,
    category: UserCategory.SUPERVISOR,
    status: UserStatus.ACTIVE,
    mustChangePassword: false,
    roles: ['SUPERVISOR'],
    departmentScopeIds: ['dept-1'],
  };

  const employeeActor = {
    id: 'user-1',
    username: 'EMP-1001',
    email: null,
    category: UserCategory.EMPLOYEE,
    status: UserStatus.ACTIVE,
    mustChangePassword: false,
    roles: ['EMPLOYEE_SELF_SERVICE'],
  };

  beforeEach(() => {
    process.env.PII_ENCRYPTION_KEY = TEST_ENC_KEY;
    process.env.PII_HMAC_KEY = TEST_HMAC_KEY;

    piiCrypto = new PiiCryptoService();
    prismaMock = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({ id: 'emp-1', userId: 'user-1' }),
      },
      employeeIdentity: {
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi.fn().mockResolvedValue(null),
        upsert: vi.fn(),
        update: vi.fn(),
      },
      auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-1' }) },
      $transaction: vi.fn(async (arg: (tx: unknown) => Promise<unknown>) =>
        arg({
          employeeIdentity: prismaMock.employeeIdentity,
          auditLog: prismaMock.auditLog,
        }),
      ),
    };

    service = new EmployeeIdentityService(prismaMock as never, piiCrypto);
  });

  afterEach(() => {
    delete process.env.PII_ENCRYPTION_KEY;
    delete process.env.PII_HMAC_KEY;
  });

  it('encrypts PAN/Aadhaar with AES-256-GCM, stores HMAC, returns masked values, and logs audit without raw PII', async () => {
    prismaMock.employeeIdentity.upsert.mockImplementationOnce(
      async ({ create }: { create: Record<string, unknown> }) => ({
        employeeId: 'emp-1',
        panMasked: create.panMasked,
        aadhaarMasked: create.aadhaarMasked,
        verificationStatus: 'PENDING',
        verifiedAt: null,
      }),
    );

    const res = await service.upsertIdentity(
      'emp-1',
      { pan: 'abcde1234f', aadhaar: '2345 6789 0123' },
      hrActor,
    );

    expect(res.panMasked).toBe('AB******4F');
    expect(res.aadhaarMasked).toBe('XXXX-XXXX-0123');
    expect('panEncrypted' in res).toBe(false);
    expect('panHash' in res).toBe(false);

    const upsertCall = prismaMock.employeeIdentity.upsert.mock.calls[0][0];
    expect(upsertCall.create.panEncrypted).toMatch(/^v1:/);
    expect(piiCrypto.decrypt(upsertCall.create.panEncrypted)).toBe('ABCDE1234F');
    expect(piiCrypto.decrypt(upsertCall.create.aadhaarEncrypted)).toBe(
      '234567890123',
    );
    expect(upsertCall.create.panHash).toBe(piiCrypto.hmac('ABCDE1234F'));

    const auditCall = prismaMock.auditLog.create.mock.calls[0][0].data;
    expect(auditCall.action).toBe('EMPLOYEE_IDENTITY_CREATE');
    expect(JSON.stringify(auditCall.metadata)).not.toContain('ABCDE1234F');
    expect(JSON.stringify(auditCall.metadata)).not.toContain('234567890123');
  });

  it('rejects invalid PAN and Aadhaar formats', async () => {
    await expect(
      service.upsertIdentity('emp-1', { pan: 'INVALID' }, hrActor),
    ).rejects.toThrow('Invalid PAN format');

    await expect(
      service.upsertIdentity('emp-1', { aadhaar: '123456789012' }, hrActor),
    ).rejects.toThrow('Invalid Aadhaar format');
  });

  it('rejects duplicate PAN or Aadhaar via HMAC without leaking owner', async () => {
    prismaMock.employeeIdentity.findFirst.mockResolvedValueOnce({ id: 'other' });
    await expect(
      service.upsertIdentity('emp-1', { pan: 'ABCDE1234F' }, hrActor),
    ).rejects.toThrow('This identity number is already registered');

    prismaMock.employeeIdentity.findFirst.mockResolvedValueOnce({ id: 'other' });
    await expect(
      service.upsertIdentity('emp-1', { aadhaar: '234567890123' }, hrActor),
    ).rejects.toThrow('This identity number is already registered');
  });

  it('decrypts unmasked identity for authorized user and logs audit event', async () => {
    prismaMock.employeeIdentity.findUnique.mockResolvedValueOnce({
      employeeId: 'emp-1',
      panEncrypted: piiCrypto.encrypt('ABCDE1234F'),
      aadhaarEncrypted: piiCrypto.encrypt('234567890123'),
      verificationStatus: 'VERIFIED',
    });

    const res = await service.getUnmaskedIdentity('emp-1', hrActor);
    expect(res.pan).toBe('ABCDE1234F');
    expect(res.aadhaar).toBe('234567890123');
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'EMPLOYEE_IDENTITY_VIEW_UNMASKED',
        }),
      }),
    );
  });

  it('blocks Supervisors and enforces Employee self-service ownership', async () => {
    await expect(
      service.getMaskedIdentity('emp-1', supervisorActor),
    ).rejects.toThrow('Supervisors are not authorized');

    await expect(
      service.getUnmaskedIdentity('emp-1', supervisorActor),
    ).rejects.toThrow('Supervisors are not authorized');

    prismaMock.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-2',
      userId: 'user-2',
    });
    await expect(
      service.getMaskedIdentity('emp-2', employeeActor),
    ).rejects.toThrow('Employees can only view their own identity information');

    await expect(
      service.getUnmaskedIdentity('emp-1', employeeActor),
    ).rejects.toThrow('Employees are not authorized');
  });

  it('verifies and rejects identity with reason and prevents self-verification', async () => {
    await expect(
      service.verifyIdentity('emp-1', { status: 'VERIFIED' }, employeeActor),
    ).rejects.toThrow('Employees cannot verify their own identity');

    prismaMock.employeeIdentity.findUnique.mockResolvedValueOnce({
      id: 'id-1',
      verificationStatus: 'PENDING',
    });
    await expect(
      service.verifyIdentity('emp-1', { status: 'REJECTED' }, hrActor),
    ).rejects.toThrow('A rejection reason is required');

    prismaMock.employeeIdentity.findUnique.mockResolvedValueOnce({
      id: 'id-1',
      verificationStatus: 'PENDING',
    });
    prismaMock.employeeIdentity.update.mockResolvedValueOnce({
      employeeId: 'emp-1',
      panMasked: 'AB******4F',
      aadhaarMasked: null,
      verificationStatus: 'VERIFIED',
      verifiedAt: new Date(),
    });
    const verified = await service.verifyIdentity(
      'emp-1',
      { status: 'VERIFIED' },
      hrActor,
    );
    expect(verified.verificationStatus).toBe('VERIFIED');
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'EMPLOYEE_IDENTITY_VERIFY',
        }),
      }),
    );
  });

  it('fails securely when PII_ENCRYPTION_KEY or PII_HMAC_KEY is missing or invalid', () => {
    delete process.env.PII_ENCRYPTION_KEY;
    expect(() => piiCrypto.encrypt('ABCDE1234F')).toThrow(
      'PII_ENCRYPTION_KEY must be configured',
    );

    process.env.PII_ENCRYPTION_KEY = TEST_ENC_KEY;
    delete process.env.PII_HMAC_KEY;
    expect(() => piiCrypto.hmac('ABCDE1234F')).toThrow(
      'PII_HMAC_KEY must be configured',
    );
  });
});
