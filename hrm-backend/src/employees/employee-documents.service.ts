import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { DocumentCategory, UserCategory } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { BinaryStorageService } from '../common/binary-storage.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface UploadedDocumentFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface UpdateEmployeeDocumentDto {
  title?: string;
  category?: DocumentCategory;
}

const DEFAULT_MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);

@Injectable()
export class EmployeeDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly binaryStorage?: BinaryStorageService,
  ) {}

  private getStorageDir(): string {
    const configured = process.env.DOCUMENT_STORAGE_PATH?.trim();
    return path.resolve(
      configured || path.join(process.cwd(), 'storage', 'documents'),
    );
  }

  private getMaxFileSize(): number {
    const raw = Number(process.env.DOCUMENT_MAX_FILE_SIZE_BYTES);
    return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MAX_FILE_SIZE;
  }

  private resolveSafePath(storageKey: string): string {
    if (
      !storageKey ||
      storageKey.includes('..') ||
      storageKey.includes('/') ||
      storageKey.includes('\\')
    ) {
      throw new BadRequestException('Invalid document storage key');
    }
    const baseDir = this.getStorageDir();
    const resolved = path.resolve(baseDir, storageKey);
    if (!resolved.startsWith(baseDir + path.sep)) {
      throw new BadRequestException('Invalid document storage path');
    }
    return resolved;
  }

  private detectMimeFromMagicBytes(buffer: Buffer): {
    mimeType: string;
    ext: '.pdf' | '.jpg' | '.png';
  } | null {
    if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
      return { mimeType: 'application/pdf', ext: '.pdf' };
    }
    if (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return { mimeType: 'image/png', ext: '.png' };
    }
    if (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    ) {
      return { mimeType: 'image/jpeg', ext: '.jpg' };
    }
    return null;
  }

  private assertNotSupervisor(actor?: AuthenticatedUser) {
    if (actor?.category === UserCategory.SUPERVISOR) {
      throw new ForbiddenException(
        'Supervisors are not authorized to access employee documents',
      );
    }
  }

  private async assertEmployeeAccess(
    employeeId: string,
    actor?: AuthenticatedUser,
  ) {
    this.assertNotSupervisor(actor);

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, userId: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (
      actor?.category === UserCategory.EMPLOYEE &&
      employee.userId !== actor.id
    ) {
      throw new ForbiddenException(
        'Employees can only access their own documents',
      );
    }

    return employee;
  }

  async listDocuments(employeeId: string, actor?: AuthenticatedUser) {
    await this.assertEmployeeAccess(employeeId, actor);

    return this.prisma.employeeDocument.findMany({
      where: { employeeId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        employeeId: true,
        category: true,
        title: true,
        mimeType: true,
        fileSize: true,
        createdAt: true,
        uploadedBy: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    });
  }

  async uploadDocument(
    employeeId: string,
    file: UploadedDocumentFile | undefined,
    categoryRaw: string | undefined,
    titleRaw: string | undefined,
    actor?: AuthenticatedUser,
  ) {
    this.assertNotSupervisor(actor);
    if (actor?.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException(
        'Employees are not authorized to upload official documents',
      );
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (!file || !file.buffer || file.size === 0 || file.buffer.length === 0) {
      throw new BadRequestException('A non-empty file is required');
    }

    const maxSize = this.getMaxFileSize();
    if (file.size > maxSize || file.buffer.length > maxSize) {
      throw new BadRequestException(
        `File size exceeds maximum allowed limit of ${Math.round(maxSize / (1024 * 1024))} MB`,
      );
    }

    const category = categoryRaw?.trim() as DocumentCategory;
    if (!Object.values(DocumentCategory).includes(category)) {
      throw new BadRequestException(
        'Category must be PHOTO, IDENTITY, EDUCATION, or EMPLOYMENT',
      );
    }

    const title = titleRaw?.trim();
    if (!title) {
      throw new BadRequestException('Document title is required');
    }

    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      throw new BadRequestException(
        'Unsupported file extension. Only PDF, JPG, JPEG, and PNG are allowed',
      );
    }

    const detected = this.detectMimeFromMagicBytes(file.buffer);
    if (!detected) {
      throw new BadRequestException(
        'Invalid or unsupported file signature. Only PDF, JPG, and PNG files are allowed',
      );
    }

    const expectedExt = ext === '.jpeg' ? '.jpg' : ext;
    if (detected.ext !== expectedExt) {
      throw new BadRequestException(
        'File extension does not match actual file content',
      );
    }

    const checksum = crypto
      .createHash('sha256')
      .update(file.buffer)
      .digest('hex');
    const storageKey = `${crypto.randomUUID()}${detected.ext}`;
    let targetPath: string | null = null;

    if (!this.binaryStorage) {
      const storageDir = this.getStorageDir();
      targetPath = this.resolveSafePath(storageKey);
      await fsp.mkdir(storageDir, { recursive: true });
      await fsp.writeFile(targetPath, file.buffer);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.employeeDocument.create({
          data: {
            employeeId,
            category,
            title,
            storageKey,
            mimeType: detected.mimeType,
            fileSize: file.buffer.length,
            checksum,
            uploadedById: actor?.id ?? null,
          },
          select: {
            id: true,
            employeeId: true,
            category: true,
            title: true,
            mimeType: true,
            fileSize: true,
            createdAt: true,
            uploadedBy: {
              select: {
                id: true,
                username: true,
              },
            },
          },
        });

        if (this.binaryStorage) {
          await this.binaryStorage.storeOwnedBinary(tx, {
            ownerModule: 'EMPLOYEE_DOCUMENT',
            ownerRecordId: created.id,
            purpose: category,
            buffer: file.buffer,
            mimeType: detected.mimeType,
            encrypt: true,
          });
        }

        await tx.auditLog.create({
          data: {
            userId: actor?.id ?? null,
            action: 'EMPLOYEE_DOCUMENT_UPLOAD',
            resource: 'employee_document',
            targetId: created.id,
            metadata: {
              employeeId,
              documentId: created.id,
              category,
            },
          },
        });

        return created;
      });
    } catch (error) {
      if (targetPath) {
        await fsp.unlink(targetPath).catch(() => undefined);
      }
      throw error;
    }
  }

  async getDocumentStream(
    employeeId: string,
    documentId: string,
    mode: 'download' | 'preview',
    actor?: AuthenticatedUser,
  ) {
    await this.assertEmployeeAccess(employeeId, actor);

    const doc = await this.prisma.employeeDocument.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        employeeId: true,
        category: true,
        title: true,
        storageKey: true,
        mimeType: true,
      },
    });

    if (!doc || doc.employeeId !== employeeId) {
      throw new NotFoundException('Document not found for this employee');
    }

    const binary = this.binaryStorage
      ? await this.binaryStorage.readOwnedBinary({
          ownerModule: 'EMPLOYEE_DOCUMENT',
          ownerRecordId: doc.id,
        })
      : null;

    if (!binary) {
      const filePath = this.resolveSafePath(doc.storageKey);
      try {
        await fsp.access(filePath, fs.constants.R_OK);
      } catch {
        throw new NotFoundException('Document file is missing from storage');
      }
    }

    await this.prisma.auditLog.create({
      data: {
        userId: actor?.id ?? null,
        action:
          mode === 'download'
            ? 'EMPLOYEE_DOCUMENT_DOWNLOAD'
            : 'EMPLOYEE_DOCUMENT_PREVIEW',
        resource: 'employee_document',
        targetId: doc.id,
        metadata: {
          employeeId,
          documentId: doc.id,
          category: doc.category,
        },
      },
    });

    return {
      stream: binary
        ? Readable.from(binary.buffer)
        : fs.createReadStream(this.resolveSafePath(doc.storageKey)),
      mimeType: doc.mimeType,
      title: doc.title,
      ext: path.extname(doc.storageKey),
    };
  }

  async updateDocumentMetadata(
    employeeId: string,
    documentId: string,
    dto: UpdateEmployeeDocumentDto,
    actor?: AuthenticatedUser,
  ) {
    this.assertNotSupervisor(actor);
    if (actor?.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException(
        'Employees are not authorized to update document metadata',
      );
    }

    const existing = await this.prisma.employeeDocument.findUnique({
      where: { id: documentId },
    });
    if (!existing || existing.employeeId !== employeeId) {
      throw new NotFoundException('Document not found for this employee');
    }

    const updateData: { title?: string; category?: DocumentCategory } = {};
    const changedFields: string[] = [];

    if (dto?.title !== undefined) {
      const title = dto.title.trim();
      if (!title) {
        throw new BadRequestException('Document title cannot be empty');
      }
      updateData.title = title;
      changedFields.push('title');
    }

    if (dto?.category !== undefined) {
      if (!Object.values(DocumentCategory).includes(dto.category)) {
        throw new BadRequestException('Invalid document category');
      }
      updateData.category = dto.category;
      changedFields.push('category');
    }

    if (changedFields.length === 0) {
      throw new BadRequestException('At least one updatable field is required');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.employeeDocument.update({
        where: { id: documentId },
        data: updateData,
        select: {
          id: true,
          employeeId: true,
          category: true,
          title: true,
          mimeType: true,
          fileSize: true,
          createdAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'EMPLOYEE_DOCUMENT_UPDATE',
          resource: 'employee_document',
          targetId: documentId,
          metadata: {
            employeeId,
            documentId,
            changedFields,
          },
        },
      });

      return updated;
    });
  }

  async deleteDocument(
    employeeId: string,
    documentId: string,
    actor?: AuthenticatedUser,
  ) {
    this.assertNotSupervisor(actor);
    if (actor?.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException(
        'Employees are not authorized to delete official documents',
      );
    }

    const existing = await this.prisma.employeeDocument.findUnique({
      where: { id: documentId },
    });
    if (!existing || existing.employeeId !== employeeId) {
      throw new NotFoundException('Document not found for this employee');
    }

    const filePath = this.resolveSafePath(existing.storageKey);

    await this.prisma.$transaction(async (tx) => {
      await tx.employeeDocument.delete({
        where: { id: documentId },
      });

      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'EMPLOYEE_DOCUMENT_DELETE',
          resource: 'employee_document',
          targetId: documentId,
          metadata: {
            employeeId,
            documentId,
            category: existing.category,
          },
        },
      });
    });

    await fsp.unlink(filePath).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') {
        throw err;
      }
    });

    return { deleted: true, id: documentId };
  }

  async listMyDocuments(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee profile not found');
    }
    return this.listDocuments(employee.id, {
      id: userId,
      username: '',
      email: null,
      category: UserCategory.EMPLOYEE,
      status: 'ACTIVE',
      mustChangePassword: false,
      roles: [],
    });
  }

  async getMyDocumentStream(
    userId: string,
    documentId: string,
    mode: 'download' | 'preview',
  ) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee profile not found');
    }
    return this.getDocumentStream(employee.id, documentId, mode, {
      id: userId,
      username: '',
      email: null,
      category: UserCategory.EMPLOYEE,
      status: 'ACTIVE',
      mustChangePassword: false,
      roles: [],
    });
  }
}
