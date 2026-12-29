import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  AddressType,
  DocumentCategory,
  DocumentReviewStatus,
  DocumentSubType,
  UserCategory,
  UserStatus,
} from '../generated/prisma/client.js';
import { EmployeeDocumentsService } from './employee-documents.service.js';

describe('EmployeeDocumentsService (Phase 2.7)', () => {
  let tempDir: string;
  let service: EmployeeDocumentsService;
  let prismaMock: {
    employee: { findUnique: ReturnType<typeof vi.fn> };
    employeeDocument: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    employeeDocumentAcknowledgement: {
      upsert: ReturnType<typeof vi.fn>;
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

  const pdfBuffer = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n');
  const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

  beforeEach(async () => {
    tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'hrm-docs-test-'));
    process.env.DOCUMENT_STORAGE_PATH = tempDir;

    prismaMock = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({ id: 'emp-1', userId: 'user-1' }),
      },
      employeeDocument: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-1' }) },
      $transaction: vi.fn(async (arg: (tx: unknown) => Promise<unknown>) =>
        arg({
          employeeDocument: prismaMock.employeeDocument,
          auditLog: prismaMock.auditLog,
        }),
      ),
    };

    service = new EmployeeDocumentsService(prismaMock as never);
  });

  afterEach(async () => {
    delete process.env.DOCUMENT_STORAGE_PATH;
    delete process.env.DOCUMENT_MAX_FILE_SIZE_BYTES;
    await fsp.rm(tempDir, { recursive: true, force: true });
  });

  it('uploads valid PDF, generates SHA-256 checksum, persists metadata, and logs audit', async () => {
    prismaMock.employeeDocument.create.mockImplementationOnce(
      async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'doc-1',
        ...data,
        createdAt: new Date(),
        uploadedBy: { id: 'hr-1', username: 'hr_admin' },
      }),
    );

    const res = await service.uploadDocument(
      'emp-1',
      {
        originalname: 'degree.pdf',
        mimetype: 'application/pdf',
        size: pdfBuffer.length,
        buffer: pdfBuffer,
      },
      DocumentCategory.EDUCATION,
      'B.Tech Degree',
      hrActor,
    );

    expect(res.id).toBe('doc-1');
    expect(res.title).toBe('B.Tech Degree');
    const createData = prismaMock.employeeDocument.create.mock.calls[0][0].data;
    expect(createData.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(createData.storageKey).toMatch(/\.pdf$/);

    const files = await fsp.readdir(tempDir);
    expect(files).toContain(createData.storageKey);
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'EMPLOYEE_DOCUMENT_UPLOAD' }),
      }),
    );
  });

  it('rejects empty, oversized, invalid extension, and magic-byte mismatch files', async () => {
    await expect(
      service.uploadDocument('emp-1', undefined, 'PHOTO', 'Photo', hrActor),
    ).rejects.toThrow('A non-empty file is required');

    process.env.DOCUMENT_MAX_FILE_SIZE_BYTES = '10';
    await expect(
      service.uploadDocument(
        'emp-1',
        { originalname: 'a.pdf', mimetype: 'application/pdf', size: 20, buffer: pdfBuffer },
        'EDUCATION',
        'Big PDF',
        hrActor,
      ),
    ).rejects.toThrow('File size exceeds maximum allowed limit');
    delete process.env.DOCUMENT_MAX_FILE_SIZE_BYTES;

    await expect(
      service.uploadDocument(
        'emp-1',
        { originalname: 'evil.exe', mimetype: 'application/octet-stream', size: 10, buffer: pdfBuffer },
        'EDUCATION',
        'Evil',
        hrActor,
      ),
    ).rejects.toThrow('Unsupported file extension');

    await expect(
      service.uploadDocument(
        'emp-1',
        { originalname: 'fake.png', mimetype: 'image/png', size: pdfBuffer.length, buffer: pdfBuffer },
        'PHOTO',
        'Fake PNG',
        hrActor,
      ),
    ).rejects.toThrow('File extension does not match actual file content');
  });

  it('cleans up written file if database persistence fails', async () => {
    prismaMock.employeeDocument.create.mockRejectedValueOnce(new Error('DB failure'));

    await expect(
      service.uploadDocument(
        'emp-1',
        { originalname: 'photo.png', mimetype: 'image/png', size: pngBuffer.length, buffer: pngBuffer },
        'PHOTO',
        'Photo',
        hrActor,
      ),
    ).rejects.toThrow('DB failure');

    const files = await fsp.readdir(tempDir);
    expect(files).toHaveLength(0);
  });

  it('streams download/preview, updates metadata, deletes document, and handles missing files', async () => {
    const storageKey = 'test-doc.pdf';
    await fsp.writeFile(path.join(tempDir, storageKey), pdfBuffer);

    prismaMock.employeeDocument.findUnique.mockResolvedValue({
      id: 'doc-1',
      employeeId: 'emp-1',
      category: DocumentCategory.EDUCATION,
      title: 'Degree',
      storageKey,
      mimeType: 'application/pdf',
    });

    const dl = await service.getDocumentStream('emp-1', 'doc-1', 'download', hrActor);
    dl.stream.on('error', () => {});
    dl.stream.destroy();
    expect(dl.mimeType).toBe('application/pdf');
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'EMPLOYEE_DOCUMENT_DOWNLOAD' }),
      }),
    );

    prismaMock.employeeDocument.update.mockResolvedValueOnce({
      id: 'doc-1',
      employeeId: 'emp-1',
      category: DocumentCategory.EDUCATION,
      title: 'Updated Degree',
      mimeType: 'application/pdf',
      fileSize: pdfBuffer.length,
      createdAt: new Date(),
    });
    const updated = await service.updateDocumentMetadata(
      'emp-1',
      'doc-1',
      { title: 'Updated Degree' },
      hrActor,
    );
    expect(updated.title).toBe('Updated Degree');

    prismaMock.employeeDocument.delete.mockResolvedValueOnce({ id: 'doc-1' });
    const deleted = await service.deleteDocument('emp-1', 'doc-1', hrActor);
    expect(deleted).toEqual({ deleted: true, id: 'doc-1' });
    expect(await fsp.readdir(tempDir)).toHaveLength(0);

    await expect(
      service.getDocumentStream('emp-1', 'doc-1', 'preview', hrActor),
    ).rejects.toThrow('Document file is missing from storage');
  });

  it('enforces Supervisor block, Employee self-service ownership, and cross-employee rejection', async () => {
    await expect(service.listDocuments('emp-1', supervisorActor)).rejects.toThrow(
      'Supervisors are not authorized',
    );

    prismaMock.employee.findUnique.mockResolvedValueOnce({ id: 'emp-2', userId: 'user-2' });
    await expect(service.listDocuments('emp-2', employeeActor)).rejects.toThrow(
      'Employees can only access their own documents',
    );

    prismaMock.employeeDocument.findUnique.mockResolvedValueOnce({
      id: 'doc-other',
      employeeId: 'emp-2',
      storageKey: 'x.pdf',
    });
    await expect(
      service.deleteDocument('emp-1', 'doc-other', hrActor),
    ).rejects.toThrow('Document not found for this employee');
  });

  it('supports employee self-upload (immutable), HR review/replacement versioning, pre-verify correction, and letter acknowledgement', async () => {
    const pdfBuffer = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    const file = {
      originalname: 'aadhaar.pdf',
      mimetype: 'application/pdf',
      size: pdfBuffer.length,
      buffer: pdfBuffer,
    };
    (prismaMock as any).employeeDocumentAcknowledgement = {
      upsert: vi.fn().mockResolvedValue({
        id: 'ack-1',
        typedSignature: 'Asha Rao',
        consentAccepted: true,
        documentChecksum: 'abc123',
        documentVersion: 1,
        acknowledgedAt: new Date(),
      }),
    };

    // 1. Employee self-upload with addressType
    prismaMock.employee.findUnique.mockResolvedValue({ id: 'emp-1', userId: 'user-1' });
    prismaMock.employeeDocument.create.mockImplementationOnce(async ({ data }) => ({
      id: 'doc-v1',
      ...data,
      createdAt: new Date(),
    }));
    const uploaded = await service.uploadMyDocument(
      'user-1',
      file,
      DocumentCategory.IDENTITY,
      'Aadhaar Address Proof',
      DocumentSubType.AADHAAR_CARD,
      AddressType.PERMANENT,
    );
    expect(uploaded.version).toBe(1);
    expect(uploaded.addressType).toBe(AddressType.PERMANENT);

    // 2. Employee cannot edit, delete, replace, or review submitted documents
    await expect(
      service.updateDocumentMetadata('emp-1', 'doc-v1', { title: 'Hacked' }, employeeActor),
    ).rejects.toThrow('Employees are not authorized');
    await expect(
      service.deleteDocument('emp-1', 'doc-v1', employeeActor),
    ).rejects.toThrow('Employees are not authorized');
    await expect(
      service.replaceDocument('emp-1', 'doc-v1', file, { title: 'Replace' }, employeeActor),
    ).rejects.toThrow('Employees cannot replace');
    await expect(
      service.reviewDocument('emp-1', 'doc-v1', { status: 'VERIFIED' }, employeeActor),
    ).rejects.toThrow('Employees are not authorized');

    // 3. HR rejection requires a reason
    await expect(
      service.reviewDocument('emp-1', 'doc-v1', { status: 'REJECTED', reason: '' }, hrActor),
    ).rejects.toThrow('Rejection reason is required');

    // 4. HR controlled replacement creates v2 and preserves v1 on disk
    prismaMock.employeeDocument.findUnique.mockResolvedValueOnce({
      id: 'doc-v1',
      employeeId: 'emp-1',
      category: DocumentCategory.IDENTITY,
      subType: DocumentSubType.AADHAAR_CARD,
      addressType: AddressType.PERMANENT,
      title: 'Aadhaar Address Proof',
      documentGroupId: 'grp-1',
      version: 1,
    });
    prismaMock.employeeDocument.create.mockImplementationOnce(async ({ data }) => ({
      id: 'doc-v2',
      ...data,
      createdAt: new Date(),
    }));
    const replaced = await service.replaceDocument(
      'emp-1',
      'doc-v1',
      file,
      { title: 'Aadhaar Address Proof v2' },
      hrActor,
    );
    expect(replaced.version).toBe(2);
    expect(replaced.previousVersionId).toBe('doc-v1');
    expect(await fsp.readdir(tempDir)).toHaveLength(2);

    // 5. Offer/Appointment letter electronic acknowledgement tied to checksum & version
    prismaMock.employeeDocument.findUnique.mockResolvedValueOnce({
      id: 'doc-letter',
      employeeId: 'emp-1',
      category: DocumentCategory.EMPLOYMENT,
      subType: DocumentSubType.OFFER_LETTER,
      isCurrent: true,
      checksum: 'abc123',
      version: 1,
    });
    prismaMock.$transaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) => cb(prismaMock));
    const ack = await service.acknowledgeMyDocument('user-1', 'doc-letter', {
      typedSignature: 'Asha Rao',
      consentAccepted: true,
    });
    expect(ack.documentChecksum).toBe('abc123');
    expect(ack.documentVersion).toBe(1);
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'EMPLOYEE_DOCUMENT_ACKNOWLEDGE' }),
      }),
    );
  });
});
