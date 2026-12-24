import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  IssuePriority,
  IssueStatus,
  MachineStatus,
  ProductionTaskStatus,
  UserCategory,
} from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface CreateWorkCentreDto {
  code: string;
  name: string;
  departmentId: string;
  supervisorId?: string | null;
}

export interface CreateMachineDto {
  code: string;
  name: string;
  category: string;
  location?: string | null;
  workCentreId: string;
  status?: MachineStatus;
}

export interface UpdateMachineStatusDto {
  status: MachineStatus;
}

export interface CreateProductionTaskDto {
  taskCode: string;
  title: string;
  workCentreId: string;
  machineId?: string | null;
  assignedEmployeeId?: string | null;
  plannedQty: number;
}

export interface UpdateProductionTaskDto {
  completedQty?: number;
  status?: ProductionTaskStatus;
  machineId?: string | null;
  assignedEmployeeId?: string | null;
}

export interface CreateOperationalIssueDto {
  title: string;
  description?: string | null;
  workCentreId: string;
  machineId?: string | null;
  assignedToId?: string | null;
  priority?: IssuePriority;
}

export interface UpdateOperationalIssueDto {
  status?: IssueStatus;
  assignedToId?: string | null;
  resolutionNotes?: string | null;
}

@Injectable()
export class ProductionService {
  constructor(private readonly prisma: PrismaService) {}

  private getSupervisorDepartmentFilter(actor?: AuthenticatedUser) {
    if (actor?.category !== UserCategory.SUPERVISOR) {
      return undefined;
    }
    const scopeIds = actor.departmentScopeIds ?? [];
    if (scopeIds.length === 0) {
      throw new ForbiddenException('No department scope assigned');
    }
    return { in: scopeIds };
  }

  private assertDepartmentAccess(
    departmentId: string,
    actor?: AuthenticatedUser,
  ) {
    if (actor?.category !== UserCategory.SUPERVISOR) return;
    const scopeIds = actor.departmentScopeIds ?? [];
    if (!scopeIds.includes(departmentId)) {
      throw new ForbiddenException(
        'Access denied outside assigned department scope',
      );
    }
  }

