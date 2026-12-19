import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MachineStatus, UserCategory, UserStatus } from '../generated/prisma/client.js';
import { ProductionService } from './production.service.js';

describe('ProductionService (Module 4)', () => {
  let service: ProductionService;
  let prismaMock: {
    department: { findUnique: ReturnType<typeof vi.fn> };
    workCentre: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
    machine: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    productionTask: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    operationalIssue: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    auditLog: { create: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };

  const supervisor = {
    id: 'sup-1',
    username: 'sup_test',
    email: null,
    category: UserCategory.SUPERVISOR,
    status: UserStatus.ACTIVE,
    mustChangePassword: false,
    roles: ['SUPERVISOR'],
    departmentScopeIds: ['dept-quality'],
  };

  beforeEach(() => {
    prismaMock = {
      department: { findUnique: vi.fn().mockResolvedValue({ id: 'dept-quality' }) },
      workCentre: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      },
      machine: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        update: vi.fn(),
      },
      productionTask: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        update: vi.fn(),
      },
      operationalIssue: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        update: vi.fn(),
      },
      auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-1' }) },
      $transaction: vi.fn(async (arg: (tx: unknown) => Promise<unknown>) =>
        arg({
          workCentre: prismaMock.workCentre,
          machine: prismaMock.machine,
          productionTask: prismaMock.productionTask,
          operationalIssue: prismaMock.operationalIssue,
          auditLog: prismaMock.auditLog,
        }),
      ),
    };
    service = new ProductionService(prismaMock as never);
  });

  it('creates work centre in assigned department and blocks out-of-scope department', async () => {
    prismaMock.workCentre.create.mockResolvedValueOnce({
      id: 'wc-1',
      code: 'WC-01',
      name: 'Assembly Line 1',
      departmentId: 'dept-quality',
    });
    const wc = await service.createWorkCentre(
      { code: 'wc-01', name: 'Assembly Line 1', departmentId: 'dept-quality' },
      supervisor,
    );
    expect(wc.code).toBe('WC-01');

    await expect(
      service.createWorkCentre(
        { code: 'wc-02', name: 'Other', departmentId: 'dept-other' },
        supervisor,
      ),
    ).rejects.toThrow('Access denied outside assigned department scope');
  });

  it('registers machine, updates status, creates task, and resolves issue', async () => {
    prismaMock.workCentre.findUnique.mockResolvedValue({
      id: 'wc-1',
      departmentId: 'dept-quality',
    });
    prismaMock.machine.create.mockResolvedValueOnce({
      id: 'm-1',
      code: 'MCH-01',
      name: 'CNC Lathe',
      status: MachineStatus.IDLE,
    });
    const m = await service.createMachine(
      { code: 'mch-01', name: 'CNC Lathe', category: 'CNC', workCentreId: 'wc-1' },
      supervisor,
    );
    expect(m.code).toBe('MCH-01');

    prismaMock.productionTask.create.mockResolvedValueOnce({
      id: 't-1',
      taskCode: 'TASK-01',
      plannedQty: 100,
      completedQty: 0,
    });
    const t = await service.createTask(
      { taskCode: 'task-01', title: 'Shaft Batch', workCentreId: 'wc-1', plannedQty: 100 },
      supervisor,
    );
    expect(t.taskCode).toBe('TASK-01');

    prismaMock.operationalIssue.findUnique.mockResolvedValueOnce({
      id: 'iss-1',
      status: 'OPEN',
      workCentre: { departmentId: 'dept-quality' },
    });
    prismaMock.operationalIssue.update.mockResolvedValueOnce({
      id: 'iss-1',
      status: 'RESOLVED',
    });
    const iss = await service.updateIssue(
      'iss-1',
      { status: 'RESOLVED', resolutionNotes: 'Replaced belt' },
      supervisor,
    );
    expect(iss.status).toBe('RESOLVED');
  });
});
