import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type AuthenticatedUser, isManager } from '../auth/auth.types.js';
import { hashPassword } from '../common/security/password.util.js';
import {
  EmploymentStatus,
  type Prisma,
  UserCategory,
  UserStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ListEmployeesQueryDto {
  page?: string | number;
  limit?: string | number;
  search?: string;
  departmentId?: string;
  designationId?: string;
  employmentStatus?: string;
}

export interface UpdateEmployeeDto {
  firstName?: string;
  lastName?: string;
  departmentId?: string;
  designationId?: string;
  hireDate?: string;
  baseSalary?: number;
  phone?: string | null;
  email?: string | null;
}

export interface UpdateEmployeeStatusDto {
  status: UserStatus;
}

export interface UpdateSelfProfileDto {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  email?: string | null;
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const EMPLOYEE_PUBLIC_SELECT = {
  id: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  phone: true,
  designation: true,
  designationId: true,
  departmentId: true,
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

export interface CreateEmployeeDto {
  employeeCode: string;
  firstName: string;
  lastName: string;
  departmentId: string;
  designationId: string;
  hireDate: string;
  baseSalary: number;
  phone?: string;
  email?: string;
  employmentStatus?: EmploymentStatus;
}

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateEmployeeDto) {
    const employeeCode =
      typeof dto?.employeeCode === 'string' ? dto.employeeCode.trim() : '';
    const firstName =
      typeof dto?.firstName === 'string' ? dto.firstName.trim() : '';
    const lastName =
      typeof dto?.lastName === 'string' ? dto.lastName.trim() : '';
    const departmentId =
      typeof dto?.departmentId === 'string' ? dto.departmentId.trim() : '';
    const designationId =
      typeof dto?.designationId === 'string' ? dto.designationId.trim() : '';

    if (
      !employeeCode ||
      !firstName ||
      !lastName ||
      !departmentId ||
      !designationId
    ) {
      throw new BadRequestException(
        'employeeCode, firstName, lastName, departmentId, and designationId are required',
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

    const phone =
      typeof dto?.phone === 'string' ? dto.phone.trim() || null : null;
    const email =
      typeof dto?.email === 'string' ? dto.email.trim() || null : null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Invalid email format');
    }

    const employmentStatus =
      dto?.employmentStatus ?? EmploymentStatus.ACTIVE;
    if (!Object.values(EmploymentStatus).includes(employmentStatus)) {
      throw new BadRequestException('Invalid employmentStatus');
    }

    const [existingEmployee, existingUsername, existingEmail] =
      await Promise.all([
        this.prisma.employee.findUnique({ where: { employeeCode } }),
        this.prisma.user.findUnique({ where: { username: employeeCode } }),
        email
          ? this.prisma.user.findUnique({ where: { email } })
          : Promise.resolve(null),
      ]);

    if (existingEmployee || existingUsername) {
      throw new ConflictException(
        'Employee with this employeeCode already exists',
      );
    }
    if (existingEmail) {
      throw new ConflictException('User with this email already exists');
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

    const temporaryPassword = randomBytes(9).toString('base64url');
    const passwordHash = hashPassword(temporaryPassword);

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username: employeeCode,
          email,
          passwordHash,
          category: UserCategory.EMPLOYEE,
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

      const defaultRole = await tx.role?.findUnique?.({
        where: { code: UserCategory.EMPLOYEE },
        select: { id: true },
      });
      if (defaultRole) {
        await tx.userRole.create({
          data: {
            userId: user.id,
            roleId: defaultRole.id,
          },
        });
      }

      const employee = await tx.employee.create({
        data: {
          employeeCode,
          firstName,
          lastName,
          phone,
          designation: designation.name,
          designationId: designation.id,
          departmentId: department.id,
          employmentStatus,
          hireDate,
          baseSalary,
          userId: user.id,
        },
      });

      return {
        employee,
        account: user,
        temporaryPassword,
      };
    });
  }

  private async getManagerDepartmentIds(userId: string): Promise<string[]> {
    const scopes = await this.prisma.userDepartmentScope.findMany({
      where: { userId },
      select: { departmentId: true },
    });
    const ids = scopes.map((s) => s.departmentId);
    if (ids.length === 0) {
      throw new ForbiddenException(
        'Manager has no assigned department scope',
      );
    }
    return ids;
  }

  async findAll(query: ListEmployeesQueryDto, user?: AuthenticatedUser) {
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

    let scopedDepartmentFilter: string | { in: string[] } | undefined =
      departmentId || undefined;
    if (isManager(user)) {
      const scopedDeptIds = await this.getManagerDepartmentIds(user!.id);
      if (departmentId && !scopedDeptIds.includes(departmentId)) {
        throw new ForbiddenException(
          'Access denied outside your assigned department scope',
        );
      }
      scopedDepartmentFilter = departmentId
        ? departmentId
        : { in: scopedDeptIds };
    }

    const where: Prisma.EmployeeWhereInput = {
      ...(scopedDepartmentFilter ? { departmentId: scopedDepartmentFilter } : {}),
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

    const [data, total] = await this.prisma.$transaction([
      this.prisma.employee.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: EMPLOYEE_PUBLIC_SELECT,
      }),
      this.prisma.employee.count({ where }),
    ]);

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

  async findOne(id: string, user?: AuthenticatedUser) {
    const employee = await this.prisma.employee.findUnique({
      where: { id },
      select: EMPLOYEE_PUBLIC_SELECT,
    });

    if (!employee) {
      throw new NotFoundException('Employee not found');
    }

    if (isManager(user)) {
      const scopedDeptIds = await this.getManagerDepartmentIds(user!.id);
      if (
        !employee.departmentId ||
        !scopedDeptIds.includes(employee.departmentId)
      ) {
        throw new ForbiddenException(
          'Access denied outside your assigned department scope',
        );
      }
    }

    return employee;
  }

  async update(id: string, dto: UpdateEmployeeDto) {
    const allowedKeys: Array<keyof UpdateEmployeeDto> = [
      'firstName',
      'lastName',
      'departmentId',
      'designationId',
      'hireDate',
      'baseSalary',
      'phone',
      'email',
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
        userId: true,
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
    }

    return this.prisma.$transaction(async (tx) => {
      if (emailToUpdate !== undefined) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { email: emailToUpdate },
        });
      }

      return tx.employee.update({
        where: { id },
        data: employeeData,
        select: EMPLOYEE_PUBLIC_SELECT,
      });
    });
  }

  async updateStatus(id: string, dto: UpdateEmployeeStatusDto) {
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

      return tx.employee.findUniqueOrThrow({
        where: { id },
        select: EMPLOYEE_PUBLIC_SELECT,
      });
    });
  }

  async findMe(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: EMPLOYEE_PUBLIC_SELECT,
    });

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
}
