import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { OrgChangeService } from './org-change.service.js';
import { WorkflowResolverService } from './workflow-resolver.service.js';
import { WorkflowService } from './workflow.service.js';

@Module({
  imports: [PrismaModule],
  providers: [WorkflowResolverService, WorkflowService, OrgChangeService],
  exports: [WorkflowResolverService, WorkflowService, OrgChangeService],
})
export class WorkflowModule {}
