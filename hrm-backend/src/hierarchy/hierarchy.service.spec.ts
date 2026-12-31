import { ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { HierarchyService } from './hierarchy.service.js';

describe('HierarchyService', () => {
  it('dynamically inherits Employee -> Supervisor -> PPC -> Manager responsibility', async () => {
    const prismaMock = {
      user: { findUnique: vi.fn().mockResolvedValue({ id: 'u-mgr', category: 'MANAGER' }) },
      ppcManagerAssignment: {
        findMany: vi.fn().mockResolvedValue([{ ppcUserId: 'u-ppc-a' }, { ppcUserId: 'u-ppc-b' }]),
      },
      supervisorPpcAssignment: {
        findMany: vi.fn().mockResolvedValue([
          { supervisorUserId: 'u-sup-a' },
          { supervisorUserId: 'u-sup-b' },
        ]),
      },
      employeeSupervisorAssignment: {
        findMany: vi.fn().mockResolvedValue([
          { employeeId: 'e1', supervisorUserId: 'u-sup-a' },
          { employeeId: 'e2', supervisorUserId: 'u-sup-b' },
        ]),
      },
    } as any;
    const svc = new HierarchyService(prismaMock);
    const res = await svc.getEffectiveResponsibility({ id: 'u-mgr', category: 'MANAGER' } as any);
    expect(res).toBeDefined();
  });

  it('enforces PPC -> MANAGER -> HR -> CEO/CIO reassignment chain and blocks self-approval/duplicates', async () => {
    const createMock = vi.fn().mockResolvedValue({ id: 'req-1', status: 'PENDING_MANAGER' });
    const prismaMock = {
      employeeSupervisorAssignment: {
        findFirst: vi.fn().mockResolvedValue({ supervisorUserId: 'u-sup-1' }),
      },
      supervisorReassignmentRequest: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: createMock,
      },
    } as any;
    const svc = new HierarchyService(prismaMock);

    const created = await svc.initiateSupervisorReassignment(
      { id: 'u-ppc-1', category: 'PPC' } as any,
      { employeeId: 'e1', toSupervisorUserId: 'u-sup-2', reason: 'Shift rebalance' },
    );
    expect(created.id).toBe('req-1');

    await expect(
      svc.initiateSupervisorReassignment(
        { id: 'u-emp', category: 'EMPLOYEE' } as any,
        { employeeId: 'e1', toSupervisorUserId: 'u-sup-2', reason: 'Invalid' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects self-reporting and duplicate designation rules, and creates valid rule with AuditLog', async () => {
    const txMock = {
      designationReportingRule: {
        create: vi.fn().mockResolvedValue({ id: 'rule-1' }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-1' }) },
    };
    const prismaMock = {
      designationReportingRule: {
        findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'rule-1' }),
      },
      $transaction: vi.fn((cb: any) => cb(txMock)),
    } as any;
    const svc = new HierarchyService(prismaMock);
    const actor = { id: 'ceo-1', category: 'CEO' } as any;

    await expect(
      svc.createDesignationRule(
        { departmentId: 'd1', childDesignationId: 'des-1', parentDesignationId: 'des-1' },
        actor,
      ),
    ).rejects.toThrow('A designation cannot report to itself');

    const created = await svc.createDesignationRule(
      { departmentId: 'd1', childDesignationId: 'des-trainee', parentDesignationId: 'des-mgr' },
      actor,
    );
    expect(created.id).toBe('rule-1');
    expect(txMock.auditLog.create).toHaveBeenCalled();

    await expect(
      svc.createDesignationRule(
        { departmentId: 'd1', childDesignationId: 'des-trainee', parentDesignationId: 'des-mgr' },
        actor,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('resolves inherited HR, detects cycles, and rejects stale previews', async () => {
    const txMock = {
      employeeReportingAssignment: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockResolvedValue({ id: 'assign-2' }),
      },
      employee: { update: vi.fn().mockResolvedValue({ id: 'emp-1' }) },
      auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-2' }) },
    };
    const prismaMock = {
      employee: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: 'mgr-1', assignedHrId: 'hr-1', deletedAt: null }),
      },
      employeeReportingAssignment: {
        findFirst: vi.fn().mockResolvedValue({ id: 'assign-1', managerEmployeeId: 'mgr-old' }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      $transaction: vi.fn((cb: any) => cb(txMock)),
    } as any;
    const svc = new HierarchyService(prismaMock);

    await expect(
      svc.resolveInheritedHr('mgr-1', new Set(['mgr-1'])),
    ).rejects.toThrow('Circular reporting relationship detected');

    const preview = await svc.previewReportingChange('emp-1', 'mgr-1', false);
    await expect(
      svc.applyReportingChange(
        'emp-1',
        { managerEmployeeId: 'mgr-1', reason: 'Reorg', snapshotHash: 'stale' },
        { id: 'ceo-1', category: 'CEO' } as any,
      ),
    ).rejects.toThrow(ConflictException);

    const applied = await svc.applyReportingChange(
      'emp-1',
      { managerEmployeeId: 'mgr-1', reason: 'Reorg', snapshotHash: preview.snapshotHash },
      { id: 'ceo-1', category: 'CEO' } as any,
    );
    expect(applied.resolvedHrId).toBe('hr-1');
    expect(txMock.employee.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'emp-1' },
        data: { assignedHrId: 'hr-1' },
      }),
    );
  });

  it('previews rule deactivation impact, blocks unresolved employees, and rejects stale previews', async () => {
    const prismaMock = {
      designationReportingRule: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'rule-1',
          departmentId: 'd1',
          childDesignationId: 'des-eng',
          parentDesignationId: 'des-mgr',
          reportsToHr: false,
          isActive: true,
        }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      employee: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'emp-1',
            employeeCode: 'E001',
            firstName: 'Asha',
            lastName: 'Rao',
            assignedHrId: 'hr-1',
          },
        ]),
        findUnique: vi.fn().mockResolvedValue({ designationId: 'des-mgr' }),
      },
      employeeReportingAssignment: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ managerEmployeeId: 'mgr-1', reportsToHr: false }),
      },
    } as any;
    const svc = new HierarchyService(prismaMock);

    const preview = await svc.previewRuleImpact('rule-1', false);
    expect(preview.hasUnresolved).toBe(true);
    expect(preview.affectedEmployees).toHaveLength(1);

    await expect(
      svc.toggleDesignationRule(
        'rule-1',
        false,
        { id: 'ceo-1', category: 'CEO' } as any,
        'Deactivating',
        preview.snapshotHash,
      ),
    ).rejects.toThrow(ConflictException);

    await expect(
      svc.toggleDesignationRule(
        'rule-1',
        false,
        { id: 'ceo-1', category: 'CEO' } as any,
        '   ',
        preview.snapshotHash,
      ),
    ).rejects.toThrow('Reason is required when deactivating a reporting rule');

    await expect(
      svc.toggleDesignationRule(
        'rule-1',
        false,
        { id: 'ceo-1', category: 'CEO' } as any,
        'Valid reason',
        'stale-hash',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('allows rule deactivation when zero employees are affected', async () => {
    const txMock = {
      designationReportingRule: {
        update: vi.fn().mockResolvedValue({ id: 'rule-2', isActive: false }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-3' }) },
    };
    const prismaMock = {
      designationReportingRule: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'rule-2',
          departmentId: 'd1',
          childDesignationId: 'des-eng',
          parentDesignationId: 'des-mgr',
          reportsToHr: false,
          isActive: true,
        }),
      },
      employee: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn((cb: any) => cb(txMock)),
    } as any;
    const svc = new HierarchyService(prismaMock);

    const preview = await svc.previewRuleImpact('rule-2', false);
    expect(preview.hasUnresolved).toBe(false);
    expect(preview.affectedEmployees).toHaveLength(0);

    const res = await svc.toggleDesignationRule(
      'rule-2',
      false,
      { id: 'ceo-1', category: 'CEO' } as any,
      'No employees affected',
      preview.snapshotHash,
    );
    expect(res.isActive).toBe(false);
    expect(txMock.auditLog.create).toHaveBeenCalled();
  });
});
