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
import { PayrollService } from './payroll.service.js';

@ApiTags('payroll')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('payroll')
export class PayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  @Permissions('payroll:structure_manage')
  @Post('salary-structures')
  createSalaryStructure(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      employeeId: string;
      grossSalary: number;
      pfApplicable?: boolean;
      esiApplicable?: boolean;
      effectiveFrom: string;
    },
  ) {
    return this.payrollService.createSalaryStructure(user, body);
  }

  @Get('operational-readiness')
  getOperationalReadiness(@CurrentUser() user: AuthenticatedUser) {
    return this.payrollService.getOperationalReadiness(user);
  }

  @Permissions('payroll:read')
  @Get('department-summary')
  getDepartmentSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query('periodStart') periodStart?: string,
    @Query('periodEnd') periodEnd?: string,
  ) {
    return this.payrollService.getDepartmentSummary(user, periodStart, periodEnd);
  }

  @Permissions('payroll:read')
  @Get('employee-breakup')
  @Permissions('payroll:read')
  getEmployeeBreakup(
    @CurrentUser() user: AuthenticatedUser,
    @Query('periodStart') periodStart?: string,
    @Query('periodEnd') periodEnd?: string,
  ) {
    return this.payrollService.getEmployeeBreakup(user, periodStart, periodEnd);
  }

  @Get('eligibility')
  @Permissions('payroll:process')
  listEligibility(@CurrentUser() user: AuthenticatedUser) {
    return this.payrollService.listPayrollEligibilityConfig(user);
  }

  @Patch('eligibility/:employeeId')
  @Permissions('payroll:process')
  setEligibility(
    @CurrentUser() user: AuthenticatedUser,
    @Param('employeeId') employeeId: string,
    @Body() body: { enabled: boolean },
  ) {
    return this.payrollService.setEmployeePayrollEligibility(
      user,
      employeeId,
      Boolean(body?.enabled),
    );
  }

  @Get('runs')
  @Permissions('payroll:read')
  listRuns(@CurrentUser() user: AuthenticatedUser) {
    return this.payrollService.listRuns(user);
  }

  @Permissions('payroll:process')
  @Post('runs')
  createPayrollRun(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { periodStart: string; periodEnd: string },
  ) {
    return this.payrollService.createPayrollRun(user, body);
  }

  @Permissions('payroll:approve_executive')
  @Patch('runs/:id/review')
  reviewPayrollRun(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED'; remarks?: string },
  ) {
    return this.payrollService.reviewPayrollRun(user, id, body);
  }

  @Permissions('payroll:pay')
  @Post('payslips/:payslipId/payments')
  recordPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('payslipId') payslipId: string,
    @Body()
    body: { amount: number; reference: string; idempotencyKey: string },
  ) {
    return this.payrollService.recordPayment(user, payslipId, body);
  }

  @Permissions('payroll:read')
  @Get('config')
  getConfig(@CurrentUser() user: AuthenticatedUser) {
    return this.payrollService.getConfig(user);
  }

  @Permissions('payroll:process')
  @Post('config')
  updateConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { otRateMultiplier?: number; effectiveFrom: string },
  ) {
    return this.payrollService.updateConfig(user, body);
  }

  @Permissions('payroll:approve_executive')
  @Post('payslips/:payslipId/adjustments')
  adjustPayslip(
    @CurrentUser() user: AuthenticatedUser,
    @Param('payslipId') payslipId: string,
    @Body() body: { amount: number; reason: string; reference: string },
  ) {
    return this.payrollService.adjustPayslip(user, payslipId, body);
  }

  @Permissions('self_payslip:read')
  @Get('my-payslips')
  listMyPayslips(@CurrentUser() user: AuthenticatedUser) {
    return this.payrollService.listMyPayslips(user);
  }
}
