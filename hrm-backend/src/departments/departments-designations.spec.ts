import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DepartmentsService } from './departments.service.js';
import { DesignationsService } from '../designations/designations.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

interface DeptRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

interface DesigRecord {
  id: string;
  departmentId: string;
  name: string;
  description: string | null;
}

describe('DepartmentsService & DesignationsService', () => {
  let departments: Map<string, DeptRecord>;
  let designations: Map<string, DesigRecord>;
  let departmentsService: DepartmentsService;
  let designationsService: DesignationsService;

  beforeEach(() => {
    departments = new Map([
      [
        'dept-prod',
        { id: 'dept-prod', code: 'PRODUCTION', name: 'Production', description: null },
      ],
      [
        'dept-qual',
        { id: 'dept-qual', code: 'QUALITY', name: 'Quality', description: null },
      ],
    ]);
    designations = new Map();

    const prismaMock = {
      department: {
        findFirst: vi.fn(({ where }: { where: Record<string, unknown> }) => {
          const orList = (where.OR as Array<Record<string, { equals: string }>>) ?? [];
          for (const dept of departments.values()) {
            if (where.id && (where.id as { not?: string }).not === dept.id) continue;
            for (const cond of orList) {
              if (cond.name && dept.name.toLowerCase() === cond.name.equals.toLowerCase()) {
                return Promise.resolve(dept);
              }
              if (cond.code && dept.code.toLowerCase() === cond.code.equals.toLowerCase()) {
                return Promise.resolve(dept);
              }
            }
          }
          return Promise.resolve(null);
        }),
        findUnique: vi.fn(({ where, include }: { where: { id: string }; include?: unknown }) => {
          const dept = departments.get(where.id) ?? null;
          if (!dept) return Promise.resolve(null);
          if (include) {
            const desigCount = Array.from(designations.values()).filter(
              (d) => d.departmentId === dept.id,
            ).length;
            return Promise.resolve({
              ...dept,
              _count: { designations: desigCount, employees: 0 },
            });
          }
          return Promise.resolve(dept);
        }),
        create: vi.fn(({ data }: { data: Omit<DeptRecord, 'id'> }) => {
          const rec = { id: `dept-${departments.size + 1}`, ...data };
          departments.set(rec.id, rec);
          return Promise.resolve(rec);
        }),
        delete: vi.fn(({ where }: { where: { id: string } }) => {
          const rec = departments.get(where.id);
          departments.delete(where.id);
          return Promise.resolve(rec);
        }),
      },
      designation: {
        findFirst: vi.fn(
          ({
            where,
          }: {
            where: {
              id?: { not?: string };
              departmentId: string;
              name: { equals: string };
            };
          }) => {
            for (const desig of designations.values()) {
              if (where.id?.not && desig.id === where.id.not) continue;
              if (
                desig.departmentId === where.departmentId &&
                desig.name.toLowerCase() === where.name.equals.toLowerCase()
              ) {
                return Promise.resolve(desig);
              }
            }
            return Promise.resolve(null);
          },
        ),
        findUnique: vi.fn(({ where, include }: { where: { id: string }; include?: unknown }) => {
          const desig = designations.get(where.id) ?? null;
          if (!desig) return Promise.resolve(null);
          if (include) {
            return Promise.resolve({ ...desig, _count: { employees: 1 } });
          }
          return Promise.resolve(desig);
        }),
        create: vi.fn(({ data }: { data: Omit<DesigRecord, 'id'> }) => {
          const rec = { id: `desig-${designations.size + 1}`, ...data };
          designations.set(rec.id, rec);
          return Promise.resolve(rec);
        }),
      },
    } as unknown as PrismaService;

    departmentsService = new DepartmentsService(prismaMock);
    designationsService = new DesignationsService(prismaMock);
  });

  it('trims whitespace and rejects case-insensitive duplicate departments with 409', async () => {
    const created = await departmentsService.create({ name: '  Logistics  ' });
    expect(created.name).toBe('Logistics');

    await expect(
      departmentsService.create({ name: 'logistics' }),
    ).rejects.toThrow(ConflictException);
  });

  it('allows the same designation name in different departments but rejects duplicates in the same department', async () => {
    const prodMgr = await designationsService.create({
      departmentId: 'dept-prod',
      name: '  Manager ',
    });
    const qualMgr = await designationsService.create({
      departmentId: 'dept-qual',
      name: 'Manager',
    });

    expect(prodMgr.name).toBe('Manager');
    expect(qualMgr.name).toBe('Manager');

    await expect(
      designationsService.create({
        departmentId: 'dept-prod',
        name: 'manager',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects designation creation for non-existent department with 404', async () => {
    await expect(
      designationsService.create({
        departmentId: 'dept-missing',
        name: 'Engineer',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('blocks deleting a department that has designations and a designation assigned to employees', async () => {
    const desig = await designationsService.create({
      departmentId: 'dept-prod',
      name: 'Supervisor',
    });

    await expect(departmentsService.remove('dept-prod')).rejects.toThrow(
      ConflictException,
    );
    await expect(designationsService.remove(desig.id)).rejects.toThrow(
      ConflictException,
    );
  });
});
