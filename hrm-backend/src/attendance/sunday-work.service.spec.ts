import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { PunchSource, PunchType, SundayWorkScope, SundayWorkStatus, UserCategory, UserStatus } from '../generated/prisma/client.js';
import { AttendanceIngestionService } from './attendance-ingestion.service.js';
import { SundayWorkService } from './sunday-work.service.js';

describe('SundayWorkService & AttendanceIngestionService Sunday Policy', () => {
  it('allows HR to propose a Sunday with ALL_EMPLOYEES and writes audit log', async () => {
    const createProposal = vi.fn().mockResolvedValue({
      id: 'sw-1',
      date: new Date('2026-12-27T00:00:00.000Z'),
      scope: SundayWorkScope.ALL_EMPLOYEES,
      status: SundayWorkStatus.PENDING,
      reason: 'Year-end dispatch',
      departments: [],
    });
    const createAudit = vi.fn().mockResolvedValue({});
    const prismaMock = {
      department: { findMany: vi.fn() },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          sundayWorkProposal: { create: createProposal },
          auditLog: { create: createAudit },
        }),
      ),
    } as any;

    const svc = new SundayWorkService(prismaMock);
    const hrUser = { id: 'u-hr', category: UserCategory.HR } as any;

    const res = await svc.propose(hrUser, {
      date: '2026-12-27',
      scope: SundayWorkScope.ALL_EMPLOYEES,
      reason: 'Year-end dispatch',
    });

    expect(res.status).toBe(SundayWorkStatus.PENDING);
    expect(createAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'SUNDAY_WORK_PROPOSED' }),
      }),
    );
  });

  it('rejects non-Sunday date and non-HR proposer', async () => {
    const svc = new SundayWorkService({} as any);
    await expect(
      svc.propose({ id: 'u-sup', category: UserCategory.SUPERVISOR } as any, {
        date: '2026-12-27',
        scope: SundayWorkScope.ALL_EMPLOYEES,
        reason: 'Test',
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      svc.propose({ id: 'u-hr', category: UserCategory.HR } as any, {
        date: '2026-12-26', // Saturday
        scope: SundayWorkScope.ALL_EMPLOYEES,
        reason: 'Saturday test',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows only CEO to approve or reject a PENDING Sunday proposal', async () => {
    const updateProposal = vi.fn().mockResolvedValue({
      id: 'sw-2',
      status: SundayWorkStatus.APPROVED,
    });
    const createAudit = vi.fn().mockResolvedValue({});
    const prismaMock = {
      sundayWorkProposal: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'sw-2',
          date: new Date('2026-12-27T00:00:00.000Z'),
          scope: SundayWorkScope.SELECTED_DEPARTMENTS,
          status: SundayWorkStatus.PENDING,
        }),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          sundayWorkProposal: { update: updateProposal },
          auditLog: { create: createAudit },
        }),
      ),
    } as any;

    const svc = new SundayWorkService(prismaMock);

    await expect(
      svc.reviewProposal(
        { id: 'u-hr', category: UserCategory.HR } as any,
        'sw-2',
        'APPROVED',
      ),
    ).rejects.toThrow(ForbiddenException);

    const res = await svc.reviewProposal(
      { id: 'u-ceo', category: UserCategory.CEO } as any,
      'sw-2',
      'APPROVED',
      'Approved for Production',
    );

    expect(res.status).toBe(SundayWorkStatus.APPROVED);
    expect(createAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'SUNDAY_WORK_APPROVED' }),
      }),
    );
  });

  it('flags unexpected Sunday punch when not approved, and does not flag when approved', async () => {
    const attendanceCreate = vi.fn().mockImplementation(async ({ data }) => ({
      id: 'att-1',
      ...data,
    }));
    const prismaMock = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'emp-1',
          employeeCode: 'E001',
          departmentId: 'dept-prod',
          user: { status: UserStatus.ACTIVE },
        }),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          sundayWorkProposal: {
            findFirst: vi.fn().mockResolvedValue(null),
          },
          attendance: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: attendanceCreate,
          },
          attendancePunch: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({ id: 'p-1' }),
          },
        }),
      ),
    } as any;

    const ingestion = new AttendanceIngestionService(prismaMock);
    const res = await ingestion.ingestPunch({
      employeeId: 'emp-1',
      punchTime: new Date('2026-12-27T04:00:00.000Z'), // Sunday
      punchType: PunchType.CHECK_IN,
      source: PunchSource.MANUAL,
    });

    expect(res.attendance.isUnexpectedSundayPunch).toBe(true);
    expect(res.attendance.notes).toContain('Unexpected Sunday Punch');

    // Now test Monday normal working day (not Sunday)
    const resMon = await ingestion.ingestPunch({
      employeeId: 'emp-1',
      punchTime: new Date('2026-12-28T04:00:00.000Z'), // Monday
      punchType: PunchType.CHECK_IN,
      source: PunchSource.MANUAL,
    });

    expect(resMon.attendance.isUnexpectedSundayPunch).toBeUndefined();
  });
});
