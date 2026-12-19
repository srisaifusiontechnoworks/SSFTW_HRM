import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { IdentityVerificationStatus, UserCategory } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { PiiCryptoService } from '../common/pii-crypto.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface UpsertEmployeeIdentityDto {
  pan?: string;
  aadhaar?: string;
}

export interface VerifyEmployeeIdentityDto {
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  reason?: string;
}

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const AADHAAR_REGEX = /^[2-9][0-9]{11}$/;

@Injectable()
export class EmployeeIdentityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly piiCrypto: PiiCryptoService,
  ) {}

  private assertNotSupervisor(actor?: AuthenticatedUser) {
    if (actor?.category === UserCategory.SUPERVISOR) {
      throw new ForbiddenException(
        'Supervisors are not authorized to access employee identity information',
      );
    }
  }

  async getMaskedIdentity(employeeId: string, actor?: AuthenticatedUser) {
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
        'Employees can only view their own identity information',
      );
    }

    const identity = await this.prisma.employeeIdentity.findUnique({
      where: { employeeId },
      select: {
        employeeId: true,
        panMasked: true,
        aadhaarMasked: true,
        verificationStatus: true,
        verifiedAt: true,
      },
    });

    if (!identity) {
      return {
        employeeId,
        panAvailable: false,
        panMasked: null,
        aadhaarAvailable: false,
        aadhaarMasked: null,
        verificationStatus: IdentityVerificationStatus.PENDING,
        verifiedAt: null,
      };
    }

    return {
      employeeId: identity.employeeId,
      panAvailable: Boolean(identity.panMasked),
      panMasked: identity.panMasked,
      aadhaarAvailable: Boolean(identity.aadhaarMasked),
      aadhaarMasked: identity.aadhaarMasked,
      verificationStatus: identity.verificationStatus,
      verifiedAt: identity.verifiedAt,
    };
  }

  async getMyMaskedIdentity(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee profile not found');
    }
    return this.getMaskedIdentity(employee.id, {
      id: userId,
      username: '',
      category: UserCategory.EMPLOYEE,
      status: 'ACTIVE',
    } as AuthenticatedUser);
  }

  async upsertIdentity(
    employeeId: string,
    dto: UpsertEmployeeIdentityDto,
    actor?: AuthenticatedUser,
  ) {
    this.assertNotSupervisor(actor);
    if (actor?.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException(
        'Employees are not authorized to modify identity records',
      );
    }

    const rawPan = dto?.pan?.trim();
    const rawAadhaar = dto?.aadhaar?.trim();

    if (!rawPan && !rawAadhaar) {
      throw new BadRequestException(
        'At least one of PAN or Aadhaar must be provided',
      );
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    const data: {
      panEncrypted?: string;
      panMasked?: string;
      panHash?: string;
      aadhaarEncrypted?: string;
      aadhaarMasked?: string;
      aadhaarHash?: string;
      verificationStatus: IdentityVerificationStatus;
      verifiedById: null;
      verifiedAt: null;
    } = {
      verificationStatus: IdentityVerificationStatus.PENDING,
      verifiedById: null,
      verifiedAt: null,
    };
    const changedFields: string[] = [];

    if (rawPan) {
      const normalizedPan = rawPan.toUpperCase();
      if (!PAN_REGEX.test(normalizedPan)) {
        throw new BadRequestException('Invalid PAN format');
      }
      const panHash = this.piiCrypto.hmac(normalizedPan);
      const duplicatePan = await this.prisma.employeeIdentity.findFirst({
        where: { panHash, employeeId: { not: employeeId } },
        select: { id: true },
      });
      if (duplicatePan) {
        throw new ConflictException(
          'This identity number is already registered',
        );
      }
      data.panEncrypted = this.piiCrypto.encrypt(normalizedPan);
      data.panMasked = this.piiCrypto.maskPan(normalizedPan);
      data.panHash = panHash;
      changedFields.push('pan');
    }

    if (rawAadhaar) {
      const normalizedAadhaar = rawAadhaar.replace(/[\s-]/g, '');
      if (!AADHAAR_REGEX.test(normalizedAadhaar)) {
        throw new BadRequestException('Invalid Aadhaar format');
      }
      const aadhaarHash = this.piiCrypto.hmac(normalizedAadhaar);
      const duplicateAadhaar = await this.prisma.employeeIdentity.findFirst({
        where: { aadhaarHash, employeeId: { not: employeeId } },
        select: { id: true },
      });
      if (duplicateAadhaar) {
        throw new ConflictException(
          'This identity number is already registered',
        );
      }
      data.aadhaarEncrypted = this.piiCrypto.encrypt(normalizedAadhaar);
      data.aadhaarMasked = this.piiCrypto.maskAadhaar(normalizedAadhaar);
      data.aadhaarHash = aadhaarHash;
      changedFields.push('aadhaar');
    }

    const existing = await this.prisma.employeeIdentity.findUnique({
      where: { employeeId },
      select: { id: true },
    });

    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.employeeIdentity.upsert({
        where: { employeeId },
        create: {
          employeeId,
          ...data,
        },
        update: data,
        select: {
          employeeId: true,
          panMasked: true,
          aadhaarMasked: true,
          verificationStatus: true,
          verifiedAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: existing
            ? 'EMPLOYEE_IDENTITY_UPDATE'
            : 'EMPLOYEE_IDENTITY_CREATE',
          resource: 'employee_identity',
          targetId: employeeId,
          metadata: {
            employeeId,
            changedFields,
          },
        },
      });

      return {
        employeeId: saved.employeeId,
        panAvailable: Boolean(saved.panMasked),
        panMasked: saved.panMasked,
        aadhaarAvailable: Boolean(saved.aadhaarMasked),
        aadhaarMasked: saved.aadhaarMasked,
        verificationStatus: saved.verificationStatus,
        verifiedAt: saved.verifiedAt,
      };
    });
  }

  async getUnmaskedIdentity(employeeId: string, actor?: AuthenticatedUser) {
    this.assertNotSupervisor(actor);
    if (actor?.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException(
        'Employees are not authorized to view unmasked identity records',
      );
    }

    const identity = await this.prisma.employeeIdentity.findUnique({
      where: { employeeId },
      select: {
        employeeId: true,
        panEncrypted: true,
        aadhaarEncrypted: true,
        verificationStatus: true,
      },
    });
    if (!identity) {
      throw new NotFoundException('Employee identity record not found');
    }

    const pan = identity.panEncrypted
      ? this.piiCrypto.decrypt(identity.panEncrypted)
      : null;
    const aadhaar = identity.aadhaarEncrypted
      ? this.piiCrypto.decrypt(identity.aadhaarEncrypted)
      : null;

    await this.prisma.auditLog.create({
      data: {
        userId: actor?.id ?? null,
        action: 'EMPLOYEE_IDENTITY_VIEW_UNMASKED',
        resource: 'employee_identity',
        targetId: employeeId,
        metadata: {
          employeeId,
        },
      },
    });

    return {
      employeeId: identity.employeeId,
      pan,
      aadhaar,
      verificationStatus: identity.verificationStatus,
    };
  }

  async verifyIdentity(
    employeeId: string,
    dto: VerifyEmployeeIdentityDto,
    actor?: AuthenticatedUser,
  ) {
    this.assertNotSupervisor(actor);
    if (actor?.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException(
        'Employees cannot verify their own identity',
      );
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, userId: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (actor?.id && employee.userId === actor.id) {
      throw new ForbiddenException('Users cannot verify their own identity');
    }

    const existing = await this.prisma.employeeIdentity.findUnique({
      where: { employeeId },
      select: { id: true, verificationStatus: true },
    });
    if (!existing) {
      throw new NotFoundException('Employee identity record not found');
    }

    const status = dto?.status;
    if (
      status !== IdentityVerificationStatus.PENDING &&
      status !== IdentityVerificationStatus.VERIFIED &&
      status !== IdentityVerificationStatus.REJECTED
    ) {
      throw new BadRequestException(
        'Verification status must be PENDING, VERIFIED, or REJECTED',
      );
    }

    const reason = dto?.reason?.trim();
    if (status === IdentityVerificationStatus.REJECTED && !reason) {
      throw new BadRequestException(
        'A rejection reason is required when rejecting identity',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.employeeIdentity.update({
        where: { employeeId },
        data: {
          verificationStatus: status,
          verifiedById: actor?.id ?? null,
          verifiedAt: new Date(),
        },
        select: {
          employeeId: true,
          panMasked: true,
          aadhaarMasked: true,
          verificationStatus: true,
          verifiedAt: true,
        },
      });

      const action =
        status === IdentityVerificationStatus.VERIFIED
          ? 'EMPLOYEE_IDENTITY_VERIFY'
          : status === IdentityVerificationStatus.REJECTED
            ? 'EMPLOYEE_IDENTITY_REJECT'
            : 'EMPLOYEE_IDENTITY_UPDATE';

      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action,
          resource: 'employee_identity',
          targetId: employeeId,
          metadata: {
            employeeId,
            previousStatus: existing.verificationStatus,
            newStatus: status,
            ...(reason ? { reason } : {}),
          },
        },
      });

      return {
        employeeId: updated.employeeId,
        panAvailable: Boolean(updated.panMasked),
        panMasked: updated.panMasked,
        aadhaarAvailable: Boolean(updated.aadhaarMasked),
        aadhaarMasked: updated.aadhaarMasked,
        verificationStatus: updated.verificationStatus,
        verifiedAt: updated.verifiedAt,
      };
    });
  }
}
