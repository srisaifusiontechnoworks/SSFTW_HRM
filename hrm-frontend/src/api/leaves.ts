import { apiClient } from './client';
import type { WorkflowInstanceResponse } from '../types/workflow';

export type HalfDaySession = 'FIRST_HALF' | 'SECOND_HALF';
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type ReviewDecision = 'APPROVED' | 'REJECTED';
export type CancellationRestorationDecision =
  | 'RESTORE_ORIGINAL_PERIOD'
  | 'APPROVE_WITHOUT_RESTORATION';
export type AbsenceDecision = 'REGULARIZE_CL' | 'MARK_LOP';

export interface MonthlyLeaveSummaryDto {
  employeeId: string;
  year: number;
  month: number;
  clConsumed: number;
  normalLeaveLop: number;
  bridgedLop: number;
  regularizedLop: number;
  overallNetLop: number;
  unallocatedLegacyLop: number;
  unallocatedLegacyCount: number;
}

export interface LeaveBalanceDto {
  employeeId: string;
  year: number;
  month: number;
  entitledCl: number;
  consumedCl: number;
  expiredCl: number;
  restoredCl: number;
  adjustedCl: number;
  availableCl: number;
  reservedCl: number;
  effectiveAvailableCl: number;
  totalLeaveDaysTaken: number;
  normalLeaveLop?: number;
  bridgedLop?: number;
  regularizedLop?: number;
  overallLop?: number;
  unallocatedLegacyLop?: number;
  unallocatedLegacyCount?: number;
}

export interface LeaveRequestRecord {
  id: string;
  employeeId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  durationDays: string | number | null;
  isHalfDay: boolean;
  halfDaySession: HalfDaySession | null;
  hrStatus?: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';
  clDays: string | number;
  lopDays: string | number;
  bridgedDays: string | number;
  reason: string | null;
  status: LeaveStatus;
  supervisorId: string | null;
  supervisorStatus: string;
  supervisorReviewedById?: string | null;
  supervisorReviewedAt?: string | null;
  supervisorRemarks?: string | null;
  exceptionReviewedById?: string | null;
  exceptionReviewedAt?: string | null;
  exceptionRemarks?: string | null;
  supervisor?: { id: string; username: string } | null;
  employee?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    category?: string;
  } | null;
  requiresHrException: boolean;
  exceptionStatus: string;
  finalStatus: string;
  ceoOverrideStatus?: string | null;
  ceoOverrideReason?: string | null;
  createdAt: string;
  cancellations?: Array<{
    id: string;
    status: string;
    reason: string;
    isPostExpiry: boolean;
  }>;
}

export interface AssignedPendingApprovalItem {
  workflowInstanceId: string;
  stepId: string;
  stepOrder: number;
  stageType: string;
  leaveRequest: {
    id: string;
    startDate: string;
    endDate: string;
    totalDays: number | string;
    clDays: number | string;
    lopDays: number | string;
    reason: string | null;
    status: LeaveStatus;
    employee: {
      id: string;
      employeeCode: string;
      firstName: string;
      lastName: string;
      designation: string | null;
      department: { id: string; name: string } | null;
    } | null;
  };
}

export interface LeaveLedgerRecord {
  id: string;
  employeeId: string;
  year: number;
  month: number;
  transactionType: string;
  quantity: string | number;
  effectiveDate?: string;
  startDate?: string;
  endDate?: string;
  remarks: string | null;
  createdAt: string;
}

export interface UninformedAbsenceRecord {
  id: string;
  employeeId: string;
  startDate: string;
  endDate: string;
  investigationReason: string;
  decision: AbsenceDecision;
  clDays: string | number;
  lopDays: string | number;
  decidedById: string;
  decidedAt: string;
  remarks: string | null;
  employee?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
  } | null;
  decidedBy?: {
    id: string;
    username: string;
  } | null;
}

export interface LeaveCancellationRecord {
  id: string;
  leaveRequestId: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  isPostExpiry: boolean;
  createdAt: string;
  requestedByEmployee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
  };
  leaveRequest: {
    id: string;
    leaveType: string;
    startDate: string;
    endDate: string;
    clDays: string | number;
    lopDays: string | number;
    status: LeaveStatus;
    supervisorStatus: string;
    finalStatus: string;
  };
}

