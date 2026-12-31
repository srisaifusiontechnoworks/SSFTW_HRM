import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { AdvanceController } from '../advance/advance.controller.js';
import { OvertimeController } from '../overtime/overtime.controller.js';
import { PayrollController } from '../payroll/payroll.controller.js';
import { PERMISSIONS_KEY } from './decorators/permissions.decorator.js';
import { PermissionsGuard } from './guards/permissions.guard.js';

describe('Overtime, Advance & Payroll Central RBAC Protection', () => {
  const reflector = new Reflector();

  it('denies access via PermissionsGuard when permission is missing or explicitly denied', async () => {
    const evalService = {
      hasAllPermissions: vi.fn().mockResolvedValue(false),
    };
    const guard = new PermissionsGuard(reflector, evalService as any);

    const ctx = {
      getHandler: () => PayrollController.prototype.recordPayment,
      getClass: () => PayrollController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: 'user-1', category: 'HR' } }),
      }),
    } as any;

    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    expect(evalService.hasAllPermissions).toHaveBeenCalledWith('user-1', [
      'payroll:pay',
    ]);
  });

  it('allows access via PermissionsGuard when PermissionEvaluationService grants permission', async () => {
    const evalService = {
      hasAllPermissions: vi.fn().mockResolvedValue(true),
    };
    const guard = new PermissionsGuard(reflector, evalService as any);

    const ctx = {
      getHandler: () => AdvanceController.prototype.getExecutiveSummary,
      getClass: () => AdvanceController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: 'ceo-1', category: 'CEO' } }),
      }),
    } as any;

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(evalService.hasAllPermissions).toHaveBeenCalledWith('ceo-1', [
      'advance:executive_read',
    ]);
  });

  it.each([
    // Overtime (18)
    ['OvertimeController.getPpcSupervisors', OvertimeController.prototype.getPpcSupervisors, ['overtime:lookup']],
    ['OvertimeController.getSupervisorDepartment', OvertimeController.prototype.getSupervisorDepartment, ['overtime:lookup']],
    ['OvertimeController.getSupervisorEmployees', OvertimeController.prototype.getSupervisorEmployees, ['overtime:lookup']],
    ['OvertimeController.getEligibleEmployeesForRequest', OvertimeController.prototype.getEligibleEmployeesForRequest, ['overtime:lookup']],
    ['OvertimeController.getWorkflowTimeline', OvertimeController.prototype.getWorkflowTimeline, ['overtime:read']],
    ['OvertimeController.listRequests', OvertimeController.prototype.listRequests, ['overtime:read']],
    ['OvertimeController.createPlanned', OvertimeController.prototype.createPlanned, ['overtime:create_planned']],
    ['OvertimeController.assignEmployees', OvertimeController.prototype.assignEmployees, ['overtime:assign_employees']],
    ['OvertimeController.createEmergency', OvertimeController.prototype.createEmergency, ['overtime:create_emergency']],
    ['OvertimeController.editAssignments', OvertimeController.prototype.editAssignments, ['overtime:assign_employees']],
    ['OvertimeController.review', OvertimeController.prototype.review, ['overtime:approve']],
    ['OvertimeController.verifyAttendance', OvertimeController.prototype.verifyAttendance, ['overtime:verify_attendance']],
    ['OvertimeController.cancel', OvertimeController.prototype.cancel, ['overtime:cancel']],
    ['OvertimeController.getEligibility', OvertimeController.prototype.getEligibility, ['overtime:eligibility_read']],
    ['OvertimeController.setEligibility', OvertimeController.prototype.setEligibility, ['overtime:eligibility_manage']],
    ['OvertimeController.listRates', OvertimeController.prototype.listRates, ['overtime:rate_read']],
    ['OvertimeController.proposeRate', OvertimeController.prototype.proposeRate, ['overtime:rate_manage']],
    ['OvertimeController.reviewRate', OvertimeController.prototype.reviewRate, ['overtime:rate_approve']],
    // Advance (12)
    ['AdvanceController.getSalaryComponents', AdvanceController.prototype.getSalaryComponents, ['advance:salary_component_read']],
    ['AdvanceController.listPolicies', AdvanceController.prototype.listPolicies, ['advance:read']],
    ['AdvanceController.createPolicy', AdvanceController.prototype.createPolicy, ['advance:policy_manage']],
    ['AdvanceController.reviewPolicy', AdvanceController.prototype.reviewPolicy, ['advance:approve_executive']],
    ['AdvanceController.listRequests', AdvanceController.prototype.listRequests, ['advance:self_read']],
    ['AdvanceController.applyAdvance', AdvanceController.prototype.applyAdvance, ['advance:self_apply']],
    ['AdvanceController.reviewRequest', AdvanceController.prototype.reviewRequest, ['workflow:act_assigned']],
    ['AdvanceController.disburseRequest', AdvanceController.prototype.disburseRequest, ['advance:disburse']],
    ['AdvanceController.recordRepayment', AdvanceController.prototype.recordRepayment, ['advance:repayment_manage']],
    ['AdvanceController.getRequestFinancialContext', AdvanceController.prototype.getRequestFinancialContext, ['advance:financial_read']],
    ['AdvanceController.getExecutiveSummary', AdvanceController.prototype.getExecutiveSummary, ['advance:executive_read']],
    ['AdvanceController.reverseRepayment', AdvanceController.prototype.reverseRepayment, ['advance:repayment_reverse']],
    // Payroll (6)
    ['PayrollController.createSalaryStructure', PayrollController.prototype.createSalaryStructure, ['payroll:structure_manage']],
    ['PayrollController.listRuns', PayrollController.prototype.listRuns, ['payroll:read']],
    ['PayrollController.createPayrollRun', PayrollController.prototype.createPayrollRun, ['payroll:process']],
    ['PayrollController.reviewPayrollRun', PayrollController.prototype.reviewPayrollRun, ['payroll:approve_executive']],
    ['PayrollController.recordPayment', PayrollController.prototype.recordPayment, ['payroll:pay']],
    ['PayrollController.listMyPayslips', PayrollController.prototype.listMyPayslips, ['self_payslip:read']],
  ])('declares @Permissions metadata for %s', (_name, handler, expected) => {
    expect(reflector.get<string[]>(PERMISSIONS_KEY, handler)).toEqual(expected);
  });
});
