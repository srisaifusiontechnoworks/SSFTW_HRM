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
import {
  AssignEmployeeRotationDto,
  AssignShiftDto,
  BulkAssignShiftDto,
  BulkCreateShiftChangeRequestDto,
  CreateShiftChangeRequestDto,
  CreateShiftDto,
  CreateShiftRotationPatternDto,
  CreateShiftSundayDeclarationDto,
  ReviewShiftChangeRequestDto,
  ReviewShiftSundayDeclarationDto,
  UpdateShiftDto,
  UpdateWeeklyScheduleDto,
} from './dto/shift.dto.js';
import { ShiftsService } from './shifts.service.js';

@ApiTags('Shifts')
@ApiBearerAuth()
@Controller('shifts')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ShiftsController {
  constructor(private readonly shiftsService: ShiftsService) {}

  @Get('me')
  @Permissions('self_shift:read')
  getMyShifts(@CurrentUser() user: AuthenticatedUser) {
    return this.shiftsService.getMyShifts(user);
  }

  @Get()
  @Permissions('shift:read')
  listShifts(@Query('includeInactive') includeInactive?: string) {
    return this.shiftsService.listShifts(includeInactive === 'true');
  }

  @Post()
  @Permissions('shift:create')
  createShift(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateShiftDto,
  ) {
    return this.shiftsService.createShift(user, dto);
  }

  @Patch(':id')
  @Permissions('shift:manage')
  updateShift(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateShiftDto,
  ) {
    return this.shiftsService.updateShift(user, id, dto);
  }

  @Get('employees')
  @Permissions('shift:read')
  listAssignableEmployees(
    @CurrentUser() user: AuthenticatedUser,
    @Query('shiftId') shiftId?: string,
    @Query('effectiveFrom') effectiveFrom?: string,
    @Query('effectiveTo') effectiveTo?: string,
  ) {
    return this.shiftsService.listAssignableEmployees(user, {
      shiftId,
      effectiveFrom,
      effectiveTo,
    });
  }

  @Get('assignments')
  @Permissions('shift:read')
  listAssignments(
    @CurrentUser() user: AuthenticatedUser,
    @Query('employeeId') employeeId?: string,
    @Query('departmentId') departmentId?: string,
    @Query('activeOnly') activeOnly?: string,
  ) {
    return this.shiftsService.listAssignments(
      {
        employeeId,
        departmentId,
        activeOnly: activeOnly === 'true',
      },
      user,
    );
  }

  @Post('assignments')
  @Permissions('shift:assign')
  assignEmployeeShift(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignShiftDto,
  ) {
    return this.shiftsService.assignEmployeeShift(user, dto);
  }

  @Post('assignments/bulk')
  @Permissions('shift:assign')
  bulkAssignShifts(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: BulkAssignShiftDto,
  ) {
    return this.shiftsService.bulkAssignShifts(user, dto);
  }

  @Get('alerts/missing')
  @Permissions('shift:read')
  listMissingAlerts(@CurrentUser() user: AuthenticatedUser) {
    return this.shiftsService.syncAndListMissingAssignmentAlerts(user);
  }

  @Patch('alerts/missing/:id/acknowledge')
  @Permissions('shift:assign')
  acknowledgeMissingAlert(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.shiftsService.acknowledgeMissingAlert(user, id);
  }

  @Get('change-requests')
  @Permissions('shift:read')
  listChangeRequests(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: string,
  ) {
    return this.shiftsService.listChangeRequests(status, user);
  }

  @Post('change-requests')
  @Permissions('shift:read')
  createChangeRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateShiftChangeRequestDto,
  ) {
    return this.shiftsService.createChangeRequest(user, dto);
  }

  @Post('change-requests/bulk')
  @Permissions('shift:read')
  createBulkChangeRequests(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: BulkCreateShiftChangeRequestDto,
  ) {
    return this.shiftsService.createBulkChangeRequests(user, dto);
  }

  @Patch('change-requests/:id/manager-review')
  @Permissions('shift:read')
  managerReviewChangeRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    dto: {
      decision: 'APPROVED' | 'REJECTED';
      remarks?: string;
      modifiedShiftId?: string;
      modificationReason?: string;
    },
  ) {
    return this.shiftsService.managerReviewChangeRequest(
      user,
      id,
      dto?.decision ?? 'APPROVED',
      dto?.remarks,
      {
        modifiedShiftId: dto?.modifiedShiftId,
        modificationReason: dto?.modificationReason,
      },
    );
  }

  @Post('change-requests/:id/save-adjustment')
  @Permissions('shift:read')
  saveProposalAdjustment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    dto: {
      modifiedShiftId: string;
      proposedEmployeeIds?: string[];
      addedEmployeeIds?: string[];
      removedEmployeeIds?: string[];
      transferredEmployees?: Array<{ employeeId: string; toShiftId: string }>;
      reason: string;
    },
  ) {
    return this.shiftsService.saveProposalAdjustment(user, id, dto);
  }

  @Patch('change-requests/:id/ppc-approve')
  @Permissions('shift:approve')
  ppcApproveChangeRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    dto: ReviewShiftChangeRequestDto & {
      modifiedShiftId?: string;
      effectiveFrom?: string;
      effectiveTo?: string;
      modificationReason?: string;
    },
  ) {
    return this.shiftsService.ppcReviewChangeRequest(
      user,
      id,
      'APPROVED',
      dto?.remarks,
      {
        modifiedShiftId: dto?.modifiedShiftId,
        effectiveFrom: dto?.effectiveFrom,
        effectiveTo: dto?.effectiveTo,
        modificationReason: dto?.modificationReason,
      },
    );
  }

  @Patch('change-requests/:id/ppc-reject')
  @Permissions('shift:approve')
  ppcRejectChangeRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewShiftChangeRequestDto,
  ) {
    return this.shiftsService.ppcReviewChangeRequest(
      user,
      id,
      'REJECTED',
      dto?.remarks,
    );
  }

  @Patch('change-requests/:id/hr-approve')
  @Permissions('shift:approve')
  hrApproveChangeRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    dto: ReviewShiftChangeRequestDto & {
      modifiedShiftId?: string;
      modificationReason?: string;
    },
  ) {
    return this.shiftsService.hrReviewManagerChangeRequest(
      user,
      id,
      'APPROVED',
      dto?.remarks,
      {
        modifiedShiftId: dto?.modifiedShiftId,
        modificationReason: dto?.modificationReason,
      },
    );
  }

  @Patch('change-requests/:id/hr-reject')
  @Permissions('shift:approve')
  hrRejectChangeRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewShiftChangeRequestDto,
  ) {
    return this.shiftsService.hrReviewManagerChangeRequest(
      user,
      id,
      'REJECTED',
      dto?.remarks,
    );
  }

  @Patch('change-requests/:id/executive-approve')
  @Permissions('shift:approve')
  executiveApproveChangeRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    dto: ReviewShiftChangeRequestDto & {
      modifiedShiftId?: string;
      modificationReason?: string;
    },
  ) {
    return this.shiftsService.executiveReviewManagerChangeRequest(
      user,
      id,
      'APPROVED',
      dto?.remarks,
      {
        modifiedShiftId: dto?.modifiedShiftId,
        modificationReason: dto?.modificationReason,
      },
    );
  }

  @Patch('change-requests/:id/executive-reject')
  @Permissions('shift:approve')
  executiveRejectChangeRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewShiftChangeRequestDto,
  ) {
    return this.shiftsService.executiveReviewManagerChangeRequest(
      user,
      id,
      'REJECTED',
      dto?.remarks,
    );
  }

  @Post('change-requests/:id/ppc-resubmit')
  @Permissions('shift:approve')
  ppcResubmitRejectedRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    dto: {
      modifiedShiftId: string;
      effectiveFrom?: string;
      effectiveTo?: string;
      reason: string;
    },
  ) {
    return this.shiftsService.ppcResubmitRejectedRequest(user, id, dto);
  }

  @Post('change-requests/:id/enable-supervisor-edit')
  @Permissions('shift:approve')
  enableSupervisorEditAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    dto: {
      supervisorUserId: string;
      permittedTask: string;
      reason: string;
      expiresAt?: string;
    },
  ) {
    return this.shiftsService.enableSupervisorEditAccess(user, id, dto);
  }

  @Post('change-requests/:id/ppc-forward-to-manager')
  @Permissions('shift:approve')
  ppcForwardToManager(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto?: { remarks?: string },
  ) {
    return this.shiftsService.ppcForwardToManager(user, id, dto?.remarks);
  }

  @Post(':shiftId/forward-to-manager')
  @Permissions('shift:approve')
  ppcForwardShiftToManager(
    @CurrentUser() user: AuthenticatedUser,
    @Param('shiftId') shiftId: string,
    @Body() dto?: { remarks?: string },
  ) {
    return this.shiftsService.ppcForwardShiftToManager(
      user,
      shiftId,
      dto?.remarks,
    );
  }

  @Post('change-requests/:id/supervisor-resubmit')
  @Permissions('shift:read')
  supervisorResubmitRejectedRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    dto: {
      modifiedShiftId: string;
      effectiveFrom?: string;
      effectiveTo?: string;
      reason: string;
    },
  ) {
    return this.shiftsService.supervisorResubmitRejectedRequest(user, id, dto);
  }

  @Get('supervisor-edit-grants')
  @Permissions('shift:read')
  listSupervisorEditGrants(@CurrentUser() user: AuthenticatedUser) {
    return this.shiftsService.listSupervisorEditGrants(user);
  }

  @Get('rotations')
  @Permissions('shift:read')
  listRotations() {
    return this.shiftsService.listRotations();
  }

  @Post('rotations')
  @Permissions('shift:manage')
  createRotationPattern(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateShiftRotationPatternDto,
  ) {
    return this.shiftsService.createRotationPattern(user, dto);
  }

  @Post('rotations/assign')
  @Permissions('shift:assign')
  assignEmployeeRotation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignEmployeeRotationDto,
  ) {
    return this.shiftsService.assignEmployeeRotation(user, dto);
  }

  @Get('weekly-schedule')
  @Permissions('shift:read')
  getWeeklySchedule() {
    return this.shiftsService.getWeeklySchedule();
  }

  @Patch('weekly-schedule')
  @Permissions('shift:manage')
  updateWeeklySchedule(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateWeeklyScheduleDto,
  ) {
    return this.shiftsService.updateWeeklySchedule(user, dto);
  }

  @Get('sunday-declarations')
  @Permissions('shift:read')
  listSundayDeclarations() {
    return this.shiftsService.listSundayDeclarations();
  }

  @Post('sunday-declarations')
  @Permissions('shift:manage')
  declareSundayWork(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateShiftSundayDeclarationDto,
  ) {
    return this.shiftsService.declareSundayWork(user, dto);
  }

  @Patch('sunday-declarations/:id/approve')
  @Permissions('shift:approve')
  approveSundayDeclaration(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewShiftSundayDeclarationDto,
  ) {
    return this.shiftsService.reviewSundayDeclaration(
      user,
      id,
      'APPROVED',
      dto?.decisionReason,
    );
  }

  @Patch('sunday-declarations/:id/reject')
  @Permissions('shift:approve')
  rejectSundayDeclaration(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewShiftSundayDeclarationDto,
  ) {
    return this.shiftsService.reviewSundayDeclaration(
      user,
      id,
      'REJECTED',
      dto?.decisionReason,
    );
  }

  @Get('audit-logs')
  @Permissions('shift:read')
  listAuditLogs(@CurrentUser() user: AuthenticatedUser) {
    return this.shiftsService.listAuditLogs(user);
  }
}
