import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { type AuthenticatedUser, isTopExecutive } from '../auth/auth.types.js';
import { hashPassword } from '../common/security/password.util.js';
import {
  EmploymentStatus,
  EmploymentType,
  Gender,
  MaritalStatus,
  type Prisma,
  UserCategory,
  UserStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { resolveCategoryFromRoleCode } from '../users/users.service.js';

export interface ListEmployeesQueryDto {
  page?: string | number;
  limit?: string | number;
  search?: string;
  departmentId?: string;
  designationId?: string;
  employmentStatus?: string;
}

export interface EducationRecordInputDto {
  qualification?: string | null;
  institution?: string | null;
  boardOrUniversity?: string | null;
  passingYear?: number | null;
  gradeOrPercentage?: string | null;
  specialization?: string | null;
  customFields?: Record<string, unknown> | null;
}

export interface EducationFieldConfigItem {
  key: string;
  label: string;
  required: boolean;
  type?: string;
}

export interface UpsertEducationConfigDto {
  departmentId?: string | null;
  designationId?: string | null;
  isEnabled?: boolean;
  fieldsConfig: EducationFieldConfigItem[];
}

export interface UpdateEmployeeDto {
  firstName?: string;
  lastName?: string;
  departmentId?: string;
  designationId?: string;
  hireDate?: string;
  baseSalary?: number;
  dateOfBirth?: string | null;
  gender?: Gender | null;
  maritalStatus?: MaritalStatus | null;
  bloodGroup?: string | null;
  phone?: string | null;
  email?: string | null;
<<<<<<< HEAD
  address?: string | null;
  permanentAddressLine1?: string | null;
  permanentAddressLine2?: string | null;
  permanentLandmark?: string | null;
  permanentCountry?: string | null;
  permanentState?: string | null;
  permanentDistrict?: string | null;
  permanentCity?: string | null;
  permanentPinCode?: string | null;
  sameAsPermanentAddress?: boolean;
  temporaryAddressLine1?: string | null;
  temporaryAddressLine2?: string | null;
  temporaryLandmark?: string | null;
  temporaryCountry?: string | null;
  temporaryState?: string | null;
  temporaryDistrict?: string | null;
  temporaryCity?: string | null;
  temporaryPinCode?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  employmentType?: EmploymentType;
  employmentStatus?: EmploymentStatus;
  educationEnabled?: boolean;
  educationRecords?: EducationRecordInputDto[];
=======
  assignedHrId?: string | null;
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
}

export interface UpdateEmployeeStatusDto {
  status: UserStatus;
}

export interface UpdateSelfProfileDto {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  email?: string | null;
  assignedHrId?: string | null;
}

export interface CreateGuardianDto {
  priority: number;
  fullName: string;
  relationship: string;
  phone: string;
  address?: string | null;
}

export interface UpdateGuardianDto {
  priority?: number;
  fullName?: string;
  relationship?: string;
  phone?: string;
  address?: string | null;
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const EMPLOYEE_BASE_SELECT = {
  id: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  dateOfBirth: true,
  gender: true,
  maritalStatus: true,
  bloodGroup: true,
  phone: true,
  address: true,
  emergencyContactName: true,
  emergencyContactPhone: true,
  designation: true,
  designationId: true,
  departmentId: true,
  assignedHrId: true,
  employmentType: true,
  employmentStatus: true,
  hireDate: true,
  baseSalary: true,
  createdAt: true,
  updatedAt: true,
  department: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },
  designationRef: {
    select: {
      id: true,
      name: true,
    },
  },
  assignedHr: {
    select: {
      id: true,
      username: true,
      email: true,
      category: true,
      status: true,
      employee: {
        select: {
          firstName: true,
          lastName: true,
          employeeCode: true,
        },
      },
    },
  },
  guardians: {
    orderBy: { priority: 'asc' },
    select: {
      id: true,
      priority: true,
      fullName: true,
      relationship: true,
      phone: true,
      address: true,
    },
  },
  user: {
    select: {
      id: true,
      username: true,
      email: true,
      category: true,
      status: true,
      mustChangePassword: true,
    },
  },
} as const;

function isMissingSchemaElementError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as {
    code?: string;
    meta?: { driverAdapterError?: { cause?: { originalCode?: string } } };
  };
  const orig = e.meta?.driverAdapterError?.cause?.originalCode;
  return (
    e.code === 'P2022' ||
    e.code === 'P2021' ||
    orig === '42703' ||
    orig === '42P01'
  );
}

const EMPLOYEE_PUBLIC_SELECT = {
  id: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  dateOfBirth: true,
  gender: true,
  maritalStatus: true,
  bloodGroup: true,
  phone: true,
  address: true,
  permanentAddressLine1: true,
  permanentAddressLine2: true,
  permanentLandmark: true,
  permanentCountry: true,
  permanentState: true,
  permanentDistrict: true,
  permanentCity: true,
  permanentPinCode: true,
  sameAsPermanentAddress: true,
  temporaryAddressLine1: true,
  temporaryAddressLine2: true,
  temporaryLandmark: true,
  temporaryCountry: true,
  temporaryState: true,
  temporaryDistrict: true,
  temporaryCity: true,
  temporaryPinCode: true,
  educationEnabled: true,
  emergencyContactName: true,
  emergencyContactPhone: true,
  designation: true,
  designationId: true,
  departmentId: true,
  employmentType: true,
  employmentStatus: true,
  hireDate: true,
  baseSalary: true,
  createdAt: true,
  updatedAt: true,
  department: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },
  designationRef: {
    select: {
      id: true,
      name: true,
    },
  },
  guardians: {
    orderBy: { priority: 'asc' },
    select: {
      id: true,
      priority: true,
      fullName: true,
      relationship: true,
      phone: true,
      address: true,
    },
  },
  educationRecords: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      qualification: true,
      institution: true,
      boardOrUniversity: true,
      passingYear: true,
      gradeOrPercentage: true,
      specialization: true,
      customFields: true,
    },
  },
  user: {
    select: {
      id: true,
      username: true,
      email: true,
      category: true,
      status: true,
      mustChangePassword: true,
    },
  },
} as const;

export interface GuardianInputDto {
  priority: number;
  fullName: string;
  relationship: string;
  phone: string;
  address?: string;
}

