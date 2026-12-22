import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { OvertimeService } from './overtime.service.js';

@ApiTags('overtime')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('overtime')
export class OvertimeController {
  constructor(private readonly overtimeService: OvertimeService) {}

  @Get('ppc/supervisors')
  getPpcSupervisors(@CurrentUser() user: AuthenticatedUser) {
    return this.overtimeService.getPpcSupervisors(user);
  }

  @Get('supervisor/department')
  getSupervisorDepartment(@CurrentUser() user: AuthenticatedUser) {
    return this.overtimeService.getSupervisorDepartment(user);
  }

  @Get('supervisor/employees')
  getSupervisorEmployees(@CurrentUser() user: AuthenticatedUser) {
    return this.overtimeService.getSupervisorAssignableEmployees(user);
  }

  @Get('requests/:id/eligible-employees')
  getEligibleEmployeesForRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.overtimeService.getEligibleEmployeesForRequest(user, id);
  }

  @Get('requests/:id/workflow')
  getWorkflowTimeline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.overtimeService.getOtWorkflowTimeline(user, id);
  }

  @Get('requests')
  listRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.overtimeService.listOtRequests(user);
  }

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

  @Patch('requests/:id/assign')
  assignEmployees(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { employeeIds: string[]; reason?: string },
  ) {
    return this.overtimeService.assignPlannedOtEmployees(user, id, body);
  }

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

  @Patch('requests/:id/assignments')
  editAssignments(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { employeeIds: string[]; reason: string },
  ) {
    return this.overtimeService.editOtAssignments(user, id, body);
  }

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

  @Post('requests/:id/verify-attendance')
  verifyAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.overtimeService.verifyAttendance(user, id);
  }

  @Patch('requests/:id/cancel')
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { reason: string },
  ) {
    return this.overtimeService.cancelOt(user, id, body.reason);
  }

  @Get('employees/:employeeId/eligibility')
  getEligibility(@Param('employeeId') employeeId: string) {
    return this.overtimeService.getEmployeeOtEligibility(employeeId);
  }

  @Patch('employees/:employeeId/eligibility')
  setEligibility(
    @CurrentUser() user: AuthenticatedUser,
    @Param('employeeId') employeeId: string,
    @Body() body: { eligible: boolean; reason: string },
  ) {
    return this.overtimeService.setEmployeeOtEligibility(user, employeeId, body);
  }

  @Get('rates')
  listRates() {
    return this.overtimeService.listRates();
  }

  @Post('rates')
  proposeRate(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: { rateMultiplier: number; effectiveFrom: string; reason: string },
  ) {
    return this.overtimeService.proposeRate(user, body);
  }

  @Patch('rates/:id/review')
  reviewRate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED'; remarks?: string },
  ) {
    return this.overtimeService.reviewRate(user, id, body);
  }
}
