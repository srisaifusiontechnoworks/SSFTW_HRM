import { apiClient } from './client';

export interface EmployeeBreakupItem {
  employeeId: string;
  employeeCode: string;
  name: string;
  department: string | null;
  designation: string;
  payrollEligible: boolean;
  hasSalaryStructure: boolean;
  grossSalary: number | null;
  attendance: {
    presentDays: number;
    clDays: number;
    lopDays: number;
    holidays: number;
    weeklyOffs: number;
    calendarDays: number;
  } | null;
  breakup: {
    basicEarned: number;
    hraEarned: number;
    daEarned: number;
    conveyanceEarned: number;
    empPf: number;
    emprEps: number;
    emprEpf: number;
    empEsi: number;
    emprEsi: number;
    lopDeduction: number;
    netSalary: number;
  } | null;
  salaryHistory: Array<{
    version: number;
    grossSalary: number;
    effectiveFrom: string;
    isActive: boolean;
  }>;
}

export interface PayrollEligibilityItem {
  employeeId: string;
  employeeCode: string;
  name: string;
  category: string;
  payrollEligible: boolean;
  hasValidSalaryStructure: boolean;
  blockingReason: string | null;
  payrollEligibilityUpdatedAt: string | null;
}

export interface OtLopConversionSnapshot {
  originalLopDays: number;
  totalEligibleOtHours: number;
  convertedOtHours: number;
  restoredDays: number;
  adjustedLopDays: number;
  remainingPayableOtHours: number;
}

export interface PayrollRejectionEntry {
  actorUserId: string | null;
  remarks: string | null;
  rejectedAt: string;
}

export interface PayrollRunRecord {
  id: string;
  month: number;
  year: number;
  status: string;
  paymentStatus: string;
  createdAt: string;
  latestRejection?: PayrollRejectionEntry | null;
  rejectionHistory?: PayrollRejectionEntry[];
  payslips?: PayslipRecord[];
}

export interface PayslipRecord {
  id: string;
  payrollRunId: string;
  employeeId: string;
  basicEarned: string | number;
  hraEarned: string | number;
  daEarned: string | number;
  conveyanceEarned: string | number;
  otPay: string | number;
  grossEarned: string | number;
  empPf: string | number;
  empEsi: string | number;
  loanRecovery: string | number;
  salaryAdvanceRecovery: string | number;
  netSalary: string | number;
  emprEps: string | number;
  emprEpf: string | number;
  emprEsi: string | number;
  otLopConversionSnapshot?: OtLopConversionSnapshot | null;
  paidAmount: string | number;
  paymentStatus: string;
  payrollRun?: { month: number; year: number; status: string };
}

export interface OperationalReadinessItem {
  employeeId: string;
  employeeCode: string;
  name: string;
  department: string | null;
  payrollEligible: boolean;
}

export interface DepartmentPayrollSummary {
  departmentId: string;
  departmentName: string;
  employeeCount: number;
  eligibleCount: number;
  totalGross: number;
  totalNet: number;
  totalEmpPf: number;
  totalEmpEsi: number;
}