export interface CreateEmployeeDto {
  firstName: string;
  lastName: string;
  departmentId: string;
  designationId: string;
  hireDate: string;
  baseSalary: number;
  dateOfBirth?: string;
  gender?: Gender;
  maritalStatus?: MaritalStatus;
  bloodGroup?: string;
  phone?: string;
  email?: string;
  address?: string;
  permanentAddressLine1?: string;
  permanentAddressLine2?: string;
  permanentLandmark?: string;
  permanentCountry?: string;
  permanentState?: string;
  permanentDistrict?: string;
  permanentCity?: string;
  permanentPinCode?: string;
  sameAsPermanentAddress?: boolean;
  temporaryAddressLine1?: string;
  temporaryAddressLine2?: string;
  temporaryLandmark?: string;
  temporaryCountry?: string;
  temporaryState?: string;
  temporaryDistrict?: string;
  temporaryCity?: string;
  temporaryPinCode?: string;
  educationEnabled?: boolean;
  educationRecords?: EducationRecordInputDto[];
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  employmentType?: EmploymentType;
  employmentStatus?: EmploymentStatus;
  guardians?: GuardianInputDto[];
}

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateEmployeeDto, actor?: AuthenticatedUser) {
    const firstName =
      typeof dto?.firstName === 'string' ? dto.firstName.trim() : '';
    const lastName =
      typeof dto?.lastName === 'string' ? dto.lastName.trim() : '';
    const departmentId =
      typeof dto?.departmentId === 'string' ? dto.departmentId.trim() : '';
    const designationId =
      typeof dto?.designationId === 'string' ? dto.designationId.trim() : '';

    if (!firstName || !lastName || !departmentId || !designationId) {
      throw new BadRequestException(
        'firstName, lastName, departmentId, and designationId are required',
      );
    }

    const hireDate = new Date(dto?.hireDate);
    if (!dto?.hireDate || Number.isNaN(hireDate.getTime())) {
      throw new BadRequestException('Valid hireDate is required');
    }

    const baseSalary = Number(dto?.baseSalary);
    if (!Number.isFinite(baseSalary) || baseSalary < 0) {
      throw new BadRequestException(
        'baseSalary must be a non-negative number',
      );
    }

    let dateOfBirth: Date | null = null;
    if (dto?.dateOfBirth !== undefined && dto.dateOfBirth !== '') {
      dateOfBirth = new Date(dto.dateOfBirth);
      if (Number.isNaN(dateOfBirth.getTime()) || dateOfBirth >= new Date()) {
        throw new BadRequestException('Valid past dateOfBirth is required');
      }

      const minAgeSetting = await this.prisma.systemSetting.findUnique({
        where: { key: 'hr.min_employment_age' },
      });
      if (minAgeSetting) {
        const minAge = Number(minAgeSetting.value);
        if (!Number.isInteger(minAge) || minAge < 1 || minAge > 100) {
          throw new BadRequestException(
            'Invalid hr.min_employment_age system setting',
          );
        }
        const ageDiffMs = hireDate.getTime() - dateOfBirth.getTime();
        const ageYears = ageDiffMs / (365.25 * 24 * 60 * 60 * 1000);
        if (ageYears < minAge) {
          throw new BadRequestException(
            `Employee must be at least ${minAge} years old`,
          );
        }
      }
    }

    if (
      dto?.gender !== undefined &&
      !Object.values(Gender).includes(dto.gender)
    ) {
      throw new BadRequestException('Invalid gender');
    }

    if (
      dto?.maritalStatus !== undefined &&
      !Object.values(MaritalStatus).includes(dto.maritalStatus)
    ) {
      throw new BadRequestException('Invalid maritalStatus');
    }

    const employmentType = dto?.employmentType ?? EmploymentType.FULL_TIME;
    if (!Object.values(EmploymentType).includes(employmentType)) {
      throw new BadRequestException('Invalid employmentType');
    }

    const employmentStatus =
      dto?.employmentStatus ?? EmploymentStatus.ACTIVE;
    if (!Object.values(EmploymentStatus).includes(employmentStatus)) {
      throw new BadRequestException('Invalid employmentStatus');
    }

    const phone =
      typeof dto?.phone === 'string' ? dto.phone.trim() || null : null;
    const email =
      typeof dto?.email === 'string' ? dto.email.trim() || null : null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Invalid email format');
    }

    const guardians = dto?.guardians ?? [];
    if (!Array.isArray(guardians) || guardians.length > 2) {
      throw new BadRequestException('At most 2 guardians are allowed');
    }
    const seenPriorities = new Set<number>();
    const normalizedGuardians = guardians.map((g) => {
      if (g.priority !== 1 && g.priority !== 2) {
        throw new BadRequestException('Guardian priority must be 1 or 2');
      }
      if (seenPriorities.has(g.priority)) {
        throw new BadRequestException('Duplicate guardian priority');
      }
      seenPriorities.add(g.priority);

      const gName = typeof g.fullName === 'string' ? g.fullName.trim() : '';
      const gRel =
        typeof g.relationship === 'string' ? g.relationship.trim() : '';
      const gPhone = typeof g.phone === 'string' ? g.phone.trim() : '';
      if (!gName || !gRel || !gPhone) {
        throw new BadRequestException(
          'Guardian fullName, relationship, and phone are required',
        );
      }
      return {
        priority: g.priority,
        fullName: gName,
        relationship: gRel,
        phone: gPhone,
        address:
          typeof g.address === 'string' ? g.address.trim() || null : null,
      };
    });

    if (email) {
      const existingEmail = await this.prisma.user.findUnique({
        where: { email },
      });
      if (existingEmail) {
        throw new ConflictException('User with this email already exists');
      }
    }

    const department = await this.prisma.department.findUnique({
      where: { id: departmentId },
    });
    if (!department) {
      throw new NotFoundException('Department not found');
    }

    const designation = await this.prisma.designation.findUnique({
      where: { id: designationId },
    });
    if (!designation) {
      throw new NotFoundException('Designation not found');
    }
    if (designation.departmentId !== departmentId) {
      throw new BadRequestException(
        'Designation does not belong to the selected department',
      );
    }

    const temporaryPassword = 'ssftw@123';
    const passwordHash = hashPassword(temporaryPassword);

    return this.prisma.$transaction(async (tx) => {
      const rawEmployeeCode = (
        dto as CreateEmployeeDto & { employeeCode?: string }
      ).employeeCode;
      let employeeCode: string;
      if (rawEmployeeCode !== undefined) {
        const trimmedCode = rawEmployeeCode.trim();
        if (!trimmedCode) {
          throw new BadRequestException('Employee ID cannot be blank');
        }
        const existingCode = await tx.employee.findFirst({
          where: { employeeCode: { equals: trimmedCode, mode: 'insensitive' } },
          select: { id: true },
        });
        if (existingCode) {
          throw new ConflictException('Employee ID already exists');
        }
        employeeCode = trimmedCode;
      } else {
        const seqRows = await tx.$queryRaw<
          Array<{ nextval: bigint | number | string }>
        >`SELECT nextval('employee_code_seq') AS nextval`;
        employeeCode = `EMP-${Number(seqRows[0].nextval)}`;
      }

      const dtoWithRole = dto as unknown as { roleId?: unknown; roleCode?: unknown };
      const requestedRoleId =
        typeof dtoWithRole.roleId === 'string' ? dtoWithRole.roleId.trim() : '';
      const requestedRoleCode =
        typeof dtoWithRole.roleCode === 'string' ? dtoWithRole.roleCode.trim() : '';

      const selectedRole = requestedRoleId
        ? await tx.role.findUnique({
            where: { id: requestedRoleId },
            select: { id: true, code: true },
          })
        : await tx.role.findUnique({
            where: { code: requestedRoleCode || 'EMPLOYEE_SELF_SERVICE' },
            select: { id: true, code: true },
          });
      if (!selectedRole) {
        throw new InternalServerErrorException(
          `${requestedRoleCode || requestedRoleId || 'EMPLOYEE_SELF_SERVICE'} role is not configured`,
        );
      }

      const derivedCategory = resolveCategoryFromRoleCode(
        selectedRole.code ?? 'EMPLOYEE_SELF_SERVICE',
      );

      const rawUsername = (dto as CreateEmployeeDto & { username?: string })
        .username;
      const resolvedUsername = rawUsername?.trim() || employeeCode;
      if (rawUsername?.trim()) {
        const existingUsername = await tx.user.findFirst({
          where: { username: { equals: resolvedUsername, mode: 'insensitive' } },
          select: { id: true },
        });
        if (existingUsername) {
          throw new ConflictException('Username already exists');
        }
      }

      const user = await tx.user.create({
        data: {
          username: resolvedUsername,
          email,
          passwordHash,
          category: derivedCategory,
          status: UserStatus.ACTIVE,
          mustChangePassword: true,
        },
        select: {
          id: true,
          username: true,
          email: true,
          category: true,
          status: true,
          mustChangePassword: true,
        },
      });

      await tx.userRole.upsert({
        where: {
          userId_roleId: {
            userId: user.id,
            roleId: selectedRole.id,
          },
        },
        update: {},
        create: {
          userId: user.id,
          roleId: selectedRole.id,
        },
      });

      const trimOpt = (v: unknown): string | null =>
        typeof v === 'string' ? v.trim() || null : null;

      const permAddr = {
        permanentAddressLine1: trimOpt(dto.permanentAddressLine1),
        permanentAddressLine2: trimOpt(dto.permanentAddressLine2),
        permanentLandmark: trimOpt(dto.permanentLandmark),
        permanentCountry: trimOpt(dto.permanentCountry),
        permanentState: trimOpt(dto.permanentState),
        permanentDistrict: trimOpt(dto.permanentDistrict),
        permanentCity: trimOpt(dto.permanentCity),
        permanentPinCode: trimOpt(dto.permanentPinCode),
      };
      const sameAsPerm = dto.sameAsPermanentAddress === true;
      const tempAddr = sameAsPerm
        ? {
            temporaryAddressLine1: permAddr.permanentAddressLine1,
            temporaryAddressLine2: permAddr.permanentAddressLine2,
            temporaryLandmark: permAddr.permanentLandmark,
            temporaryCountry: permAddr.permanentCountry,
            temporaryState: permAddr.permanentState,
            temporaryDistrict: permAddr.permanentDistrict,
            temporaryCity: permAddr.permanentCity,
            temporaryPinCode: permAddr.permanentPinCode,
          }
        : {
            temporaryAddressLine1: trimOpt(dto.temporaryAddressLine1),
            temporaryAddressLine2: trimOpt(dto.temporaryAddressLine2),
            temporaryLandmark: trimOpt(dto.temporaryLandmark),
            temporaryCountry: trimOpt(dto.temporaryCountry),
            temporaryState: trimOpt(dto.temporaryState),
            temporaryDistrict: trimOpt(dto.temporaryDistrict),
            temporaryCity: trimOpt(dto.temporaryCity),
            temporaryPinCode: trimOpt(dto.temporaryPinCode),
          };
      const eduEnabled = dto.educationEnabled === true;
      const eduRecords =
        eduEnabled && Array.isArray(dto.educationRecords)
          ? dto.educationRecords
              .filter((r) => r && typeof r === 'object')
              .map((r) => ({
                qualification: trimOpt(r.qualification),
                institution: trimOpt(r.institution),
                boardOrUniversity: trimOpt(r.boardOrUniversity),
                passingYear:
                  r.passingYear !== undefined && r.passingYear !== null && Number.isInteger(Number(r.passingYear))
                    ? Number(r.passingYear)
                    : null,
                gradeOrPercentage: trimOpt(r.gradeOrPercentage),
                specialization: trimOpt(r.specialization),
                customFields: (r.customFields as Prisma.InputJsonValue) ?? undefined,
              }))
          : [];

      const employee = await tx.employee.create({
        data: {
          employeeCode,
          firstName,
          lastName,
          dateOfBirth,
          gender: dto.gender ?? null,
          maritalStatus: dto.maritalStatus ?? null,
          bloodGroup:
            typeof dto.bloodGroup === 'string'
              ? dto.bloodGroup.trim() || null
              : null,
          phone,
          address:
            typeof dto.address === 'string'
              ? dto.address.trim() || null
              : null,
          ...permAddr,
          sameAsPermanentAddress: sameAsPerm,
          ...tempAddr,
          educationEnabled: eduEnabled,
          emergencyContactName:
            typeof dto.emergencyContactName === 'string'
              ? dto.emergencyContactName.trim() || null
              : null,
          emergencyContactPhone:
            typeof dto.emergencyContactPhone === 'string'
              ? dto.emergencyContactPhone.trim() || null
              : null,
          designation: designation.name,
          designationId: designation.id,
          departmentId: department.id,
          employmentType,
          employmentStatus,
          hireDate,
          baseSalary,
          userId: user.id,
          ...(normalizedGuardians.length > 0
            ? {
                guardians: {
                  create: normalizedGuardians,
                },
              }
            : {}),
          ...(eduRecords.length > 0
            ? {
                educationRecords: {
                  create: eduRecords,
                },
              }
            : {}),
        },
        include: {
          guardians: { orderBy: { priority: 'asc' } },
          educationRecords: { orderBy: { createdAt: 'asc' } },
        },
      });

      const onboardingExt = dto as CreateEmployeeDto & {
        managerEmployeeId?: string;
        reportsToHr?: boolean;
        assignedHrId?: string;
        biometricPin?: string;
      };

      if (onboardingExt.managerEmployeeId || onboardingExt.reportsToHr) {
        await tx.employeeReportingAssignment.create({
          data: {
            employeeId: employee.id,
            managerEmployeeId: onboardingExt.reportsToHr
              ? null
              : (onboardingExt.managerEmployeeId ?? null),
            reportsToHr: Boolean(onboardingExt.reportsToHr),
            reason: 'Initial onboarding assignment',
            assignedByUserId: actor?.id ?? user.id,
            isActive: true,
          },
        });
      }

      if (onboardingExt.biometricPin?.trim()) {
        const pin = onboardingExt.biometricPin.trim();
        const device = await tx.biometricDevice.findFirst({
          where: { isActive: true },
          select: { id: true },
        });
        if (!device) {
          throw new BadRequestException(
            'No active biometric device configured for PIN mapping',
          );
        }
        await tx.biometricUserMapping.create({
          data: {
            device: { connect: { id: device.id } },
            employeeId: employee.id,
            deviceUserPin: pin,
            isActive: true,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'EMPLOYEE_CREATE',
          resource: 'employee',
          targetId: employee.id,
          metadata: {
            employeeCode,
            departmentId: department.id,
            designationId: designation.id,
          },
        },
      });

      return {
        employee,
        account: user,
        temporaryPassword,
      };
    });
  }

  async findAll(query: ListEmployeesQueryDto, actor?: AuthenticatedUser) {
    const page =
      query?.page !== undefined ? Number(query.page) : DEFAULT_PAGE;
    const limit =
      query?.limit !== undefined ? Number(query.limit) : DEFAULT_LIMIT;

    if (!Number.isInteger(page) || page < 1) {
      throw new BadRequestException('page must be a positive integer');
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw new BadRequestException(
        `limit must be an integer between 1 and ${MAX_LIMIT}`,
      );
    }

    const search =
      typeof query?.search === 'string' ? query.search.trim() : '';
    const departmentId =
      typeof query?.departmentId === 'string' ? query.departmentId.trim() : '';
    const designationId =
      typeof query?.designationId === 'string'
        ? query.designationId.trim()
        : '';

    let departmentFilter: string | { in: string[] } | undefined =
      departmentId || undefined;
    let hierarchyEmployeeIds: string[] | undefined;
    if (actor?.category === UserCategory.SUPERVISOR) {
      const assigned = this.prisma.employeeSupervisorAssignment?.findMany
        ? await this.prisma.employeeSupervisorAssignment.findMany({
            where: { supervisorUserId: actor.id, isActive: true },
            select: { employeeId: true },
          })
        : [];
      hierarchyEmployeeIds = assigned.map((a) => a.employeeId);
    } else if (actor?.category === UserCategory.PPC) {
      const supLinks = this.prisma.supervisorPpcAssignment?.findMany
        ? await this.prisma.supervisorPpcAssignment.findMany({
            where: { ppcUserId: actor.id, isActive: true },
            select: { supervisorUserId: true },
          })
        : [];
      const supIds = supLinks.map((s) => s.supervisorUserId);
      const assigned =
        supIds.length > 0
          ? await this.prisma.employeeSupervisorAssignment.findMany({
              where: { supervisorUserId: { in: supIds }, isActive: true },
              select: { employeeId: true },
            })
          : [];
      hierarchyEmployeeIds = Array.from(new Set(assigned.map((a) => a.employeeId)));
    }

    let employmentStatus: EmploymentStatus | undefined;
    if (query?.employmentStatus !== undefined && query.employmentStatus !== '') {
      if (
        !Object.values(EmploymentStatus).includes(
          query.employmentStatus as EmploymentStatus,
        )
      ) {
        throw new BadRequestException('Invalid employmentStatus');
      }
      employmentStatus = query.employmentStatus as EmploymentStatus;
    }

    const includeArchived =
      actor?.category === UserCategory.CEO &&
      ((query as { includeArchived?: boolean | string })?.includeArchived ===
        true ||
        (query as { includeArchived?: boolean | string })?.includeArchived ===
          'true');

    const where: Prisma.EmployeeWhereInput = {
      ...(includeArchived ? {} : { deletedAt: null }),
      ...(hierarchyEmployeeIds !== undefined
        ? { id: { in: hierarchyEmployeeIds } }
        : {}),
      ...(departmentFilter ? { departmentId: departmentFilter } : {}),
      ...(designationId ? { designationId } : {}),
      ...(employmentStatus ? { employmentStatus } : {}),
      ...(search
        ? {
            OR: [
              { employeeCode: { contains: search, mode: 'insensitive' } },
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (page - 1) * limit;

    let data: unknown[];
    let total: number;
    try {
      [data, total] = await this.prisma.$transaction([
        this.prisma.employee.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          select: EMPLOYEE_PUBLIC_SELECT,
        }),
        this.prisma.employee.count({ where }),
      ]);
    } catch (err) {
      if (!isMissingSchemaElementError(err)) throw err;
      [data, total] = await this.prisma.$transaction([
        this.prisma.employee.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          select: EMPLOYEE_BASE_SELECT,
        }),
        this.prisma.employee.count({ where }),
      ]);
    }

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string, actor?: AuthenticatedUser) {
    let employee;
    try {
      employee = await this.prisma.employee.findUnique({
        where: { id },
        select: EMPLOYEE_PUBLIC_SELECT,
      });
    } catch (err) {
      if (!isMissingSchemaElementError(err)) throw err;
      employee = await this.prisma.employee.findUnique({
        where: { id },
        select: EMPLOYEE_BASE_SELECT,
      });
    }

    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (
      (employee as { deletedAt?: Date | null }).deletedAt &&
      actor?.category !== UserCategory.CEO
    ) {
      throw new NotFoundException('Employee not found');
    }

    if (actor?.category === UserCategory.SUPERVISOR) {
      const assigned = this.prisma.employeeSupervisorAssignment?.findFirst
        ? await this.prisma.employeeSupervisorAssignment.findFirst({
            where: { employeeId: id, supervisorUserId: actor.id, isActive: true },
            select: { id: true },
          })
        : null;
      if (!assigned) {
        throw new ForbiddenException(
          'Access denied outside assigned supervisor scope',
        );
      }

      const {
        baseSalary: _omittedSalary,
        guardians: _omittedGuardians,
        ...safeEmployee
      } = employee;
      return safeEmployee;
    }

    if (actor?.category === UserCategory.PPC) {
      const supLinks = this.prisma.supervisorPpcAssignment?.findMany
        ? await this.prisma.supervisorPpcAssignment.findMany({
            where: { ppcUserId: actor.id, isActive: true },
            select: { supervisorUserId: true },
          })
        : [];
      const supIds = supLinks.map((s) => s.supervisorUserId);
      const assigned =
        supIds.length > 0 && this.prisma.employeeSupervisorAssignment?.findFirst
          ? await this.prisma.employeeSupervisorAssignment.findFirst({
              where: {
                employeeId: id,
                supervisorUserId: { in: supIds },
                isActive: true,
              },
              select: { id: true },
            })
          : null;
      if (!assigned) {
        throw new ForbiddenException(
          'Access denied outside inherited PPC scope',
        );
      }

      const {
        baseSalary: _omittedSalary,
        guardians: _omittedGuardians,
        ...safeEmployee
      } = employee;
      return safeEmployee;
    }

    return employee;
  }

  async update(id: string, dto: UpdateEmployeeDto, actor?: AuthenticatedUser) {
    const allowedKeys: Array<keyof UpdateEmployeeDto> = [
      'firstName',
      'lastName',
      'departmentId',
      'designationId',
      'hireDate',
      'baseSalary',
      'dateOfBirth',
      'gender',
      'maritalStatus',
      'bloodGroup',
      'phone',
      'email',
<<<<<<< HEAD
      'address',
      'permanentAddressLine1',
      'permanentAddressLine2',
      'permanentLandmark',
      'permanentCountry',
      'permanentState',
      'permanentDistrict',
      'permanentCity',
      'permanentPinCode',
      'sameAsPermanentAddress',
      'temporaryAddressLine1',
      'temporaryAddressLine2',
      'temporaryLandmark',
      'temporaryCountry',
      'temporaryState',
      'temporaryDistrict',
      'temporaryCity',
      'temporaryPinCode',
      'emergencyContactName',
      'emergencyContactPhone',
      'employmentType',
      'employmentStatus',
      'educationEnabled',
      'educationRecords',
=======
      'assignedHrId',
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
    ];
    const hasAnyField = allowedKeys.some(
      (key) => dto && dto[key] !== undefined,
    );
    if (!hasAnyField) {
      throw new BadRequestException('At least one updatable field is required');
    }

    const existing = await this.prisma.employee.findUnique({
      where: { id },
      select: {
        id: true,
        departmentId: true,
        designationId: true,
        assignedHrId: true,
        userId: true,
        permanentAddressLine1: true,
        permanentAddressLine2: true,
        permanentLandmark: true,
        permanentCountry: true,
        permanentState: true,
        permanentDistrict: true,
        permanentCity: true,
        permanentPinCode: true,
      },
    });
    if (!existing) {
      throw new NotFoundException('Employee not found');
    }

    const employeeData: Prisma.EmployeeUncheckedUpdateInput = {};

    if (dto.firstName !== undefined) {
      const firstName =
        typeof dto.firstName === 'string' ? dto.firstName.trim() : '';
      if (!firstName) {
        throw new BadRequestException('firstName cannot be empty');
      }
      employeeData.firstName = firstName;
    }

    if (dto.lastName !== undefined) {
      const lastName =
        typeof dto.lastName === 'string' ? dto.lastName.trim() : '';
      if (!lastName) {
        throw new BadRequestException('lastName cannot be empty');
      }
      employeeData.lastName = lastName;
    }

    if (dto.assignedHrId !== undefined) {
      if (!actor || !isTopExecutive(actor)) {
        throw new ForbiddenException(
          'Only CEO or CIO can assign or change primary HR',
        );
      }
      const trimmedHrId =
        typeof dto.assignedHrId === 'string' ? dto.assignedHrId.trim() : '';
      if (!trimmedHrId) {
        employeeData.assignedHrId = null;
      } else {
        const hrUser = await this.prisma.user.findUnique({
          where: { id: trimmedHrId },
          select: { id: true, category: true, status: true },
        });
        if (!hrUser) {
          throw new NotFoundException('Assigned HR user not found');
        }
        if (hrUser.category !== UserCategory.HR) {
          throw new BadRequestException(
            'Assigned HR user must have HR category',
          );
        }
        if (hrUser.status !== UserStatus.ACTIVE) {
          throw new BadRequestException('Assigned HR user must be active');
        }
        employeeData.assignedHrId = hrUser.id;
      }
    }

    if (dto.hireDate !== undefined) {
      const hireDate = new Date(dto.hireDate);
      if (!dto.hireDate || Number.isNaN(hireDate.getTime())) {
        throw new BadRequestException('Valid hireDate is required');
      }
      employeeData.hireDate = hireDate;
    }

    if (dto.baseSalary !== undefined) {
      const baseSalary = Number(dto.baseSalary);
      if (!Number.isFinite(baseSalary) || baseSalary < 0) {
        throw new BadRequestException(
          'baseSalary must be a non-negative number',
        );
      }
      employeeData.baseSalary = baseSalary;
    }

    if (dto.phone !== undefined) {
      employeeData.phone =
        typeof dto.phone === 'string' ? dto.phone.trim() || null : null;
    }

    const trimOpt = (v: unknown): string | null =>
      typeof v === 'string' ? v.trim() || null : null;

    if (dto.address !== undefined) employeeData.address = trimOpt(dto.address);
    if (dto.bloodGroup !== undefined) employeeData.bloodGroup = trimOpt(dto.bloodGroup);
    if (dto.emergencyContactName !== undefined) employeeData.emergencyContactName = trimOpt(dto.emergencyContactName);
    if (dto.emergencyContactPhone !== undefined) employeeData.emergencyContactPhone = trimOpt(dto.emergencyContactPhone);
    if (dto.gender !== undefined) employeeData.gender = dto.gender ?? null;
    if (dto.maritalStatus !== undefined) employeeData.maritalStatus = dto.maritalStatus ?? null;
    if (dto.employmentType !== undefined && dto.employmentType) employeeData.employmentType = dto.employmentType;
    if (dto.employmentStatus !== undefined && dto.employmentStatus) employeeData.employmentStatus = dto.employmentStatus;
    if (dto.dateOfBirth !== undefined) {
      if (!dto.dateOfBirth) {
        employeeData.dateOfBirth = null;
      } else {
        const dob = new Date(dto.dateOfBirth);
        if (Number.isNaN(dob.getTime()) || dob >= new Date()) {
          throw new BadRequestException('Valid past dateOfBirth is required');
        }
        employeeData.dateOfBirth = dob;
      }
    }

    if (dto.permanentAddressLine1 !== undefined) employeeData.permanentAddressLine1 = trimOpt(dto.permanentAddressLine1);
    if (dto.permanentAddressLine2 !== undefined) employeeData.permanentAddressLine2 = trimOpt(dto.permanentAddressLine2);
    if (dto.permanentLandmark !== undefined) employeeData.permanentLandmark = trimOpt(dto.permanentLandmark);
    if (dto.permanentCountry !== undefined) employeeData.permanentCountry = trimOpt(dto.permanentCountry);
    if (dto.permanentState !== undefined) employeeData.permanentState = trimOpt(dto.permanentState);
    if (dto.permanentDistrict !== undefined) employeeData.permanentDistrict = trimOpt(dto.permanentDistrict);
    if (dto.permanentCity !== undefined) employeeData.permanentCity = trimOpt(dto.permanentCity);
    if (dto.permanentPinCode !== undefined) employeeData.permanentPinCode = trimOpt(dto.permanentPinCode);

    if (dto.sameAsPermanentAddress !== undefined) {
      employeeData.sameAsPermanentAddress = Boolean(dto.sameAsPermanentAddress);
    }

    if (dto.sameAsPermanentAddress === true) {
      employeeData.temporaryAddressLine1 =
        dto.permanentAddressLine1 !== undefined
          ? trimOpt(dto.permanentAddressLine1)
          : existing.permanentAddressLine1;
      employeeData.temporaryAddressLine2 =
        dto.permanentAddressLine2 !== undefined
          ? trimOpt(dto.permanentAddressLine2)
          : existing.permanentAddressLine2;
      employeeData.temporaryLandmark =
        dto.permanentLandmark !== undefined
          ? trimOpt(dto.permanentLandmark)
          : existing.permanentLandmark;
      employeeData.temporaryCountry =
        dto.permanentCountry !== undefined
          ? trimOpt(dto.permanentCountry)
          : existing.permanentCountry;
      employeeData.temporaryState =
        dto.permanentState !== undefined
          ? trimOpt(dto.permanentState)
          : existing.permanentState;
      employeeData.temporaryDistrict =
        dto.permanentDistrict !== undefined
          ? trimOpt(dto.permanentDistrict)
          : existing.permanentDistrict;
      employeeData.temporaryCity =
        dto.permanentCity !== undefined
          ? trimOpt(dto.permanentCity)
          : existing.permanentCity;
      employeeData.temporaryPinCode =
        dto.permanentPinCode !== undefined
          ? trimOpt(dto.permanentPinCode)
          : existing.permanentPinCode;
    } else {
      if (dto.temporaryAddressLine1 !== undefined) employeeData.temporaryAddressLine1 = trimOpt(dto.temporaryAddressLine1);
      if (dto.temporaryAddressLine2 !== undefined) employeeData.temporaryAddressLine2 = trimOpt(dto.temporaryAddressLine2);
      if (dto.temporaryLandmark !== undefined) employeeData.temporaryLandmark = trimOpt(dto.temporaryLandmark);
      if (dto.temporaryCountry !== undefined) employeeData.temporaryCountry = trimOpt(dto.temporaryCountry);
      if (dto.temporaryState !== undefined) employeeData.temporaryState = trimOpt(dto.temporaryState);
      if (dto.temporaryDistrict !== undefined) employeeData.temporaryDistrict = trimOpt(dto.temporaryDistrict);
      if (dto.temporaryCity !== undefined) employeeData.temporaryCity = trimOpt(dto.temporaryCity);
      if (dto.temporaryPinCode !== undefined) employeeData.temporaryPinCode = trimOpt(dto.temporaryPinCode);
    }

    if (dto.educationEnabled !== undefined) {
      employeeData.educationEnabled = Boolean(dto.educationEnabled);
    }

    let emailToUpdate: string | null | undefined;
    if (dto.email !== undefined) {
      const email =
        typeof dto.email === 'string' ? dto.email.trim() || null : null;
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new BadRequestException('Invalid email format');
      }
      if (email) {
        const duplicateEmail = await this.prisma.user.findFirst({
          where: {
            email,
            id: { not: existing.userId },
          },
        });
        if (duplicateEmail) {
          throw new ConflictException('User with this email already exists');
        }
      }
      emailToUpdate = email;
    }

    let targetDepartmentId = existing.departmentId;
    if (dto.departmentId !== undefined) {
      const deptId =
        typeof dto.departmentId === 'string' ? dto.departmentId.trim() : '';
      if (!deptId) {
        throw new BadRequestException('departmentId cannot be empty');
      }
      const department = await this.prisma.department.findUnique({
        where: { id: deptId },
      });
      if (!department) {
        throw new NotFoundException('Department not found');
      }
      targetDepartmentId = department.id;
      employeeData.departmentId = department.id;
    }

    let targetDesignationId = existing.designationId;
    let resolvedDesignation: { id: string; departmentId: string; name: string } | null =
      null;

    if (dto.designationId !== undefined) {
      const desigId =
        typeof dto.designationId === 'string' ? dto.designationId.trim() : '';
      if (!desigId) {
        throw new BadRequestException('designationId cannot be empty');
      }
      const designation = await this.prisma.designation.findUnique({
        where: { id: desigId },
      });
      if (!designation) {
        throw new NotFoundException('Designation not found');
      }
      targetDesignationId = designation.id;
      resolvedDesignation = designation;
      employeeData.designationId = designation.id;
      employeeData.designation = designation.name;
    }

    if (
      (dto.departmentId !== undefined || dto.designationId !== undefined) &&
      targetDesignationId
    ) {
      const desigToCheck =
        resolvedDesignation ??
        (await this.prisma.designation.findUnique({
          where: { id: targetDesignationId },
        }));

      if (!desigToCheck || desigToCheck.departmentId !== targetDepartmentId) {
        throw new BadRequestException(
          'Designation does not belong to the selected department',
        );
      }

      if (
        this.prisma.employeeReportingAssignment?.findFirst &&
        targetDepartmentId &&
        targetDesignationId
      ) {
        const activeAssignment =
          await this.prisma.employeeReportingAssignment.findFirst({
            where: { employeeId: id, isActive: true },
            select: { id: true, managerEmployeeId: true, reportsToHr: true },
          });
        if (activeAssignment) {
          const rules = await this.prisma.designationReportingRule.findMany({
            where: {
              departmentId: targetDepartmentId,
              childDesignationId: targetDesignationId,
              isActive: true,
            },
          });
          if (rules.length > 0) {
            let stillValid = false;
            if (
              activeAssignment.reportsToHr &&
              rules.some((r) => r.reportsToHr)
            ) {
              stillValid = true;
            } else if (activeAssignment.managerEmployeeId) {
              const mgr = await this.prisma.employee.findUnique({
                where: { id: activeAssignment.managerEmployeeId },
                select: {
                  designationId: true,
                  departmentId: true,
                  deletedAt: true,
                },
              });
              if (
                mgr &&
                !mgr.deletedAt &&
                mgr.departmentId === targetDepartmentId &&
                rules.some((r) => r.parentDesignationId === mgr.designationId)
              ) {
                stillValid = true;
              }
            }
            if (!stillValid) {
              throw new ConflictException(
                'Existing reporting authority is invalid for the updated department/designation; please select a valid reporting authority',
              );
            }
          }
        }
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (emailToUpdate !== undefined) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { email: emailToUpdate },
        });
      }

