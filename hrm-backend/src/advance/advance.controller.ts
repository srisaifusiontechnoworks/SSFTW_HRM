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
import { AdvanceService } from './advance.service.js';

@ApiTags('advance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('advance')
export class AdvanceController {
  constructor(private readonly advanceService: AdvanceService) {}

  @Permissions('advance:salary_component_read')
  @Get('salary-components')
  getSalaryComponents(@CurrentUser() user: AuthenticatedUser) {
    return this.advanceService.getSalaryComponents(user);
  }

  @Permissions('advance:read')
  @Get('policies')
  listPolicies() {
    return this.advanceService.listPolicies();
  }

  @Permissions('advance:policy_manage')
  @Post('policies')
  createPolicy(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      category: 'SALARY_ADVANCE' | 'LOAN';
      salaryComponent: string;
      maxConcurrentAdvances: number;
      maxMonthlyDeduction: number;
      repaymentStartMonthsAfter: number;
      effectiveFrom: string;
    },
  ) {
    return this.advanceService.createPolicy(user, body);
  }

  @Permissions('advance:approve_executive')
  @Patch('policies/:id/review')
  reviewPolicy(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    body: { decision: 'APPROVED' | 'REJECTED' | 'RETURNED'; remarks?: string },
  ) {
    return this.advanceService.reviewPolicy(user, id, body);
  }

  @Permissions('advance:self_read')
  @Get('requests')
  listRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.advanceService.listRequests(user);
  }

  @Permissions('advance:self_apply')
  @Post('requests')
  applyAdvance(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      category: 'SALARY_ADVANCE' | 'LOAN';
      requestedAmount: number;
      tenureMonths: number;
      reason: string;
    },
  ) {
    return this.advanceService.applyAdvance(user, body);
  }

  @Permissions('workflow:act_assigned')
  @Patch('requests/:id/review')
  reviewRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    body: {
      decision: 'APPROVED' | 'REJECTED' | 'RETURNED';
      approvedAmount?: number;
      remarks?: string;
      aboveCeilingReason?: string;
    },
  ) {
    return this.advanceService.reviewRequest(user, id, body);
  }

  @Permissions('advance:disburse')
  @Post('requests/:id/disburse')
  disburseRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { reference: string },
  ) {
    return this.advanceService.disburseRequest(user, id, body);
  }

  @Permissions('advance:repayment_manage')
  @Post('requests/:id/repayments')
  recordRepayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    body: {
      amount: number;
      method:
        | 'PAYROLL_DEDUCTION'
        | 'MANUAL_CASH'
        | 'MANUAL_BANK'
        | 'FINAL_SETTLEMENT';
      reference: string;
      evidenceNote?: string;
      payrollRunId?: string;
    },
  ) {
    return this.advanceService.recordRepayment(user, id, body);
  }

  @Permissions('advance:financial_read')
  @Get('requests/:id/financial-context')
  getRequestFinancialContext(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.advanceService.getRequestFinancialContext(user, id);
  }

  @Permissions('advance:executive_read')
  @Get('executive-summary')
  getExecutiveSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.advanceService.getExecutiveSummary(user);
  }

  @Permissions('advance:read')
  @Patch('requests/:id/recovery-config')
  configureRecovery(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    body: {
      recoveryMode: 'SINGLE_PAYMENT' | 'MONTHLY_INSTALLMENT';
      maxMonthlyInstallment?: number;
    },
  ) {
    return this.advanceService.configureRecovery(user, id, body);
  }

  @Permissions('advance:repayment_reverse')
  @Post('repayments/:repaymentId/reverse')
  reverseRepayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('repaymentId') repaymentId: string,
    @Body() body: { reason: string; reference: string },
  ) {
    return this.advanceService.reverseRepayment(user, repaymentId, body);
  }
}
