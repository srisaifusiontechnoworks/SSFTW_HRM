
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AttendanceModule } from './attendance/attendance.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CronModule } from './cron/cron.module.js';
import { DepartmentsModule } from './departments/departments.module.js';
import { DesignationsModule } from './designations/designations.module.js';
import { EmployeesModule } from './employees/employees.module.js';
import { LeavesModule } from './leaves/leaves.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OvertimeModule } from './overtime/overtime.module.js';
import { AdvanceModule } from './advance/advance.module.js';
import { BiometricModule } from './biometric/biometric.module.js';
import { HierarchyModule } from './hierarchy/hierarchy.module.js';
import { PayrollModule } from './payroll/payroll.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProductionModule } from './production/production.module.js';
import { RolesModule } from './roles/roles.module.js';
import { ShiftsModule } from './shifts/shifts.module.js';
import { UsersModule } from './users/users.module.js';
import { WorkflowModule } from './workflow/workflow.module.js';

@Module({
  imports: [
    ...(process.env.VERCEL === '1' ? [] : [ScheduleModule.forRoot()]),
    PrismaModule,
    AuthModule,
    CronModule,
    EmployeesModule,
    ProductionModule,
    DepartmentsModule,
    DesignationsModule,
    AttendanceModule,
    UsersModule,
    RolesModule,
    LeavesModule,
    NotificationsModule,
    OvertimeModule,
    AdvanceModule,
    BiometricModule,
    PayrollModule,
    HierarchyModule,
    WorkflowModule,
    ShiftsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
