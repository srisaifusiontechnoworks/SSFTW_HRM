import 'dotenv/config';
import * as crypto from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  AttendanceStatus,
  EmploymentType,
  PrismaClient,
  PunchSource,
  PunchType,
  UserCategory,
  UserStatus,
} from '../src/generated/prisma/client.js';

const SYNTHETIC_EMPLOYEES: Array<{
  code: string;
  firstName: string;
  lastName: string;
  category: UserCategory;
  designation: string;
}> = [
  // 24 Regular Employees
  { code: 'DEV-E001', firstName: 'Aarav', lastName: 'Sharma', category: UserCategory.EMPLOYEE, designation: 'Operator' },
  { code: 'DEV-E002', firstName: 'Vivaan', lastName: 'Verma', category: UserCategory.EMPLOYEE, designation: 'Operator' },
  { code: 'DEV-E003', firstName: 'Aditya', lastName: 'Patel', category: UserCategory.EMPLOYEE, designation: 'Technician' },
  { code: 'DEV-E004', firstName: 'Vihaan', lastName: 'Nair', category: UserCategory.EMPLOYEE, designation: 'Operator' },
  { code: 'DEV-E005', firstName: 'Arjun', lastName: 'Reddy', category: UserCategory.EMPLOYEE, designation: 'Inspector' },
  { code: 'DEV-E006', firstName: 'Sai', lastName: 'Iyer', category: UserCategory.EMPLOYEE, designation: 'Inspector' },
  { code: 'DEV-E007', firstName: 'Reyansh', lastName: 'Menon', category: UserCategory.EMPLOYEE, designation: 'Technician' },
  { code: 'DEV-E008', firstName: 'Krishna', lastName: 'Rao', category: UserCategory.EMPLOYEE, designation: 'Operator' },
  { code: 'DEV-E009', firstName: 'Ishaan', lastName: 'Das', category: UserCategory.EMPLOYEE, designation: 'Accountant' },
  { code: 'DEV-E010', firstName: 'Shaurya', lastName: 'Gupta', category: UserCategory.EMPLOYEE, designation: 'Operator' },
  { code: 'DEV-E011', firstName: 'Atharv', lastName: 'Joshi', category: UserCategory.EMPLOYEE, designation: 'Technician' },
  { code: 'DEV-E012', firstName: 'Advik', lastName: 'Kulkarni', category: UserCategory.EMPLOYEE, designation: 'Inspector' },
  { code: 'DEV-E013', firstName: 'Pranav', lastName: 'Desai', category: UserCategory.EMPLOYEE, designation: 'Operator' },
  { code: 'DEV-E014', firstName: 'Ananya', lastName: 'pillai', category: UserCategory.EMPLOYEE, designation: 'Accountant' },
  { code: 'DEV-E015', firstName: 'Diya', lastName: 'Mehta', category: UserCategory.EMPLOYEE, designation: 'Inspector' },
  { code: 'DEV-E016', firstName: 'Saanvi', lastName: 'Bhat', category: UserCategory.EMPLOYEE, designation: 'Operator' },
  { code: 'DEV-E017', firstName: 'Aadhya', lastName: 'Shetty', category: UserCategory.EMPLOYEE, designation: 'Technician' },
  { code: 'DEV-E018', firstName: 'Kiara', lastName: 'Kapoor', category: UserCategory.EMPLOYEE, designation: 'Operator' },
  { code: 'DEV-E019', firstName: 'Myra', lastName: 'Malhotra', category: UserCategory.EMPLOYEE, designation: 'Inspector' },
  { code: 'DEV-E020', firstName: 'Ira', lastName: 'Agarwal', category: UserCategory.EMPLOYEE, designation: 'Accountant' },
  { code: 'DEV-E021', firstName: 'Kabir', lastName: 'Bansal', category: UserCategory.EMPLOYEE, designation: 'Operator' },
  { code: 'DEV-E022', firstName: 'Rohan', lastName: 'Chauhan', category: UserCategory.EMPLOYEE, designation: 'Technician' },
  { code: 'DEV-E023', firstName: 'Meera', lastName: 'Sinha', category: UserCategory.EMPLOYEE, designation: 'Inspector' },
  { code: 'DEV-E024', firstName: 'Nisha', lastName: 'Tiwari', category: UserCategory.EMPLOYEE, designation: 'Operator' },
  // 4 Supervisors
  { code: 'DEV-S001', firstName: 'Vikram', lastName: 'Rathore', category: UserCategory.SUPERVISOR, designation: 'Supervisor' },
  { code: 'DEV-S002', firstName: 'Karthik', lastName: 'Subramanian', category: UserCategory.SUPERVISOR, designation: 'Supervisor' },
  { code: 'DEV-S003', firstName: 'Deepak', lastName: 'Mishra', category: UserCategory.SUPERVISOR, designation: 'Supervisor' },
  { code: 'DEV-S004', firstName: 'Neha', lastName: 'Kulkarni', category: UserCategory.SUPERVISOR, designation: 'Supervisor' },
  // 2 HR Personnel
  { code: 'DEV-H001', firstName: 'Priya', lastName: 'Venkatesh', category: UserCategory.HR, designation: 'HR Executive' },
  { code: 'DEV-H002', firstName: 'Sneha', lastName: 'Nambiar', category: UserCategory.HR, designation: 'HR Assistant' },
];

