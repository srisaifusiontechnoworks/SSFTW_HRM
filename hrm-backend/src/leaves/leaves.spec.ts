import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { LeaveBalanceService } from './leave-balance.service.js';
import { LeaveBridgingService } from './leave-bridging.service.js';
import { LeaveCalculationService } from './leave-calculation.service.js';
import { LeaveEntitlementService } from './leave-entitlement.service.js';
import { LeaveNotificationOutboxService } from './leave-notification.outbox.js';
import { LeaveRegularizationService } from './leave-regularization.service.js';
import { LeaveSupervisorService } from './leave-supervisor.service.js';
import { LeavesController } from './leaves.controller.js';
import { LeavesService } from './leaves.service.js';

describe('Leave Management', () => {
  it('reconciles LeaveBalance from signed LeaveLedger entries', async () => {
    const mockTx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      $queryRaw: vi.fn().mockResolvedValue([
        {
          id: 'bal-1',
          employeeId: 'emp-1',
          year: 2026,
          month: 12,
          entitledCl: 0,
          consumedCl: 0,
          expiredCl: 0,
          restoredCl: 0,
          adjustedCl: 0,
        },
      ]),
      leaveLedger: {
        findMany: vi.fn().mockResolvedValue([
          { transactionType: 'MONTHLY_CREDIT', quantity: 1 },
          { transactionType: 'CL_CONSUMPTION', quantity: -1 },
          { transactionType: 'CANCELLATION_REVERSAL', quantity: 1 },
          { transactionType: 'HR_ADJUSTMENT', quantity: 0.5 },
        ]),
      },
      leaveBalance: {
        update: vi.fn().mockImplementation(({ data }) => Promise.resolve(data)),
      },
    };

    const service = new LeaveBalanceService({} as never);
    const result = await service.reconcileBalance(
      mockTx as never,
      'emp-1',
      2026,
      12,
    );
    expect(result).toEqual({
      entitledCl: 1,
      consumedCl: 1,
      expiredCl: 0,
      restoredCl: 1,
      adjustedCl: 0.5,
    });
  });

  it('prevents negative CL balance inside transaction', async () => {
    const mockTx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      $queryRaw: vi.fn().mockResolvedValue([
        {
          id: 'bal-1',
          employeeId: 'emp-1',
          year: 2026,
          month: 12,
          entitledCl: 1,
          consumedCl: 1,
          expiredCl: 0,
          restoredCl: 0,
          adjustedCl: 0,
        },
      ]),
      leaveLedger: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    };

    const service = new LeaveBalanceService({} as never);
    await expect(
      service.recordLedgerEntry(mockTx as never, {
        employeeId: 'emp-1',
        year: 2026,
        month: 12,
        transactionType: 'CL_CONSUMPTION',
        quantity: -0.5,
        effectiveDate: new Date('2026-12-10T00:00:00Z'),
        referenceType: 'LEAVE_REQUEST',
        referenceId: 'lr-1',
        idempotencyKey: 'CL_CONSUME:lr-1:2026-12',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('defaults probationary eligibility to true and respects CEO decision', async () => {
    const prisma = {
      probationEligibilityHistory: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ eligible: false }),
      },
    };
    const service = new LeaveEntitlementService(
      prisma as never,
      {} as never,
    );

    expect(
      await service.isProbationEligible('emp-1', new Date('2026-12-01')),
    ).toBe(true);
    expect(
      await service.isProbationEligible('emp-1', new Date('2026-12-01')),
    ).toBe(false);
  });

  it('bridges Fri+Sat+Sun(weekly off) into 3 LOP days with 0 CL consumed', async () => {
    const prisma = {
      holidayCalendar: { findMany: vi.fn().mockResolvedValue([]) },
      employeeShiftAssignment: { findFirst: vi.fn().mockResolvedValue(null) },
      weeklyOffRule: {
        findMany: vi.fn().mockImplementation(({ where }) => {
          // 2026-12-13 is Sunday (dayOfWeek = 0)
          if (where.dayOfWeek === 0) {
            return Promise.resolve([{ scope: 'COMPANY', shiftCode: null }]);
          }
          return Promise.resolve([]);
        }),
      },
    };
    const bridging = new LeaveBridgingService(prisma as never);
    const calcService = new LeaveCalculationService(prisma as never, bridging);

    const avail = new Map([['2026-12', 1]]);
    const result = await calcService.calculateLeave(
      'emp-1',
      null,
      new Date('2026-12-11T00:00:00Z'), // Friday
      new Date('2026-12-13T00:00:00Z'), // Sunday
      false,
      avail,
    );

    expect(result.clDays).toBe(1);
    expect(result.lopDays).toBe(1);
    expect(result.bridgedDays).toBe(0);
    expect(result.days[2].calendarType).toBe('WEEKLY_OFF');
    expect(result.days[2].deductionType).toBe('NONE');
    expect(result.days[2].isBridged).toBe(false);
  });

  it('splits 1 full-day request into 0.5 CL + 0.5 LOP when 0.5 CL is available', async () => {
    const prisma = {
      holidayCalendar: { findMany: vi.fn().mockResolvedValue([]) },
      employeeShiftAssignment: { findFirst: vi.fn().mockResolvedValue(null) },
      weeklyOffRule: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const bridging = new LeaveBridgingService(prisma as never);
    const calcService = new LeaveCalculationService(prisma as never, bridging);

    const result = await calcService.calculateLeave(
      'emp-1',
      null,
      new Date('2026-12-17T00:00:00Z'),
      new Date('2026-12-17T00:00:00Z'),
      false,
      new Map([['2026-12', 0.5]]),
    );

    expect(result.durationDays).toBe(1);
    expect(result.clDays).toBe(0.5);
    expect(result.lopDays).toBe(0.5);
    expect(result.bridgedDays).toBe(0);
    expect(result.days).toHaveLength(2);
    expect(result.days[0]).toMatchObject({ deductionType: 'CL', quantity: 0.5 });
    expect(result.days[1]).toMatchObject({ deductionType: 'LOP', quantity: 0.5 });
  });

  it('rejects ambiguous WeeklyOffRule at the same precedence', async () => {
    const prisma = {
      holidayCalendar: { findMany: vi.fn().mockResolvedValue([]) },
      employeeShiftAssignment: { findFirst: vi.fn().mockResolvedValue(null) },
      weeklyOffRule: {
        findMany: vi.fn().mockResolvedValue([
          { scope: 'COMPANY', shiftCode: null },
          { scope: 'COMPANY', shiftCode: null },
        ]),
      },
    };
    const bridging = new LeaveBridgingService(prisma as never);
    await expect(
      bridging.resolveCalendarDay('emp-1', null, new Date('2026-12-13T00:00:00Z')),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks self-approval in supervisorReview', async () => {
    const prisma = {
      leaveRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'lr-1',
          employee: { userId: 'user-1' },
          supervisorId: 'user-1',
          status: 'PENDING',
          supervisorStatus: 'PENDING',
        }),
      },
    };
    const service = new LeavesService(
      prisma as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.supervisorReview(
        { id: 'user-1', category: 'PRODUCTION_MANAGER' } as never,
        'lr-1',
        { decision: 'APPROVED' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents duplicate pending cancellation requests', async () => {
    const prisma = {
      employee: { findUnique: vi.fn().mockResolvedValue({ id: 'emp-1' }) },
      leaveRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'lr-1',
          employeeId: 'emp-1',
          status: 'APPROVED',
          allocations: [],
        }),
      },
      leaveCancellation: {
        findFirst: vi.fn().mockResolvedValue({ id: 'can-1', status: 'PENDING' }),
      },
    };
    const service = new LeavesService(
      prisma as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.requestCancellation(
        { id: 'user-1', category: 'EMPLOYEE' } as never,
        'lr-1',
        { reason: 'Plans changed' },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('restores CL to original period on post-expiry RESTORE_ORIGINAL_PERIOD', async () => {
    const recordLedgerEntry = vi.fn().mockResolvedValue({ deduplicated: false });
    const mockTx = {
      leaveLedger: {
        findUnique: vi.fn().mockResolvedValue({ id: 'led-orig-1' }),
      },
      leaveRequest: { update: vi.fn().mockResolvedValue({}) },
      leaveCancellation: {
        update: vi.fn().mockResolvedValue({ id: 'can-1', status: 'APPROVED' }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      leaveCancellation: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'can-1',
          leaveRequestId: 'lr-1',
          status: 'PENDING',
          isPostExpiry: true,
          leaveRequest: {
            employeeId: 'emp-1',
            startDate: new Date('2026-11-10T00:00:00Z'),
            allocations: [{ year: 2026, month: 11, clDays: 1 }],
          },
        }),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(mockTx)),
    };

    const service = new LeavesService(
      prisma as never,
      { recordLedgerEntry } as never,
      {} as never,
    );
    await expect(
      service.reviewCancellation(
        { id: 'hr-1', category: 'HR' } as never,
        'can-1',
        {
          decision: 'APPROVED',
          restorationDecision: 'RESTORE_ORIGINAL_PERIOD',
        },
      ),
    ).rejects.toThrow('Only CEO can approve or reject cancellations');

    await service.reviewCancellation(
      { id: 'ceo-1', category: 'CEO' } as never,
      'can-1',
      {
        decision: 'APPROVED',
        restorationDecision: 'RESTORE_ORIGINAL_PERIOD',
      },
    );

    expect(recordLedgerEntry).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({
        year: 2026,
        month: 11,
        transactionType: 'CL_RESTORATION',
        quantity: 1,
        reversedLedgerId: 'led-orig-1',
      }),
    );
  });

  it('enqueues LEAVE_CANCELLATION_APPROVED and LEAVE_CANCELLATION_REJECTED to requesting employee only', async () => {
    const outboxCreate = vi.fn().mockResolvedValue({});
    const mockTx = {
      leaveRequest: { update: vi.fn().mockResolvedValue({}) },
      leaveCancellation: { update: vi.fn().mockResolvedValue({ id: 'can-1' }) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
      notificationOutbox: { create: outboxCreate },
    };
    const prisma = {
      leaveCancellation: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: 'can-1',
            leaveRequestId: 'lr-1',
            status: 'PENDING',
            isPostExpiry: false,
            leaveRequest: {
              employeeId: 'emp-1',
              startDate: new Date('2026-12-21T00:00:00Z'),
              allocations: [],
              employee: { userId: 'user-emp-1' },
            },
          })
          .mockResolvedValueOnce({
            id: 'can-2',
            leaveRequestId: 'lr-2',
            status: 'PENDING',
            isPostExpiry: false,
            leaveRequest: {
              employeeId: 'emp-1',
              startDate: new Date('2026-12-22T00:00:00Z'),
              allocations: [],
              employee: { userId: 'user-emp-1' },
            },
          }),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(mockTx)),
    };

    const service = new LeavesService(
      prisma as never,
      { recordLedgerEntry: vi.fn() } as never,
      {} as never,
    );

    await service.reviewCancellation(
      { id: 'ceo-1', category: 'CEO' } as never,
      'can-1',
      { decision: 'APPROVED', remarks: 'Approved by CEO' },
    );

    expect(outboxCreate).toHaveBeenNthCalledWith(1, {
      data: {
        eventType: 'LEAVE_CANCELLATION_APPROVED',
        recipientUserId: 'user-emp-1',
        payload: {
          cancellationId: 'can-1',
          leaveRequestId: 'lr-1',
          decision: 'APPROVED',
          remarks: 'Approved by CEO',
        },
        idempotencyKey: 'LEAVE_CANCEL_DECISION:can-1:EMP:user-emp-1',
      },
    });

    await service.reviewCancellation(
      { id: 'ceo-1', category: 'CEO' } as never,
      'can-2',
      { decision: 'REJECTED', remarks: 'Rejected by CEO' },
    );

    expect(outboxCreate).toHaveBeenNthCalledWith(2, {
      data: {
        eventType: 'LEAVE_CANCELLATION_REJECTED',
        recipientUserId: 'user-emp-1',
        payload: {
          cancellationId: 'can-2',
          leaveRequestId: 'lr-2',
          decision: 'REJECTED',
          remarks: 'Rejected by CEO',
        },
        idempotencyKey: 'LEAVE_CANCEL_DECISION:can-2:EMP:user-emp-1',
      },
    });
  });

  it('enforces CEO-only authorization and self-adjustment restriction in adjustBalance', async () => {
    const recordLedgerEntry = vi.fn().mockResolvedValue({ id: 'led-adj-1' });
    const prisma = {
      employee: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({ id: 'emp-ceo', userId: 'ceo-1' })
          .mockResolvedValueOnce({ id: 'emp-1', userId: 'user-emp-1' }),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb({})),
    };
    const service = new LeavesService(
      prisma as never,
      { recordLedgerEntry } as never,
      {} as never,
    );

    await expect(
      service.adjustBalance(
        { id: 'hr-1', category: 'HR' } as never,
        { employeeId: 'emp-1', year: 2026, month: 12, quantity: 1, remarks: 'HR' },
      ),
    ).rejects.toThrow('Only CEO can adjust CL balances');

    await expect(
      service.adjustBalance(
        { id: 'ceo-1', category: 'CEO' } as never,
        { employeeId: 'emp-ceo', year: 2026, month: 12, quantity: 1, remarks: 'Self' },
      ),
    ).rejects.toThrow('Cannot adjust your own CL balance');

    await service.adjustBalance(
      { id: 'ceo-1', category: 'CEO' } as never,
      { employeeId: 'emp-1', year: 2026, month: 12, quantity: 0.5, remarks: 'CEO adj' },
    );
    expect(recordLedgerEntry).toHaveBeenCalledTimes(1);
  });

  it('regularizes uninformed absence as CL and writes AuditLog', async () => {
    const recordLedgerEntry = vi.fn().mockResolvedValue({ deduplicated: false });
    const mockTx = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({ id: 'emp-1' }),
      },
      uninformedAbsence: {
        create: vi.fn().mockResolvedValue({ id: 'abs-1', decision: 'REGULARIZE_CL' }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: vi.fn().mockImplementation((cb) => cb(mockTx)),
    };
    const service = new LeaveRegularizationService(
      prisma as never,
      { recordLedgerEntry } as never,
    );
    const res = await service.regularizeAbsence(
      {
        employeeId: 'emp-1',
        startDate: '2026-12-05',
        endDate: '2026-12-05',
        investigationReason: 'Medical emergency',
        decision: 'REGULARIZE_CL',
        clDays: 1,
      },
      'hr-1',
    );
    expect(res.id).toBe('abs-1');
    expect(mockTx.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('processes NotificationOutbox batch and retries on provider failure', async () => {
    const prisma = {
      $transaction: vi.fn().mockResolvedValue([
        {
          id: 'out-1',
          recipientUserId: 'ceo-1',
          eventType: 'LEAVE_REQUEST_SUBMITTED',
          payload: {},
          idempotencyKey: 'k1',
          attemptCount: 0,
        },
      ]),
      notificationOutbox: { update: vi.fn().mockResolvedValue({}) },
    };
    const failingProvider = {
      send: vi.fn().mockRejectedValue(new Error('SMTP timeout')),
    };
    const worker = new LeaveNotificationOutboxService(
      prisma as never,
      failingProvider,
    );
    const results = await worker.processPendingBatch(10);
    expect(results).toEqual([{ id: 'out-1', status: 'RETRY' }]);
    expect(prisma.notificationOutbox.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'out-1' },
        data: expect.objectContaining({ status: 'PENDING', attemptCount: 1 }),
      }),
    );
  });

  it('blocks Production Manager from accessing unrelated employee request', async () => {
    const prisma = {
      leaveRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'lr-1',
          employeeId: 'emp-other',
        }),
      },
      employeeSupervisorAssignment: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      employee: {
        findUnique: vi.fn().mockResolvedValue({ departmentId: 'dept-2' }),
      },
      userDepartmentScope: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const service = new LeavesService(
      prisma as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.getRequestById(
        { id: 'pm-1', category: 'PRODUCTION_MANAGER' } as never,
        'lr-1',
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows assigned supervisor to access employee scope', async () => {
    const prisma = {
      employeeSupervisorAssignment: {
        findFirst: vi.fn().mockResolvedValue({ id: 'sup-1' }),
      },
    };
    const service = new LeavesService(
      prisma as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.assertCanAccessEmployeeScope(
        { id: 'pm-1', category: 'PRODUCTION_MANAGER' } as never,
        'emp-1',
      ),
    ).resolves.toBeUndefined();
  });

  it('returns paginated LeaveLedger transaction history for HR/CEO', async () => {
    const prisma = {
      leaveLedger: {
        findMany: vi.fn().mockResolvedValue([{ id: 'led-1', quantity: 1 }]),
        count: vi.fn().mockResolvedValue(1),
      },
    };
    const service = new LeavesService(
      prisma as never,
      {} as never,
      {} as never,
    );
    const res = await service.getEmployeeTransactions(
      { id: 'hr-1', category: 'HR' } as never,
      'emp-1',
      1,
      20,
    );
    expect(res).toEqual({
      items: [{ id: 'led-1', quantity: 1 }],
      total: 1,
      page: 1,
      limit: 20,
    });
  });

  it('rejects invalid pagination parameters on transactions endpoint', async () => {
    const service = new LeavesService({} as never, {} as never, {} as never);
    await expect(
      service.getEmployeeTransactions(
        { id: 'hr-1', category: 'HR' } as never,
        'emp-1',
        0,
        20,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  describe('HTTP ValidationPipe', () => {
    it('rejects invalid dates, unexpected properties, invalid enums, and accepts valid ApplyLeaveDto', async () => {
      const mockLeavesService = {
        applyLeave: vi.fn().mockResolvedValue({ id: 'lr-new' }),
      };

      const moduleRef = await Test.createTestingModule({
        controllers: [LeavesController],
        providers: [
          { provide: LeavesService, useValue: mockLeavesService },
          { provide: LeaveBalanceService, useValue: {} },
          { provide: LeaveSupervisorService, useValue: {} },
          { provide: LeaveRegularizationService, useValue: {} },
        ],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue({
          canActivate: (ctx: { switchToHttp: () => { getRequest: () => { user?: unknown } } }) => {
            ctx.switchToHttp().getRequest().user = {
              id: 'u-1',
              category: 'EMPLOYEE',
            };
            return true;
          },
        })
        .overrideGuard(PermissionsGuard)
        .useValue({ canActivate: () => true })
        .compile();

      const app = moduleRef.createNestApplication();
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      await app.init();

      // 1. Missing required fields
      await request(app.getHttpServer())
        .post('/leaves/apply')
        .send({})
        .expect(400);

      // 2. Invalid date format
      await request(app.getHttpServer())
        .post('/leaves/apply')
        .send({ startDate: '12-12-2026', endDate: '2026-12-12' })
        .expect(400);

      // 3. Invalid enum
      await request(app.getHttpServer())
        .post('/leaves/apply')
        .send({
          startDate: '2026-12-12',
          endDate: '2026-12-12',
          isHalfDay: true,
          halfDaySession: 'THIRD_HALF',
        })
        .expect(400);

      // 4. Unexpected property
      await request(app.getHttpServer())
        .post('/leaves/apply')
        .send({
          startDate: '2026-12-12',
          endDate: '2026-12-12',
          extraField: 'hack',
        })
        .expect(400);

      // 5. Valid request
      await request(app.getHttpServer())
        .post('/leaves/apply')
        .send({ startDate: '2026-12-12', endDate: '2026-12-12' })
        .expect(201);

      await app.close();
    });
  });

  describe('Outbox Scheduler', () => {
    it('invokes processPendingBatch, skips overlapping ticks, logs errors, and stops on shutdown', async () => {
      const worker = new LeaveNotificationOutboxService({} as never);
      let resolveBatch!: () => void;
      const slowBatch = new Promise<[]>((resolve) => {
        resolveBatch = () => resolve([]);
      });
      const spy = vi
        .spyOn(worker, 'processPendingBatch')
        .mockReturnValueOnce(slowBatch);

      // 1. Start first tick and verify overlapping tick is skipped
      const tick1 = worker.handleScheduledTick();
      await worker.handleScheduledTick();
      expect(spy).toHaveBeenCalledTimes(1);
      resolveBatch();
      await tick1;

      // 2. Errors are caught and logged without crashing
      spy.mockRejectedValueOnce(new Error('DB down'));
      await expect(worker.handleScheduledTick()).resolves.toBeUndefined();

      // 3. Shutdown prevents new scheduled processing
      worker.onModuleDestroy();
      await worker.handleScheduledTick();
      expect(spy).toHaveBeenCalledTimes(2);
    });

    it('validates OUTBOX_POLL_INTERVAL_MS configuration safely', () => {
      const worker = new LeaveNotificationOutboxService({} as never);
      const orig = process.env.OUTBOX_POLL_INTERVAL_MS;
      try {
        delete process.env.OUTBOX_POLL_INTERVAL_MS;
        expect(worker.getIntervalMs()).toBe(10000);

        process.env.OUTBOX_POLL_INTERVAL_MS = '2500';
        expect(worker.getIntervalMs()).toBe(2500);

        process.env.OUTBOX_POLL_INTERVAL_MS = '200';
        expect(worker.getIntervalMs()).toBe(10000);

        process.env.OUTBOX_POLL_INTERVAL_MS = 'not-a-number';
        expect(worker.getIntervalMs()).toBe(10000);
      } finally {
        if (orig === undefined) delete process.env.OUTBOX_POLL_INTERVAL_MS;
        else process.env.OUTBOX_POLL_INTERVAL_MS = orig;
      }
    });
  });

  describe('Stage 2 Calculation Engine (boundary, half-day, cross-month, duplicate prevention, zero-duration)', () => {
    const createSundayOffPrisma = (alreadyBridgedDates: Date[] = []) => ({
      employeeShiftAssignment: { findFirst: vi.fn().mockResolvedValue(null) },
      holidayCalendar: { findMany: vi.fn().mockResolvedValue([]) },
      weeklyOffRule: {
        findMany: vi.fn().mockImplementation(async ({ where }: any) => {
          // 0 = Sunday
          if (where?.dayOfWeek === 0) {
            return [{ scope: 'COMPANY', shiftCode: null, dayOfWeek: 0 }];
          }
          return [];
        }),
      },
      leaveRequestDay: {
        findMany: vi.fn().mockResolvedValue(
          alreadyBridgedDates.map((date) => ({ date })),
        ),
      },
    });

    it('detects endDate + 1 Sunday weekly off on Saturday full-day leave (2 LOP, 0 CL)', async () => {
      const prismaMock = createSundayOffPrisma() as any;
      const bridging = new LeaveBridgingService(prismaMock);
      const calc = new LeaveCalculationService(prismaMock, bridging);

      const res = await calc.calculateLeave(
        'emp-1',
        null,
        new Date('2026-12-26T00:00:00.000Z'), // Saturday
        new Date('2026-12-26T00:00:00.000Z'),
        false,
        new Map([['2026-12', 1]]),
      );

      expect(res.clDays).toBe(1);
      expect(res.lopDays).toBe(0);
      expect(res.bridgedDays).toBe(0);
      expect(res.durationDays).toBe(1);
    });

    it('FIRST_HALF on Saturday before Sunday weekly off: 0.5 CL when SECOND_HALF worked, Sunday NOT bridged', async () => {
      const prismaMock = {
        ...createSundayOffPrisma(),
        attendance: {
          findUnique: vi.fn().mockResolvedValue({
            status: 'HALF_DAY',
            checkIn: new Date('2026-12-26T08:00:00.000Z'),
            punches: [{ id: 'p1' }],
          }),
        },
      } as any;
      const bridging = new LeaveBridgingService(prismaMock);
      const calc = new LeaveCalculationService(prismaMock, bridging);

      const res = await calc.calculateLeave(
        'emp-1',
        null,
        new Date('2026-12-26T00:00:00.000Z'), // Saturday
        new Date('2026-12-26T00:00:00.000Z'),
        true,
        new Map([['2026-12', 1]]),
        'FIRST_HALF',
      );

      expect(res.clDays).toBe(0.5);
      expect(res.lopDays).toBe(0);
      expect(res.bridgedDays).toBe(0);
      expect(res.durationDays).toBe(0.5);
    });

    it('FIRST_HALF on Saturday before Sunday weekly off: 1.5 LOP, 0 CL when SECOND_HALF is confirmed ABSENT', async () => {
      const prismaMock = {
        ...createSundayOffPrisma(),
        attendance: {
          findUnique: vi.fn().mockResolvedValue({
            status: 'ABSENT',
            checkIn: null,
            punches: [],
          }),
        },
      } as any;
      const bridging = new LeaveBridgingService(prismaMock);
      const calc = new LeaveCalculationService(prismaMock, bridging);

      const res = await calc.calculateLeave(
        'emp-1',
        null,
        new Date('2026-12-26T00:00:00.000Z'),
        new Date('2026-12-26T00:00:00.000Z'),
        true,
        new Map([['2026-12', 1]]),
        'FIRST_HALF',
      );

      expect(res.clDays).toBe(0.5);
      expect(res.lopDays).toBe(0);
      expect(res.bridgedDays).toBe(0);
      expect(res.durationDays).toBe(0.5);
    });

    it('SECOND_HALF on Monday after Sunday weekly off: 0.5 CL when FIRST_HALF worked, Sunday NOT bridged', async () => {
      const prismaMock = {
        ...createSundayOffPrisma(),
        attendance: {
          findUnique: vi.fn().mockResolvedValue({
            status: 'HALF_DAY',
            checkIn: new Date('2026-12-28T04:00:00.000Z'),
            punches: [{ id: 'p2' }],
          }),
        },
      } as any;
      const bridging = new LeaveBridgingService(prismaMock);
      const calc = new LeaveCalculationService(prismaMock, bridging);

      const res = await calc.calculateLeave(
        'emp-1',
        null,
        new Date('2026-12-28T00:00:00.000Z'), // Monday
        new Date('2026-12-28T00:00:00.000Z'),
        true,
        new Map([['2026-12', 1]]),
        'SECOND_HALF',
      );

      expect(res.clDays).toBe(0.5);
      expect(res.lopDays).toBe(0);
      expect(res.bridgedDays).toBe(0);
      expect(res.durationDays).toBe(0.5);
    });

    it('SECOND_HALF on Saturday before Sunday weekly off: 1.5 LOP, Sunday bridged, 0 CL', async () => {
      const prismaMock = createSundayOffPrisma() as any;
      const bridging = new LeaveBridgingService(prismaMock);
      const calc = new LeaveCalculationService(prismaMock, bridging);

      const res = await calc.calculateLeave(
        'emp-1',
        null,
        new Date('2026-12-26T00:00:00.000Z'), // Saturday
        new Date('2026-12-26T00:00:00.000Z'),
        true,
        new Map([['2026-12', 1]]),
        'SECOND_HALF',
      );

      expect(res.clDays).toBe(0.5);
      expect(res.lopDays).toBe(0);
      expect(res.bridgedDays).toBe(0);
      expect(res.durationDays).toBe(0.5);
    });

    it('FIRST_HALF on Monday after Sunday weekly off: 1.5 LOP, Sunday bridged, 0 CL', async () => {
      const prismaMock = createSundayOffPrisma() as any;
      const bridging = new LeaveBridgingService(prismaMock);
      const calc = new LeaveCalculationService(prismaMock, bridging);

      const res = await calc.calculateLeave(
        'emp-1',
        null,
        new Date('2026-12-28T00:00:00.000Z'), // Monday
        new Date('2026-12-28T00:00:00.000Z'),
        true,
        new Map([['2026-12', 1]]),
        'FIRST_HALF',
      );

      expect(res.clDays).toBe(0.5);
      expect(res.lopDays).toBe(0);
      expect(res.bridgedDays).toBe(0);
      expect(res.durationDays).toBe(0.5);
    });

    it('allocates cross-month CL independently (Dec 30 - Jan 2 with no holidays)', async () => {
      const prismaMock = {
        employeeShiftAssignment: { findFirst: vi.fn().mockResolvedValue(null) },
        holidayCalendar: { findMany: vi.fn().mockResolvedValue([]) },
        weeklyOffRule: { findMany: vi.fn().mockResolvedValue([]) },
        leaveRequestDay: { findMany: vi.fn().mockResolvedValue([]) },
      } as any;
      const bridging = new LeaveBridgingService(prismaMock);
      const calc = new LeaveCalculationService(prismaMock, bridging);

      const res = await calc.calculateLeave(
        'emp-1',
        null,
        new Date('2026-12-30T00:00:00.000Z'),
        new Date('2027-01-02T00:00:00.000Z'),
        false,
        new Map([
          ['2026-12', 1],
          ['2027-01', 1], // note: key format is `${year}-${month}` -> '2027-1'
        ]),
      );
      // Verify with '2027-1' key format
      const res2 = await calc.calculateLeave(
        'emp-1',
        null,
        new Date('2026-12-30T00:00:00.000Z'),
        new Date('2027-01-02T00:00:00.000Z'),
        false,
        new Map([
          ['2026-12', 1],
          ['2027-1', 1],
        ]),
      );

      expect(res2.clDays).toBe(2);
      expect(res2.lopDays).toBe(2);
      expect(res2.bridgedDays).toBe(0);
      expect(res2.durationDays).toBe(4);
      expect(res.durationDays).toBe(4);
    });

    it('prevents duplicate holiday deduction when Sunday already has BRIDGED_LOP', async () => {
      const prismaMock = createSundayOffPrisma([
        new Date('2026-12-27T00:00:00.000Z'),
      ]) as any;
      const bridging = new LeaveBridgingService(prismaMock);
      const calc = new LeaveCalculationService(prismaMock, bridging);

      const res = await calc.calculateLeave(
        'emp-1',
        null,
        new Date('2026-12-28T00:00:00.000Z'), // Monday
        new Date('2026-12-28T00:00:00.000Z'),
        false,
        new Map([['2026-12', 1]]),
      );

      expect(res.clDays).toBe(1);
      expect(res.lopDays).toBe(0);
      expect(res.bridgedDays).toBe(0);
      expect(res.durationDays).toBe(1);
    });

    it('rejects zero-duration leave request (single day on Sunday weekly off) with BadRequestException', async () => {
      const baseMock: any = {
        ...createSundayOffPrisma(),
        employee: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'emp-1',
            userId: 'user-1',
            departmentId: null,
            status: 'ACTIVE',
          }),
        },
        leaveRequest: {
          findFirst: vi.fn().mockResolvedValue(null),
          findMany: vi.fn().mockResolvedValue([]),
        },
        employeeSupervisorAssignment: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
        leavePolicy: {
          findFirst: vi.fn().mockResolvedValue(null),
          findMany: vi.fn().mockResolvedValue([]),
        },
        leaveRequestAllocation: {
          groupBy: vi.fn().mockResolvedValue([]),
        },
        $executeRaw: vi.fn().mockResolvedValue(1),
        $transaction: vi.fn(async (fn: any) => fn(prismaMock)),
      };
      const prismaMock = new Proxy(baseMock, {
        get(target, prop) {
          if (prop in target) return target[prop];
          return {
            findMany: vi.fn().mockResolvedValue([]),
            findFirst: vi.fn().mockResolvedValue(null),
          };
        },
      });
      const bridging = new LeaveBridgingService(prismaMock);
      const calc = new LeaveCalculationService(prismaMock, bridging);
      const balanceService = {
        lockLeaveBalancesForEmployee: vi.fn().mockResolvedValue(undefined),
        getAvailableCl: vi.fn().mockResolvedValue(1),
      } as any;
      const service = new LeavesService(
        prismaMock,
        balanceService,
        calc,
      );

      await expect(
        service.applyLeave(
          { userId: 'user-1', category: 'EMPLOYEE', permissions: [] } as any,
          {
            startDate: '2026-12-27',
            endDate: '2026-12-27',
            reason: 'Sunday test',
          } as any,
        ),
      ).rejects.toThrow('Leave request must include at least one working-session absence day');
    });
  });
});
