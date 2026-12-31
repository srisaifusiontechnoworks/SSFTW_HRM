import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LeaveSupervisorService } from './leave-supervisor.service.js';

describe('LeaveSupervisorService (M6.2.3 Organizational Foundation)', () => {
  let service: LeaveSupervisorService;
  let prisma: {
    employee: { findUnique: ReturnType<typeof vi.fn> };
    user: { findUnique: ReturnType<typeof vi.fn> };
    department: { findUnique: ReturnType<typeof vi.fn> };
    employeeSupervisorAssignment: {
      findFirst: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
    departmentApprovalAuthority: {
      updateMany: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prisma = {
      employee: { findUnique: vi.fn() },
      user: { findUnique: vi.fn() },
      department: { findUnique: vi.fn() },
      employeeSupervisorAssignment: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn(),
      },
      departmentApprovalAuthority: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn(),
      },
      $transaction: vi.fn(async (cb: (tx: typeof prisma) => Promise<unknown>) =>
        cb(prisma),
      ),
    };
    service = new LeaveSupervisorService(prisma as never);
  });

  describe('assignSupervisor', () => {
    it('assigns a valid direct supervisor and preserves history via transaction', async () => {
      prisma.employee.findUnique
        .mockResolvedValueOnce({ id: 'emp-1', userId: 'u-emp-1' })
        .mockResolvedValueOnce({ id: 'emp-sup-1' });
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'u-sup-1',
        status: 'ACTIVE',
      });
      prisma.employeeSupervisorAssignment.findFirst.mockResolvedValueOnce(null);
      prisma.employeeSupervisorAssignment.create.mockResolvedValueOnce({
        id: 'assign-1',
        employeeId: 'emp-1',
        supervisorUserId: 'u-sup-1',
        isActive: true,
      });

      const res = await service.assignSupervisor(
        { employeeId: 'emp-1', supervisorUserId: 'u-sup-1', reason: 'Initial' },
        'u-hr',
      );

      expect(res.isActive).toBe(true);
      expect(prisma.employeeSupervisorAssignment.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { employeeId: 'emp-1', isActive: true },
          data: expect.objectContaining({ isActive: false }),
        }),
      );
      expect(prisma.employeeSupervisorAssignment.create).toHaveBeenCalledTimes(1);
    });

    it('rejects self-reporting', async () => {
      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-1',
        userId: 'u-1',
      });

      await expect(
        service.assignSupervisor(
          { employeeId: 'emp-1', supervisorUserId: 'u-1' },
          'u-hr',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects direct circular reporting (A -> B when B -> A)', async () => {
      prisma.employee.findUnique
        .mockResolvedValueOnce({ id: 'emp-a', userId: 'u-a' })
        .mockResolvedValueOnce({ id: 'emp-b' });
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'u-b',
        status: 'ACTIVE',
      });
      prisma.employeeSupervisorAssignment.findFirst.mockResolvedValueOnce({
        supervisorUserId: 'u-a',
      });

      await expect(
        service.assignSupervisor(
          { employeeId: 'emp-a', supervisorUserId: 'u-b' },
          'u-hr',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects indirect multi-level circular reporting (A -> C -> B -> A)', async () => {
      prisma.employee.findUnique
        .mockResolvedValueOnce({ id: 'emp-a', userId: 'u-a' })
        .mockResolvedValueOnce({ id: 'emp-c' })
        .mockResolvedValueOnce({ id: 'emp-b' });
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'u-c',
        status: 'ACTIVE',
      });
      prisma.employeeSupervisorAssignment.findFirst
        .mockResolvedValueOnce({ supervisorUserId: 'u-b' })
        .mockResolvedValueOnce({ supervisorUserId: 'u-a' });

      await expect(
        service.assignSupervisor(
          { employeeId: 'emp-a', supervisorUserId: 'u-c' },
          'u-hr',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('supports multiple supervisors reporting to the same PPC and multiple PPCs to Production Manager', async () => {
      prisma.employee.findUnique
        .mockResolvedValueOnce({ id: 'sup-1', userId: 'u-sup-1' })
        .mockResolvedValueOnce({ id: 'ppc-1', userId: 'u-ppc-1' })
        .mockResolvedValueOnce({ id: 'pm-1' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-ppc-1',
        status: 'ACTIVE',
      });
      prisma.employeeSupervisorAssignment.findFirst
        .mockResolvedValueOnce({ supervisorUserId: 'u-pm' })
        .mockResolvedValueOnce(null);
      prisma.employeeSupervisorAssignment.create.mockResolvedValueOnce({
        id: 'assign-sup-1',
        employeeId: 'sup-1',
        supervisorUserId: 'u-ppc-1',
        isActive: true,
      });

      const res = await service.assignSupervisor(
        { employeeId: 'sup-1', supervisorUserId: 'u-ppc-1' },
        'u-hr',
      );
      expect(res.supervisorUserId).toBe('u-ppc-1');
    });

    it('propagates transaction failure on create without committing', async () => {
      prisma.employee.findUnique
        .mockResolvedValueOnce({ id: 'emp-1', userId: 'u-emp-1' })
        .mockResolvedValueOnce({ id: 'emp-sup-1' });
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'u-sup-1',
        status: 'ACTIVE',
      });
      prisma.employeeSupervisorAssignment.findFirst.mockResolvedValueOnce(null);
      prisma.employeeSupervisorAssignment.create.mockRejectedValueOnce(
        new Error('Unique constraint violation'),
      );

      await expect(
        service.assignSupervisor(
          { employeeId: 'emp-1', supervisorUserId: 'u-sup-1' },
          'u-hr',
        ),
      ).rejects.toThrow('Unique constraint violation');
    });
  });

  describe('assignDepartmentManager', () => {
    it('assigns an active same-department manager and closes prior active authority', async () => {
      prisma.department.findUnique.mockResolvedValueOnce({ id: 'dept-1' });
      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-mgr',
        userId: 'u-mgr',
        departmentId: 'dept-1',
        user: { status: 'ACTIVE' },
      });
      prisma.departmentApprovalAuthority.create.mockResolvedValueOnce({
        id: 'auth-1',
        departmentId: 'dept-1',
        userId: 'u-mgr',
        isActive: true,
      });

      const res = await service.assignDepartmentManager(
        'dept-1',
        'u-mgr',
        'u-ceo',
        'Appointed manager',
      );

      expect(res.isActive).toBe(true);
      expect(prisma.departmentApprovalAuthority.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { departmentId: 'dept-1', isActive: true },
          data: expect.objectContaining({ isActive: false }),
        }),
      );
    });

    it('rejects a nonexistent department', async () => {
      prisma.department.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.assignDepartmentManager('missing-dept', 'u-mgr', 'u-ceo'),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects an inactive user or user without an Employee record', async () => {
      prisma.department.findUnique.mockResolvedValueOnce({ id: 'dept-1' });
      prisma.employee.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.assignDepartmentManager('dept-1', 'u-no-emp', 'u-ceo'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects an employee belonging to another department', async () => {
      prisma.department.findUnique.mockResolvedValueOnce({ id: 'dept-1' });
      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-other',
        userId: 'u-other',
        departmentId: 'dept-2',
        user: { status: 'ACTIVE' },
      });

      await expect(
        service.assignDepartmentManager('dept-1', 'u-other', 'u-ceo'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rolls back when replacement creation fails', async () => {
      prisma.department.findUnique.mockResolvedValueOnce({ id: 'dept-1' });
      prisma.employee.findUnique.mockResolvedValueOnce({
        id: 'emp-mgr',
        userId: 'u-mgr',
        departmentId: 'dept-1',
        user: { status: 'ACTIVE' },
      });
      prisma.departmentApprovalAuthority.create.mockRejectedValueOnce(
        new Error('Unique constraint violation'),
      );

      await expect(
        service.assignDepartmentManager('dept-1', 'u-mgr', 'u-ceo'),
      ).rejects.toThrow('Unique constraint violation');
    });
  });
});
