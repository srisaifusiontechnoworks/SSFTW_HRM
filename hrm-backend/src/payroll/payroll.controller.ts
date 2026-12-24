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

  @Permissions('payroll:read')
  @Get('runs')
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
    @Body() body: { decision: 'APPROVED' | 'REJECTED' },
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

  @Permissions('self_payslip:read')
  @Get('my-payslips')
  listMyPayslips(@CurrentUser() user: AuthenticatedUser) {
    return this.payrollService.listMyPayslips(user);
  }
}
