import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  AttendanceStatus,
  PunchType,
  UserCategory,
} from '../generated/prisma/enums.js';
import { AttendanceReportsService } from './attendance-reports.service.js';

function createMockPrisma() {
  return {
    employee: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
    attendance: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
  };
}

describe('AttendanceReportsService', () => {
  const hrActor = {
    id: 'hr-1',
    username: 'hr',
    email: 'hr@ssftw.local',
    status: 'ACTIVE' as const,
    mustChangePassword: false,
    category: UserCategory.HR,
    roles: ['HR'],
    permissions: ['attendance:read'],
    departmentScopeIds: [],
  };

  const supActor = {
    id: 'sup-1',
    username: 'sup',
    email: 'sup@ssftw.local',
    status: 'ACTIVE' as const,
    mustChangePassword: false,
    category: UserCategory.SUPERVISOR,
    roles: ['SUPERVISOR'],
    permissions: ['attendance:read'],
    departmentScopeIds: ['dept-1'],
  };

  it('blocks Supervisor from querying another department', async () => {
    const prisma = createMockPrisma();
    const service = new AttendanceReportsService(prisma as never);
    await expect(
      service.generateReport(
        { reportType: 'DAILY', date: '2026-12-20', departmentId: 'dept-2' },
        supActor,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('calculates working hours across repeated punch cycles without inventing breaks', async () => {
    const prisma = createMockPrisma();
    prisma.attendance.findMany.mockResolvedValue([
      {
        id: 'att-1',
        date: new Date('2026-12-20T00:00:00.000Z'),
        checkIn: new Date('2026-12-20T03:30:00.000Z'),
        checkOut: new Date('2026-12-20T12:00:00.000Z'),
        status: AttendanceStatus.PRESENT,
        employee: {
          id: 'emp-1',
          employeeCode: 'E001',
          firstName: 'Test',
          lastName: 'User',
          department: { id: 'dept-1', name: 'Ops' },
        },
        punches: [
          {
            punchType: PunchType.CHECK_IN,
            punchTime: new Date('2026-12-20T03:30:00.000Z'),
          },
          {
            punchType: PunchType.CHECK_OUT,
            punchTime: new Date('2026-12-20T07:30:00.000Z'), // 4h
          },
          {
            punchType: PunchType.CHECK_IN,
            punchTime: new Date('2026-12-20T08:00:00.000Z'),
          },
          {
            punchType: PunchType.CHECK_OUT,
            punchTime: new Date('2026-12-20T12:00:00.000Z'), // 4h
          },
        ],
      },
    ]);
    prisma.attendance.count.mockResolvedValue(1);

    const service = new AttendanceReportsService(prisma as never);
    const res = (await service.generateReport(
      { reportType: 'WORKING_HOURS', from: '2026-12-20', to: '2026-12-20' },
      hrActor,
    )) as { data: Array<{ cycles: number; durationMinutes: number; durationFormatted: string }> };

    expect(res.data[0].cycles).toBe(2);
    expect(res.data[0].durationMinutes).toBe(480);
    expect(res.data[0].durationFormatted).toBe('8h 00m');
  });
});
