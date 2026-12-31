import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { OvertimeLifecycleService } from './overtime-lifecycle.service.js';

const makeUser = (id: string, category: AuthenticatedUser['category']): AuthenticatedUser => ({
  id,
  username: id,
  email: `${id}@test.local`,
  status: 'ACTIVE',
  category,
  mustChangePassword: false,
  roles: [category],
  departmentScopeIds: [],
});

describe('OvertimeLifecycleService', () => {
  it('throws BadRequestException when no HR grace config exists (no hardcoded default)', async () => {
    const prisma = {
      overtimeConfig: { findFirst: vi.fn().mockResolvedValue(null) },
    } as any;
    const svc = new OvertimeLifecycleService(prisma);
    await expect(svc.getEffectiveGraceMinutes(new Date('2026-12-25'))).rejects.toThrow(
      BadRequestException,
    );
  });

  it('allows only HR to set grace config and requires non-empty reason', async () => {
    const prisma = {
      overtimeConfig: { create: vi.fn().mockResolvedValue({ id: 'cfg-1', graceMinutes: 20 }) },
    } as any;
    const svc = new OvertimeLifecycleService(prisma);

    await expect(
      svc.setGraceConfig(makeUser('ceo-1', 'CEO'), {
        graceMinutes: 20,
        effectiveFrom: '2026-12-25',
        reason: 'Policy',
      }),
    ).rejects.toThrow(ForbiddenException);

    const created = await svc.setGraceConfig(makeUser('hr-1', 'HR'), {
      graceMinutes: 20,
      effectiveFrom: '2026-12-25',
      reason: 'Approved 20 min grace',
    });
    expect(created.graceMinutes).toBe(20);
  });

  it('enforces self-only ownership on employeeReverifyAssignment', async () => {
    const prisma = {
      overtimeAssignment: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'assign-1',
          employeeId: 'emp-1',
          outcome: 'MISSING_OUT',
          overtimeRequest: { id: 'req-1' },
        }),
      },
      employee: { findUnique: vi.fn().mockResolvedValue({ id: 'emp-2' }) },
    } as any;
    const svc = new OvertimeLifecycleService(prisma);
    await expect(
      svc.employeeReverifyAssignment(makeUser('u-2', 'EMPLOYEE'), 'assign-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('requires mandatory reason for FULL_SCHEDULED investigation and enforces PPC -> MANAGER -> CEO', async () => {
    const tx = {
      overtimeInvestigationHistory: { create: vi.fn().mockResolvedValue({}) },
      overtimeAssignment: {
        update: vi.fn().mockResolvedValue({ id: 'assign-1', finalApprovalStatus: 'PENDING_PPC' }),
      },
    };
    const prisma = {
      overtimeAssignment: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'assign-1',
          scheduledMinutes: 180,
          netEligibleMinutes: 150,
          payableMinutes: 150,
          finalApprovalStatus: 'PENDING_SUPERVISOR',
        }),
      },
      $transaction: vi.fn((cb: any) => cb(tx)),
    } as any;
    const svc = new OvertimeLifecycleService(prisma);

    await expect(
      svc.investigateAssignment(makeUser('sup-1', 'SUPERVISOR'), 'assign-1', {
        decision: 'FULL_SCHEDULED',
        reason: '   ',
      }),
    ).rejects.toThrow(BadRequestException);

    await svc.investigateAssignment(makeUser('sup-1', 'SUPERVISOR'), 'assign-1', {
      decision: 'FULL_SCHEDULED',
      reason: 'Power outage at gate',
    });
    expect(tx.overtimeAssignment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ payableMinutes: 180, finalApprovalStatus: 'PENDING_PPC' }),
      }),
    );

    await expect(
      svc.reviewInvestigation(makeUser('mgr-1', 'MANAGER'), 'assign-1', { decision: 'APPROVED' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks amendment/cancellation when OT assignment is already payroll-consumed', async () => {
    const prisma = {
      overtimeRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'req-1',
          otDate: new Date('2026-12-25'),
          startTime: '18:00',
          endTime: '21:00',
          status: 'PAYROLL_READY',
          assignments: [{ id: 'assign-1', payrollConsumedAt: new Date() }],
        }),
      },
    } as any;
    const svc = new OvertimeLifecycleService(prisma);
    await expect(
      svc.requestAmendmentOrCancellation(makeUser('ppc-1', 'PPC'), 'req-1', {
        type: 'CANCELLATION',
        reason: 'Cancel',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('enqueues idempotent 24h reminder and 48h escalation notifications without throwing on failure', async () => {
    const upsert = vi.fn().mockResolvedValue({});
    const now = Date.now();
    const prisma = {
      overtimeRequest: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'req-24',
            status: 'PENDING_APPROVAL',
            updatedAt: new Date(now - 25 * 60 * 60 * 1000),
            requesterUserId: 'ppc-1',
            supervisorUserId: 'sup-1',
          },
          {
            id: 'req-48',
            status: 'RETURNED_TO_SUPERVISOR',
            updatedAt: new Date(now - 49 * 60 * 60 * 1000),
            requesterUserId: 'ppc-1',
            supervisorUserId: 'sup-1',
          },
        ]),
      },
      notificationOutbox: { upsert },
    } as any;
    const svc = new OvertimeLifecycleService(prisma);
    await svc.runPendingReminderAndEscalationJob();
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert.mock.calls[0][0].where.idempotencyKey).toContain('OT_REMINDER_24H');
    expect(upsert.mock.calls[1][0].where.idempotencyKey).toContain('OT_ESCALATION_48H');
  });

  it('enforces full PPC -> MANAGER -> CEO approval chain and REJECTED transition', async () => {
    const tx = {
      overtimeInvestigationHistory: { create: vi.fn().mockResolvedValue({}) },
      overtimeAssignment: {
        update: vi.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'assign-1', ...data })),
      },
    };
    const prisma = {
      overtimeAssignment: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({ id: 'assign-1', payableMinutes: 135, netEligibleMinutes: 135, finalApprovalStatus: 'PENDING_PPC' })
          .mockResolvedValueOnce({ id: 'assign-1', payableMinutes: 135, netEligibleMinutes: 135, finalApprovalStatus: 'PENDING_MANAGER' })
          .mockResolvedValueOnce({ id: 'assign-1', payableMinutes: 135, netEligibleMinutes: 135, finalApprovalStatus: 'PENDING_HR' })
          .mockResolvedValueOnce({ id: 'assign-1', payableMinutes: 135, netEligibleMinutes: 135, finalApprovalStatus: 'PENDING_CEO' })
          .mockResolvedValueOnce({ id: 'assign-1', payableMinutes: 135, netEligibleMinutes: 135, finalApprovalStatus: 'PENDING_MANAGER' }),
      },
      $transaction: vi.fn((cb: any) => cb(tx)),
    } as any;
    const svc = new OvertimeLifecycleService(prisma);

    const r1 = await svc.reviewInvestigation(makeUser('ppc-1', 'PPC'), 'assign-1', { decision: 'APPROVED' });
    expect(r1.finalApprovalStatus).toBe('PENDING_MANAGER');

    const r2 = await svc.reviewInvestigation(makeUser('mgr-1', 'MANAGER'), 'assign-1', { decision: 'APPROVED' });
    expect(r2.finalApprovalStatus).toBe('PENDING_HR');

    const r3 = await svc.reviewInvestigation(makeUser('hr-1', 'HR'), 'assign-1', { decision: 'APPROVED' });
    expect(r3.finalApprovalStatus).toBe('PENDING_CEO');

    const r4 = await svc.reviewInvestigation(makeUser('ceo-1', 'CEO'), 'assign-1', { decision: 'APPROVED' });
    expect(r4.finalApprovalStatus).toBe('APPROVED');

    const r5 = await svc.reviewInvestigation(makeUser('mgr-1', 'MANAGER'), 'assign-1', { decision: 'REJECTED', remarks: 'Denied' });
    expect(r5.finalApprovalStatus).toBe('REJECTED');
  });

  it('supports CEO explicit final APPROVE and REJECT overrides with mandatory justification and self-override denial', async () => {
    const tx = {
      overtimeInvestigationHistory: { create: vi.fn().mockResolvedValue({}) },
      overtimeAssignment: {
        findMany: vi.fn().mockResolvedValue([{ finalApprovalStatus: 'APPROVED' }]),
        update: vi.fn().mockImplementation(async ({ data }: any) => data),
      },
      overtimeRequest: { update: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      overtimeAssignment: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'assign-1',
          overtimeRequestId: 'req-1',
          scheduledMinutes: 180,
          netEligibleMinutes: 120,
          payableMinutes: 0,
          finalApprovalStatus: 'REJECTED',
          overtimeRequest: { departmentId: 'dept-1' },
        }),
      },
      overtimeInvestigationHistory: {
        findFirst: vi.fn().mockResolvedValue({
          stage: 'HR',
          actorUserId: 'hr-1',
          approvalStatus: 'REJECTED',
        }),
      },
      $transaction: vi.fn((cb: any) => cb(tx)),
    } as any;
    const svc = new OvertimeLifecycleService(prisma);

    // Missing / whitespace justification rejected
    await expect(
      svc.overrideRejection(makeUser('ceo-1', 'CEO'), 'assign-1', {
        decision: 'FULL_OT',
        justification: '   ',
      }),
    ).rejects.toThrow(BadRequestException);

    // Unauthorized role denied
    await expect(
      svc.overrideRejection(makeUser('ppc-1', 'PPC'), 'assign-1', {
        decision: 'FULL_OT',
        justification: 'Valid reason',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Self-override denied
    await expect(
      svc.overrideRejection(makeUser('hr-1', 'HR'), 'assign-1', {
        decision: 'FULL_OT',
        justification: 'Valid reason',
      }),
    ).rejects.toThrow(ForbiddenException);

    // CEO explicit final APPROVE
    const approved = await svc.overrideRejection(makeUser('ceo-1', 'CEO'), 'assign-1', {
      decision: 'FULL_OT',
      justification: 'CEO approves full OT',
    });
    expect(approved.finalApprovalStatus).toBe('APPROVED');
    expect(approved.payableMinutes).toBe(180);

    // CEO explicit final REJECT
    const rejected = await svc.overrideRejection(makeUser('ceo-1', 'CEO'), 'assign-1', {
      decision: 'REJECTED',
      justification: 'CEO confirms final rejection',
    });
    expect(rejected.finalApprovalStatus).toBe('REJECTED');
    expect(rejected.payableMinutes).toBe(0);

    // CIO equal final APPROVE override
    const cioApproved = await svc.overrideRejection(makeUser('cio-1', 'CIO'), 'assign-1', {
      decision: 'WORKED_OT',
      justification: 'CIO approves worked OT',
    });
    expect(cioApproved.finalApprovalStatus).toBe('APPROVED');
    expect(cioApproved.payableMinutes).toBe(120);
  });

  it('routes 30-minute early checkout (6 PM - 8 PM assigned, 7:30 PM checkout) to PENDING_SUPERVISOR', async () => {
    const tx = {
      overtimeVerificationHistory: { create: vi.fn().mockResolvedValue({}) },
      overtimeAssignment: {
        update: vi.fn().mockImplementation(async ({ data }: any) => data),
      },
    };
    const prisma = {
      overtimeAssignment: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'assign-early',
          employeeId: 'emp-1',
          payrollConsumedAt: null,
          overtimeRequest: {
            otDate: new Date('2026-12-26T00:00:00.000Z'),
            startTime: '18:00',
            endTime: '20:00',
          },
        }),
      },
      overtimeConfig: {
        findFirst: vi.fn().mockResolvedValue({ graceMinutes: 15 }),
      },
      attendancePunch: {
        findMany: vi.fn().mockResolvedValue([
          { punchTime: new Date('2026-12-26T12:30:00.000Z'), punchType: 'IN' }, // 18:00 IST
          { punchTime: new Date('2026-12-26T14:00:00.000Z'), punchType: 'OUT' }, // 19:30 IST
        ]),
      },
      $transaction: vi.fn((cb: any) => cb(tx)),
    } as any;
    const svc = new OvertimeLifecycleService(prisma);
    const res = await svc.verifySingleAssignment('assign-early', 'system');
    expect(res.outcome).toBe('EARLY_CHECKOUT');
    expect(res.netEligibleMinutes).toBe(90);
    expect(res.finalApprovalStatus).toBe('PENDING_SUPERVISOR');
  });

  it('restricts simulateEodForUat to CEO and hrm_leave_e2e_test', async () => {
    const svc = new OvertimeLifecycleService({} as any);
    await expect(
      svc.simulateEodForUat(makeUser('hr-1', 'HR'), ['req-1']),
    ).rejects.toThrow(ForbiddenException);

    const prevDb = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/prod_db';
    await expect(
      svc.simulateEodForUat(makeUser('ceo-1', 'CEO'), ['req-1']),
    ).rejects.toThrow(ForbiddenException);
    process.env.DATABASE_URL = prevDb;
  });

  it('falls back to Attendance checkIn/checkOut when AttendancePunch is empty (08:40 AM - 07:40 PM IST vs 06:00 PM - 08:00 PM IST)', async () => {
    const tx = {
      overtimeVerificationHistory: { create: vi.fn().mockResolvedValue({}) },
      overtimeAssignment: {
        update: vi.fn().mockImplementation(async ({ data }: any) => data),
      },
    };
    const prisma = {
      overtimeAssignment: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'assign-att',
          employeeId: 'emp-1',
          payrollConsumedAt: null,
          overtimeRequest: {
            otDate: new Date('2026-12-31T00:00:00.000Z'),
            startTime: '18:00',
            endTime: '20:00',
          },
        }),
      },
      overtimeConfig: {
        findFirst: vi.fn().mockResolvedValue({ graceMinutes: 15 }),
      },
      attendancePunch: { findMany: vi.fn().mockResolvedValue([]) },
      attendance: {
        findFirst: vi.fn().mockResolvedValue({
          checkIn: new Date('2026-12-31T03:10:00.000Z'), // 08:40 AM IST
          checkOut: new Date('2026-12-31T14:10:00.000Z'), // 07:40 PM IST
        }),
      },
      $transaction: vi.fn((cb: any) => cb(tx)),
    } as any;
    const svc = new OvertimeLifecycleService(prisma);
    const res = await svc.verifySingleAssignment('assign-att', 'system');
    expect(res.outcome).toBe('EARLY_CHECKOUT');
    expect(res.netEligibleMinutes).toBe(100);
    expect(res.finalApprovalStatus).toBe('PENDING_SUPERVISOR');
  });

  it('supplements missing IN from Attendance.checkIn when AttendancePunch has only OUT', async () => {
    const tx = {
      overtimeVerificationHistory: { create: vi.fn().mockResolvedValue({}) },
      overtimeAssignment: {
        update: vi.fn().mockImplementation(async ({ data }: any) => data),
      },
    };
    const prisma = {
      overtimeAssignment: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'assign-partial-out',
          employeeId: 'emp-1',
          payrollConsumedAt: null,
          overtimeRequest: {
            otDate: new Date('2027-01-04T00:00:00.000Z'),
            startTime: '18:00',
            endTime: '20:00',
          },
        }),
      },
      overtimeConfig: {
        findFirst: vi.fn().mockResolvedValue({ graceMinutes: 15 }),
      },
      attendancePunch: {
        findMany: vi.fn().mockResolvedValue([
          { punchTime: new Date('2027-01-04T14:52:00.000Z'), punchType: 'OUT' }, // 08:22 PM IST
        ]),
      },
      attendance: {
        findFirst: vi.fn().mockResolvedValue({
          checkIn: new Date('2027-01-04T03:21:00.000Z'), // 08:51 AM IST
          checkOut: new Date('2027-01-04T14:52:00.000Z'),
        }),
      },
      $transaction: vi.fn((cb: any) => cb(tx)),
    } as any;
    const svc = new OvertimeLifecycleService(prisma);
    const res = await svc.verifySingleAssignment('assign-partial-out', 'system');
    expect(res.outcome).toBe('LATE_OUT_BEYOND_GRACE');
    expect(res.netEligibleMinutes).toBe(120);
    expect(res.finalApprovalStatus).toBe('PENDING_SUPERVISOR');
  });
});
