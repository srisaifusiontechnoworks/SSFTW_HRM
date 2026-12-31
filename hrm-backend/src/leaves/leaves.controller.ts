import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type AuthenticatedUser, isTopExecutive } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { AdjustLeaveBalanceDto } from './dto/adjust-leave-balance.dto.js';
import { ApplyLeaveDto } from './dto/apply-leave.dto.js';
import { AssignShiftDto } from './dto/assign-shift.dto.js';
import { AssignSupervisorDto } from './dto/assign-supervisor.dto.js';
import { LeaveQueryDto } from './dto/leave-query.dto.js';
import { OverrideSupervisorDto } from './dto/override-supervisor.dto.js';
import { ProbationEligibilityDto } from './dto/probation-eligibility.dto.js';
import { RegularizeAbsenceDto } from './dto/regularize-absence.dto.js';
import { RequestLeaveCancellationDto } from './dto/request-leave-cancellation.dto.js';
import { ReviewLeaveCancellationDto } from './dto/review-leave-cancellation.dto.js';
import { ReviewLeaveDto } from './dto/review-leave.dto.js';
import { LeaveBalanceService } from './leave-balance.service.js';
import { LeaveRegularizationService } from './leave-regularization.service.js';
import { LeaveSupervisorService } from './leave-supervisor.service.js';
import { LeavesService } from './leaves.service.js';