  async listWorkCentres(actor?: AuthenticatedUser) {
    const deptFilter = this.getSupervisorDepartmentFilter(actor);
    return this.prisma.workCentre.findMany({
      where: deptFilter ? { departmentId: deptFilter } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { machines: true, tasks: true, issues: true } },
      },
    });
  }

  async createWorkCentre(dto: CreateWorkCentreDto, actor?: AuthenticatedUser) {
    const code = dto?.code?.trim().toUpperCase();
    const name = dto?.name?.trim();
    const departmentId = dto?.departmentId?.trim();
    if (!code || !name || !departmentId) {
      throw new BadRequestException(
        'Work centre code, name, and departmentId are required',
      );
    }
    this.assertDepartmentAccess(departmentId, actor);

    const dept = await this.prisma.department.findUnique({
      where: { id: departmentId },
      select: { id: true },
    });
    if (!dept) throw new NotFoundException('Department not found');

    const dup = await this.prisma.workCentre.findUnique({ where: { code } });
    if (dup) throw new ConflictException('Work centre code already exists');

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.workCentre.create({
        data: {
          code,
          name,
          departmentId,
          supervisorId: dto.supervisorId?.trim() || null,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'WORK_CENTRE_CREATE',
          resource: 'work_centre',
          targetId: created.id,
          metadata: { code, departmentId },
        },
      });
      return created;
    });
  }

  async listMachines(actor?: AuthenticatedUser) {
    const deptFilter = this.getSupervisorDepartmentFilter(actor);
    return this.prisma.machine.findMany({
      where: deptFilter ? { workCentre: { departmentId: deptFilter } } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        workCentre: { select: { id: true, code: true, name: true, departmentId: true } },
      },
    });
  }

  async createMachine(dto: CreateMachineDto, actor?: AuthenticatedUser) {
    const code = dto?.code?.trim().toUpperCase();
    const name = dto?.name?.trim();
    const category = dto?.category?.trim();
    const workCentreId = dto?.workCentreId?.trim();
    if (!code || !name || !category || !workCentreId) {
      throw new BadRequestException(
        'Machine code, name, category, and workCentreId are required',
      );
    }

    const wc = await this.prisma.workCentre.findUnique({
      where: { id: workCentreId },
      select: { id: true, departmentId: true },
    });
    if (!wc) throw new NotFoundException('Work centre not found');
    this.assertDepartmentAccess(wc.departmentId, actor);

    const dup = await this.prisma.machine.findUnique({ where: { code } });
    if (dup) throw new ConflictException('Machine code already exists');

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.machine.create({
        data: {
          code,
          name,
          category,
          location: dto.location?.trim() || null,
          workCentreId,
          status: dto.status ?? MachineStatus.IDLE,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'MACHINE_CREATE',
          resource: 'machine',
          targetId: created.id,
          metadata: { code, workCentreId },
        },
      });
      return created;
    });
  }

  async updateMachineStatus(
    id: string,
    dto: UpdateMachineStatusDto,
    actor?: AuthenticatedUser,
  ) {
    if (!Object.values(MachineStatus).includes(dto?.status)) {
      throw new BadRequestException('Invalid machine status');
    }
    const existing = await this.prisma.machine.findUnique({
      where: { id },
      include: { workCentre: { select: { departmentId: true } } },
    });
    if (!existing) throw new NotFoundException('Machine not found');
    this.assertDepartmentAccess(existing.workCentre.departmentId, actor);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.machine.update({
        where: { id },
        data: { status: dto.status },
      });
      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'MACHINE_STATUS_UPDATE',
          resource: 'machine',
          targetId: id,
          metadata: { previousStatus: existing.status, newStatus: dto.status },
        },
      });
      return updated;
    });
  }

  async listTasks(actor?: AuthenticatedUser) {
    const deptFilter = this.getSupervisorDepartmentFilter(actor);
    return this.prisma.productionTask.findMany({
      where: deptFilter ? { workCentre: { departmentId: deptFilter } } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        workCentre: { select: { id: true, code: true, name: true } },
        machine: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async createTask(dto: CreateProductionTaskDto, actor?: AuthenticatedUser) {
    const taskCode = dto?.taskCode?.trim().toUpperCase();
    const title = dto?.title?.trim();
    const workCentreId = dto?.workCentreId?.trim();
    const plannedQty = Number(dto?.plannedQty);

    if (!taskCode || !title || !workCentreId || !Number.isInteger(plannedQty) || plannedQty <= 0) {
      throw new BadRequestException(
        'taskCode, title, workCentreId, and positive integer plannedQty are required',
      );
    }

    const wc = await this.prisma.workCentre.findUnique({
      where: { id: workCentreId },
      select: { id: true, departmentId: true },
    });
    if (!wc) throw new NotFoundException('Work centre not found');
    this.assertDepartmentAccess(wc.departmentId, actor);

    const dup = await this.prisma.productionTask.findUnique({
      where: { taskCode },
    });
    if (dup) throw new ConflictException('Task code already exists');

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.productionTask.create({
        data: {
          taskCode,
          title,
          workCentreId,
          machineId: dto.machineId?.trim() || null,
          assignedEmployeeId: dto.assignedEmployeeId?.trim() || null,
          plannedQty,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'PRODUCTION_TASK_CREATE',
          resource: 'production_task',
          targetId: created.id,
          metadata: { taskCode, workCentreId, plannedQty },
        },
      });
      return created;
    });
  }

  async updateTask(
    id: string,
    dto: UpdateProductionTaskDto,
    actor?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.productionTask.findUnique({
      where: { id },
      include: { workCentre: { select: { departmentId: true } } },
    });
    if (!existing) throw new NotFoundException('Production task not found');
    this.assertDepartmentAccess(existing.workCentre.departmentId, actor);

    const updateData: {
      completedQty?: number;
      status?: ProductionTaskStatus;
      machineId?: string | null;
      assignedEmployeeId?: string | null;
    } = {};

    if (dto.completedQty !== undefined) {
      const qty = Number(dto.completedQty);
      if (!Number.isInteger(qty) || qty < 0) {
        throw new BadRequestException('completedQty must be a non-negative integer');
      }
      updateData.completedQty = qty;
    }
    if (dto.status !== undefined) {
      if (!Object.values(ProductionTaskStatus).includes(dto.status)) {
        throw new BadRequestException('Invalid production task status');
      }
      updateData.status = dto.status;
    }
    if (dto.machineId !== undefined) {
      updateData.machineId = dto.machineId?.trim() || null;
    }
    if (dto.assignedEmployeeId !== undefined) {
      updateData.assignedEmployeeId = dto.assignedEmployeeId?.trim() || null;
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.productionTask.update({
        where: { id },
        data: updateData,
      });
      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'PRODUCTION_TASK_UPDATE',
          resource: 'production_task',
          targetId: id,
          metadata: { status: updated.status, completedQty: updated.completedQty },
        },
      });
      return updated;
    });
  }

  async listIssues(actor?: AuthenticatedUser) {
    const deptFilter = this.getSupervisorDepartmentFilter(actor);
    return this.prisma.operationalIssue.findMany({
      where: deptFilter ? { workCentre: { departmentId: deptFilter } } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        workCentre: { select: { id: true, code: true, name: true } },
        machine: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async createIssue(
    dto: CreateOperationalIssueDto,
    actor?: AuthenticatedUser,
  ) {
    const title = dto?.title?.trim();
    const workCentreId = dto?.workCentreId?.trim();
    if (!title || !workCentreId) {
      throw new BadRequestException('Issue title and workCentreId are required');
    }

    const wc = await this.prisma.workCentre.findUnique({
      where: { id: workCentreId },
      select: { id: true, departmentId: true },
    });
    if (!wc) throw new NotFoundException('Work centre not found');
    this.assertDepartmentAccess(wc.departmentId, actor);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.operationalIssue.create({
        data: {
          title,
          description: dto.description?.trim() || null,
          workCentreId,
          machineId: dto.machineId?.trim() || null,
          reportedById: actor?.id ?? null,
          assignedToId: dto.assignedToId?.trim() || null,
          priority: dto.priority ?? IssuePriority.MEDIUM,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'OPERATIONAL_ISSUE_CREATE',
          resource: 'operational_issue',
          targetId: created.id,
          metadata: { workCentreId, priority: created.priority },
        },
      });
      return created;
    });
  }

  async updateIssue(
    id: string,
    dto: UpdateOperationalIssueDto,
    actor?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.operationalIssue.findUnique({
      where: { id },
      include: { workCentre: { select: { departmentId: true } } },
    });
    if (!existing) throw new NotFoundException('Operational issue not found');
    this.assertDepartmentAccess(existing.workCentre.departmentId, actor);

    const updateData: {
      status?: IssueStatus;
      assignedToId?: string | null;
      resolutionNotes?: string | null;
      resolvedAt?: Date | null;
    } = {};

    if (dto.status !== undefined) {
      if (!Object.values(IssueStatus).includes(dto.status)) {
        throw new BadRequestException('Invalid issue status');
      }
      updateData.status = dto.status;
      if (dto.status === IssueStatus.RESOLVED || dto.status === IssueStatus.CLOSED) {
        updateData.resolvedAt = new Date();
      }
    }
    if (dto.assignedToId !== undefined) {
      updateData.assignedToId = dto.assignedToId?.trim() || null;
    }
    if (dto.resolutionNotes !== undefined) {
      updateData.resolutionNotes = dto.resolutionNotes?.trim() || null;
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.operationalIssue.update({
        where: { id },
        data: updateData,
      });
      await tx.auditLog.create({
        data: {
          userId: actor?.id ?? null,
          action: 'OPERATIONAL_ISSUE_UPDATE',
          resource: 'operational_issue',
          targetId: id,
          metadata: { previousStatus: existing.status, newStatus: updated.status },
        },
      });
      return updated;
    });
  }
}
