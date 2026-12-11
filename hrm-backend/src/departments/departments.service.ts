import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export interface CreateDepartmentDto {
  name: string;
  code?: string;
  description?: string;
}

export interface UpdateDepartmentDto {
  name?: string;
  code?: string;
  description?: string | null;
}

@Injectable()
export class DepartmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateDepartmentDto) {
    const name = typeof dto?.name === 'string' ? dto.name.trim() : '';
    if (!name) {
      throw new BadRequestException('Department name is required');
    }

    const code =
      typeof dto?.code === 'string' && dto.code.trim()
        ? dto.code.trim().toUpperCase()
        : name.toUpperCase().replace(/\s+/g, '_');

    const description =
      typeof dto?.description === 'string'
        ? dto.description.trim() || null
        : null;

    const existing = await this.prisma.department.findFirst({
      where: {
        OR: [
          { name: { equals: name, mode: 'insensitive' } },
          { code: { equals: code, mode: 'insensitive' } },
        ],
      },
    });

    if (existing) {
      throw new ConflictException(
        'Department with this name or code already exists',
      );
    }

    return this.prisma.department.create({
      data: { name, code, description },
    });
  }

  findAll() {
    return this.prisma.department.findMany({
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string) {
    const department = await this.prisma.department.findUnique({
      where: { id },
    });
    if (!department) {
      throw new NotFoundException('Department not found');
    }
    return department;
  }

  async update(id: string, dto: UpdateDepartmentDto) {
    const existing = await this.prisma.department.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Department not found');
    }

    const data: { name?: string; code?: string; description?: string | null } =
      {};

    if (dto?.name !== undefined) {
      const name = typeof dto.name === 'string' ? dto.name.trim() : '';
      if (!name) {
        throw new BadRequestException('Department name cannot be empty');
      }
      data.name = name;
    }

    if (dto?.code !== undefined) {
      const code =
        typeof dto.code === 'string' ? dto.code.trim().toUpperCase() : '';
      if (!code) {
        throw new BadRequestException('Department code cannot be empty');
      }
      data.code = code;
    }

    if (dto?.description !== undefined) {
      data.description =
        typeof dto.description === 'string'
          ? dto.description.trim() || null
          : null;
    }

    if (data.name || data.code) {
      const duplicate = await this.prisma.department.findFirst({
        where: {
          id: { not: id },
          OR: [
            ...(data.name
              ? [{ name: { equals: data.name, mode: 'insensitive' as const } }]
              : []),
            ...(data.code
              ? [{ code: { equals: data.code, mode: 'insensitive' as const } }]
              : []),
          ],
        },
      });
      if (duplicate) {
        throw new ConflictException(
          'Department with this name or code already exists',
        );
      }
    }

    return this.prisma.department.update({
      where: { id },
      data,
    });
  }

  async remove(id: string) {
    const department = await this.prisma.department.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            designations: true,
            employees: true,
          },
        },
      },
    });

    if (!department) {
      throw new NotFoundException('Department not found');
    }

    if (department._count.designations > 0 || department._count.employees > 0) {
      throw new ConflictException(
        'Cannot delete department that still has designations or employees',
      );
    }

    return this.prisma.department.delete({
      where: { id },
    });
  }
}
