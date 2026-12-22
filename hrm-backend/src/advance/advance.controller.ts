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
import { AdvanceService } from './advance.service.js';

@ApiTags('advance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('advance')
export class AdvanceController {
  constructor(private readonly advanceService: AdvanceService) {}

  @Get('salary-components')
  getSalaryComponents(@CurrentUser() user: AuthenticatedUser) {
    return this.advanceService.getSalaryComponents(user);
  }

  @Get('policies')
  listPolicies() {
    return this.advanceService.listPolicies();
  }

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

  @Patch('policies/:id/review')
  reviewPolicy(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    body: { decision: 'APPROVED' | 'REJECTED' | 'RETURNED'; remarks?: string },
  ) {
    return this.advanceService.reviewPolicy(user, id, body);
  }

  @Get('requests')
  listRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.advanceService.listRequests(user);
  }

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

  @Post('requests/:id/disburse')
  disburseRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { reference: string },
  ) {
    return this.advanceService.disburseRequest(user, id, body);
  }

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

  @Get('requests/:id/financial-context')
  getRequestFinancialContext(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.advanceService.getRequestFinancialContext(user, id);
  }

  @Get('executive-summary')
  getExecutiveSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.advanceService.getExecutiveSummary(user);
  }

  @Post('repayments/:repaymentId/reverse')
  reverseRepayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('repaymentId') repaymentId: string,
    @Body() body: { reason: string; reference: string },
  ) {
    return this.advanceService.reverseRepayment(user, repaymentId, body);
  }
}