export const leavesApi = {
  applyLeave: (payload: {
    startDate: string;
    endDate: string;
    isHalfDay?: boolean;
    halfDaySession?: HalfDaySession;
    reason?: string;
  }) => apiClient.post<LeaveRequestRecord>('/leaves/apply', payload),

  getMyRequests: () =>
    apiClient.get<LeaveRequestRecord[]>('/leaves/my-requests'),

  getMyRequestById: (id: string) =>
    apiClient.get<LeaveRequestRecord>(`/leaves/my-requests/${id}`),

  getMyBalance: (year?: number, month?: number) =>
    apiClient.get<LeaveBalanceDto>('/leaves/my-balance', {
      params: { year, month },
    }),

  getMonthlySummary: (employeeId: string, year?: number, month?: number) =>
    apiClient.get<MonthlyLeaveSummaryDto>(`/leaves/summary/${employeeId}`, {
      params: { year, month },
    }),

  getMyHistory: () =>
    apiClient.get<LeaveLedgerRecord[]>('/leaves/my-history'),

  requestCancellation: (id: string, reason: string) =>
    apiClient.post(`/leaves/my-requests/${id}/cancellation`, { reason }),

  listRequests: (params?: { status?: LeaveStatus; employeeId?: string }) =>
    apiClient.get<LeaveRequestRecord[]>('/leaves/requests', { params }),

  getRequestById: (id: string) =>
    apiClient.get<LeaveRequestRecord>(`/leaves/requests/${id}`),

  supervisorReview: (id: string, decision: ReviewDecision, remarks?: string) =>
    apiClient.patch(`/leaves/requests/${id}/supervisor-review`, {
      decision,
      remarks,
    }),

  exceptionReview: (id: string, decision: ReviewDecision, remarks?: string) =>
    apiClient.patch(`/leaves/requests/${id}/exception-review`, {
      decision,
      remarks,
    }),

  finalReview: (id: string, decision: ReviewDecision, remarks?: string) =>
    apiClient.patch(`/leaves/requests/${id}/final-review`, {
      decision,
      remarks,
    }),

  ceoOverrideSupervisor: (
    id: string,
    decision: ReviewDecision,
    reason: string,
  ) =>
    apiClient.patch(`/leaves/requests/${id}/ceo-override`, {
      decision,
      reason,
    }),

  earlyDecision: (
    id: string,
    decision: ReviewDecision,
    remarks?: string,
  ) =>
    apiClient.patch(`/leaves/requests/${id}/early-decision`, {
      decision,
      remarks,
    }),

  hrReview: (
    id: string,
    decision: ReviewDecision,
    remarks?: string,
  ) =>
    apiClient.patch(`/leaves/requests/${id}/hr-review`, {
      decision,
      remarks,
    }),

  listCancellations: (status?: 'PENDING' | 'APPROVED' | 'REJECTED') =>
    apiClient.get<LeaveCancellationRecord[]>('/leaves/cancellations', {
      params: status ? { status } : undefined,
    }),

  reviewCancellation: (
    id: string,
    decision: ReviewDecision,
    restorationDecision?: CancellationRestorationDecision,
    remarks?: string,
  ) =>
    apiClient.patch(`/leaves/cancellations/${id}/review`, {
      decision,
      restorationDecision,
      remarks,
    }),

  assignSupervisor: (payload: {
    employeeId: string;
    supervisorUserId: string;
    reason?: string;
  }) => apiClient.post('/leaves/supervisors/assign', payload),

  setProbationEligibility: (payload: {
    employeeId: string;
    eligible: boolean;
    effectiveFrom: string;
    reason: string;
  }) => apiClient.post('/leaves/probation-eligibility', payload),

  adjustBalance: (payload: {
    employeeId: string;
    year: number;
    month: number;
    quantity: number;
    remarks: string;
  }) => apiClient.post('/leaves/balances/adjustments', payload),

  regularizeAbsence: (payload: {
    employeeId: string;
    startDate: string;
    endDate: string;
    investigationReason: string;
    decision: AbsenceDecision;
    clDays?: number;
    lopDays?: number;
    remarks?: string;
    selectedDates?: Array<{ date: string; lopDays: number }>;
  }) => apiClient.post('/leaves/absence-regularization', payload),
  listUnauthorizedAbsences: (employeeId?: string) =>
    apiClient.get<UninformedAbsenceRecord[]>('/leaves/unauthorized-absences', {
      params: employeeId ? { employeeId } : undefined,
    }),

  resolveUninformedAbsence: (
    id: string,
    payload: { clDays: number; lopDays: number; remarks: string },
  ) => apiClient.post(`/leaves/uninformed-absences/${id}/resolve`, payload),

  getEmployeeTransactions: (employeeId: string, page = 1, limit = 20) =>
    apiClient.get<{
      items: LeaveLedgerRecord[];
      total: number;
      page: number;
      limit: number;
    }>(`/leaves/transactions/${employeeId}`, { params: { page, limit } }),

  getRequestWorkflow: (id: string) =>
    apiClient.get<WorkflowInstanceResponse>(`/leaves/requests/${id}/workflow`),

  getMyPendingApprovals: () =>
    apiClient.get<AssignedPendingApprovalItem[]>('/leaves/my-pending-approvals'),

  actOnAssignedWorkflowStep: (
    id: string,
    decision: ReviewDecision,
    remarks?: string,
  ) =>
    apiClient.patch(`/leaves/requests/${id}/workflow-action`, {
      decision,
      remarks,
    }),
};
