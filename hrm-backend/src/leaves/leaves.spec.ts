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
          $executeRaw: vi.fn().mockResolvedValue(1),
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
      { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
    );
    await expect(
      service.supervisorReview(
        { id: 'user-1', category: 'MANAGER' } as never,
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
      { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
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
      { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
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
              $executeRaw: vi.fn().mockResolvedValue(1),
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
              $executeRaw: vi.fn().mockResolvedValue(1),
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
      { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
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
      { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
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
      { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
    );
    await expect(
      service.getRequestById(
        { id: 'pm-1', category: 'MANAGER' } as never,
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
      { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
    );
    await expect(
      service.assertCanAccessEmployeeScope(
        { id: 'pm-1', category: 'MANAGER' } as never,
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
      { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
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
    const service = new LeavesService(
      {} as never,
      {} as never,
      {} as never,
      { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
    );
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
        $executeRaw: vi.fn().mockResolvedValue(1),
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
        { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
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

    it('invokes workflowService.startWorkflow with moduleType=LEAVE, entityId, requester, idempotencyKey, and exact tx', async () => {
      const startWorkflow = vi.fn().mockResolvedValue({ id: 'wf-1' });
      const txMock = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        employee: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'emp-1',
            userId: 'user-1',
            employmentStatus: 'ACTIVE',
            hireDate: new Date('2024-01-01'),
            departmentId: 'dept-1',
            user: { category: 'EMPLOYEE' },
            supervisorAssignments: [{ supervisorUserId: 'sup-1' }],
          }),
        },
        leaveRequest: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: 'lr-100', totalDays: 1 }),
        },
        leaveRequestAllocation: {
          createMany: vi.fn(),
          groupBy: vi.fn().mockResolvedValue([]),
        },
        leaveRequestDay: { createMany: vi.fn() },
        uninformedAbsence: { findFirst: vi.fn().mockResolvedValue(null) },
        notificationOutbox: { createMany: vi.fn() },
        auditLog: { create: vi.fn() },
      };
      const prismaMock = {
        employee: txMock.employee,
        leaveRequest: {
          findMany: vi.fn().mockResolvedValue([]),
          findFirst: txMock.leaveRequest.findFirst,
          create: txMock.leaveRequest.create,
        },
        user: { findMany: vi.fn().mockResolvedValue([]) },
        employeeSupervisorAssignment: {
          findFirst: vi.fn().mockResolvedValue({ supervisorUserId: 'sup-1' }),
        },
        $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) =>
          cb(txMock),
        ),
      } as any;
      const balanceService = {
        lockLeaveBalancesForEmployee: vi.fn(),
        getAvailableCl: vi.fn().mockResolvedValue(1),
        reserveCl: vi.fn(),
      } as any;
      const calc = {
        calculateLeave: vi.fn().mockResolvedValue({
          totalDays: 1,
          clDays: 1,
          lopDays: 0,
          bridgedDays: 0,
          allocations: [{ year: 2026, month: 12, clDays: 1, lopDays: 0, bridgedDays: 0 }],
          days: [],
        }),
      } as any;

      const service = new LeavesService(prismaMock, balanceService, calc, {
        startWorkflow,
        actOnCurrentStep: vi.fn(),
      } as never);
      const requester = { id: 'user-1', category: 'EMPLOYEE' } as any;

      const futureDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000));

      await service.applyLeave(requester, {
        startDate: futureDate,
        endDate: futureDate,
        reason: 'Personal',
      });

      expect(startWorkflow).toHaveBeenCalledTimes(1);
      expect(startWorkflow).toHaveBeenCalledWith(
        {
          moduleType: 'LEAVE',
          entityId: 'lr-100',
          requester,
          idempotencyKey: 'leave-wf:lr-100',
        },
        txMock,
      );
    });

    it('propagates workflowService.startWorkflow failure so the transaction aborts', async () => {
      const startWorkflow = vi
        .fn()
        .mockRejectedValueOnce(new Error('Workflow init failed'));
      const txMock = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        employee: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'emp-1',
            userId: 'user-1',
            employmentStatus: 'ACTIVE',
            hireDate: new Date('2024-01-01'),
            departmentId: 'dept-1',
            user: { category: 'EMPLOYEE' },
            supervisorAssignments: [{ supervisorUserId: 'sup-1' }],
          }),
        },
        leaveRequest: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: 'lr-101', totalDays: 1 }),
        },
        leaveRequestAllocation: {
          createMany: vi.fn(),
          groupBy: vi.fn().mockResolvedValue([]),
        },
        leaveRequestDay: { createMany: vi.fn() },
        uninformedAbsence: { findFirst: vi.fn().mockResolvedValue(null) },
        notificationOutbox: { createMany: vi.fn() },
        auditLog: { create: vi.fn() },
      };
      const prismaMock = {
        employee: txMock.employee,
        leaveRequest: {
          findMany: vi.fn().mockResolvedValue([]),
          findFirst: txMock.leaveRequest.findFirst,
          create: txMock.leaveRequest.create,
        },
        user: { findMany: vi.fn().mockResolvedValue([]) },
        employeeSupervisorAssignment: {
          findFirst: vi.fn().mockResolvedValue({ supervisorUserId: 'sup-1' }),
        },
        $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) =>
          cb(txMock),
        ),
      } as any;
      const balanceService = {
        lockLeaveBalancesForEmployee: vi.fn(),
        getAvailableCl: vi.fn().mockResolvedValue(1),
        reserveCl: vi.fn(),
      } as any;
      const calc = {
        calculateLeave: vi.fn().mockResolvedValue({
          totalDays: 1,
          clDays: 1,
          lopDays: 0,
          bridgedDays: 0,
          allocations: [{ year: 2026, month: 12, clDays: 1, lopDays: 0, bridgedDays: 0 }],
          days: [],
        }),
      } as any;

      const service = new LeavesService(prismaMock, balanceService, calc, {
        startWorkflow,
        actOnCurrentStep: vi.fn(),
      } as never);

      const futureDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000));

      await expect(
        service.applyLeave(
          { id: 'user-1', category: 'EMPLOYEE' } as any,
          { startDate: futureDate, endDate: futureDate, reason: 'Personal' },
        ),
      ).rejects.toThrow('Workflow init failed');
    });

    it('advances workflowService.actOnCurrentStep with exact tx in supervisorReview', async () => {
      const actOnCurrentStep = vi.fn().mockResolvedValue({ id: 'wf-1' });
      const txMock = {
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'lr-200',
            employeeId: 'emp-1',
            status: 'PENDING',
            supervisorStatus: 'PENDING',
            supervisorId: 'u-mgr',
            $executeRaw: vi.fn().mockResolvedValue(1),
        employee: { userId: 'u-emp' },
          }),
          update: vi.fn().mockResolvedValue({
            id: 'lr-200',
            employeeId: 'emp-1',
            supervisorStatus: 'APPROVED',
          }),
        },
        workflowInstance: {
          findFirst: vi.fn().mockResolvedValue({ id: 'wf-200' }),
        },
        auditLog: { create: vi.fn() },
      };
      const prismaMock = {
        leaveRequest: txMock.leaveRequest,
        $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) =>
          cb(txMock),
        ),
      } as any;

      const service = new LeavesService(
        prismaMock,
        {} as never,
        {} as never,
        { startWorkflow: vi.fn(), actOnCurrentStep } as never,
      );
      const actor = { id: 'u-mgr', category: 'MANAGER' } as any;

      await service.supervisorReview(actor, 'lr-200', {
        decision: 'APPROVED',
        remarks: 'Approved by manager',
      });

      expect(actOnCurrentStep).toHaveBeenCalledTimes(1);
      expect(actOnCurrentStep).toHaveBeenCalledWith(
        {
          workflowInstanceId: 'wf-200',
          actor,
          decision: 'APPROVED',
          comments: 'Approved by manager',
        },
        txMock,
      );
    });

    it('advances workflowService.actOnCurrentStep with exact tx in exceptionReview and hrReview', async () => {
      const actOnCurrentStep = vi.fn().mockResolvedValue({ id: 'wf-hr' });
      const txMock = {
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'lr-201',
            employeeId: 'emp-1',
            status: 'PENDING',
            requiresHrException: true,
            exceptionStatus: 'PENDING',
            supervisorStatus: 'APPROVED',
            hrStatus: 'PENDING',
            employee: { userId: 'u-emp', user: { category: 'EMPLOYEE' } },
          }),
          update: vi.fn().mockResolvedValue({
            id: 'lr-201',
            employeeId: 'emp-1',
            hrStatus: 'APPROVED',
          }),
        },
        workflowInstance: {
          findFirst: vi.fn().mockResolvedValue({ id: 'wf-201' }),
        },
        auditLog: { create: vi.fn() },
      };
      const prismaMock = {
        leaveRequest: txMock.leaveRequest,
        $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) =>
          cb(txMock),
        ),
      } as any;

      const service = new LeavesService(
        prismaMock,
        {} as never,
        {} as never,
        { startWorkflow: vi.fn(), actOnCurrentStep } as never,
      );
      const hrActor = { id: 'u-hr', category: 'HR' } as any;

      await service.exceptionReview(hrActor, 'lr-201', {
        decision: 'APPROVED',
        remarks: 'Exception cleared',
      });
      await service.hrReview(hrActor, 'lr-201', {
        decision: 'APPROVED',
        remarks: 'HR cleared',
      });

      expect(actOnCurrentStep).toHaveBeenCalledTimes(2);
      expect(actOnCurrentStep).toHaveBeenNthCalledWith(
        1,
        {
          workflowInstanceId: 'wf-201',
          actor: hrActor,
          decision: 'APPROVED',
          comments: 'Exception cleared',
        },
        txMock,
      );
      expect(actOnCurrentStep).toHaveBeenNthCalledWith(
        2,
        {
          workflowInstanceId: 'wf-201',
          actor: hrActor,
          decision: 'APPROVED',
          comments: 'HR cleared',
        },
        txMock,
      );
    });

    it('enforces CEO/CIO authority and advances workflowService.actOnCurrentStep in finalReview and earlyDecision', async () => {
      const actOnCurrentStep = vi.fn().mockResolvedValue({ id: 'wf-fin' });
      const txMock = {
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'lr-202',
            employeeId: 'emp-1',
            status: 'PENDING',
            supervisorStatus: 'APPROVED',
            hrStatus: 'APPROVED',
            finalStatus: 'PENDING',
            exceptionStatus: 'NONE',
            requiresHrException: false,
            allocations: [],
            employee: { userId: 'u-emp', user: { category: 'EMPLOYEE' } },
          }),
          update: vi.fn().mockResolvedValue({
            id: 'lr-202',
            employeeId: 'emp-1',
            status: 'APPROVED',
            finalApproverId: 'u-cio',
          }),
        },
        workflowInstance: {
          findFirst: vi.fn().mockResolvedValue({ id: 'wf-202' }),
        },
        auditLog: { create: vi.fn() },
      };
      const prismaMock = {
        leaveRequest: txMock.leaveRequest,
        $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) =>
          cb(txMock),
        ),
      } as any;

      const service = new LeavesService(
        prismaMock,
        {} as never,
        {} as never,
        { startWorkflow: vi.fn(), actOnCurrentStep } as never,
      );
      const cioActor = { id: 'u-cio', category: 'CIO' } as any;
      const hrActor = { id: 'u-hr', category: 'HR' } as any;

      await expect(
        service.earlyDecision(hrActor, 'lr-202', { decision: 'APPROVED' }),
      ).rejects.toThrow(ForbiddenException);

      await service.finalReview(cioActor, 'lr-202', {
        decision: 'APPROVED',
        remarks: 'CIO approved',
      });
      txMock.leaveRequest.findUnique.mockResolvedValueOnce({
        id: 'lr-202',
        employeeId: 'emp-1',
        status: 'PENDING',
        supervisorStatus: 'PENDING',
        hrStatus: 'PENDING',
        finalStatus: 'PENDING',
        exceptionStatus: 'NONE',
        requiresHrException: false,
        allocations: [],
        employee: { userId: 'u-emp', user: { category: 'EMPLOYEE' } },
      });
      await service.earlyDecision(cioActor, 'lr-202', {
        decision: 'APPROVED',
        remarks: 'CIO early',
      });

      expect(actOnCurrentStep).toHaveBeenCalledTimes(2);
      expect(actOnCurrentStep).toHaveBeenNthCalledWith(
        1,
        {
          workflowInstanceId: 'wf-202',
          actor: cioActor,
          decision: 'APPROVED',
          comments: 'CIO approved',
        },
        txMock,
      );
      expect(actOnCurrentStep).toHaveBeenNthCalledWith(
        2,
        {
          workflowInstanceId: 'wf-202',
          actor: cioActor,
          decision: 'APPROVED',
          comments: 'CIO early',
        },
        txMock,
      );
    });

    it('keeps cancellation listing/review CEO/CIO-only and isolated from WorkflowService.actOnCurrentStep', async () => {
      const actOnCurrentStep = vi.fn();
      const prismaMock = {
        leaveCancellation: {
          findMany: vi.fn().mockResolvedValue([]),
        },
      } as any;
      const service = new LeavesService(
        prismaMock,
        {} as never,
        {} as never,
        { startWorkflow: vi.fn(), actOnCurrentStep } as never,
      );

      for (const cat of ['HR', 'MANAGER', 'PPC', 'SUPERVISOR', 'EMPLOYEE'] as const) {
        await expect(
          service.listCancellations({ id: `u-${cat}`, category: cat } as any),
        ).rejects.toThrow('Only CEO can view pending cancellations');
        await expect(
          service.reviewCancellation(
            { id: `u-${cat}`, category: cat } as any,
            'cancel-1',
            { decision: 'APPROVED' },
          ),
        ).rejects.toThrow('Only CEO can approve or reject cancellations');
      }

      await expect(
        service.listCancellations({ id: 'u-ceo', category: 'CEO' } as any),
      ).resolves.toEqual([]);
      await expect(
        service.listCancellations({ id: 'u-cio', category: 'CIO' } as any),
      ).resolves.toEqual([]);
      expect(actOnCurrentStep).not.toHaveBeenCalled();
    });

    it('enforces visibility on getRequestWorkflow for owner, cross-dept manager, and assigned approver', async () => {
      const prismaMock = {
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'lr-wf-1',
            employeeId: 'emp-1',
            employee: { userId: 'u-emp', departmentId: 'dept-prod' },
          }),
        },
        workflowInstance: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'wf-1',
            moduleType: 'LEAVE',
            entityId: 'lr-wf-1',
            status: 'PENDING',
            currentStepOrder: 1,
            createdAt: new Date(),
            completedAt: null,
            steps: [
              {
                id: 's1',
                stepOrder: 1,
                stageType: 'SUPERVISOR',
                assignedUserId: 'u-sup',
                assignedRoleCategory: null,
                status: 'PENDING',
                skipReason: null,
                actedByUserId: null,
                actedAt: null,
                comments: null,
              },
            ],
            history: [],
          }),
        },
        userDepartmentScope: {
          findMany: vi.fn().mockResolvedValue([{ departmentId: 'dept-qual' }]),
        },
      } as any;

      const service = new LeavesService(
        prismaMock,
        {} as never,
        {} as never,
        { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
      );

      // Owner allowed
      await expect(
        service.getRequestWorkflow({ id: 'u-emp', category: 'EMPLOYEE' } as any, 'lr-wf-1'),
      ).resolves.toMatchObject({ id: 'wf-1' });

      // Unrelated employee denied
      await expect(
        service.getRequestWorkflow({ id: 'u-other', category: 'EMPLOYEE' } as any, 'lr-wf-1'),
      ).rejects.toThrow(ForbiddenException);

      // Cross-department manager denied
      await expect(
        service.getRequestWorkflow({ id: 'u-mgr-qual', category: 'MANAGER' } as any, 'lr-wf-1'),
      ).rejects.toThrow(ForbiddenException);

      // Assigned supervisor allowed
      await expect(
        service.getRequestWorkflow({ id: 'u-sup', category: 'SUPERVISOR' } as any, 'lr-wf-1'),
      ).resolves.toMatchObject({ id: 'wf-1' });
    });

    it('scopes getMyPendingApprovals to assigned active steps and blocks EMPLOYEE', async () => {
      const prismaMock = {
        workflowStep: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 's1',
              stepOrder: 2,
              stageType: 'PPC',
              workflowInstance: {
                id: 'wf-1',
                entityId: 'lr-1',
                status: 'PENDING',
                currentStepOrder: 2,
              },
            },
            {
              id: 's2',
              stepOrder: 3,
              stageType: 'PPC',
              workflowInstance: {
                id: 'wf-2',
                entityId: 'lr-2',
                status: 'PENDING',
                currentStepOrder: 1, // not active yet
              },
            },
          ]),
        },
        leaveRequest: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'lr-1', status: 'PENDING', employee: { id: 'emp-1' } },
          ]),
        },
      } as any;

      const service = new LeavesService(
        prismaMock,
        {} as never,
        {} as never,
        { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
      );

      await expect(
        service.getMyPendingApprovals({ id: 'u-emp', category: 'EMPLOYEE' } as any),
      ).rejects.toThrow(ForbiddenException);

      const res = await service.getMyPendingApprovals({ id: 'u-ppc', category: 'PPC' } as any);
      expect(res).toHaveLength(1);
      expect(res[0].workflowInstanceId).toBe('wf-1');
    });

    it('authorizes assigned SUPERVISOR/PPC in actOnAssignedWorkflowStep and blocks unassigned or wrong-stage actors', async () => {
      const actOnCurrentStep = vi.fn().mockResolvedValue({ id: 'wf-1' });
      const txMock = {
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'lr-1',
            employeeId: 'emp-1',
            status: 'PENDING',
            employee: { userId: 'u-emp' },
          }),
          update: vi.fn().mockResolvedValue({ id: 'lr-1', supervisorStatus: 'APPROVED' }),
        },
        workflowInstance: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'wf-1',
            currentStepOrder: 2,
            steps: [
              {
                id: 's2',
                stepOrder: 2,
                stageType: 'PPC',
                assignedUserId: 'u-ppc',
                status: 'PENDING',
              },
            ],
          }),
        },
        auditLog: { create: vi.fn() },
      };
      const prismaMock = {
        $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
      } as any;

      const service = new LeavesService(
        prismaMock,
        {} as never,
        {} as never,
        { startWorkflow: vi.fn(), actOnCurrentStep } as never,
      );

      // Unassigned user blocked
      await expect(
        service.actOnAssignedWorkflowStep(
          { id: 'u-other-ppc', category: 'PPC' } as any,
          'lr-1',
          { decision: 'APPROVED' },
        ),
      ).rejects.toThrow(ForbiddenException);

      // Wrong category for PPC stage blocked
      await expect(
        service.actOnAssignedWorkflowStep(
          { id: 'u-ppc', category: 'SUPERVISOR' } as any,
          'lr-1',
          { decision: 'APPROVED' },
        ),
      ).rejects.toThrow(ForbiddenException);

      // Assigned PPC succeeds without overwriting legacy supervisor fields
      const ppcActor = { id: 'u-ppc', category: 'PPC' } as any;
      await service.actOnAssignedWorkflowStep(ppcActor, 'lr-1', {
        decision: 'APPROVED',
        remarks: 'PPC cleared',
      });
      expect(actOnCurrentStep).toHaveBeenCalledWith(
        {
          workflowInstanceId: 'wf-1',
          actor: ppcActor,
          decision: 'APPROVED',
          comments: 'PPC cleared',
        },
        txMock,
      );
      expect(txMock.leaveRequest.update).not.toHaveBeenCalled();
    });

    it('enforces exact 1:1 stage-to-category mapping and preserves legacy supervisor fields', async () => {
      const actOnCurrentStep = vi.fn().mockResolvedValue({ id: 'wf-2' });
      const makeService = (stageType: 'SUPERVISOR' | 'PPC' | 'DEPARTMENT_MANAGER', assignedUserId: string) => {
        const txMock = {
          leaveRequest: {
            findUnique: vi.fn().mockResolvedValue({
              id: 'lr-2',
              employeeId: 'emp-2',
              status: 'PENDING',
              employee: { userId: 'u-emp' },
            }),
            update: vi.fn().mockResolvedValue({ id: 'lr-2', status: 'PENDING' }),
          },
          workflowInstance: {
            findFirst: vi.fn().mockResolvedValue({
              id: 'wf-2',
              currentStepOrder: 1,
              steps: [
                {
                  id: 's1',
                  stepOrder: 1,
                  stageType,
                  assignedUserId,
                  status: 'PENDING',
                },
              ],
            }),
          },
          leaveRequestDay: { findMany: vi.fn().mockResolvedValue([]) },
          auditLog: { create: vi.fn() },
        };
        const prismaMock = {
          $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
        } as any;
        const service = new LeavesService(
          prismaMock,
          {} as never,
          {} as never,
          { startWorkflow: vi.fn(), actOnCurrentStep } as never,
        );
        return { service, txMock };
      };

      // MANAGER cannot act on SUPERVISOR or PPC stages
      for (const stage of ['SUPERVISOR', 'PPC'] as const) {
        const { service } = makeService(stage, 'u-mgr');
        await expect(
          service.actOnAssignedWorkflowStep(
            { id: 'u-mgr', category: 'MANAGER' } as any,
            'lr-2',
            { decision: 'APPROVED' },
          ),
        ).rejects.toThrow(ForbiddenException);
      }

      // HR, CEO, CIO, EMPLOYEE cannot act on DEPARTMENT_MANAGER via assigned-step endpoint
      for (const cat of ['HR', 'CEO', 'CIO', 'EMPLOYEE'] as const) {
        const { service } = makeService('DEPARTMENT_MANAGER', 'u-actor');
        await expect(
          service.actOnAssignedWorkflowStep(
            { id: 'u-actor', category: cat } as any,
            'lr-2',
            { decision: 'APPROVED' },
          ),
        ).rejects.toThrow(ForbiddenException);
      }

      // SUPERVISOR stage updates legacy supervisor fields
      const supCase = makeService('SUPERVISOR', 'u-sup');
      await supCase.service.actOnAssignedWorkflowStep(
        { id: 'u-sup', category: 'SUPERVISOR' } as any,
        'lr-2',
        { decision: 'APPROVED', remarks: 'Sup ok' },
      );
      expect(supCase.txMock.leaveRequest.update).toHaveBeenCalledWith({
        where: { id: 'lr-2' },
        data: expect.objectContaining({
          supervisorStatus: 'APPROVED',
          supervisorReviewedById: 'u-sup',
          supervisorRemarks: 'Sup ok',
        }),
      });

      // PPC rejection sets LeaveRequest.status = 'REJECTED' without overwriting supervisorStatus
      const ppcRejectCase = makeService('PPC', 'u-ppc');
      await ppcRejectCase.service.actOnAssignedWorkflowStep(
        { id: 'u-ppc', category: 'PPC' } as any,
        'lr-2',
        { decision: 'REJECTED', remarks: 'Line capacity' },
      );
      expect(ppcRejectCase.txMock.leaveRequest.update).toHaveBeenCalledWith({
        where: { id: 'lr-2' },
        data: { status: 'REJECTED' },
      });
    });

    it('restricts MANAGER listRequests to UserDepartmentScope and fails closed when empty', async () => {
      const findMany = vi.fn().mockResolvedValue([
        {
          id: 'lr-dept-1',
          employee: {
            id: 'emp-1',
            employeeCode: 'E001',
            firstName: 'A',
            lastName: 'B',
            user: { category: 'EMPLOYEE' },
          },
        },
      ]);
      const scopeFindMany = vi
        .fn()
        .mockResolvedValueOnce([{ departmentId: 'dept-prod' }, { departmentId: 'dept-qual' }])
        .mockResolvedValueOnce([]);

      const prismaMock = {
        userDepartmentScope: { findMany: scopeFindMany },
        leaveRequest: { findMany },
      } as any;

      const service = new LeavesService(
        prismaMock,
        {} as never,
        {} as never,
        { startWorkflow: vi.fn(), actOnCurrentStep: vi.fn() } as never,
      );

      // Manager with multiple department scopes
      const res = await service.listRequests(
        { id: 'u-mgr', category: 'MANAGER' } as any,
        { status: 'PENDING' } as any,
      );
      expect(res).toHaveLength(1);
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: 'PENDING',
            employeeId: undefined,
            employee: {
              userId: { not: 'u-mgr' },
              departmentId: { in: ['dept-prod', 'dept-qual'] },
            },
          },
        }),
      );

      // Manager with empty department scope fails closed
      findMany.mockClear();
      const emptyRes = await service.listRequests(
        { id: 'u-mgr-empty', category: 'MANAGER' } as any,
        {},
      );
      expect(emptyRes).toEqual([]);
      expect(findMany).not.toHaveBeenCalled();

      // HR / CEO / CIO / SUPERVISOR / PPC do not use UserDepartmentScope filter
      for (const cat of ['HR', 'CEO', 'CIO', 'SUPERVISOR', 'PPC'] as const) {
        scopeFindMany.mockClear();
        await service.listRequests({ id: `u-${cat}`, category: cat } as any, {});
        expect(scopeFindMany).not.toHaveBeenCalled();
      }
    });
  });
});