<<<<<<< HEAD
      if (
        dto.educationRecords !== undefined &&
        dto.educationEnabled !== false &&
        tx.employeeEducation?.deleteMany
      ) {
        await tx.employeeEducation.deleteMany({ where: { employeeId: id } });
        const rows = dto.educationRecords
          .filter((r) => r && typeof r === 'object')
          .map((r) => ({
            employeeId: id,
            qualification: trimOpt(r.qualification),
            institution: trimOpt(r.institution),
            boardOrUniversity: trimOpt(r.boardOrUniversity),
            passingYear:
              r.passingYear !== undefined && r.passingYear !== null && Number.isInteger(Number(r.passingYear))
                ? Number(r.passingYear)
                : null,
            gradeOrPercentage: trimOpt(r.gradeOrPercentage),
            specialization: trimOpt(r.specialization),
            customFields: (r.customFields as Prisma.InputJsonValue) ?? undefined,
          }));
        if (rows.length > 0 && tx.employeeEducation?.createMany) {
          await tx.employeeEducation.createMany({ data: rows });
        }
      }

      return tx.employee.update({
=======
      const updated = await tx.employee.update({
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
        where: { id },
        data: employeeData,
        select: EMPLOYEE_PUBLIC_SELECT,
      });

      if (
        dto.assignedHrId !== undefined &&
        existing.assignedHrId !== (employeeData.assignedHrId ?? null) &&
        actor?.id &&
        tx.auditLog?.create
      ) {
        await tx.auditLog.create({
          data: {
            userId: actor.id,
            action: 'EMPLOYEE_ASSIGNED_HR_UPDATED',
            resource: 'Employee',
            targetId: id,
            metadata: {
              employeeId: id,
              previousAssignedHrId: existing.assignedHrId,
              newAssignedHrId: employeeData.assignedHrId ?? null,
            },
          },
        });
      }

      return updated;
    });
  }

  async updateStatus(
    id: string,
    dto: UpdateEmployeeStatusDto,
    actor?: AuthenticatedUser,
  ) {
    const status = dto?.status;
    if (!status || !Object.values(UserStatus).includes(status)) {
      throw new BadRequestException(
        `status must be one of: ${Object.values(UserStatus).join(', ')}`,
      );
    }

    const existing = await this.prisma.employee.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        user: {
          select: {
            status: true,
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException('Employee not found');
    }

    if (existing.user.status === status) {
      return this.findOne(id);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.userId },
        data: { status },
      });

      if (tx.auditLog?.create) {
        await tx.auditLog.create({
          data: {
            userId: actor?.id ?? null,
            action: 'EMPLOYEE_STATUS_UPDATED',
            resource: 'employee',
            targetId: id,
            metadata: {
              previousStatus: existing.user.status,
              newStatus: status,
            },
          },
        });
      }

      return tx.employee.findUniqueOrThrow({
        where: { id },
        select: EMPLOYEE_PUBLIC_SELECT,
      });
    });
  }

  async archive(
    id: string,
    reason: string,
    actor?: AuthenticatedUser,
  ) {
    if (actor?.category !== UserCategory.CEO) {
      throw new ForbiddenException('Only CEO can archive employees');
    }
    const trimmedReason = reason?.trim();
    if (!trimmedReason) {
      throw new BadRequestException('Deletion reason is required');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.employee.findUnique({
        where: { id },
        select: { id: true, userId: true, deletedAt: true },
      });
      if (!existing) {
        throw new NotFoundException('Employee not found');
      }
      if (existing.deletedAt) {
        throw new BadRequestException('Employee is already archived');
      }

      const updated = await tx.employee.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          deletedById: actor.id,
        },
        select: {
          id: true,
          employeeCode: true,
          deletedAt: true,
          deletedById: true,
        },
      });

      if (existing.userId) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { status: UserStatus.INACTIVE },
        });
      }

      if (tx.auditLog?.create) {
        await tx.auditLog.create({
          data: {
            userId: actor.id,
            action: 'EMPLOYEE_ARCHIVED',
            resource: 'employee',
            targetId: id,
            metadata: { reason: trimmedReason },
          },
        });
      }

      return updated;
    });
  }

  async findMe(userId: string) {
    let employee;
    try {
      employee = await this.prisma.employee.findUnique({
        where: { userId },
        select: EMPLOYEE_PUBLIC_SELECT,
      });
    } catch (err) {
      if (!isMissingSchemaElementError(err)) throw err;
      employee = await this.prisma.employee.findUnique({
        where: { userId },
        select: EMPLOYEE_BASE_SELECT,
      });
    }

    if (!employee) {
      throw new NotFoundException('Employee profile not found');
    }

    return employee;
  }

  async updateMe(userId: string, dto: Record<string, unknown>) {
    const allowedKeys = ['firstName', 'lastName', 'phone', 'email'];
    const suppliedKeys = Object.keys(dto ?? {}).filter(
      (k) => dto[k] !== undefined,
    );

    const restrictedKeys = suppliedKeys.filter((k) => !allowedKeys.includes(k));
    if (restrictedKeys.length > 0) {
      throw new BadRequestException(
        `Restricted fields cannot be updated via self-service: ${restrictedKeys.join(', ')}`,
      );
    }

    if (suppliedKeys.length === 0) {
      throw new BadRequestException('At least one updatable field is required');
    }

    const existing = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true, userId: true },
    });
    if (!existing) {
      throw new NotFoundException('Employee profile not found');
    }

    const employeeData: Prisma.EmployeeUncheckedUpdateInput = {};

    if (dto.firstName !== undefined) {
      const firstName =
        typeof dto.firstName === 'string' ? dto.firstName.trim() : '';
      if (!firstName) {
        throw new BadRequestException('firstName cannot be empty');
      }
      employeeData.firstName = firstName;
    }

    if (dto.lastName !== undefined) {
      const lastName =
        typeof dto.lastName === 'string' ? dto.lastName.trim() : '';
      if (!lastName) {
        throw new BadRequestException('lastName cannot be empty');
      }
      employeeData.lastName = lastName;
    }

    if (dto.phone !== undefined) {
      employeeData.phone =
        typeof dto.phone === 'string' ? dto.phone.trim() || null : null;
    }

    let emailToUpdate: string | null | undefined;
    if (dto.email !== undefined) {
      const email =
        typeof dto.email === 'string' ? dto.email.trim() || null : null;
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new BadRequestException('Invalid email format');
      }
      if (email) {
        const duplicateEmail = await this.prisma.user.findFirst({
          where: {
            email,
            id: { not: existing.userId },
          },
        });
        if (duplicateEmail) {
          throw new ConflictException('User with this email already exists');
        }
      }
      emailToUpdate = email;
    }

    return this.prisma.$transaction(async (tx) => {
      if (emailToUpdate !== undefined) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { email: emailToUpdate },
        });
      }

      return tx.employee.update({
        where: { id: existing.id },
        data: employeeData,
        select: EMPLOYEE_PUBLIC_SELECT,
      });
    });
  }

  private assertNotSupervisorForGuardian(actor?: AuthenticatedUser) {
    if (actor?.category === UserCategory.SUPERVISOR) {
      throw new ForbiddenException(
        'Supervisors are not authorized to access or manage guardian information',
      );
    }
  }

  private validateGuardianPriority(priority: unknown): 1 | 2 {
    if (priority !== 1 && priority !== 2) {
      throw new BadRequestException('Guardian priority must be 1 or 2');
    }
    return priority;
  }

  async getGuardians(employeeId: string, actor?: AuthenticatedUser) {
    this.assertNotSupervisorForGuardian(actor);

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, userId: true },
    });

    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (
      (employee as { deletedAt?: Date | null }).deletedAt &&
      actor?.category !== UserCategory.CEO
    ) {
      throw new NotFoundException('Employee not found');
    }

    if (
      actor?.category === UserCategory.EMPLOYEE &&
      employee.userId !== actor.id
    ) {
      throw new ForbiddenException(
        'Employees can only view their own guardian records',
      );
    }

    return this.prisma.employeeGuardian.findMany({
      where: { employeeId },
      orderBy: { priority: 'asc' },
      select: {
        id: true,
        employeeId: true,
        priority: true,
        fullName: true,
        relationship: true,
        phone: true,
        address: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async getMyGuardians(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true },
    });

    if (!employee) {
      throw new NotFoundException('Employee profile not found');
    }

    return this.prisma.employeeGuardian.findMany({
      where: { employeeId: employee.id },
      orderBy: { priority: 'asc' },
      select: {
        id: true,
        employeeId: true,
        priority: true,
        fullName: true,
        relationship: true,
        phone: true,
        address: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async addGuardian(
    employeeId: string,
    dto: CreateGuardianDto,
    actor?: AuthenticatedUser,
  ) {
    this.assertNotSupervisorForGuardian(actor);

    if (actor?.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException(
        'Employees are not authorized to modify guardian records',
      );
    }

    const priority = this.validateGuardianPriority(dto?.priority);
    const fullName = dto?.fullName?.trim();
    const relationship = dto?.relationship?.trim();
    const phone = dto?.phone?.trim();
    const address =
      dto?.address === undefined || dto?.address === null
        ? null
        : dto.address.trim() || null;

    if (!fullName || !relationship || !phone) {
      throw new BadRequestException(
        'Guardian fullName, relationship, and phone are required',
      );
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (
      (employee as { deletedAt?: Date | null }).deletedAt &&
      actor?.category !== UserCategory.CEO
    ) {
      throw new NotFoundException('Employee not found');
    }

    const existing = await this.prisma.employeeGuardian.findMany({
      where: { employeeId },
      select: { id: true, priority: true },
    });

    if (existing.length >= 2) {
      throw new ConflictException(
        'Employee already has the maximum of 2 guardians',
      );
    }

    if (existing.some((g) => g.priority === priority)) {
      throw new ConflictException(
        `Guardian ${priority} already exists for this employee`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.employeeGuardian.create({
        data: {
          employeeId,
          priority,
          fullName,
          relationship,
          phone,
          address,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'GUARDIAN_CREATE',
          resource: 'employee_guardian',
          targetId: created.id,
          metadata: {
            employeeId,
            priority,
          },
        },
      });

      return created;
    });
  }

  async updateGuardian(
    employeeId: string,
    guardianId: string,
    dto: UpdateGuardianDto,
    actor?: AuthenticatedUser,
  ) {
    this.assertNotSupervisorForGuardian(actor);

    if (actor?.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException(
        'Employees are not authorized to modify guardian records',
      );
    }

    const hasAnyField =
      dto &&
      (dto.priority !== undefined ||
        dto.fullName !== undefined ||
        dto.relationship !== undefined ||
        dto.phone !== undefined ||
        dto.address !== undefined);

    if (!hasAnyField) {
      throw new BadRequestException('At least one updatable field is required');
    }

    const existing = await this.prisma.employeeGuardian.findUnique({
      where: { id: guardianId },
    });

    if (!existing || existing.employeeId !== employeeId) {
      throw new NotFoundException('Guardian not found for this employee');
    }

    const updateData: {
      priority?: number;
      fullName?: string;
      relationship?: string;
      phone?: string;
      address?: string | null;
    } = {};
    const changedFields: string[] = [];

    if (dto.priority !== undefined) {
      const priority = this.validateGuardianPriority(dto.priority);
      if (priority !== existing.priority) {
        const conflict = await this.prisma.employeeGuardian.findFirst({
          where: {
            employeeId,
            priority,
            id: { not: guardianId },
          },
          select: { id: true },
        });
        if (conflict) {
          throw new ConflictException(
            `Guardian ${priority} already exists for this employee`,
          );
        }
        updateData.priority = priority;
        changedFields.push('priority');
      }
    }

    if (dto.fullName !== undefined) {
      const fullName = dto.fullName.trim();
      if (!fullName) {
        throw new BadRequestException('Guardian fullName cannot be empty');
      }
      updateData.fullName = fullName;
      changedFields.push('fullName');
    }

    if (dto.relationship !== undefined) {
      const relationship = dto.relationship.trim();
      if (!relationship) {
        throw new BadRequestException('Guardian relationship cannot be empty');
      }
      updateData.relationship = relationship;
      changedFields.push('relationship');
    }

    if (dto.phone !== undefined) {
      const phone = dto.phone.trim();
      if (!phone) {
        throw new BadRequestException('Guardian phone cannot be empty');
      }
      updateData.phone = phone;
      changedFields.push('phone');
    }

    if (dto.address !== undefined) {
      updateData.address =
        dto.address === null ? null : dto.address.trim() || null;
      changedFields.push('address');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.employeeGuardian.update({
        where: { id: guardianId },
        data: updateData,
      });

      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'GUARDIAN_UPDATE',
          resource: 'employee_guardian',
          targetId: guardianId,
          metadata: {
            employeeId,
            priority: updated.priority,
            changedFields,
          },
        },
      });

      return updated;
    });
  }

  async deleteGuardian(
    employeeId: string,
    guardianId: string,
    actor?: AuthenticatedUser,
  ) {
    this.assertNotSupervisorForGuardian(actor);

    if (actor?.category === UserCategory.EMPLOYEE) {
      throw new ForbiddenException(
        'Employees are not authorized to delete guardian records',
      );
    }

    const existing = await this.prisma.employeeGuardian.findUnique({
      where: { id: guardianId },
    });

    if (!existing || existing.employeeId !== employeeId) {
      throw new NotFoundException('Guardian not found for this employee');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.employeeGuardian.delete({
        where: { id: guardianId },
      });

      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'GUARDIAN_DELETE',
          resource: 'employee_guardian',
          targetId: guardianId,
          metadata: {
            employeeId,
            priority: existing.priority,
          },
        },
      });
    });

    return { deleted: true, id: guardianId };
  }

  async getActivityHistory(employeeId: string, actor?: AuthenticatedUser) {
    if (actor?.category === UserCategory.SUPERVISOR) {
      throw new ForbiddenException(
        'Supervisors are not authorized to view employee activity history',
      );
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, userId: true },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (
      (employee as { deletedAt?: Date | null }).deletedAt &&
      actor?.category !== UserCategory.CEO
    ) {
      throw new NotFoundException('Employee not found');
    }

    if (
      actor?.category === UserCategory.EMPLOYEE &&
      employee.userId !== actor.id
    ) {
      throw new ForbiddenException(
        'Employees can only view their own activity history',
      );
    }

    const logs = await this.prisma.auditLog.findMany({
      where: {
        OR: [
          { targetId: employeeId },
          { metadata: { path: ['employeeId'], equals: employeeId } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        action: true,
        resource: true,
        createdAt: true,
        metadata: true,
        user: {
          select: {
            username: true,
          },
        },
      },
    });

    const safeKeys = [
      'changedFields',
      'category',
      'previousStatus',
      'newStatus',
      'priority',
      'reason',
      'employeeCode',
    ];

    return logs.map((log) => {
      const rawMeta =
        log.metadata && typeof log.metadata === 'object'
          ? (log.metadata as Record<string, unknown>)
          : null;
      const safeMeta: Record<string, unknown> = {};
      if (rawMeta) {
        for (const key of safeKeys) {
          if (rawMeta[key] !== undefined) {
            safeMeta[key] = rawMeta[key];
          }
        }
      }
      return {
        id: log.id,
        action: log.action,
        resource: log.resource,
        createdAt: log.createdAt,
        actorUsername: log.user?.username ?? 'system',
        details: safeMeta,
      };
    });
  }

  private getDefaultEducationFields(): EducationFieldConfigItem[] {
    return [
      { key: 'qualification', label: 'Qualification', required: false, type: 'text' },
      { key: 'institution', label: 'Institution', required: false, type: 'text' },
      { key: 'boardOrUniversity', label: 'Board / University', required: false, type: 'text' },
      { key: 'passingYear', label: 'Passing Year', required: false, type: 'number' },
      { key: 'gradeOrPercentage', label: 'Grade / Percentage', required: false, type: 'text' },
      { key: 'specialization', label: 'Specialization', required: false, type: 'text' },
    ];
  }

  async getEducationConfig(departmentId?: string, designationId?: string) {
    const deptId = departmentId?.trim() || null;
    const desigId = designationId?.trim() || null;

    if (this.prisma.educationConfig?.findFirst) {
      try {
        if (deptId && desigId) {
          const exact = await this.prisma.educationConfig.findFirst({
            where: { departmentId: deptId, designationId: desigId },
          });
          if (exact) return exact;
        }
        if (deptId) {
          const deptDefault = await this.prisma.educationConfig.findFirst({
            where: { departmentId: deptId, designationId: null },
          });
          if (deptDefault) return deptDefault;
        }
      } catch (err) {
        if (!isMissingSchemaElementError(err)) throw err;
      }
    }

    return {
      id: null,
      departmentId: deptId,
      designationId: desigId,
      isEnabled: true,
      fieldsConfig: this.getDefaultEducationFields(),
    };
  }

  async upsertEducationConfig(
    actor: AuthenticatedUser,
    dto: UpsertEducationConfigDto,
  ) {
    if (
      actor.category !== UserCategory.HR &&
      actor.category !== UserCategory.CEO &&
      actor.category !== UserCategory.CIO
    ) {
      throw new ForbiddenException(
        'Only HR, CEO, or CIO can configure department/designation education fields',
      );
    }

    if (!Array.isArray(dto?.fieldsConfig) || dto.fieldsConfig.length === 0) {
      throw new BadRequestException('fieldsConfig must be a non-empty array');
    }

    const normalizedFields = dto.fieldsConfig.map((f) => {
      const key = typeof f.key === 'string' ? f.key.trim() : '';
      const label = typeof f.label === 'string' ? f.label.trim() : '';
      if (!key || !label) {
        throw new BadRequestException('Each education field requires key and label');
      }
      return {
        key,
        label,
        required: Boolean(f.required),
        type: typeof f.type === 'string' ? f.type.trim() || 'text' : 'text',
      };
    });

    const deptId = dto.departmentId?.trim() || null;
    const desigId = dto.designationId?.trim() || null;
    const isEnabled = dto.isEnabled !== undefined ? Boolean(dto.isEnabled) : true;

    const existing = await this.prisma.educationConfig.findFirst({
      where: { departmentId: deptId, designationId: desigId },
    });

    const saved = existing
      ? await this.prisma.educationConfig.update({
          where: { id: existing.id },
          data: {
            isEnabled,
            fieldsConfig: normalizedFields as unknown as Prisma.InputJsonValue,
          },
        })
      : await this.prisma.educationConfig.create({
          data: {
            departmentId: deptId,
            designationId: desigId,
            isEnabled,
            fieldsConfig: normalizedFields as unknown as Prisma.InputJsonValue,
          },
        });

    await this.prisma.auditLog.create({
      data: {
        userId: actor.id,
        action: 'EDUCATION_CONFIG_UPDATED',
        resource: 'education_config',
        targetId: saved.id,
        metadata: {
          departmentId: deptId,
          designationId: desigId,
          isEnabled,
        },
      },
    });

    return saved;
  }

  async getEmployeeEducation(employeeId: string, actor?: AuthenticatedUser) {
    if (actor?.category === UserCategory.SUPERVISOR) {
      throw new ForbiddenException(
        'Supervisors are not authorized to access employee education records',
      );
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        userId: true,
        departmentId: true,
        designationId: true,
        educationEnabled: true,
        educationRecords: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!employee) throw new NotFoundException('Employee not found');

    if (actor?.category === UserCategory.EMPLOYEE && employee.userId !== actor.id) {
      throw new ForbiddenException('Employees can only view their own education records');
    }

    const config = await this.getEducationConfig(
      employee.departmentId ?? undefined,
      employee.designationId ?? undefined,
    );

    return {
      employeeId: employee.id,
      educationEnabled: employee.educationEnabled,
      educationRecords: employee.educationRecords,
      config,
    };
  }

  async getMyEducation(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!employee) throw new NotFoundException('Employee profile not found');
    return this.getEmployeeEducation(employee.id, {
      id: userId,
      category: UserCategory.EMPLOYEE,
    } as AuthenticatedUser);
  }

  async upsertEmployeeEducation(
    employeeId: string,
    dto: { educationEnabled: boolean; educationRecords?: EducationRecordInputDto[] },
    actor?: AuthenticatedUser,
  ) {
    if (actor?.category === UserCategory.SUPERVISOR) {
      throw new ForbiddenException(
        'Supervisors are not authorized to modify employee education records',
      );
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, userId: true },
    });
    if (!employee) throw new NotFoundException('Employee not found');

    if (actor?.category === UserCategory.EMPLOYEE && employee.userId !== actor.id) {
      throw new ForbiddenException('Employees can only update their own education details');
    }

    const enabled = Boolean(dto?.educationEnabled);
    const trimOpt = (v: unknown): string | null =>
      typeof v === 'string' ? v.trim() || null : null;

    return this.prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: employeeId },
        data: { educationEnabled: enabled },
      });

      // When educationEnabled is switched OFF, retain existing education records without deleting them.
      if (enabled && Array.isArray(dto?.educationRecords)) {
        await tx.employeeEducation.deleteMany({ where: { employeeId } });
        const rows = dto.educationRecords
          .filter((r) => r && typeof r === 'object')
          .map((r) => ({
            employeeId,
            qualification: trimOpt(r.qualification),
            institution: trimOpt(r.institution),
            boardOrUniversity: trimOpt(r.boardOrUniversity),
            passingYear:
              r.passingYear !== undefined && r.passingYear !== null && Number.isInteger(Number(r.passingYear))
                ? Number(r.passingYear)
                : null,
            gradeOrPercentage: trimOpt(r.gradeOrPercentage),
            specialization: trimOpt(r.specialization),
            customFields: (r.customFields as Prisma.InputJsonValue) ?? undefined,
          }));
        if (rows.length > 0) {
          await tx.employeeEducation.createMany({ data: rows });
        }
      }

      const updatedRecords = tx.employeeEducation?.findMany
        ? await tx.employeeEducation.findMany({
            where: { employeeId },
            orderBy: { createdAt: 'asc' },
          })
        : [];

      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'EMPLOYEE_EDUCATION_UPDATED',
          resource: 'employee',
          targetId: employeeId,
          metadata: {
            employeeId,
            educationEnabled: enabled,
            recordCount: updatedRecords.length,
          },
        },
      });

      return {
        employeeId,
        educationEnabled: enabled,
        educationRecords: updatedRecords,
      };
    });
  }

  async upsertMyEducation(
    userId: string,
    dto: { educationEnabled: boolean; educationRecords?: EducationRecordInputDto[] },
  ) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!employee) throw new NotFoundException('Employee profile not found');
    return this.upsertEmployeeEducation(employee.id, dto, {
      id: userId,
      category: UserCategory.EMPLOYEE,
    } as AuthenticatedUser);
  }
}
