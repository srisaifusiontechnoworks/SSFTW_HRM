
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AttendanceModule } from './attendance/attendance.module.js';
import { AuthModule } from './auth/auth.module.js';
import { DepartmentsModule } from './departments/departments.module.js';
import { DesignationsModule } from './designations/designations.module.js';
import { EmployeesModule } from './employees/employees.module.js';
import { LeavesModule } from './leaves/leaves.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OvertimeModule } from './overtime/overtime.module.js';
import { AdvanceModule } from './advance/advance.module.js';
import { BiometricModule } from './biometric/biometric.module.js';
import { PayrollModule } from './payroll/payroll.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { WorkflowModule } from './workflow/workflow.module.js';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    EmployeesModule,
    DepartmentsModule,
    DesignationsModule,
    AttendanceModule,
    LeavesModule,
    NotificationsModule,
    OvertimeModule,
    AdvanceModule,
    BiometricModule,
    PayrollModule,
    WorkflowModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
