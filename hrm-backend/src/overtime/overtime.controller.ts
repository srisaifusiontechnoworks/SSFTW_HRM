import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { OvertimeLifecycleService } from './overtime-lifecycle.service.js';
import { OvertimeService } from './overtime.service.js';

@ApiTags('overtime')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('overtime')
export class OvertimeController {
  constructor(
    private readonly overtimeService: OvertimeService,
    private readonly lifecycleService: OvertimeLifecycleService,
  ) {}

  @Permissions('overtime:lookup')
  @Get('ppc/supervisors')
  getPpcSupervisors(@CurrentUser() user: AuthenticatedUser) {
    return this.overtimeService.getPpcSupervisors(user);
  }

  @Permissions('overtime:lookup')
  @Get('supervisor/department')
  getSupervisorDepartment(@CurrentUser() user: AuthenticatedUser) {
    return this.overtimeService.getSupervisorDepartment(user);
  }

  @Permissions('overtime:lookup')
  @Get('supervisor/employees')
  getSupervisorEmployees(@CurrentUser() user: AuthenticatedUser) {
    return this.overtimeService.getSupervisorAssignableEmployees(user);
  }

  @Permissions('overtime:lookup')
  @Get('requests/:id/eligible-employees')
  getEligibleEmployeesForRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.overtimeService.getEligibleEmployeesForRequest(user, id);
  }

  @Permissions('overtime:read')
  @Get('requests/:id/workflow')
  getWorkflowTimeline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.overtimeService.getOtWorkflowTimeline(user, id);
  }

  @Permissions('overtime:read')
  @Get('requests')
  listRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.overtimeService.listOtRequests(user);
  }

  @Permissions('overtime:create_planned')
  @Post('planned')
  createPlanned(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      jobName: string;
      workDescription: string;
      jobCode?: string;
      departmentId: string;
      reason: string;
      requiredEmployees: number;
      otDate: string;
      startTime: string;
      endTime: string;
      supervisorUserId: string;
    },
  ) {
    return this.overtimeService.createPlannedOt(user, body);
  }

  @Permissions('overtime:assign_employees')
  @Patch('requests/:id/assign')
  assignEmployees(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { employeeIds: string[]; reason?: string },
  ) {
    return this.overtimeService.assignPlannedOtEmployees(user, id, body);
  }

  @Permissions('overtime:create_emergency')
  @Post('emergency')
  createEmergency(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      jobName: string;
      workDescription: string;
      jobCode?: string;
      departmentId: string;
      reason: string;
      otDate: string;
      startTime: string;
      endTime: string;
      actualWorkStart?: string;
      employeeIds: string[];
    },
  ) {
    return this.overtimeService.createEmergencyOt(user, body);
  }

  @Permissions('overtime:assign_employees')
  @Patch('requests/:id/assignments')
  editAssignments(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { employeeIds: string[]; reason: string },
  ) {
    return this.overtimeService.editOtAssignments(user, id, body);
  }

  @Permissions('overtime:approve')
  @Patch('requests/:id/review')
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    body: {
      decision: 'APPROVED' | 'REJECTED' | 'RETURNED';
      remarks?: string;
      employeeIds?: string[];
    },
  ) {
    return this.overtimeService.reviewOt(user, id, body);
  }

  @Permissions('overtime:verify_attendance')
  @Post('requests/:id/verify-attendance')
  verifyAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.overtimeService.verifyAttendance(user, id);
  }

  @Permissions('overtime:cancel')
  @Patch('requests/:id/cancel')
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { reason: string },
  ) {
    return this.overtimeService.cancelOt(user, id, body.reason);
  }

  @Permissions('overtime:eligibility_read')
  @Get('employees/:employeeId/eligibility')
  getEligibility(@Param('employeeId') employeeId: string) {
    return this.overtimeService.getEmployeeOtEligibility(employeeId);
  }

  @Permissions('overtime:eligibility_manage')
  @Patch('employees/:employeeId/eligibility')
  setEligibility(
    @CurrentUser() user: AuthenticatedUser,
    @Param('employeeId') employeeId: string,
    @Body() body: { eligible: boolean; reason: string },
  ) {
    return this.overtimeService.setEmployeeOtEligibility(user, employeeId, body);
  }

  @Permissions('overtime:rate_read')
  @Get('rates')
  listRates() {
    return this.overtimeService.listRates();
  }

  @Permissions('overtime:rate_manage')
  @Post('rates')
  proposeRate(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: { rateMultiplier: number; effectiveFrom: string; reason: string },
  ) {
    return this.overtimeService.proposeRate(user, body);
  }

  @Permissions('overtime:rate_approve')
  @Patch('rates/:id/review')
  reviewRate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED'; remarks?: string },
  ) {
    return this.overtimeService.reviewRate(user, id, body);
  }

  @Permissions('overtime:read')
  @Get('config/grace')
  listGraceConfigs() {
    return this.lifecycleService.listGraceConfigs();
  }

  @Permissions('overtime:rate_manage')
  @Post('config/grace')
  setGraceConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: { graceMinutes: number; effectiveFrom: string; reason: string },
  ) {
    return this.lifecycleService.setGraceConfig(user, body);
  }

  @Permissions('overtime:read')
  @Post('assignments/:id/reverify')
  employeeReverifyAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.lifecycleService.employeeReverifyAssignment(user, id);
  }

  @Permissions('overtime:read')
  @Post('assignments/:id/investigate')
  investigateAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { decision: 'NET_HOURS' | 'FULL_SCHEDULED' | 'REJECTED'; reason?: string },
  ) {
    return this.lifecycleService.investigateAssignment(user, id, body);
  }

  @Permissions('overtime:approve')
  @Patch('assignments/:id/investigation-review')
  reviewInvestigation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED' | 'FULL_OT' | 'WORKED_OT'; remarks?: string },
  ) {
    return this.lifecycleService.reviewInvestigation(user, id, body);
  }

  @Permissions('overtime:approve')
  @Post('assignments/:id/override')
  overrideRejection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { decision: 'FULL_OT' | 'WORKED_OT' | 'REJECTED'; justification: string },
  ) {
    return this.lifecycleService.overrideRejection(user, id, body);
  }

  @Permissions('overtime:create_planned')
  @Post('requests/:id/amendments')
  requestAmendmentOrCancellation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    body: {
      type: 'SCHEDULE_AMENDMENT' | 'CANCELLATION';
      proposedOtDate?: string;
      proposedStartTime?: string;
      proposedEndTime?: string;
      reason: string;
    },
  ) {
    return this.lifecycleService.requestAmendmentOrCancellation(user, id, body);
  }

  @Permissions('overtime:approve')
  @Patch('amendments/:id/review')
  reviewAmendment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED'; remarks?: string },
  ) {
    return this.lifecycleService.reviewAmendment(user, id, body);
  }

  @Permissions('overtime:read')
  @Get('dashboard')
  getDashboardSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.lifecycleService.getDashboardSummary(user);
  }

  @Permissions('overtime:read')
  @Get('reconciliation')
  getReconciliation(
    @CurrentUser() user: AuthenticatedUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.lifecycleService.getReconciliation(user, { from, to });
  }

  @Permissions('overtime:read')
  @Get('reports')
  getReports(
    @CurrentUser() user: AuthenticatedUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('departmentId') departmentId?: string,
    @Query('employeeId') employeeId?: string,
  ) {
    return this.lifecycleService.getReports(user, {
      from,
      to,
      departmentId,
      employeeId,
    });
  }

  @Permissions('overtime:approve')
  @Post('uat/simulate-eod')
  simulateEodForUat(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { requestIds: string[] },
  ) {
    return this.lifecycleService.simulateEodForUat(user, body.requestIds ?? []);
  }

  @Permissions('overtime:approve')
  @Post('assignments/bulk-review')
  bulkReviewInvestigations(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      items: Array<{
        assignmentId: string;
        decision: 'APPROVED' | 'REJECTED';
        remarks?: string;
      }>;
    },
  ) {
    return this.lifecycleService.bulkReviewInvestigations(user, body.items ?? []);
  }
}
