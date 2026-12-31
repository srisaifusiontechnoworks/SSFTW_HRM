import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { WorkflowModule } from '../workflow/workflow.module.js';
import { LeaveBalanceService } from './leave-balance.service.js';
import { LeaveBridgingService } from './leave-bridging.service.js';
import { LeaveCalculationService } from './leave-calculation.service.js';
import { LeaveEntitlementService } from './leave-entitlement.service.js';
import { LeaveNotificationOutboxService } from './leave-notification.outbox.js';
import { LeaveRegularizationService } from './leave-regularization.service.js';
import { UninformedAbsenceDetectionService } from './uninformed-absence-detection.service.js';
import { LeaveSupervisorService } from './leave-supervisor.service.js';
import { LeavesController } from './leaves.controller.js';
import { LeavesService } from './leaves.service.js';

@Module({
  imports: [PrismaModule, AuthModule, WorkflowModule],
  controllers: [LeavesController],
  providers: [
    LeavesService,
    LeaveBalanceService,
    LeaveEntitlementService,
    LeaveBridgingService,
    LeaveCalculationService,
    LeaveSupervisorService,
    LeaveRegularizationService,
    UninformedAbsenceDetectionService,
    LeaveNotificationOutboxService,
  ],
  exports: [
    LeavesService,
    LeaveBalanceService,
    LeaveEntitlementService,
    LeaveCalculationService,
    UninformedAbsenceDetectionService,
    LeaveNotificationOutboxService,
  ],
})
export class LeavesModule {}
