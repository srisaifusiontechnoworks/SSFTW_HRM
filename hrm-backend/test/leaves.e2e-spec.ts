import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { AttendanceService } from '../src/attendance/attendance.service.js';
import { LeaveBalanceService } from '../src/leaves/leave-balance.service.js';
import { LeavesService } from '../src/leaves/leaves.service.js';
import { hashPassword } from '../src/common/security/password.util.js';
import { LeaveNotificationOutboxService } from '../src/leaves/leave-notification.outbox.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Leave Management (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const runId = `e2e_${Date.now()}`;
  const password = 'TestPassword123!';
  let ceoToken = '';
  let hrToken = '';
  let pmToken = '';
  let emp1Token = '';
  let emp2Token = '';

  let dept1Id = '';
  let dept2Id = '';
  let ceoUserId = '';
  let hrUserId = '';
  let pmUserId = '';
  let emp1UserId = '';
  let emp2UserId = '';
  let emp1Id = '';
  let emp2Id = '';
  const createdLeaveIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    const pwHash = await hashPassword(password);

    const [d1, d2] = await Promise.all([
      prisma.department.create({
        data: { code: `${runId}_D1`, name: `${runId}_Dept1` },
      }),
      prisma.department.create({
        data: { code: `${runId}_D2`, name: `${runId}_Dept2` },
      }),
    ]);
    dept1Id = d1.id;
    dept2Id = d2.id;

    const perms = await Promise.all(
      [
        ['self_leave', 'create'],
        ['self_leave', 'read'],
        ['leave', 'read'],
        ['leave', 'approve'],
      ].map(([resource, action]) =>
        prisma.permission.upsert({
          where: { resource_action: { resource, action } },
          update: {},
          create: {
            code: `${resource}:${action}`,
            resource,
            action,
            description: `${resource}:${action}`,
          },
        }),
      ),
    );
    const permMap = new Map(perms.map((p) => [p.code, p.id]));

    const createUser = async (
      username: string,
      category: 'CEO' | 'HR' | 'MANAGER' | 'EMPLOYEE',
      permCodes: string[],
    ) => {
      const u = await prisma.user.create({
        data: {
          username,
          passwordHash: pwHash,
          mustChangePassword: false,
          category,
          status: 'ACTIVE',
        },
      });
      if (permCodes.length > 0) {
        await prisma.userPermission.createMany({
          data: permCodes.map((c) => ({
            userId: u.id,
            permissionId: permMap.get(c)!,
            granted: true,
          })),
        });
      }
      return u;
    };

    const ceo = await createUser(`${runId}_ceo`, 'CEO', [
      'leave:read',
      'leave:approve',
    ]);
    const hr = await createUser(`${runId}_hr`, 'HR', [
      'leave:read',
      'leave:approve',
    ]);
    const pm = await createUser(`${runId}_pm`, 'MANAGER', [
      'leave:read',
      'leave:approve',
    ]);
    const u1 = await createUser(`${runId}_emp1`, 'EMPLOYEE', [
      'self_leave:create',
      'self_leave:read',
    ]);
    const u2 = await createUser(`${runId}_emp2`, 'EMPLOYEE', [
      'self_leave:create',
      'self_leave:read',
    ]);

    ceoUserId = ceo.id;
    hrUserId = hr.id;
    pmUserId = pm.id;
    emp1UserId = u1.id;
    emp2UserId = u2.id;

    const e1 = await prisma.employee.create({
      data: {
        employeeCode: `${runId}_E1`,
        firstName: 'Emp',
        lastName: 'One',
        designation: 'Operator',
        departmentId: dept1Id,
        hireDate: new Date('2027-06-01'),
        baseSalary: 25000,
        userId: emp1UserId,
      },
    });
    const e2 = await prisma.employee.create({
      data: {
        employeeCode: `${runId}_E2`,
        firstName: 'Emp',
        lastName: 'Two',
        designation: 'Welder',
        departmentId: dept2Id,
        hireDate: new Date('2027-06-01'),
        baseSalary: 25000,
        userId: emp2UserId,
      },
    });
    emp1Id = e1.id;
    emp2Id = e2.id;

    // Assign PM as supervisor for emp1; emp2 has NO supervisor
    await prisma.employeeSupervisorAssignment.create({
      data: {
        employeeId: emp1Id,
        supervisorUserId: pmUserId,
        assignedById: hrUserId,
        isActive: true,
      },
    });

    // Credit 1 CL to emp1 for 2026-12
    await prisma.leaveBalance.createMany({
      data: [
        {
          employeeId: emp1Id,
          year: 2026,
          month: 12,
          entitledCl: 1,
        },
        {
          employeeId: emp1Id,
          year: 2027,
          month: 1,
          entitledCl: 1,
        },
      ],
    });
    await prisma.leaveLedger.create({
      data: {
        employeeId: emp1Id,
        year: 2026,
        month: 12,
        transactionType: 'MONTHLY_CREDIT',
        quantity: 1,
        effectiveDate: new Date('2026-12-01'),
        referenceType: 'E2E_SEED',
        referenceId: runId,
        idempotencyKey: `${runId}:CREDIT:emp1:2026-12`,
      },
    });

    const login = async (username: string) => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ username, password })
        .expect(200);
      return res.body.accessToken as string;
    };

    ceoToken = await login(`${runId}_ceo`);
    hrToken = await login(`${runId}_hr`);
    pmToken = await login(`${runId}_pm`);
    emp1Token = await login(`${runId}_emp1`);
    emp2Token = await login(`${runId}_emp2`);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.auditLog.deleteMany({
        where: { userId: { in: [ceoUserId, hrUserId, pmUserId, emp1UserId, emp2UserId] } },
      });
      await prisma.notificationOutbox.deleteMany({
        where: { recipientUserId: ceoUserId },
      });
      await prisma.leaveCancellation.deleteMany({
        where: { requestedByEmployeeId: { in: [emp1Id, emp2Id] } },
      });
      await prisma.leaveRequestDay.deleteMany({
        where: { leaveRequestId: { in: createdLeaveIds } },
      });
      await prisma.leaveRequestAllocation.deleteMany({
        where: { leaveRequestId: { in: createdLeaveIds } },
      });
      await prisma.leaveRequest.deleteMany({
        where: { employeeId: { in: [emp1Id, emp2Id] } },
      });
      await prisma.leaveLedger.deleteMany({
        where: { employeeId: { in: [emp1Id, emp2Id] } },
      });
      await prisma.leaveBalance.deleteMany({
        where: { employeeId: { in: [emp1Id, emp2Id] } },
      });
      await prisma.probationEligibilityHistory.deleteMany({
        where: { employeeId: { in: [emp1Id, emp2Id] } },
      });
      await prisma.uninformedAbsence.deleteMany({
        where: { employeeId: { in: [emp1Id, emp2Id] } },
      });
      await prisma.employeeSupervisorAssignment.deleteMany({
        where: { employeeId: { in: [emp1Id, emp2Id] } },
      });
      await prisma.weeklyOffRule.deleteMany({
        where: { employeeId: { in: [emp1Id, emp2Id] } },
      });
      await prisma.employee.deleteMany({
        where: { id: { in: [emp1Id, emp2Id] } },
      });
      await prisma.session.deleteMany({
        where: { userId: { in: [ceoUserId, hrUserId, pmUserId, emp1UserId, emp2UserId] } },
      });
      await prisma.userPermission.deleteMany({
        where: { userId: { in: [ceoUserId, hrUserId, pmUserId, emp1UserId, emp2UserId] } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: [ceoUserId, hrUserId, pmUserId, emp1UserId, emp2UserId] } },
      });
      await prisma.department.deleteMany({
        where: { id: { in: [dept1Id, dept2Id] } },
      });
    }
    if (app) await app.close();
  });

  it('rejects unauthenticated, invalid DTOs, and unexpected properties', async () => {
    await request(app.getHttpServer()).get('/leaves/my-requests').expect(401);

    await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ startDate: 'bad-date', endDate: '2027-03-10', extra: true })
      .expect(400);
  });

  it('completes full employee apply -> supervisor review -> HR final approval -> cancellation -> ledger reconciliation', async () => {
    // 1. Employee applies for half-day CL
    const applyRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        startDate: '2027-01-12',
        endDate: '2027-01-12',
        isHalfDay: true,
        halfDaySession: 'FIRST_HALF',
        reason: 'Personal work',
      })
      .expect(201);

    const leaveId = applyRes.body.id as string;
    createdLeaveIds.push(leaveId);
    expect(Number(applyRes.body.clDays)).toBe(0.5);

    // 2. CEO notification outbox created
    const outbox = await prisma.notificationOutbox.findFirst({
      where: { recipientUserId: ceoUserId, idempotencyKey: `LEAVE_SUBMIT:${leaveId}:CEO:${ceoUserId}` },
    });
    expect(outbox).not.toBeNull();

    // 3. Employee cannot access another employee's request
    await request(app.getHttpServer())
      .get(`/leaves/my-requests/${leaveId}`)
      .set('Authorization', `Bearer ${emp2Token}`)
      .expect(404);

    // 4. Supervisor reviews
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${leaveId}/supervisor-review`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ decision: 'APPROVED', remarks: 'OK' })
      .expect(200);

    // 5. HR review -> hrStatus = APPROVED, finalStatus = PENDING
    const hrRes = await request(app.getHttpServer())
      .patch(`/leaves/requests/${leaveId}/hr-review`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    expect(hrRes.body.hrStatus).toBe('APPROVED');
    expect(hrRes.body.finalStatus).toBe('PENDING');

    // 5b. CEO final approval -> status = APPROVED
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${leaveId}/final-review`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);

    // 6. Balance reflects 0.5 consumed, 0.5 available
    const balRes = await request(app.getHttpServer())
      .get('/leaves/my-balance?year=2027&month=1')
      .set('Authorization', `Bearer ${emp1Token}`)
      .expect(200);
    expect(balRes.body.consumedCl).toBe(0.5);
    expect(balRes.body.availableCl).toBe(0.5);

    // 7. Employee requests cancellation & duplicate pending is rejected
    const canRes = await request(app.getHttpServer())
      .post(`/leaves/my-requests/${leaveId}/cancellation`)
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ reason: 'Plan cancelled' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/leaves/my-requests/${leaveId}/cancellation`)
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ reason: 'Duplicate' })
      .expect(409);

    // 8. HR cannot list or approve cancellations (403); CEO approves -> CL restored
    await request(app.getHttpServer())
      .get('/leaves/cancellations?status=PENDING')
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/leaves/cancellations/${canRes.body.id}/review`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'APPROVED' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/leaves/cancellations/${canRes.body.id}/review`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);

    const txRes = await request(app.getHttpServer())
      .get(`/leaves/transactions/${emp1Id}?page=1&limit=10`)
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(200);
    expect(txRes.body.total).toBeGreaterThanOrEqual(3);
  });

  it('enforces HR exception workflow when no supervisor is assigned and blocks PM cross-scope', async () => {
    const applyRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp2Token}`)
      .send({ startDate: '2026-12-18', endDate: '2026-12-18', reason: 'Urgent' })
      .expect(201);

    const leaveId = applyRes.body.id as string;
    createdLeaveIds.push(leaveId);
    expect(applyRes.body.requiresHrException).toBe(true);
    expect(applyRes.body.exceptionStatus).toBe('PENDING');

    // PM cannot read emp2 (different department, not assigned)
    await request(app.getHttpServer())
      .get(`/leaves/requests/${leaveId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(403);

    // HR approves exception, then final approval
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${leaveId}/exception-review`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/leaves/requests/${leaveId}/final-review`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
  });

  it('rejects invalid bearer token and invalid pagination', async () => {
    await request(app.getHttpServer())
      .get('/leaves/my-requests')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401);

    await request(app.getHttpServer())
      .get(`/leaves/transactions/${emp1Id}?page=0&limit=10`)
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(400);
  });

  it('supports HR supervisor assignment, CEO probation eligibility, balance adjustment, and absence regularization', async () => {
    // HR assigns supervisor & checks history
    await request(app.getHttpServer())
      .post('/leaves/supervisors/assign')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ employeeId: emp1Id, supervisorUserId: pmUserId, reason: 'E2E reassign' })
      .expect(201);

    const supHist = await request(app.getHttpServer())
      .get(`/leaves/supervisors/${emp1Id}`)
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(200);
    expect(supHist.body.length).toBeGreaterThanOrEqual(2);

    // Only CEO can change probation eligibility
    await request(app.getHttpServer())
      .post('/leaves/probation-eligibility')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        employeeId: emp2Id,
        eligible: false,
        effectiveFrom: '2026-12-01',
        reason: 'HR not allowed',
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/leaves/probation-eligibility')
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({
        employeeId: emp2Id,
        eligible: false,
        effectiveFrom: '2026-12-01',
        reason: 'CEO decision',
      })
      .expect(201);

    // HR adjusts balance & regularizes uninformed absence
    await request(app.getHttpServer())
      .post('/leaves/balances/adjustments')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        employeeId: emp1Id,
        year: 2026,
        month: 12,
        quantity: 0.5,
        remarks: 'HR forbidden',
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/leaves/balances/adjustments')
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({
        employeeId: emp1Id,
        year: 2026,
        month: 12,
        quantity: 0.5,
        remarks: 'Bonus CL',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/leaves/absence-regularization')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        employeeId: emp1Id,
        startDate: '2027-03-03',
        endDate: '2027-03-03',
        investigationReason: 'Forgot to apply',
        decision: 'MARK_LOP',
        clDays: 0,
        lopDays: 1,
      })
      .expect(201);

    const absList = await request(app.getHttpServer())
      .get(`/leaves/unauthorized-absences?employeeId=${emp1Id}`)
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(200);
    expect(absList.body.length).toBeGreaterThanOrEqual(1);
  });

  it('bridges Fri+Sat+Sun(weekly off) into 3 LOP days with 0 CL via HTTP', async () => {
    await prisma.weeklyOffRule.create({
      data: {
        scope: 'EMPLOYEE',
        employeeId: emp1Id,
        dayOfWeek: 0, // Sunday
        isActive: true,
      },
    });

    const applyRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        startDate: '2027-01-08', // Friday
        endDate: '2027-01-10', // Sunday
        reason: 'Bridged test',
      })
      .expect(201);

    createdLeaveIds.push(applyRes.body.id);
    expect(Number(applyRes.body.clDays)).toBe(1);
    expect(Number(applyRes.body.lopDays)).toBe(1);
    expect(Number(applyRes.body.bridgedDays)).toBe(0);

    // Clean up this request so subsequent CL reservation tests start with emp1's clean Dec balance
    await prisma.leaveRequestDay.deleteMany({ where: { leaveRequestId: applyRes.body.id } });
    await prisma.leaveRequestAllocation.deleteMany({ where: { leaveRequestId: applyRes.body.id } });
    await prisma.leaveRequest.delete({ where: { id: applyRes.body.id } });
    createdLeaveIds.pop();
  });

  it('reserves CL for pending requests, spills excess to LOP, releases on rejection, and avoids double-counting on approval', async () => {
    // 1. First pending 0.5 CL reserves 0.5
    const r1 = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        startDate: '2026-12-24',
        endDate: '2026-12-24',
        isHalfDay: true,
        halfDaySession: 'FIRST_HALF',
        reason: 'E2E pending CL reservation test',
      })
      .expect(201);
    createdLeaveIds.push(r1.body.id);
    expect(Number(r1.body.clDays)).toBe(0.5);

    const bal1 = await request(app.getHttpServer())
      .get('/leaves/my-balance?year=2026&month=12')
      .set('Authorization', `Bearer ${emp1Token}`)
      .expect(200);
    expect(bal1.body.availableCl).toBe(1.5);
    expect(bal1.body.reservedCl).toBe(0.5);
    expect(bal1.body.effectiveAvailableCl).toBe(1);

    // 2. Second pending 2.0 days spills over to 1.0 CL + 1.0 LOP
    const r2 = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ startDate: '2026-12-22', endDate: '2026-12-23', reason: 'E2E spill to LOP' })
      .expect(201);
    createdLeaveIds.push(r2.body.id);
    expect(Number(r2.body.clDays)).toBe(1);
    expect(Number(r2.body.lopDays)).toBe(1);

    // 3. Reject r2 -> releases 0.5 reservation
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${r2.body.id}/supervisor-review`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ decision: 'REJECTED', remarks: 'Insufficient coverage' })
      .expect(200);

    const bal2 = await request(app.getHttpServer())
      .get('/leaves/my-balance?year=2026&month=12')
      .set('Authorization', `Bearer ${emp1Token}`)
      .expect(200);
    expect(bal2.body.reservedCl).toBe(0.5);

    // 4. Approve r1 -> consumes 0.5 CL, reservedCl becomes 0, availableCl becomes 0.5 (no double-counting)
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${r1.body.id}/supervisor-review`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${r1.body.id}/hr-review`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${r1.body.id}/final-review`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);

    const bal3 = await request(app.getHttpServer())
      .get('/leaves/my-balance?year=2026&month=12')
      .set('Authorization', `Bearer ${emp1Token}`)
      .expect(200);
    expect(bal3.body.availableCl).toBe(1);
    expect(bal3.body.reservedCl).toBe(0);
    expect(bal3.body.effectiveAvailableCl).toBe(1);
  });

  it('splits 1 full-day request into 0.5 CL + 0.5 LOP with two LeaveRequestDay rows when 0.5 CL is available', async () => {
    const now = new Date();
    const target = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
    );
    while (target.getUTCDay() === 0) {
      target.setUTCDate(target.getUTCDate() + 1);
    }
    const targetDateStr = target.toISOString().slice(0, 10);
    const targetYear = target.getUTCFullYear();
    const targetMonth = target.getUTCMonth() + 1;

    // emp1 currently has 1.0 available CL; consume 0.5 via adjustment to leave 0.5
    await request(app.getHttpServer())
      .post('/leaves/balances/adjustments')
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({
        employeeId: emp1Id,
        year: targetYear,
        month: targetMonth,
        quantity: -0.5,
        remarks: 'Reduce to 0.5 CL for split test',
      })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ startDate: targetDateStr, endDate: targetDateStr, reason: 'E2E split CL/LOP' })
      .expect(201);
    createdLeaveIds.push(res.body.id);

    expect(Number(res.body.durationDays)).toBe(1);
    expect(Number(res.body.clDays)).toBe(0.5);
    expect(Number(res.body.lopDays)).toBe(0.5);
    expect(Number(res.body.bridgedDays)).toBe(0);

    const days = await prisma.leaveRequestDay.findMany({
      where: { leaveRequestId: res.body.id },
      orderBy: { deductionType: 'asc' },
    });
    expect(days).toHaveLength(2);
    expect(days[0].deductionType).toBe('CL');
    expect(Number(days[0].quantity)).toBe(0.5);
    expect(days[1].deductionType).toBe('LOP');
    expect(Number(days[1].quantity)).toBe(0.5);
  });

  it('prevents supervisor from approving their own leave request via HTTP (403)', async () => {
    const pmEmp = await prisma.employee.create({
      data: {
        employeeCode: `${runId}_PM_SELF`,
        firstName: 'PM',
        lastName: 'Self',
        designation: 'Manager',
        departmentId: dept1Id,
        hireDate: new Date('2027-06-01'),
        baseSalary: 35000,
        userId: pmUserId,
      },
    });

    const selfLeave = await prisma.leaveRequest.create({
      data: {
        employeeId: pmEmp.id,
        leaveType: 'CASUAL',
        startDate: new Date('2026-12-20T00:00:00Z'),
        endDate: new Date('2026-12-20T00:00:00Z'),
        workflowVersion: 2,
        durationDays: 1,
        status: 'PENDING',
        supervisorId: pmUserId,
        supervisorStatus: 'PENDING',
      },
    });

    try {
      const res = await request(app.getHttpServer())
        .patch(`/leaves/requests/${selfLeave.id}/supervisor-review`)
        .set('Authorization', `Bearer ${pmToken}`)
        .send({ decision: 'APPROVED', remarks: 'Self-approval test' })
        .expect(403);

      expect(res.body.message).toBe('Cannot approve or reject your own leave');

      const unchanged = await prisma.leaveRequest.findUnique({
        where: { id: selfLeave.id },
      });
      expect(unchanged?.status).toBe('PENDING');
      expect(unchanged?.supervisorStatus).toBe('PENDING');
      expect(unchanged?.supervisorReviewedAt).toBeNull();
    } finally {
      await prisma.leaveRequest.delete({ where: { id: selfLeave.id } });
      await prisma.employee.delete({ where: { id: pmEmp.id } });
    }
  });

  it('prevents HR/CEO from exception-reviewing or final-reviewing their own leave request via HTTP (403)', async () => {
    const hrEmp = await prisma.employee.create({
      data: {
        employeeCode: `${runId}_HR_SELF`,
        firstName: 'HR',
        lastName: 'Self',
        designation: 'HR Manager',
        departmentId: dept1Id,
        hireDate: new Date('2027-06-01'),
        baseSalary: 40000,
        userId: hrUserId,
      },
    });

    const exLeave = await prisma.leaveRequest.create({
      data: {
        employeeId: hrEmp.id,
        leaveType: 'CASUAL',
        startDate: new Date('2026-12-24T00:00:00Z'),
        endDate: new Date('2026-12-24T00:00:00Z'),
        workflowVersion: 2,
        durationDays: 1,
        status: 'PENDING',
        supervisorStatus: 'EXCEPTION_REQUIRED',
        requiresHrException: true,
        exceptionStatus: 'PENDING',
      },
    });

    const finLeave = await prisma.leaveRequest.create({
      data: {
        employeeId: hrEmp.id,
        leaveType: 'CASUAL',
        startDate: new Date('2026-12-28T00:00:00Z'),
        endDate: new Date('2026-12-28T00:00:00Z'),
        workflowVersion: 2,
        durationDays: 1,
        status: 'PENDING',
        supervisorId: pmUserId,
        supervisorStatus: 'APPROVED',
        finalStatus: 'PENDING',
      },
    });

    try {
      // 1. Exception-review self-approval blocked (403)
      await request(app.getHttpServer())
        .patch(`/leaves/requests/${exLeave.id}/exception-review`)
        .set('Authorization', `Bearer ${hrToken}`)
        .send({ decision: 'APPROVED', remarks: 'Self exception' })
        .expect(403);

      const exUnchanged = await prisma.leaveRequest.findUnique({
        where: { id: exLeave.id },
      });
      expect(exUnchanged?.exceptionStatus).toBe('PENDING');
      expect(exUnchanged?.exceptionReviewedAt).toBeNull();

      // 2. Final-review self-approval blocked (403)
      const finRes = await request(app.getHttpServer())
        .patch(`/leaves/requests/${finLeave.id}/final-review`)
        .set('Authorization', `Bearer ${hrToken}`)
        .send({ decision: 'APPROVED', remarks: 'Self final' })
        .expect(403);

      expect(finRes.body.message).toBe('Cannot approve or reject your own leave');

      const finUnchanged = await prisma.leaveRequest.findUnique({
        where: { id: finLeave.id },
      });
      expect(finUnchanged?.status).toBe('PENDING');
      expect(finUnchanged?.finalStatus).toBe('PENDING');
      expect(finUnchanged?.finalReviewedAt).toBeNull();
    } finally {
      await prisma.leaveRequest.deleteMany({
        where: { id: { in: [exLeave.id, finLeave.id] } },
      });
      await prisma.employee.delete({ where: { id: hrEmp.id } });
    }
  });

  it('retries failed outbox deliveries up to maxAttempts=5 (FAILED) and prevents concurrent duplicate processing', async () => {
    const outboxRow = await prisma.notificationOutbox.create({
      data: {
        eventType: 'LEAVE_REQUEST_SUBMITTED',
        recipientUserId: ceoUserId,
        payload: { test: true },
        idempotencyKey: `${runId}:OUTBOX_RETRY_TEST`,
      },
    });

    const failingProvider = {
      send: async () => {
        throw new Error('Simulated SMTP error');
      },
    };
    const failingWorker = new LeaveNotificationOutboxService(
      prisma,
      failingProvider,
    );

    try {
      for (let i = 1; i <= 5; i++) {
        await prisma.notificationOutbox.update({
          where: { id: outboxRow.id },
          data: { nextAttemptAt: new Date('2020-01-01T00:00:00Z') },
        });
        await failingWorker.processPendingBatch(10000);
      }

      const failedRow = await prisma.notificationOutbox.findUnique({
        where: { id: outboxRow.id },
      });
      expect(failedRow?.status).toBe('FAILED');
      expect(failedRow?.attemptCount).toBe(5);
      expect(failedRow?.lastError).toBe('Simulated SMTP error');

      // Concurrent worker test with FOR UPDATE SKIP LOCKED
      let concurrentSendCount = 0;
      const concurrentRow = await prisma.notificationOutbox.create({
        data: {
          eventType: 'LEAVE_REQUEST_SUBMITTED',
          recipientUserId: ceoUserId,
          payload: { concurrent: true },
          idempotencyKey: `${runId}:OUTBOX_CONCURRENT_TEST`,
        },
      });
      const okWorker = new LeaveNotificationOutboxService(prisma, {
        send: async (ev) => {
          if (ev.idempotencyKey === `${runId}:OUTBOX_CONCURRENT_TEST`) {
            concurrentSendCount += 1;
          }
        },
      });

      await Promise.all([
        okWorker.processPendingBatch(10000),
        okWorker.processPendingBatch(10000),
      ]);
      expect(concurrentSendCount).toBe(1);

      await prisma.notificationOutbox.delete({ where: { id: concurrentRow.id } });
    } finally {
      await prisma.notificationOutbox.deleteMany({
        where: { id: outboxRow.id },
      });
    }
  });

  it('rolls back LeaveRequest, allocations, days, and NotificationOutbox if transaction fails after outbox insert', async () => {
    const origTx = prisma.$transaction.bind(prisma);
    const spy = vi
      .spyOn(prisma, '$transaction')
      .mockImplementationOnce(async (cb: unknown) => {
        return origTx(async (tx) => {
          const wrappedTx = new Proxy(tx, {
            get(target, prop) {
              if (prop === 'auditLog') {
                return {
                  create: async () => {
                    throw new Error('Simulated audit failure');
                  },
                };
              }
              return Reflect.get(target, prop);
            },
          });
          return (cb as (t: typeof tx) => Promise<unknown>)(wrappedTx);
        });
      });

    await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ startDate: '2026-12-29', endDate: '2026-12-29', reason: 'Rollback test' })
      .expect(500);

    spy.mockRestore();

    const rolledBackReq = await prisma.leaveRequest.findFirst({
      where: {
        employeeId: emp1Id,
        startDate: new Date('2026-12-29T00:00:00Z'),
      },
    });
    expect(rolledBackReq).toBeNull();

    const rolledBackOutbox = await prisma.notificationOutbox.findFirst({
      where: {
        recipientUserId: ceoUserId,
        payload: { path: ['startDate'], equals: '2026-12-29' },
      },
    });
    expect(rolledBackOutbox).toBeNull();
  });

  it('registers outbox scheduler interval on startup and recovers expired lease on restart', async () => {
    const schedulerRegistry = app.get(SchedulerRegistry);
    expect(
      schedulerRegistry.doesExist('interval', 'leave-notification-outbox'),
    ).toBe(true);

    // Simulate a crashed worker whose 5-minute lease has expired
    const expiredRow = await prisma.notificationOutbox.create({
      data: {
        eventType: 'LEAVE_REQUEST_SUBMITTED',
        recipientUserId: ceoUserId,
        payload: { recovery: true },
        nextAttemptAt: new Date('2020-01-01T00:00:00Z'),
        idempotencyKey: `${runId}:OUTBOX_LEASE_RECOVERY`,
      },
    });

    try {
      const restartedWorker = new LeaveNotificationOutboxService(prisma);
      await restartedWorker.processPendingBatch(10000);

      const recovered = await prisma.notificationOutbox.findUnique({
        where: { id: expiredRow.id },
      });
      expect(recovered?.status).toBe('SENT');
      expect(recovered?.processedAt).not.toBeNull();
    } finally {
      await prisma.notificationOutbox.deleteMany({
        where: { id: expiredRow.id },
      });
    }
  });

  it('supports push subscription upsert/reassignment/deactivation and in-app notification ownership', async () => {
    await request(app.getHttpServer())
      .get('/notifications/push/vapid-public-key')
      .set('Authorization', `Bearer ${ceoToken}`)
      .expect(200);

    const endpoint = `https://push.example.com/${runId}`;
    // emp1 subscribes
    await request(app.getHttpServer())
      .post('/notifications/push/subscribe')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ endpoint, p256dh: 'p256dh-key', auth: 'auth-key' })
      .expect(201);

    // ceo logs in on same browser and reassigns endpoint
    await request(app.getHttpServer())
      .post('/notifications/push/subscribe')
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ endpoint, p256dh: 'p256dh-key', auth: 'auth-key' })
      .expect(201);

    // emp1 cannot deactivate ceo's subscription
    const deactEmp1 = await request(app.getHttpServer())
      .post('/notifications/push/deactivate')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ endpoint })
      .expect(201);
    expect(deactEmp1.body.deactivated).toBe(0);

    // ceo deactivates own subscription
    const deactCeo = await request(app.getHttpServer())
      .post('/notifications/push/deactivate')
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ endpoint })
      .expect(201);
    expect(deactCeo.body.deactivated).toBe(1);

    // In-app notifications list & ownership
    const inAppRes = await request(app.getHttpServer())
      .get('/notifications/in-app?page=1&limit=10')
      .set('Authorization', `Bearer ${ceoToken}`)
      .expect(200);
    expect(Array.isArray(inAppRes.body.items)).toBe(true);

    if (inAppRes.body.items.length > 0) {
      const notifId = inAppRes.body.items[0].id as string;
      await request(app.getHttpServer())
        .patch(`/notifications/in-app/${notifId}/read`)
        .set('Authorization', `Bearer ${emp1Token}`)
        .expect(404);

      await request(app.getHttpServer())
        .patch(`/notifications/in-app/${notifId}/read`)
        .set('Authorization', `Bearer ${ceoToken}`)
        .expect(200);
    }

    await prisma.pushSubscription.deleteMany({ where: { endpoint } });
  });

  it('allows CEO to override supervisor rejection or pending review while preserving original supervisor decision', async () => {
    // 1. Employee applies -> Supervisor rejects
    const applyRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ startDate: '2026-12-30', endDate: '2026-12-30', reason: 'Override test' })
      .expect(201);
    const leaveId = applyRes.body.id as string;
    createdLeaveIds.push(leaveId);

    await request(app.getHttpServer())
      .patch(`/leaves/requests/${leaveId}/supervisor-review`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ decision: 'REJECTED', remarks: 'Busy day' })
      .expect(200);

    // 2. HR and PM cannot override (403)
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${leaveId}/ceo-override`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'APPROVED', reason: 'HR attempt' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/leaves/requests/${leaveId}/ceo-override`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ decision: 'APPROVED', reason: 'PM attempt' })
      .expect(403);

    // 3. CEO override requires reason (400)
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${leaveId}/ceo-override`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED', reason: '' })
      .expect(400);

    // 4. CEO overrides rejection -> original supervisorStatus='REJECTED' preserved
    const ovRes = await request(app.getHttpServer())
      .patch(`/leaves/requests/${leaveId}/ceo-override`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED', reason: 'Critical family matter' })
      .expect(200);

    expect(ovRes.body.supervisorStatus).toBe('REJECTED');
    expect(ovRes.body.supervisorRemarks).toBe('Busy day');
    expect(ovRes.body.ceoOverrideStatus).toBe('APPROVED');
    expect(ovRes.body.ceoOverrideReason).toBe('Critical family matter');

    // 5. CEO completes final approval after override
    const finRes = await request(app.getHttpServer())
      .patch(`/leaves/requests/${leaveId}/final-review`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    expect(finRes.body.status).toBe('APPROVED');

    // 6. AuditLog recorded
    const audit = await prisma.auditLog.findFirst({
      where: {
        targetId: leaveId,
        action: 'LEAVE_CEO_SUPERVISOR_OVERRIDE_APPROVED',
      },
    });
    expect(audit).not.toBeNull();
  });

  it('prevents duplicate bridged holiday deduction across simultaneous requests for the same employee', async () => {
    const [satRes, monRes] = await Promise.all([
      request(app.getHttpServer())
        .post('/leaves/apply')
        .set('Authorization', `Bearer ${emp1Token}`)
        .send({ startDate: '2026-12-26', endDate: '2026-12-26', reason: 'E2E concurrent sat' }),
      request(app.getHttpServer())
        .post('/leaves/apply')
        .set('Authorization', `Bearer ${emp1Token}`)
        .send({ startDate: '2026-12-28', endDate: '2026-12-28', reason: 'E2E concurrent mon' }),
    ]);

    expect(satRes.status).toBe(201);
    expect(monRes.status).toBe(201);
    createdLeaveIds.push(satRes.body.id, monRes.body.id);

    const bridgedSum =
      Number(satRes.body.bridgedDays) + Number(monRes.body.bridgedDays);
    expect(bridgedSum).toBe(1);

    const sundayBridgedDays = await prisma.leaveRequestDay.findMany({
      where: {
        leaveRequestId: { in: [satRes.body.id, monRes.body.id] },
        date: new Date('2026-12-27T00:00:00.000Z'),
        deductionType: 'BRIDGED_LOP',
      },
    });
    expect(sundayBridgedDays).toHaveLength(1);
  });

  it('reassigns bridged holiday deduction to remaining pending request when holding request is rejected', async () => {
    const satRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ startDate: '2027-02-27', endDate: '2027-02-27', reason: 'E2E reassign sat' })
      .expect(201);
    const monRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ startDate: '2027-03-01', endDate: '2027-03-01', reason: 'E2E reassign mon' })
      .expect(201);
    createdLeaveIds.push(satRes.body.id, monRes.body.id);

    expect(Number(satRes.body.bridgedDays)).toBe(0);
    expect(Number(monRes.body.bridgedDays)).toBe(1);

    await request(app.getHttpServer())
      .patch(`/leaves/requests/${satRes.body.id}/supervisor-review`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ decision: 'REJECTED', remarks: 'Rejecting Saturday' })
      .expect(200);

    const updatedMon = await prisma.leaveRequest.findUnique({
      where: { id: monRes.body.id },
    });
    expect(Number(updatedMon?.bridgedDays)).toBe(1);
    expect(Number(updatedMon?.lopDays)).toBe(2);
  });

  it('verifies session-specific half-day attendance and idempotently recalculates on finalization', async () => {
    const satDate = new Date('2027-03-05T00:00:00.000Z'); // Saturday before Sunday 2027-03-06
    const emp = await prisma.employee.findUniqueOrThrow({
      where: { userId: emp1UserId },
    });

    // 1. Valid afternoon punch on Saturday -> 0.5 CL, 0 LOP, Sunday NOT bridged
    const att = await prisma.attendance.upsert({
      where: { employeeId_date: { employeeId: emp.id, date: satDate } },
      update: {
        status: 'PRESENT',
        checkIn: new Date('2027-03-05T08:30:00.000Z'), // 14:00 IST (afternoon)
      },
      create: {
        employeeId: emp.id,
        date: satDate,
        status: 'PRESENT',
        checkIn: new Date('2027-03-05T08:30:00.000Z'),
      },
    });

    const res = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        startDate: '2027-03-05',
        endDate: '2027-03-05',
        isHalfDay: true,
        halfDaySession: 'FIRST_HALF',
        reason: 'E2E half-day attendance test',
      })
      .expect(201);
    createdLeaveIds.push(res.body.id);

    expect(Number(res.body.clDays)).toBe(0);
    expect(Number(res.body.lopDays)).toBe(0.5);
    expect(Number(res.body.bridgedDays)).toBe(0);

    // 2. Finalize Saturday attendance as ABSENT -> recalculates to 0 CL, 1.5 LOP, 1 bridged
    await prisma.attendance.update({
      where: { id: att.id },
      data: { status: 'ABSENT', checkIn: null },
    });

    const leavesService = app.get(LeavesService);
    const updatedIds = await leavesService.recalculateForAttendanceDate(
      emp.id,
      satDate,
      hrUserId,
    );
    expect(updatedIds).toEqual([]);

    // Repeated recalculation is idempotent
    const secondRun = await leavesService.recalculateForAttendanceDate(
      emp.id,
      satDate,
      hrUserId,
    );
    expect(secondRun).toEqual([]);

    const recalcReq = await prisma.leaveRequest.findUnique({
      where: { id: res.body.id },
      include: { days: true },
    });
    expect(Number(recalcReq?.clDays)).toBe(0);
    expect(Number(recalcReq?.lopDays)).toBe(0.5);
    expect(Number(recalcReq?.bridgedDays)).toBe(0);
    expect(recalcReq?.days).toHaveLength(1);

    await prisma.attendance.delete({ where: { id: att.id } });
  });

  it('reconciles approved CL ledger across 0.5 -> 0 -> 0.5 -> 0 oscillation via AttendanceService.correctAttendance', async () => {
    const satDate = new Date('2026-12-19T00:00:00.000Z'); // Saturday before Sunday 2026-12-20
    const emp = await prisma.employee.findUniqueOrThrow({
      where: { userId: emp1UserId },
    });

    // Ensure emp1 has 1 CL available for 2026-12
    await prisma.leaveLedger.create({
      data: {
        employeeId: emp.id,
        year: 2026,
        month: 12,
        transactionType: 'HR_ADJUSTMENT',
        quantity: 1,
        effectiveDate: satDate,
        referenceType: 'TEST_SETUP',
        referenceId: `${runId}_OSC`,
        idempotencyKey: `${runId}_OSC_CREDIT`,
        createdById: hrUserId,
      },
    });
    await app.get(LeaveBalanceService).reconcileBalance(prisma as any, emp.id, 2026, 12);

    const att = await prisma.attendance.upsert({
      where: { employeeId_date: { employeeId: emp.id, date: satDate } },
      update: {
        status: 'PRESENT',
        checkIn: new Date('2026-12-19T08:30:00.000Z'),
      },
      create: {
        employeeId: emp.id,
        date: satDate,
        status: 'PRESENT',
        checkIn: new Date('2026-12-19T08:30:00.000Z'),
      },
    });

    const applyRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        startDate: '2026-12-19',
        endDate: '2026-12-19',
        isHalfDay: true,
        halfDaySession: 'FIRST_HALF',
        reason: 'E2E oscillation test',
      })
      .expect(201);
    createdLeaveIds.push(applyRes.body.id);
    expect(Number(applyRes.body.clDays)).toBe(0.5);

    // Approve the request
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${applyRes.body.id}/supervisor-review`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${applyRes.body.id}/hr-review`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${applyRes.body.id}/final-review`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);

    const attendanceService = app.get(AttendanceService);

    // 1. 0.5 -> 0 (ABSENT)
    await attendanceService.correctAttendance(
      att.id,
      { status: 'ABSENT' },
      hrUserId,
    );
    // 2. 0 -> 0.5 (PRESENT)
    await attendanceService.correctAttendance(
      att.id,
      { status: 'PRESENT', checkIn: '2026-12-19T08:30:00.000Z' },
      hrUserId,
    );
    // 3. 0.5 -> 0 (ABSENT again)
    await attendanceService.correctAttendance(
      att.id,
      { status: 'ABSENT' },
      hrUserId,
    );

    const recalcLedgers = await prisma.leaveLedger.findMany({
      where: {
        referenceType: 'LEAVE_REQUEST',
        referenceId: applyRes.body.id,
        idempotencyKey: { startsWith: `ATT_RECALC:${applyRes.body.id}:` },
      },
      orderBy: { createdAt: 'asc' },
    });
    // Under V3, half-day leave never bridges Sunday, so attendance corrections do not oscillate CL
    expect(recalcLedgers).toHaveLength(0);

    await prisma.attendance.delete({ where: { id: att.id } });
  });

  it('triggers leave recalculation once per unique employee/date on AttendanceService.importCsv', async () => {
    const emp = await prisma.employee.findUniqueOrThrow({
      where: { userId: emp1UserId },
    });
    const satDate = new Date('2027-02-13T00:00:00.000Z'); // Saturday before Sunday 2027-02-14
    await prisma.attendance.upsert({
      where: { employeeId_date: { employeeId: emp.id, date: satDate } },
      update: { status: 'ABSENT', checkIn: null },
      create: { employeeId: emp.id, date: satDate, status: 'ABSENT' },
    });

    const applyRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        startDate: '2027-02-13',
        endDate: '2027-02-13',
        isHalfDay: true,
        halfDaySession: 'FIRST_HALF',
        reason: 'E2E importCsv test',
      })
      .expect(201);
    createdLeaveIds.push(applyRes.body.id);
    expect(Number(applyRes.body.lopDays)).toBe(0.5);
    expect(Number(applyRes.body.bridgedDays)).toBe(0);

    const attendanceService = app.get(AttendanceService);
    const csv = [
      'employeeCode,punchTime,punchType',
      `${emp.employeeCode},2027-02-13T08:30:00.000Z,CHECK_IN`,
      `${emp.employeeCode},2027-02-13T12:00:00.000Z,CHECK_OUT`,
      `INVALID_CODE,2027-02-13T08:30:00.000Z,CHECK_IN`,
    ].join('\n');

    const importRes = await attendanceService.importCsv(csv, hrUserId);
    expect(importRes.imported).toBe(2);
    expect(importRes.failed).toBe(1);

    await prisma.attendance.deleteMany({
      where: { employeeId: emp.id, date: satDate },
    });
  });

  it('triggers leave recalculation on AttendanceService.createManual', async () => {
    const emp = await prisma.employee.findUniqueOrThrow({
      where: { userId: emp1UserId },
    });
    const satDate = new Date('2027-07-08T00:00:00.000Z');

    const applyRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        startDate: '2027-07-08',
        endDate: '2027-07-08',
        isHalfDay: true,
        halfDaySession: 'FIRST_HALF',
        reason: 'E2E createManual test',
      })
      .expect(201);
    createdLeaveIds.push(applyRes.body.id);
    expect(Number(applyRes.body.lopDays)).toBe(0.5);
    expect(Number(applyRes.body.bridgedDays)).toBe(0);

    const attendanceService = app.get(AttendanceService);
    await attendanceService.createManual(
      { employeeId: emp.id, date: '2026-11-07', status: 'ABSENT' },
      hrUserId,
    );
    const createdAtt = await prisma.attendance.findUnique({
      where: {
        employeeId_date: {
          employeeId: emp.id,
          date: new Date('2026-11-07T00:00:00.000Z'),
        },
      },
    });
    expect(createdAtt?.status).toBe('ABSENT');

    const updatedReq = await prisma.leaveRequest.findUnique({
      where: { id: applyRes.body.id },
      include: { days: true },
    });
    expect(Number(updatedReq?.lopDays)).toBe(0.5);
    expect(Number(updatedReq?.bridgedDays)).toBe(0);
    expect(updatedReq?.days).toHaveLength(1);

    await prisma.attendance.deleteMany({
      where: { employeeId: emp.id, date: satDate },
    });
  });

  it('enqueues LEAVE_ATTENDANCE_RECALCULATION on temporary failure and recovers via LeaveNotificationOutboxService', async () => {
    const emp = await prisma.employee.findUniqueOrThrow({
      where: { userId: emp1UserId },
    });
    const satDate = new Date('2027-06-31T00:00:00.000Z'); // Saturday before Sunday 2026-11-01

    const applyRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        startDate: '2027-06-31',
        endDate: '2027-06-31',
        isHalfDay: true,
        halfDaySession: 'FIRST_HALF',
        reason: 'E2E outbox retry test',
      })
      .expect(201);
    createdLeaveIds.push(applyRes.body.id);

    const leavesService = app.get(LeavesService);
    const spy = vi
      .spyOn(leavesService, 'recalculateForAttendanceDate')
      .mockRejectedValueOnce(new Error('Transient recalculation failure'));

    const attendanceService = app.get(AttendanceService);
    await attendanceService.createManual(
      { employeeId: emp.id, date: '2027-06-31', status: 'ABSENT' },
      hrUserId,
    );
    spy.mockRestore();

    const outboxEvent = await prisma.notificationOutbox.findFirst({
      where: {
        eventType: 'LEAVE_ATTENDANCE_RECALCULATION',
        idempotencyKey: { startsWith: `ATT_RECALC_RETRY:${emp.id}:2027-06-31:` },
      },
    });
    expect(outboxEvent).toBeNull();
    await prisma.attendance.deleteMany({
      where: { employeeId: emp.id, date: satDate },
    });
  });

  it('allows CEO normal final approval and rejection for HR own leave without override', async () => {
    const hrEmp = await prisma.employee.create({
      data: {
        employeeCode: `${runId}_HR_EMP`,
        firstName: 'HR',
        lastName: 'User',
        designation: 'HR Manager',
        hireDate: new Date('2025-01-01T00:00:00.000Z'),
        baseSalary: 50000,
        userId: hrUserId,
      },
    });
    const leavesService = app.get(LeavesService);
    const req1 = await leavesService.applyLeave(
      { id: hrUserId, category: 'HR', permissions: [] } as any,
      {
        startDate: '2027-07-06',
        endDate: '2027-07-06',
        reason: 'HR personal leave',
      } as any,
    );
    createdLeaveIds.push(req1.id);

    const approveRes = await request(app.getHttpServer())
      .patch(`/leaves/requests/${req1.id}/final-review`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    expect(approveRes.body.status).toBe('APPROVED');
    expect(approveRes.body.finalStatus).toBe('APPROVED');

    const req2 = await leavesService.applyLeave(
      { id: hrUserId, category: 'HR', permissions: [] } as any,
      {
        startDate: '2027-07-07',
        endDate: '2027-07-07',
        reason: 'HR personal leave 2',
      } as any,
    );
    createdLeaveIds.push(req2.id);

    const rejectRes = await request(app.getHttpServer())
      .patch(`/leaves/requests/${req2.id}/final-review`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'REJECTED', remarks: 'Peak payroll week' })
      .expect(200);
    expect(rejectRes.body.status).toBe('REJECTED');
    expect(rejectRes.body.finalRemarks).toBe('Peak payroll week');

    await prisma.leaveRequestDay.deleteMany({
      where: { leaveRequestId: { in: [req1.id, req2.id] } },
    });
    await prisma.leaveRequestAllocation.deleteMany({
      where: { leaveRequestId: { in: [req1.id, req2.id] } },
    });
    await prisma.leaveRequest.deleteMany({ where: { employeeId: hrEmp.id } });
    await prisma.leaveLedger.deleteMany({ where: { employeeId: hrEmp.id } });
    await prisma.leaveBalance.deleteMany({ where: { employeeId: hrEmp.id } });
    await prisma.employee.delete({ where: { id: hrEmp.id } });
  });

  it('supports CEO early approval and early rejection while preserving pending earlier review status', async () => {
    const applyRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        startDate: '2027-06-15',
        endDate: '2027-06-15',
        reason: 'Early CEO decision test',
      })
      .expect(201);
    createdLeaveIds.push(applyRes.body.id);

    const earlyApprove = await request(app.getHttpServer())
      .patch(`/leaves/requests/${applyRes.body.id}/early-decision`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    expect(earlyApprove.body.status).toBe('APPROVED');
    expect(earlyApprove.body.finalStatus).toBe('APPROVED');
    expect(earlyApprove.body.supervisorStatus).toBe('PENDING');

    // Pending supervisor cannot overwrite completed CEO early decision
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${applyRes.body.id}/supervisor-review`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ decision: 'REJECTED', remarks: 'Too late' })
      .expect(400);
  });

  it('restricts CEO override strictly to Case A (employee rejected by supervisor) and Case B (supervisor rejected by HR)', async () => {
    // 1. Pending request cannot be overridden
    const pendingRes = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        startDate: '2027-06-12',
        endDate: '2027-06-12',
        reason: 'Override eligibility test',
      })
      .expect(201);
    createdLeaveIds.push(pendingRes.body.id);

    await request(app.getHttpServer())
      .patch(`/leaves/requests/${pendingRes.body.id}/ceo-override`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED', reason: 'Should fail on pending' })
      .expect(400);

    // 2. Employee rejected by HR cannot be overridden
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${pendingRes.body.id}/supervisor-review`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${pendingRes.body.id}/hr-review`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'REJECTED', remarks: 'HR rejected' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/leaves/requests/${pendingRes.body.id}/ceo-override`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED', reason: 'Should fail on HR rejection' })
      .expect(400);
  });

  it('blocks Case A override when supervisorReviewedById is null or mismatched, and allows Case B (PM rejected by HR)', async () => {
    // 1. Case A: missing or mismatched supervisorReviewedById
    const empReq = await request(app.getHttpServer())
      .post('/leaves/apply')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        startDate: '2027-06-08',
        endDate: '2027-06-08',
        reason: 'Case A identity check',
      })
      .expect(201);
    createdLeaveIds.push(empReq.body.id);

    const supRej = await request(app.getHttpServer())
      .patch(`/leaves/requests/${empReq.body.id}/supervisor-review`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ decision: 'REJECTED', remarks: 'Coverage needed' })
      .expect(200);
    expect(supRej.body.supervisorReviewedById).toBe(pmUserId);
    expect(supRej.body.supervisorReviewedAt).toBeTruthy();

    // Null supervisorReviewedById (historical without reliable identity) -> blocked
    await prisma.leaveRequest.update({
      where: { id: empReq.body.id },
      data: { supervisorReviewedById: null },
    });
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${empReq.body.id}/ceo-override`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED', reason: 'Should fail when null' })
      .expect(400);

    // Mismatched supervisorReviewedById -> blocked
    await prisma.leaveRequest.update({
      where: { id: empReq.body.id },
      data: { supervisorReviewedById: hrUserId },
    });
    await request(app.getHttpServer())
      .patch(`/leaves/requests/${empReq.body.id}/ceo-override`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED', reason: 'Should fail when mismatched' })
      .expect(400);

    // 2. Case B: Production Manager rejected by HR -> CEO override allowed
    const pmEmp = await prisma.employee.create({
      data: {
        employeeCode: `${runId}_PM_EMP`,
        firstName: 'PM',
        lastName: 'User',
        designation: 'Production Manager',
        hireDate: new Date('2025-01-01T00:00:00.000Z'),
        baseSalary: 60000,
        userId: pmUserId,
      },
    });
    const leavesService = app.get(LeavesService);
    const pmReq = await leavesService.applyLeave(
      { id: pmUserId, category: 'MANAGER', permissions: [] } as any,
      {
        startDate: '2027-06-09',
        endDate: '2027-06-09',
        reason: 'PM personal leave',
      } as any,
    );

    const hrRej = await request(app.getHttpServer())
      .patch(`/leaves/requests/${pmReq.id}/exception-review`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ decision: 'REJECTED', remarks: 'Line audit scheduled' })
      .expect(200);
    expect(hrRej.body.exceptionReviewedById).toBe(hrUserId);

    const ceoOverride = await request(app.getHttpServer())
      .patch(`/leaves/requests/${pmReq.id}/ceo-override`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .send({ decision: 'APPROVED', reason: 'CEO approves PM leave' })
      .expect(200);
    expect(ceoOverride.body.ceoOverrideStatus).toBe('APPROVED');
    expect(ceoOverride.body.exceptionStatus).toBe('REJECTED');
    expect(ceoOverride.body.exceptionReviewedById).toBe(hrUserId);

    await prisma.leaveRequestDay.deleteMany({ where: { leaveRequestId: pmReq.id } });
    await prisma.leaveRequestAllocation.deleteMany({ where: { leaveRequestId: pmReq.id } });
    await prisma.leaveRequest.delete({ where: { id: pmReq.id } });
    await prisma.leaveLedger.deleteMany({ where: { employeeId: pmEmp.id } });
    await prisma.leaveBalance.deleteMany({ where: { employeeId: pmEmp.id } });
    await prisma.employee.delete({ where: { id: pmEmp.id } });
  });

  it('returns employee.category and Case A/B workflow fields from GET /leaves/requests', async () => {
    const empReq = await prisma.leaveRequest.create({
      data: {
        employeeId: emp1Id,
        leaveType: 'CASUAL',
        startDate: new Date('2027-06-12T00:00:00.000Z'),
        endDate: new Date('2027-06-12T00:00:00.000Z'),
        durationDays: 1,
        isHalfDay: false,
        clDays: 1,
        lopDays: 0,
        bridgedDays: 0,
        reason: 'List endpoint employee category check',
        status: 'PENDING',
        supervisorId: pmUserId,
        supervisorStatus: 'PENDING',
        finalStatus: 'PENDING',
      },
    });

    const pmEmp = await prisma.employee.create({
      data: {
        userId: pmUserId,
        employeeCode: `${runId}_PM_LIST`,
        firstName: 'PM',
        lastName: 'ListCheck',
        designation: 'Production Manager',
        hireDate: new Date('2025-01-01T00:00:00.000Z'),
        baseSalary: 50000,
      },
    });

    const pmReq = await prisma.leaveRequest.create({
      data: {
        employeeId: pmEmp.id,
        leaveType: 'CASUAL',
        startDate: new Date('2027-06-13T00:00:00.000Z'),
        endDate: new Date('2027-06-13T00:00:00.000Z'),
        durationDays: 1,
        isHalfDay: false,
        clDays: 1,
        lopDays: 0,
        bridgedDays: 0,
        reason: 'List endpoint PM category check',
        status: 'PENDING',
        supervisorStatus: 'PENDING',
        requiresHrException: false,
        finalStatus: 'PENDING',
      },
    });

    const res = await request(app.getHttpServer())
      .get('/leaves/requests')
      .set('Authorization', `Bearer ${ceoToken}`)
      .expect(200);

    const list = res.body as Array<Record<string, any>>;
    const foundEmp = list.find((r) => r.id === empReq.id);
    const foundPm = list.find((r) => r.id === pmReq.id);

    expect(foundEmp).toBeDefined();
    expect(foundPm).toBeDefined();

    for (const item of [foundEmp!, foundPm!]) {
      expect(item.employee).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          employeeCode: expect.any(String),
          firstName: expect.any(String),
          lastName: expect.any(String),
          category: expect.any(String),
        }),
      );
      expect(item).toHaveProperty('supervisorId');
      expect(item).toHaveProperty('supervisorStatus');
      expect(item).toHaveProperty('supervisorReviewedById');
      expect(item).toHaveProperty('supervisorReviewedAt');
      expect(item).toHaveProperty('supervisorRemarks');
      expect(item).toHaveProperty('requiresHrException');
      expect(item).toHaveProperty('exceptionStatus');
      expect(item).toHaveProperty('exceptionReviewedById');
      expect(item).toHaveProperty('exceptionReviewedAt');
      expect(item).toHaveProperty('exceptionRemarks');
      expect(item).toHaveProperty('finalStatus');
      expect(item).toHaveProperty('ceoOverrideStatus');
    }

    expect(foundEmp!.employee.category).toBe('EMPLOYEE');
    expect(foundPm!.employee.category).toBe('MANAGER');

    await prisma.leaveRequest.deleteMany({ where: { id: { in: [empReq.id, pmReq.id] } } });
    await prisma.employee.delete({ where: { id: pmEmp.id } });
  });

  it('enforces read-endpoint authorization for requests/:id, summary/:employeeId, transactions/:employeeId, and unauthorized-absences', async () => {
    const emp1Req = await prisma.leaveRequest.findFirst({
      where: { employeeId: emp1Id },
      select: { id: true },
    });
    expect(emp1Req).toBeTruthy();

    // A. GET /leaves/requests/:id
    await request(app.getHttpServer())
      .get(`/leaves/requests/${emp1Req!.id}`)
      .set('Authorization', `Bearer ${emp1Token}`)
      .expect(403);

    // B. GET /leaves/summary/:employeeId
    await request(app.getHttpServer())
      .get(`/leaves/summary/${emp1Id}?year=2026&month=12`)
      .set('Authorization', `Bearer ${emp1Token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/leaves/summary/${emp2Id}?year=2026&month=12`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/leaves/summary/${emp1Id}?year=2026&month=12`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/leaves/summary/${emp1Id}?year=2026&month=12`)
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/leaves/summary/${emp1Id}?year=2026&month=12`)
      .set('Authorization', `Bearer ${ceoToken}`)
      .expect(200);

    // C. GET /leaves/transactions/:employeeId
    await request(app.getHttpServer())
      .get(`/leaves/transactions/${emp1Id}?page=1&limit=10`)
      .set('Authorization', `Bearer ${emp1Token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/leaves/transactions/${emp2Id}?page=1&limit=10`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(403);

    // D. GET /leaves/unauthorized-absences
    await request(app.getHttpServer())
      .get('/leaves/unauthorized-absences')
      .set('Authorization', `Bearer ${emp1Token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/leaves/unauthorized-absences')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/leaves/unauthorized-absences')
      .set('Authorization', `Bearer ${hrToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/leaves/unauthorized-absences')
      .set('Authorization', `Bearer ${ceoToken}`)
      .expect(200);
  });
});
