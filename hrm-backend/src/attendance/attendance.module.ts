import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { LeavesModule } from '../leaves/leaves.module.js';
import { AttendanceController } from './attendance.controller.js';
import { AttendanceIngestionService } from './attendance-ingestion.service.js';
import { AttendanceReportsService } from './attendance-reports.service.js';
import { AttendanceRequestService } from './attendance-request.service.js';
import { AttendanceService } from './attendance.service.js';

@Module({
  imports: [AuthModule, LeavesModule],
  controllers: [AttendanceController],
  providers: [
    AttendanceIngestionService,
    AttendanceReportsService,
    AttendanceRequestService,
    AttendanceService,
  ],
  exports: [
    AttendanceIngestionService,
    AttendanceReportsService,
    AttendanceRequestService,
    AttendanceService,
  ],
})
export class AttendanceModule {}
