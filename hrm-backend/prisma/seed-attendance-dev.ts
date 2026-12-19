import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  AttendanceStatus,
  PrismaClient,
  PunchSource,
  PunchType,
} from '../src/generated/prisma/client.js';

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run dev attendance seed in production');
  }

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  const prisma = new PrismaClient({ adapter });

  const employees = await prisma.employee.findMany({
    take: 3,
    orderBy: { createdAt: 'asc' },
    select: { id: true, employeeCode: true, departmentId: true },
  });

  if (employees.length === 0) {
    console.log('No employees found; skipping dev attendance seed.');
    return;
  }

  let attendanceCreated = 0;
  let punchesCreated = 0;

  const day1 = new Date('2026-12-16T00:00:00.000Z');
  const day2 = new Date('2026-12-17T00:00:00.000Z');

  // Employee 0: Complete check-in/check-out on day2 + multiple punches on day1
  const emp0 = employees[0];
  const existing0Day2 = await prisma.attendance.findUnique({
    where: { employeeId_date: { employeeId: emp0.id, date: day2 } },
  });
  if (!existing0Day2) {
    const checkIn = new Date('2026-12-17T09:00:00.000Z');
    const checkOut = new Date('2026-12-17T18:00:00.000Z');
    await prisma.attendance.create({
      data: {
        employeeId: emp0.id,
        date: day2,
        checkIn,
        checkOut,
        status: AttendanceStatus.PRESENT,
        notes: '[DEV_TEST_DATA] Complete IN/OUT',
        punches: {
          create: [
            {
              employeeId: emp0.id,
              punchTime: checkIn,
              punchType: PunchType.CHECK_IN,
              source: PunchSource.MANUAL,
              notes: '[DEV_TEST_DATA]',
            },
            {
              employeeId: emp0.id,
              punchTime: checkOut,
              punchType: PunchType.CHECK_OUT,
              source: PunchSource.MANUAL,
              notes: '[DEV_TEST_DATA]',
            },
          ],
        },
      },
    });
    attendanceCreated += 1;
    punchesCreated += 2;
  }

  const existing0Day1 = await prisma.attendance.findUnique({
    where: { employeeId_date: { employeeId: emp0.id, date: day1 } },
  });
  if (!existing0Day1) {
    const p1 = new Date('2026-12-16T09:00:00.000Z');
    const p2 = new Date('2026-12-16T13:00:00.000Z');
    const p3 = new Date('2026-12-16T14:00:00.000Z');
    const p4 = new Date('2026-12-16T18:00:00.000Z');
    await prisma.attendance.create({
      data: {
        employeeId: emp0.id,
        date: day1,
        checkIn: p1,
        checkOut: p4,
        status: AttendanceStatus.PRESENT,
        notes: '[DEV_TEST_DATA] Multiple punches',
        punches: {
          create: [
            { employeeId: emp0.id, punchTime: p1, punchType: PunchType.CHECK_IN, source: PunchSource.MANUAL, notes: '[DEV_TEST_DATA]' },
            { employeeId: emp0.id, punchTime: p2, punchType: PunchType.CHECK_OUT, source: PunchSource.MANUAL, notes: '[DEV_TEST_DATA]' },
            { employeeId: emp0.id, punchTime: p3, punchType: PunchType.CHECK_IN, source: PunchSource.MANUAL, notes: '[DEV_TEST_DATA]' },
            { employeeId: emp0.id, punchTime: p4, punchType: PunchType.CHECK_OUT, source: PunchSource.MANUAL, notes: '[DEV_TEST_DATA]' },
          ],
        },
      },
    });
    attendanceCreated += 1;
    punchesCreated += 4;
  }

  // Employee 1 (if present): Check-in without check-out on day2
  if (employees[1]) {
    const emp1 = employees[1];
    const existing1Day2 = await prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId: emp1.id, date: day2 } },
    });
    if (!existing1Day2) {
      const checkIn = new Date('2026-12-17T09:15:00.000Z');
      await prisma.attendance.create({
        data: {
          employeeId: emp1.id,
          date: day2,
          checkIn,
          checkOut: null,
          status: AttendanceStatus.PRESENT,
          notes: '[DEV_TEST_DATA] Check-in without check-out',
          punches: {
            create: [
              {
                employeeId: emp1.id,
                punchTime: checkIn,
                punchType: PunchType.CHECK_IN,
                source: PunchSource.CSV_IMPORT,
                notes: '[DEV_TEST_DATA]',
              },
            ],
          },
        },
      });
      attendanceCreated += 1;
      punchesCreated += 1;
    }
  }

  console.log(
    `DEV_ATTENDANCE_SEED_DONE employees=${employees.length} attendanceCreated=${attendanceCreated} punchesCreated=${punchesCreated}`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
