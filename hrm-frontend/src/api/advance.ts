import { apiClient } from './client';

export type AdvanceCategory = 'SALARY_ADVANCE' | 'LOAN';

export interface AdvancePolicyRecord {
  id: string;
  category: AdvanceCategory;
  version: number;
  status: string;
  salaryComponent: string;
  maxConcurrentAdvances: number;
  maxMonthlyDeduction: string | number;
  repaymentStartMonthsAfter: number;
  effectiveFrom: string;
  isActive: boolean;
  reviewRemarks?: string | null;
}

export interface AdvanceRequestRecord {
  id: string;
  employeeId: string;
  category: AdvanceCategory;
  status: string;
  requestedAmount: string | number;
  approvedAmount?: string | number | null;
  tenureMonths: number;
  monthlyInstallment?: string | number | null;
  reason: string;
  earnedSalarySnap?: string | number | null;
  isAboveCeiling: boolean;
  aboveCeilingReason?: string | null;
  disbursedAmount?: string | number | null;
  disbursedAt?: string | null;
  disbursementRef?: string | null;
  outstandingPrincipal: string | number;
  reviewRemarks?: string | null;
  createdAt: string;
  employee?: {
    id: string;
    firstName: string;
    lastName: string;
    employeeCode: string;
  } | null;
}

export const advanceApi = {
  getRequestFinancialContext: (id: string) =>
    apiClient.get<{
      requestId: string;
      employeeId: string;
      category: AdvanceCategory;
      concurrentActiveCount: number;
      maxConcurrentAdvances: number;
      totalDisbursedThisMonth: number;
      totalOutstandingPrincipal: number;
      earnedSalarySnap: number;
      requestedAmount: number;
      remainingNormalEligibility: number;
      isAboveCeiling: boolean;
      excessAmount: number;
      installments: Array<{
        id: string;
        installmentNumber: number;
        dueDate: string;
        scheduledAmount: string | number;
        collectedAmount: string | number;
        remainingAmount: string | number;
        status: string;
      }>;
    }>(`/advance/requests/${id}/financial-context`),
  getExecutiveSummary: () =>
    apiClient.get<{
      totalDisbursedThisMonth: number;
      totalOutstandingPrincipal: number;
      pendingCount: number;
      approvedUndisbursedCount: number;
      totalRequests: number;
    }>('/advance/executive-summary'),
  getSalaryComponents: () =>
    apiClient.get<Array<{ code: string; name: string; active: boolean }>>(
      '/advance/salary-components',
    ),
  listPolicies: () => apiClient.get<AdvancePolicyRecord[]>('/advance/policies'),
  createPolicy: (payload: {
    category: AdvanceCategory;
    salaryComponent: string;
    maxConcurrentAdvances: number;
    maxMonthlyDeduction: number;
    repaymentStartMonthsAfter: number;
    effectiveFrom: string;
  }) => apiClient.post<AdvancePolicyRecord>('/advance/policies', payload),
  reviewPolicy: (
    id: string,
    decision: 'APPROVED' | 'REJECTED' | 'RETURNED',
    remarks?: string,
  ) => apiClient.patch(`/advance/policies/${id}/review`, { decision, remarks }),
  listRequests: () => apiClient.get<AdvanceRequestRecord[]>('/advance/requests'),
  applyAdvance: (payload: {
    category: AdvanceCategory;
    requestedAmount: number;
    tenureMonths: number;
    reason: string;
  }) => apiClient.post<AdvanceRequestRecord>('/advance/requests', payload),
  reviewRequest: (
    id: string,
    decision: 'APPROVED' | 'REJECTED' | 'RETURNED',
    remarks?: string,
    aboveCeilingReason?: string,
  ) =>
    apiClient.patch(`/advance/requests/${id}/review`, {
      decision,
      remarks,
      aboveCeilingReason,
    }),
  disburseRequest: (id: string, reference: string) =>
    apiClient.post(`/advance/requests/${id}/disburse`, { reference }),
  recordRepayment: (
    id: string,
    payload: {
      amount: number;
      method: 'MANUAL_CASH' | 'MANUAL_BANK' | 'FINAL_SETTLEMENT';
      reference: string;
      evidenceNote?: string;
    },
  ) => apiClient.post(`/advance/requests/${id}/repayments`, payload),
};
