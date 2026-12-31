import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { LeavesModule } from '../leaves/leaves.module.js';
import { AttendanceController } from './attendance.controller.js';
import { AttendanceCalculationService } from './attendance-calculation.service.js';
import { AttendanceIngestionService } from './attendance-ingestion.service.js';
import { AttendanceLedgerService } from './attendance-ledger.service.js';
import { AttendanceReprocessingService } from './attendance-reprocessing.service.js';
import { AttendanceReportsService } from './attendance-reports.service.js';
import { AttendanceRequestService } from './attendance-request.service.js';
import { AttendanceService } from './attendance.service.js';
import { CalendarAndLeaveEvaluationService } from './calendar-leave-evaluation.service.js';
import { OvertimeEligibilityService } from './overtime-eligibility.service.js';
import { PunchInterpretationService } from './punch-interpretation.service.js';
import { ShiftResolutionService } from './shift-resolution.service.js';
import { SimulatedBiometricService } from './simulated-biometric.service.js';
import { SundayWorkService } from './sunday-work.service.js';

@Module({
  imports: [AuthModule, LeavesModule],
  controllers: [AttendanceController],
  providers: [
    AttendanceCalculationService,
    AttendanceIngestionService,
    AttendanceLedgerService,
    AttendanceReprocessingService,
    AttendanceReportsService,
    AttendanceRequestService,
    AttendanceService,
    CalendarAndLeaveEvaluationService,
    OvertimeEligibilityService,
    PunchInterpretationService,
    ShiftResolutionService,
    SimulatedBiometricService,
    SundayWorkService,
  ],
  exports: [
    AttendanceCalculationService,
    AttendanceIngestionService,
    AttendanceLedgerService,
    AttendanceReprocessingService,
    AttendanceReportsService,
    AttendanceRequestService,
    AttendanceService,
    CalendarAndLeaveEvaluationService,
    OvertimeEligibilityService,
    PunchInterpretationService,
    ShiftResolutionService,
    SimulatedBiometricService,
    SundayWorkService,
  ],
})
export class AttendanceModule {}
