import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { hashPassword } from '../src/common/security/password.util.js';
import {
  EmploymentStatus,
  PrismaClient,
  UserCategory,
  UserStatus,
} from '../src/generated/prisma/client.js';

interface DevEmployeeSeed {
  employeeCode: string;
  firstName: string;
  lastName: string;
  departmentName: string;
  designationName: string;
  status: UserStatus;
  hireDate: string;
  baseSalary: number;
  phone: string;
  email: string;
}

const DEV_EMPLOYEES: DevEmployeeSeed[] = [
  {
    employeeCode: 'DEV001',
    firstName: 'Arun',
    lastName: 'Kumar',
    departmentName: 'Production',
    designationName: 'Operator',
    status: UserStatus.ACTIVE,
    hireDate: '2024-03-15',
    baseSalary: 24000,
    phone: '+91-9876500001',
    email: 'dev001.arun@ssftw.local',
  },
  {
    employeeCode: 'DEV002',
    firstName: 'Ravi',
    lastName: 'Kumar',
    departmentName: 'Production',
    designationName: 'Supervisor',
    status: UserStatus.ACTIVE,
    hireDate: '2023-06-01',
    baseSalary: 38000,
    phone: '+91-9876500002',
    email: 'dev002.ravi@ssftw.local',
  },
  {
    employeeCode: 'DEV003',
    firstName: 'Priya',
    lastName: 'Sharma',
    departmentName: 'HR',
    designationName: 'HR Executive',
    status: UserStatus.ACTIVE,
    hireDate: '2024-01-10',
    baseSalary: 35000,
    phone: '+91-9876500003',
    email: 'dev003.priya@ssftw.local',
  },
  {
    employeeCode: 'DEV004',
    firstName: 'Karthik',
    lastName: 'Raj',
    departmentName: 'Quality',
    designationName: 'Inspector',
    status: UserStatus.INACTIVE,
    hireDate: '2023-11-20',
    baseSalary: 28000,
    phone: '+91-9876500004',
    email: 'dev004.karthik@ssftw.local',
  },
  {
    employeeCode: 'DEV005',
    firstName: 'Suresh',
    lastName: 'Kumar',
    departmentName: 'Accounts',
    designationName: 'Accountant',
    status: UserStatus.ACTIVE,
    hireDate: '2022-08-05',
    baseSalary: 42000,
    phone: '+91-9876500005',
    email: 'dev005.suresh@ssftw.local',
  },
  {
    employeeCode: 'DEV006',
    firstName: 'Naveen',
    lastName: 'Raj',
    departmentName: 'Production',
    designationName: 'Technician',
    status: UserStatus.SUSPENDED,
    hireDate: '2024-05-12',
    baseSalary: 26000,
    phone: '+91-9876500006',
    email: 'dev006.naveen@ssftw.local',
  },
  {
    employeeCode: 'DEV007',
    firstName: 'Divya',
    lastName: 'S',
    departmentName: 'HR',
    designationName: 'HR Assistant',
    status: UserStatus.ACTIVE,
    hireDate: '2025-02-01',
    baseSalary: 25000,
    phone: '+91-9876500007',
    email: 'dev007.divya@ssftw.local',
  },
  {
    employeeCode: 'DEV008',
    firstName: 'Manoj',
    lastName: 'Kumar',
    departmentName: 'Quality',
    designationName: 'Quality Engineer',
    status: UserStatus.ACTIVE,
    hireDate: '2023-09-18',
    baseSalary: 40000,
    phone: '+91-9876500008',
    email: 'dev008.manoj@ssftw.local',
  },
];

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Refusing to run development seed when NODE_ENV=production.',
    );
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured');
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    const departments = await prisma.department.findMany();
    const deptByName = new Map(departments.map((d) => [d.name, d]));

    let inserted = 0;
    let skipped = 0;

    for (const item of DEV_EMPLOYEES) {
      const dept = deptByName.get(item.departmentName);
      if (!dept) {
        throw new Error(
          `Department "${item.departmentName}" not found. Run "npx prisma db seed" first.`,
        );
      }

      const designation = await prisma.designation.upsert({
        where: {
          departmentId_name: {
            departmentId: dept.id,
            name: item.designationName,
          },
        },
        update: {},
        create: {
          departmentId: dept.id,
          name: item.designationName,
        },
      });

      const [existingEmp, existingUser] = await Promise.all([
        prisma.employee.findUnique({
          where: { employeeCode: item.employeeCode },
        }),
        prisma.user.findUnique({
          where: { username: item.employeeCode },
        }),
      ]);

      if (existingEmp || existingUser) {
        skipped += 1;
        continue;
      }

      const passwordHash = hashPassword(`DevPass#${item.employeeCode}`);

      await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            username: item.employeeCode,
            email: item.email,
            passwordHash,
            category: UserCategory.EMPLOYEE,
            status: item.status,
            mustChangePassword: true,
          },
        });

        await tx.employee.create({
          data: {
            employeeCode: item.employeeCode,
            firstName: item.firstName,
            lastName: item.lastName,
            phone: item.phone,
            designation: designation.name,
            designationId: designation.id,
            departmentId: dept.id,
            employmentStatus: EmploymentStatus.ACTIVE,
            hireDate: new Date(item.hireDate),
            baseSalary: item.baseSalary,
            userId: user.id,
          },
        });
      });

      inserted += 1;
    }

    const [totalEmployees, totalEmployeeUsers] = await Promise.all([
      prisma.employee.count(),
      prisma.user.count({ where: { category: UserCategory.EMPLOYEE } }),
    ]);

    console.log(
      `Dev seed completed: inserted=${inserted}, skipped=${skipped}, totalEmployees=${totalEmployees}, totalEmployeeUsers=${totalEmployeeUsers}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(
    'Development seed failed:',
    err instanceof Error ? err.message : err,
  );
  process.exit(1);
});
