import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { LeavesModule } from '../leaves/leaves.module.js';
import { AttendanceController } from './attendance.controller.js';
import { AttendanceIngestionService } from './attendance-ingestion.service.js';
import { AttendanceService } from './attendance.service.js';

@Module({
  imports: [AuthModule, LeavesModule],
  controllers: [AttendanceController],
  providers: [AttendanceIngestionService, AttendanceService],
  exports: [AttendanceIngestionService, AttendanceService],
})
export class AttendanceModule {}
