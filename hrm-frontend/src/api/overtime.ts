import { apiClient } from './client';

export type OvertimeType = 'PLANNED' | 'EMERGENCY';
export type OvertimeStatus =
  | 'PENDING_APPROVAL'
  | 'RETURNED_TO_SUPERVISOR'
  | 'APPROVED_AWAITING_ATTENDANCE'
  | 'ATTENDANCE_VERIFIED'
  | 'ATTENDANCE_MISMATCH'
  | 'PAYROLL_READY'
  | 'REJECTED'
  | 'CANCELLED';

export interface OvertimeAssignmentRecord {
  id: string;
  overtimeRequestId: string;
  employeeId: string;
  shiftCode: string | null;
  attendanceStatus: string;
  attendanceNotes: string | null;
}

export interface OvertimeRequestRecord {
  id: string;
  type: OvertimeType;
  status: OvertimeStatus;
  jobName: string;
  workDescription: string;
  jobCode: string | null;
  departmentId: string;
  reason: string;
  requiredEmployees: number;
  otDate: string;
  startTime: string;
  endTime: string;
  actualWorkStart: string | null;
  requesterUserId: string;
  supervisorUserId: string | null;
  currentWorkflowStage?: string | null;
  rateMultiplierSnap: string | number | null;
  createdAt: string;
  assignments?: OvertimeAssignmentRecord[];
}

export interface OvertimeRateRecord {
  id: string;
  rateMultiplier: string | number;
  effectiveFrom: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

export const overtimeApi = {
  getPpcSupervisors: () =>
    apiClient.get<
      Array<{
        userId: string;
        employeeId: string;
        employeeCode: string;
        fullName: string;
        departmentId: string;
        departmentName: string;
      }>
    >('/overtime/ppc/supervisors'),
  getSupervisorDepartment: () =>
    apiClient.get<{ departmentId: string; departmentName: string }>(
      '/overtime/supervisor/department',
    ),
  getEligibleEmployeesForRequest: (id: string) =>
    apiClient.get<
      Array<{
        id: string;
        employeeCode: string;
        firstName: string;
        lastName: string;
        eligible: boolean;
      }>
    >(`/overtime/requests/${id}/eligible-employees`),
  getSupervisorEmployees: () =>
    apiClient.get<
      Array<{
        id: string;
        employeeCode: string;
        fullName: string;
        eligible: boolean;
      }>
    >('/overtime/supervisor/employees'),
  listRequests: () => apiClient.get<OvertimeRequestRecord[]>('/overtime/requests'),
  getWorkflowTimeline: (id: string) =>
    apiClient.get<{
      workflow: {
        id: string;
        status: string;
        currentStepOrder: number | null;
        steps: Array<{
          id: string;
          stepOrder: number;
          stageType: string;
          status: string;
          assignedRoleCategory?: string | null;
          actedByUserId?: string | null;
          actedAt?: string | null;
          comments?: string | null;
        }>;
        history: Array<{
          id: string;
          stepOrder?: number | null;
          stageType?: string | null;
          action: string;
          comments?: string | null;
          createdAt: string;
          actorUser?: { id: string; username: string; category: string } | null;
        }>;
      } | null;
      assignmentHistory: Array<{
        id: string;
        actorUserId: string;
        action: string;
        reason?: string | null;
        createdAt: string;
      }>;
    }>(`/overtime/requests/${id}/workflow`),
  createPlanned: (payload: {
    jobName: string;
    workDescription: string;
    jobCode?: string;
    departmentId: string;
    reason: string;
    requiredEmployees: number;
    otDate: string;
    startTime: string;
    endTime: string;
    supervisorUserId: string;
  }) => apiClient.post<OvertimeRequestRecord>('/overtime/planned', payload),
  assignEmployees: (id: string, employeeIds: string[], reason?: string) =>
    apiClient.patch(`/overtime/requests/${id}/assign`, { employeeIds, reason }),
  editAssignments: (id: string, employeeIds: string[], reason: string) =>
    apiClient.patch(`/overtime/requests/${id}/assignments`, {
      employeeIds,
      reason,
    }),
  createEmergency: (payload: {
    jobName: string;
    workDescription: string;
    jobCode?: string;
    departmentId: string;
    reason: string;
    otDate: string;
    startTime: string;
    endTime: string;
    employeeIds: string[];
  }) => apiClient.post<OvertimeRequestRecord>('/overtime/emergency', payload),
  review: (
    id: string,
    decision: 'APPROVED' | 'REJECTED' | 'RETURNED',
    remarks?: string,
    employeeIds?: string[],
  ) =>
    apiClient.patch(`/overtime/requests/${id}/review`, {
      decision,
      remarks,
      employeeIds,
    }),
  verifyAttendance: (id: string) =>
    apiClient.post(`/overtime/requests/${id}/verify-attendance`),
  cancel: (id: string, reason: string) =>
    apiClient.patch(`/overtime/requests/${id}/cancel`, { reason }),
  getEligibility: (employeeId: string) =>
    apiClient.get<{ employeeId: string; eligible: boolean }>(
      `/overtime/employees/${employeeId}/eligibility`,
    ),
  setEligibility: (employeeId: string, eligible: boolean, reason: string) =>
    apiClient.patch(`/overtime/employees/${employeeId}/eligibility`, {
      eligible,
      reason,
    }),
  listRates: () => apiClient.get<OvertimeRateRecord[]>('/overtime/rates'),
  proposeRate: (payload: {
    rateMultiplier: number;
    effectiveFrom: string;
    reason: string;
  }) => apiClient.post<OvertimeRateRecord>('/overtime/rates', payload),
  reviewRate: (
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    remarks?: string,
  ) => apiClient.patch(`/overtime/rates/${id}/review`, { decision, remarks }),
};