function unusablePasswordHash(): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const secret = crypto.randomBytes(48).toString('hex');
  const hash = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run synthetic dev seed in production');
  }

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  const prisma = new PrismaClient({ adapter });

  const departments = await prisma.department.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  });
  if (departments.length === 0) {
    throw new Error('No departments found; run main seed first.');
  }

  let usersCreated = 0;
  let employeesCreated = 0;
  let attendanceCreated = 0;
  let punchesCreated = 0;

  const dates = [
    new Date('2026-12-15T00:00:00.000Z'),
    new Date('2026-12-16T00:00:00.000Z'),
    new Date('2026-12-17T00:00:00.000Z'),
  ];

  for (let i = 0; i < SYNTHETIC_EMPLOYEES.length; i += 1) {
    const spec = SYNTHETIC_EMPLOYEES[i];
    const dept = departments[i % departments.length];
    const username = `synth_${spec.code.toLowerCase()}`;

    let user = await prisma.user.findUnique({ where: { username } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          username,
          passwordHash: unusablePasswordHash(),
          category: spec.category,
          status: UserStatus.INACTIVE,
          mustChangePassword: true,
        },
      });
      usersCreated += 1;
    }

    let employee = await prisma.employee.findUnique({
      where: { employeeCode: spec.code },
    });
    if (!employee) {
      employee = await prisma.employee.create({
        data: {
          userId: user.id,
          employeeCode: spec.code,
          firstName: spec.firstName,
          lastName: spec.lastName,
          designation: spec.designation,
          departmentId: dept.id,
          employmentType: EmploymentType.FULL_TIME,
          hireDate: new Date('2025-01-15T00:00:00.000Z'),
          baseSalary: 25000,
        },
      });
      employeesCreated += 1;
    }

    // Create varied raw attendance records across 3 dates
    for (let d = 0; d < dates.length; d += 1) {
      const dateOnly = dates[d];
      const existingAtt = await prisma.attendance.findUnique({
        where: { employeeId_date: { employeeId: employee.id, date: dateOnly } },
      });
      if (existingAtt) continue;

      const dateStr = dateOnly.toISOString().slice(0, 10);
      const isOpenPunch = i % 5 === 0 && d === 2;
      const checkIn = new Date(`${dateStr}T09:00:00.000Z`);
      const checkOut = isOpenPunch ? null : new Date(`${dateStr}T18:00:00.000Z`);

      const punches: Array<{
        employeeId: string;
        punchTime: Date;
        punchType: PunchType;
        source: PunchSource;
        notes: string;
      }> = [
        {
          employeeId: employee.id,
          punchTime: checkIn,
          punchType: PunchType.CHECK_IN,
          source: PunchSource.MANUAL,
          notes: '[DEV_TEST_DATA]',
        },
      ];
      if (checkOut) {
        punches.push({
          employeeId: employee.id,
          punchTime: checkOut,
          punchType: PunchType.CHECK_OUT,
          source: PunchSource.MANUAL,
          notes: '[DEV_TEST_DATA]',
        });
      }

      await prisma.attendance.create({
        data: {
          employeeId: employee.id,
          date: dateOnly,
          checkIn,
          checkOut,
          status: AttendanceStatus.PRESENT,
          notes: `[DEV_TEST_DATA] ${spec.code}`,
          punches: { create: punches },
        },
      });
      attendanceCreated += 1;
      punchesCreated += punches.length;
    }
  }

  console.log(
    `SEED_30_DONE usersCreated=${usersCreated} employeesCreated=${employeesCreated} attendanceCreated=${attendanceCreated} punchesCreated=${punchesCreated}`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
