import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { WorkflowModule } from '../workflow/workflow.module.js';
import { OvertimeController } from './overtime.controller.js';
import { OvertimeLifecycleService } from './overtime-lifecycle.service.js';
import { OvertimeService } from './overtime.service.js';

@Module({
  imports: [PrismaModule, AuthModule, WorkflowModule],
  controllers: [OvertimeController],
  providers: [OvertimeService, OvertimeLifecycleService],
  exports: [OvertimeService, OvertimeLifecycleService],
})
export class OvertimeModule {}
