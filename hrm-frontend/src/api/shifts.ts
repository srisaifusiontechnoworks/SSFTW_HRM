import { apiClient } from './client';

export type ShiftType = 'GENERAL' | 'NIGHT' | 'CUSTOM';
export type ShiftChangeStatus =
  | 'PENDING_PPC'
  | 'PENDING_HR'
  | 'PENDING_EXECUTIVE'
  | 'APPROVED'
  | 'REJECTED';

export interface ShiftDefinitionRecord {
  id: string;
  code: string;
  name: string;
  shiftType: ShiftType;
  startTime: string;
  endTime: string;
  isOvernight: boolean;
  paidBreakMinutes: number;
  isActive: boolean;
  isDefault: boolean;
}

export interface ShiftAssignmentItem {
  id: string;
  employeeId: string;
  shiftId: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
  assignedByRole: string;
  notes: string | null;
  shift: ShiftDefinitionRecord;
  employee?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    department?: { id: string; name: string; code: string } | null;
  };
}

export interface ShiftChangeRequestRecord {
  id: string;
  workflowKind: 'SUPERVISOR_TO_PPC' | 'MANAGER_TO_HR_EXEC';
  employeeId: string;
  requestedShiftId: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  reason: string;
  status: ShiftChangeStatus;
  requestedByRole: string;
  requestedAt: string;
  hrRemarks: string | null;
  hrReviewedAt?: string | null;
  finalRemarks: string | null;
  finalReviewedAt?: string | null;
  currentAssignment?: { id: string; shift: ShiftDefinitionRecord } | null;
  employee?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    department?: { id: string; name: string } | null;
  };
  requestedShift?: ShiftDefinitionRecord;
  requestedBy?: { id: string; username: string; category: string };
  hrReviewedBy?: { id: string; username: string; category: string } | null;
  finalReviewedBy?: { id: string; username: string; category: string } | null;
}

export interface ShiftRotationPatternRecord {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  steps: Array<{
    id: string;
    stepOrder: number;
    shiftId: string;
    durationDays: number;
    shift: ShiftDefinitionRecord;
  }>;
  assignments: Array<{
    id: string;
    employeeId: string;
    effectiveFrom: string;
    effectiveTo: string | null;
    employee: { id: string; employeeCode: string; firstName: string; lastName: string };
  }>;
}

export interface WeeklyScheduleConfigRecord {
  id: string;
  monday: boolean;
  tuesday: boolean;
  wednesday: boolean;
  thursday: boolean;
  friday: boolean;
  saturday: boolean;
  sunday: boolean;
}

export interface ShiftSundayDeclarationRecord {
  id: string;
  date: string;
  scope: 'ALL_EMPLOYEES' | 'SELECTED_DEPARTMENTS';
  departmentIds: string[];
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  declaredAt: string;
  decisionReason: string | null;
  declaredBy?: { id: string; username: string; category: string };
  reviewedBy?: { id: string; username: string; category: string } | null;
}

export interface ShiftMissingAlertRecord {
  id: string;
  employeeId: string;
  message: string;
  isAcknowledgedByPpc: boolean;
  isAcknowledgedBySupervisor: boolean;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    department?: { id: string; name: string } | null;
  };
}

export interface ShiftAuditLogRecord {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorUserId: string;
  actorRole: string;
  reason: string | null;
  decision: string | null;
  effectiveDate: string | null;
  createdAt: string;
}

export async function fetchMyShifts() {
  const res = await apiClient.get<{
    assignments: ShiftAssignmentItem[];
    rotations: Array<{ id: string; effectiveFrom: string; effectiveTo: string | null; pattern: ShiftRotationPatternRecord }>;
    defaultShift: ShiftDefinitionRecord | null;
  }>('/shifts/me');
  return res.data;
}

export async function fetchShifts(includeInactive = true) {
  const res = await apiClient.get<ShiftDefinitionRecord[]>('/shifts', {
    params: { includeInactive },
  });
  return res.data;
}

export async function createShift(payload: {
  code: string;
  name: string;
  shiftType?: ShiftType;
  startTime: string;
  endTime: string;
  isOvernight?: boolean;
  paidBreakMinutes?: number;
  isDefault?: boolean;
}) {
  const res = await apiClient.post<ShiftDefinitionRecord>('/shifts', payload);
  return res.data;
}

export async function updateShift(
  id: string,
  payload: Partial<ShiftDefinitionRecord> & { reason?: string },
) {
  const res = await apiClient.patch<ShiftDefinitionRecord>(`/shifts/${id}`, payload);
  return res.data;
}

export interface ShiftAssignableEmployee {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  departmentId: string | null;
  department?: { id: string; name: string; code: string } | null;
}

