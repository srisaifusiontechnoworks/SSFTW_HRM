import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { HierarchyService } from './hierarchy.service.js';

@ApiTags('hierarchy')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('hierarchy')
export class HierarchyController {
  constructor(private readonly hierarchyService: HierarchyService) {}

  @Post('supervisor-ppc')
  assignSupervisorToPpc(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { supervisorUserId: string; ppcUserId: string },
  ) {
    return this.hierarchyService.assignSupervisorToPpc(user, body);
  }

  @Post('ppc-manager')
  assignPpcToManager(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { ppcUserId: string; managerUserId: string },
  ) {
    return this.hierarchyService.assignPpcToManager(user, body);
  }

  @Get('responsibility')
  getEffectiveResponsibility(
    @CurrentUser() user: AuthenticatedUser,
    @Query('userId') userId?: string,
  ) {
    return this.hierarchyService.getEffectiveResponsibility(user, userId);
  }

  @Post('reassignment-requests')
  initiateReassignment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { employeeId: string; toSupervisorUserId: string; reason: string },
  ) {
    return this.hierarchyService.initiateSupervisorReassignment(user, body);
  }

  @Patch('reassignment-requests/:id/review')
  reviewReassignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED'; rejectionReason?: string },
  ) {
    return this.hierarchyService.reviewSupervisorReassignment(user, id, body);
  }

  @Get('reassignment-requests')
  listReassignmentRequests() {
    return this.hierarchyService.listReassignmentRequests();
  }

  @Get('employees/:employeeId/reporting')
  getEmployeeReporting(
    @CurrentUser() user: AuthenticatedUser,
    @Param('employeeId') employeeId: string,
    @Query('supervisorUserId') supervisorUserId?: string,
  ) {
    return this.hierarchyService.resolveEmployeeReporting(user, employeeId, supervisorUserId);
  }

  @Get('designation-rules')
  @Permissions('employee:read')
  listDesignationRules(@Query('departmentId') departmentId?: string) {
    return this.hierarchyService.listDesignationRules(departmentId);
  }

  @Post('designation-rules')
  @Permissions('employee:manage')
  createDesignationRule(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    dto: {
      departmentId: string;
      childDesignationId: string;
      parentDesignationId?: string | null;
      reportsToHr?: boolean;
    },
  ) {
    return this.hierarchyService.createDesignationRule(dto, user);
  }

  @Post('designation-rules/:id/preview')
  @Permissions('employee:manage')
  previewRuleImpact(
    @Param('id') id: string,
    @Body() dto: { isActive?: boolean },
  ) {
    return this.hierarchyService.previewRuleImpact(id, dto.isActive ?? false);
  }

  @Patch('designation-rules/:id')
  @Permissions('employee:manage')
  toggleDesignationRule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: { isActive: boolean; reason?: string; snapshotHash?: string },
  ) {
    return this.hierarchyService.toggleDesignationRule(
      id,
      dto.isActive,
      user,
      dto.reason,
      dto.snapshotHash,
    );
  }

  @Get('permitted-authorities')
  @Permissions('employee:read')
  getPermittedAuthorities(
    @Query('departmentId') departmentId: string,
    @Query('designationId') designationId: string,
  ) {
    return this.hierarchyService.getPermittedAuthorities(
      departmentId,
      designationId,
    );
  }

  @Post('employees/:employeeId/reporting/preview')
  @Permissions('employee:manage')
  previewReportingChange(
    @Param('employeeId') employeeId: string,
    @Body()
    dto: { managerEmployeeId?: string | null; reportsToHr?: boolean },
  ) {
    return this.hierarchyService.previewReportingChange(
      employeeId,
      dto.managerEmployeeId ?? null,
      Boolean(dto.reportsToHr),
    );
  }

  @Post('employees/:employeeId/reporting/apply')
  @Permissions('employee:manage')
  applyReportingChange(
    @CurrentUser() user: AuthenticatedUser,
    @Param('employeeId') employeeId: string,
    @Body()
    dto: {
      managerEmployeeId?: string | null;
      reportsToHr?: boolean;
      assignedHrId?: string | null;
      reason: string;
      snapshotHash: string;
    },
  ) {
    return this.hierarchyService.applyReportingChange(employeeId, dto, user);
  }
}