@ApiTags('Leaves')
@ApiBearerAuth()
@Controller('leaves')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LeavesController {
  constructor(
    private readonly leavesService: LeavesService,
    private readonly balanceService: LeaveBalanceService,
    private readonly supervisorService: LeaveSupervisorService,
    private readonly regularizationService: LeaveRegularizationService,
  ) {}

  @Post('apply')
  @Permissions('self_leave:create')
  @ApiOperation({ summary: 'Submit a Casual Leave (CL) request' })
  applyLeave(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ApplyLeaveDto,
  ) {
    return this.leavesService.applyLeave(user, dto);
  }

  @Get('my-requests')
  @Permissions('self_leave:read')
  @ApiOperation({ summary: 'List own leave requests' })
  getMyRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.leavesService.getMyRequests(user);
  }

  @Get('my-requests/:id')
  @Permissions('self_leave:read')
  @ApiOperation({ summary: 'Get own leave request by ID' })
  getMyRequestById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.leavesService.getMyRequestById(user, id);
  }

  @Get('my-balance')
  @Permissions('self_leave:read')
  @ApiOperation({ summary: 'Get own monthly CL balance' })
  getMyBalance(
    @CurrentUser() user: AuthenticatedUser,
    @Query('year') year?: string,
    @Query('month') month?: string,
  ) {
    const now = new Date();
    const y = year ? Number(year) : now.getUTCFullYear();
    const m = month ? Number(month) : now.getUTCMonth() + 1;
    return this.leavesService.getMyBalance(user, y, m);
  }

  @Get('my-history')
  @Permissions('self_leave:read')
  @ApiOperation({ summary: 'Get own leave ledger history' })
  getMyHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.leavesService.getMyHistory(user);
  }

  @Post('my-requests/:id/cancellation')
  @Permissions('self_leave:create')
  @ApiOperation({ summary: 'Request cancellation of an approved leave' })
  requestCancellation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RequestLeaveCancellationDto,
  ) {
    return this.leavesService.requestCancellation(user, id, dto);
  }

  @Get('requests')
  @Permissions('leave:read')
  @ApiOperation({ summary: 'List leave requests (scoped for supervisor)' })
  listRequests(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: LeaveQueryDto,
  ) {
    return this.leavesService.listRequests(user, query);
  }

  @Get('requests/:id')
  @Permissions('leave:read')
  @ApiOperation({ summary: 'Get leave request details (scoped)' })
  getRequestById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.leavesService.getRequestById(user, id);
  }

  @Get('requests/:id/workflow')
  @Permissions('self_leave:read')
  @ApiOperation({ summary: 'Get read-only workflow steps and history for a leave request' })
  getRequestWorkflow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.leavesService.getRequestWorkflow(user, id);
  }

  @Get('my-pending-approvals')
  @Permissions('workflow:read_assigned')
  @ApiOperation({ summary: 'List pending leave workflow steps explicitly assigned to the current user' })
  getMyPendingApprovals(@CurrentUser() user: AuthenticatedUser) {
    return this.leavesService.getMyPendingApprovals(user);
  }

  @Patch('requests/:id/workflow-action')
  @Permissions('workflow:act_assigned')
  @ApiOperation({ summary: 'Approve or reject an explicitly assigned leave workflow step' })
  actOnAssignedWorkflowStep(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewLeaveDto,
  ) {
    return this.leavesService.actOnAssignedWorkflowStep(user, id, dto);
  }

  @Patch('requests/:id/supervisor-review')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'Supervisor review of a leave request' })
  supervisorReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewLeaveDto,
  ) {
    return this.leavesService.supervisorReview(user, id, dto);
  }

  @Patch('requests/:id/early-decision')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'Early CEO approval or rejection of a pending leave request' })
  earlyDecision(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewLeaveDto,
  ) {
    return this.leavesService.earlyDecision(user, id, dto);
  }

  @Patch('requests/:id/hr-review')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'HR review of a supervisor-approved leave request' })
  hrReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewLeaveDto,
  ) {
    return this.leavesService.hrReview(user, id, dto);
  }

  @Patch('requests/:id/exception-review')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'HR/CEO exception review when no supervisor assigned' })
  exceptionReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewLeaveDto,
  ) {
    return this.leavesService.exceptionReview(user, id, dto);
  }

  @Patch('requests/:id/final-review')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'HR/CEO final approval or rejection' })
  finalReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewLeaveDto,
  ) {
    return this.leavesService.finalReview(user, id, dto);
  }

  @Patch('requests/:id/ceo-override')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'CEO override of supervisor decision' })
  ceoOverrideSupervisor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: OverrideSupervisorDto,
  ) {
    return this.leavesService.ceoOverrideSupervisor(user, id, dto);
  }

  @Get('cancellations')
  @Permissions('leave:read')
  @ApiOperation({ summary: 'List leave cancellation requests (CEO only)' })
  @ApiResponse({ status: 200, description: 'Pending/reviewed cancellation requests' })
  @ApiResponse({ status: 403, description: 'Only CEO can view pending cancellations' })
  listCancellations(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: 'PENDING' | 'APPROVED' | 'REJECTED',
  ) {
    return this.leavesService.listCancellations(user, status);
  }

  @Patch('cancellations/:id/review')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'CEO review of leave cancellation (CEO only)' })
  @ApiResponse({ status: 200, description: 'Cancellation approved or rejected' })
  @ApiResponse({ status: 400, description: 'Invalid decision or missing restorationDecision' })
  @ApiResponse({ status: 403, description: 'Only CEO can approve or reject cancellations' })
  @ApiResponse({ status: 404, description: 'Cancellation request not found' })
  reviewCancellation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewLeaveCancellationDto,
  ) {
    return this.leavesService.reviewCancellation(user, id, dto);
  }

  @Post('supervisors/assign')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'HR manual supervisor assignment' })
  assignSupervisor(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignSupervisorDto,
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR or CEO can assign supervisors');
    }
    return this.supervisorService.assignSupervisor(dto, user.id);
  }

  @Get('supervisors/:employeeId')
  @Permissions('leave:read')
  @ApiOperation({ summary: 'Get supervisor assignment history for employee (scoped)' })
  async getSupervisorHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('employeeId') employeeId: string,
  ) {
    await this.leavesService.assertCanAccessEmployeeScope(user, employeeId);
    return this.supervisorService.getSupervisorHistory(employeeId);
  }

  @Post('shifts/assign')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'HR shift assignment with advisory lock' })
  assignShift(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignShiftDto,
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException('Only HR or CEO can assign shifts');
    }
    return this.supervisorService.assignShift(dto, user.id);
  }

  @Post('probation-eligibility')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'CEO probationary CL eligibility decision' })
  setProbationEligibility(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ProbationEligibilityDto,
  ) {
    return this.leavesService.setProbationEligibility(user, dto);
  }

  @Post('absence-regularization')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'HR/CEO uninformed absence regularization' })
  regularizeAbsence(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RegularizeAbsenceDto,
  ) {
    if (user.category !== 'HR' && !isTopExecutive(user)) {
      throw new ForbiddenException(
        'Only HR or CEO can regularize uninformed absences',
      );
    }
    return this.regularizationService.regularizeAbsence(dto, user.id);
  }

  @Post('uninformed-absences/:id/resolve')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'Resolve a PENDING uninformed absence (HR/CEO)' })
  resolvePendingAbsence(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { clDays: number; lopDays: number; remarks: string },
  ) {
    if (user.category !== 'HR' && user.category !== 'CEO') {
      throw new ForbiddenException(
        'Only HR or CEO can resolve uninformed absences',
      );
    }
    return this.regularizationService.resolvePendingAbsence(id, body, user.id);
  }

  @Get('unauthorized-absences')
  @Permissions('leave:read')
  @ApiOperation({ summary: 'List uninformed absence regularizations (HR/CEO only)' })
  @ApiResponse({ status: 200, description: 'Unauthorized absence regularization records' })
  @ApiResponse({ status: 403, description: 'Only HR or CEO can view unauthorized absence records' })
  listUnauthorizedAbsences(
    @CurrentUser() user: AuthenticatedUser,
    @Query('employeeId') employeeId?: string,
  ) {
    return this.regularizationService.listUnauthorizedAbsences(user, employeeId);
  }

  @Post('balances/adjustments')
  @Permissions('leave:approve')
  @ApiOperation({ summary: 'CEO-only manual CL balance adjustment' })
  @ApiResponse({ status: 201, description: 'CL adjustment ledger entry created' })
  @ApiResponse({ status: 400, description: 'Adjustment quantity must be non-zero' })
  @ApiResponse({ status: 403, description: 'Only CEO can adjust CL balances; self-adjustment forbidden' })
  adjustBalance(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AdjustLeaveBalanceDto,
  ) {
    return this.leavesService.adjustBalance(user, dto);
  }

  @Get('balances/:employeeId')
  @Permissions('leave:read')
  @ApiOperation({ summary: 'Get employee monthly CL balance (scoped)' })
  async getEmployeeBalance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('employeeId') employeeId: string,
    @Query('year') year?: string,
    @Query('month') month?: string,
  ) {
    await this.leavesService.assertCanAccessEmployeeScope(user, employeeId);
    const now = new Date();
    const y = year ? Number(year) : now.getUTCFullYear();
    const m = month ? Number(month) : now.getUTCMonth() + 1;
    return this.balanceService.getEmployeeBalance(employeeId, y, m);
  }

  @Get('summary/:employeeId')
  @Permissions('leave:read')
  @ApiOperation({
    summary: 'Get monthly leave & LOP summary for Payroll (scoped)',
  })
  async getEmployeeMonthlySummary(
    @CurrentUser() user: AuthenticatedUser,
    @Param('employeeId') employeeId: string,
    @Query('year') year?: string,
    @Query('month') month?: string,
  ) {
    const now = new Date();
    const y = year ? Number(year) : now.getUTCFullYear();
    const m = month ? Number(month) : now.getUTCMonth() + 1;
    return this.leavesService.getEmployeeMonthlySummary(user, employeeId, y, m);
  }

  @Get('transactions/:employeeId')
  @Permissions('leave:read')
  @ApiOperation({ summary: 'Get paginated LeaveLedger transaction history (scoped)' })
  getEmployeeTransactions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('employeeId') employeeId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const p = page ? Number(page) : 1;
    const l = limit ? Number(limit) : 20;
    return this.leavesService.getEmployeeTransactions(user, employeeId, p, l);
  }
}