export async function fetchShiftAssignableEmployees() {
  const res = await apiClient.get<ShiftAssignableEmployee[]>('/shifts/employees');
  return res.data;
}

export async function fetchShiftAssignments(params?: {
  employeeId?: string;
  departmentId?: string;
  activeOnly?: boolean;
}) {
  const res = await apiClient.get<ShiftAssignmentItem[]>('/shifts/assignments', {
    params,
  });
  return res.data;
}

export async function assignEmployeeShift(payload: {
  employeeId: string;
  shiftId: string;
  effectiveFrom: string;
  effectiveTo?: string;
  notes?: string;
}) {
  const res = await apiClient.post('/shifts/assignments', payload);
  return res.data;
}

export async function bulkAssignShifts(payload: {
  employeeIds: string[];
  shiftId: string;
  effectiveFrom: string;
  effectiveTo?: string;
  notes?: string;
}) {
  const res = await apiClient.post('/shifts/assignments/bulk', payload);
  return res.data;
}

export async function fetchMissingShiftAlerts() {
  const res = await apiClient.get<ShiftMissingAlertRecord[]>('/shifts/alerts/missing');
  return res.data;
}

export async function acknowledgeMissingShiftAlert(id: string) {
  const res = await apiClient.patch(`/shifts/alerts/missing/${id}/acknowledge`);
  return res.data;
}

export async function fetchShiftChangeRequests(status?: string) {
  const res = await apiClient.get<ShiftChangeRequestRecord[]>('/shifts/change-requests', {
    params: status ? { status } : undefined,
  });
  return res.data;
}

export async function createShiftChangeRequest(payload: {
  employeeId: string;
  requestedShiftId: string;
  effectiveFrom: string;
  effectiveTo?: string;
  reason: string;
}) {
  const res = await apiClient.post('/shifts/change-requests', payload);
  return res.data;
}

export async function createBulkShiftChangeRequests(payload: {
  employeeIds: string[];
  requestedShiftId: string;
  effectiveFrom: string;
  effectiveTo?: string;
  reason: string;
}) {
  const res = await apiClient.post('/shifts/change-requests/bulk', payload);
  return res.data;
}

export async function reviewShiftChangeRequest(
  id: string,
  stage: 'ppc' | 'hr' | 'executive',
  decision: 'approve' | 'reject',
  remarks?: string,
  modification?: {
    modifiedShiftId?: string;
    effectiveFrom?: string;
    effectiveTo?: string;
    modificationReason?: string;
  },
) {
  const res = await apiClient.patch(`/shifts/change-requests/${id}/${stage}-${decision}`, {
    remarks,
    ...modification,
  });
  return res.data;
}

export async function fetchShiftRotations() {
  const res = await apiClient.get<ShiftRotationPatternRecord[]>('/shifts/rotations');
  return res.data;
}

export async function createShiftRotationPattern(payload: {
  name: string;
  description?: string;
  steps: Array<{ stepOrder: number; shiftId: string; durationDays: number }>;
}) {
  const res = await apiClient.post('/shifts/rotations', payload);
  return res.data;
}

export async function assignEmployeeRotation(payload: {
  employeeId: string;
  patternId: string;
  effectiveFrom: string;
  effectiveTo?: string;
}) {
  const res = await apiClient.post('/shifts/rotations/assign', payload);
  return res.data;
}

export async function fetchWeeklySchedule() {
  const res = await apiClient.get<WeeklyScheduleConfigRecord>('/shifts/weekly-schedule');
  return res.data;
}

export async function updateWeeklySchedule(
  payload: Omit<WeeklyScheduleConfigRecord, 'id'> & { reason?: string },
) {
  const res = await apiClient.patch<WeeklyScheduleConfigRecord>('/shifts/weekly-schedule', payload);
  return res.data;
}

export async function fetchSundayDeclarations() {
  const res = await apiClient.get<ShiftSundayDeclarationRecord[]>('/shifts/sunday-declarations');
  return res.data;
}

export async function declareSundayWork(payload: {
  date: string;
  scope: 'ALL_EMPLOYEES' | 'SELECTED_DEPARTMENTS';
  departmentIds?: string[];
  reason: string;
}) {
  const res = await apiClient.post('/shifts/sunday-declarations', payload);
  return res.data;
}

export async function reviewSundayDeclaration(
  id: string,
  decision: 'approve' | 'reject',
  decisionReason?: string,
) {
  const res = await apiClient.patch(`/shifts/sunday-declarations/${id}/${decision}`, {
    decisionReason,
  });
  return res.data;
}

export async function fetchShiftAuditLogs() {
  const res = await apiClient.get<ShiftAuditLogRecord[]>('/shifts/audit-logs');
  return res.data;
}
