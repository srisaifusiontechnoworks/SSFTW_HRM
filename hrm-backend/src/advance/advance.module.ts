import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { WorkflowModule } from '../workflow/workflow.module.js';
import { AdvanceController } from './advance.controller.js';
import { AdvanceService } from './advance.service.js';

@Module({
  imports: [PrismaModule, AuthModule, WorkflowModule, AttendanceModule],
  controllers: [AdvanceController],
  providers: [AdvanceService],
  exports: [AdvanceService],
})
export class AdvanceModule {}