export const payrollApi = {
  getOperationalReadiness: async (): Promise<OperationalReadinessItem[]> => {
    const { data } = await apiClient.get('/payroll/operational-readiness');
    return data;
  },
  getDepartmentSummary: async (
    periodStart?: string,
    periodEnd?: string,
  ): Promise<DepartmentPayrollSummary[]> => {
    const { data } = await apiClient.get('/payroll/department-summary', {
      params: { periodStart, periodEnd },
    });
    return data;
  },
  listRuns: async (): Promise<PayrollRunRecord[]> => {
    const { data } = await apiClient.get('/payroll/runs');
    return data;
  },
  createRun: async (payload: { periodStart: string; periodEnd: string }) => {
    const { data } = await apiClient.post('/payroll/runs', payload);
    return data;
  },
  reviewRun: async (
    id: string,
    payload: { decision: 'APPROVED' | 'REJECTED'; remarks?: string },
  ) => {
    const { data } = await apiClient.patch(`/payroll/runs/${id}/review`, payload);
    return data;
  },
  createSalaryStructure: async (payload: {
    employeeId: string;
    grossSalary: number;
    pfApplicable?: boolean;
    esiApplicable?: boolean;
    effectiveFrom: string;
  }) => {
    const { data } = await apiClient.post('/payroll/salary-structures', payload);
    return data;
  },
  recordPayment: async (
    payslipId: string,
    payload: { amount: number; reference: string; idempotencyKey: string },
  ) => {
    const { data } = await apiClient.post(`/payroll/payslips/${payslipId}/payments`, payload);
    return data;
  },
  listMyPayslips: async (): Promise<PayslipRecord[]> => {
    const { data } = await apiClient.get('/payroll/my-payslips');
    return data;
  },
  getConfig: async () => {
    const { data } = await apiClient.get('/payroll/config');
    return data;
  },
  updateConfig: async (payload: { effectiveFrom: string }) => {
    const { data } = await apiClient.post('/payroll/config', payload);
    return data;
  },
  adjustPayslip: async (
    payslipId: string,
    payload: { amount: number; reason: string; reference: string },
  ) => {
    const { data } = await apiClient.post(`/payroll/payslips/${payslipId}/adjustments`, payload);
    return data;
  },
  listEligibility: async () => {
    const { data } = await apiClient.get<PayrollEligibilityItem[]>(
      '/payroll/eligibility',
    );
    return data;
  },
  setEligibility: async (employeeId: string, enabled: boolean) => {
    const { data } = await apiClient.patch(`/payroll/eligibility/${employeeId}`, {
      enabled,
    });
    return data;
  },
  getEmployeeBreakup: async (periodStart: string, periodEnd: string) => {
    const { data } = await apiClient.get<EmployeeBreakupItem[]>(
      '/payroll/employee-breakup',
      { params: { periodStart, periodEnd } },
    );
    return data;
  },
  reversePayment: async (
    paymentId: string,
    payload: {
      amount: number;
      reason: string;
      reference: string;
      idempotencyKey: string;
    },
  ) => {
    const { data } = await apiClient.post(
      `/payroll/payments/${paymentId}/reverse`,
      payload,
    );
    return data;
  },
  initiatePayslipCorrection: async (
    payslipId: string,
    payload: {
      snapshotJson: Record<string, unknown>;
      reason: string;
      reference: string;
    },
  ) => {
    const { data } = await apiClient.post(
      `/payroll/payslips/${payslipId}/versions`,
      payload,
    );
    return data;
  },
  reviewPayslipVersion: async (
    versionId: string,
    payload: { decision: 'APPROVED' | 'REJECTED' },
  ) => {
    const { data } = await apiClient.patch(
      `/payroll/payslip-versions/${versionId}/review`,
      payload,
    );
    return data;
  },
  listPayslipVersions: async (payslipId: string) => {
    const { data } = await apiClient.get(`/payroll/payslips/${payslipId}/versions`);
    return data;
  },
  createQuery: async (payload: {
    payrollRunId?: string;
    category: string;
    description: string;
  }) => {
    const { data } = await apiClient.post('/payroll/queries', payload);
    return data;
  },
  listQueries: async () => {
    const { data } = await apiClient.get('/payroll/queries');
    return data;
  },
  replyQuery: async (id: string, payload: { message: string }) => {
    const { data } = await apiClient.post(`/payroll/queries/${id}/messages`, payload);
    return data;
  },
  updateQueryStatus: async (id: string, payload: { status: string }) => {
    const { data } = await apiClient.patch(`/payroll/queries/${id}/status`, payload);
    return data;
  },
  upsertCalendar: async (payload: {
    month: number;
    year: number;
    attendanceCutoff: string;
    processingDate: string;
    approvalDeadline: string;
    expectedPaymentDate: string;
  }) => {
    const { data } = await apiClient.put('/payroll/calendar', payload);
    return data;
  },
  listCalendars: async () => {
    const { data } = await apiClient.get('/payroll/calendar');
    return data;
  },
  getVariance: async () => {
    const { data } = await apiClient.get('/payroll/variance');
    return data;
  },
};
