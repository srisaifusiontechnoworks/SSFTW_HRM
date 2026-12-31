import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export interface CreateDesignationDto {
  departmentId: string;
  name: string;
  description?: string;
}

export interface UpdateDesignationDto {
  departmentId?: string;
  name?: string;
  description?: string | null;
}

@Injectable()
export class DesignationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateDesignationDto) {
    const departmentId =
      typeof dto?.departmentId === 'string' ? dto.departmentId.trim() : '';
    const name = typeof dto?.name === 'string' ? dto.name.trim() : '';

    if (!departmentId || !name) {
      throw new BadRequestException(
        'departmentId and designation name are required',
      );
    }

    const department = await this.prisma.department.findUnique({
      where: { id: departmentId },
    });
    if (!department) {
      throw new NotFoundException('Department not found');
    }

    const duplicate = await this.prisma.designation.findFirst({
      where: {
        departmentId,
        name: { equals: name, mode: 'insensitive' },
      },
    });
    if (duplicate) {
      throw new ConflictException(
        'Designation with this name already exists in the department',
      );
    }

    const description =
      typeof dto?.description === 'string'
        ? dto.description.trim() || null
        : null;

    return this.prisma.designation.create({
      data: {
        departmentId,
        name,
        description,
      },
    });
  }

  findAll(departmentId?: string) {
    const trimmedDeptId =
      typeof departmentId === 'string' ? departmentId.trim() : '';
    return this.prisma.designation.findMany({
      where: trimmedDeptId ? { departmentId: trimmedDeptId } : undefined,
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string) {
    const designation = await this.prisma.designation.findUnique({
      where: { id },
    });
    if (!designation) {
      throw new NotFoundException('Designation not found');
    }
    return designation;
  }

  async update(id: string, dto: UpdateDesignationDto) {
    const existing = await this.prisma.designation.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Designation not found');
    }

    const targetDepartmentId =
      dto?.departmentId !== undefined
        ? typeof dto.departmentId === 'string'
          ? dto.departmentId.trim()
          : ''
        : existing.departmentId;

    if (!targetDepartmentId) {
      throw new BadRequestException('departmentId cannot be empty');
    }

    if (targetDepartmentId !== existing.departmentId) {
      const dept = await this.prisma.department.findUnique({
        where: { id: targetDepartmentId },
      });
      if (!dept) {
        throw new NotFoundException('Department not found');
      }
    }

    const targetName =
      dto?.name !== undefined
        ? typeof dto.name === 'string'
          ? dto.name.trim()
          : ''
        : existing.name;

    if (!targetName) {
      throw new BadRequestException('Designation name cannot be empty');
    }

    const duplicate = await this.prisma.designation.findFirst({
      where: {
        id: { not: id },
        departmentId: targetDepartmentId,
        name: { equals: targetName, mode: 'insensitive' },
      },
    });
    if (duplicate) {
      throw new ConflictException(
        'Designation with this name already exists in the department',
      );
    }

    const data: {
      departmentId?: string;
      name?: string;
      description?: string | null;
    } = {};

    if (dto?.departmentId !== undefined) {
      data.departmentId = targetDepartmentId;
    }
    if (dto?.name !== undefined) {
      data.name = targetName;
    }
    if (dto?.description !== undefined) {
      data.description =
        typeof dto.description === 'string'
          ? dto.description.trim() || null
          : null;
    }

    return this.prisma.designation.update({
      where: { id },
      data,
    });
  }

  async remove(id: string) {
    const designation = await this.prisma.designation.findUnique({
      where: { id },
      include: {
        _count: {
          select: { employees: true },
        },
      },
    });

    if (!designation) {
      throw new NotFoundException('Designation not found');
    }

    if (designation._count.employees > 0) {
      throw new ConflictException(
        'Cannot delete designation that is assigned to employees',
      );
    }

    return this.prisma.designation.delete({
      where: { id },
    });
  }
}
