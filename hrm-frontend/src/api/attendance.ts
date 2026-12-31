import { apiClient } from './client';

export type AttendanceStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'LATE'
  | 'HALF_DAY'
  | 'ON_LEAVE'
  | 'CANCELLED';

export type PunchType = 'CHECK_IN' | 'CHECK_OUT';
export type PunchSource = 'MANUAL' | 'CSV_IMPORT' | 'BIOMETRIC';

export interface AttendancePunchRecord {
  id: string;
  attendanceId: string;
  employeeId: string;
  punchTime: string;
  punchType: PunchType;
  source: PunchSource;
  deviceId: string | null;
  notes: string | null;
}

export interface AttendanceAdjustmentRecord {
  id: string;
  action: string;
  createdAt: string;
  metadata?: {
    before?: { status?: string; checkIn?: string | null; checkOut?: string | null; notes?: string | null };
    after?: { status?: string; checkIn?: string | null; checkOut?: string | null; notes?: string | null };
  } | null;
  user?: { id: string; username: string } | null;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  status: AttendanceStatus;
  notes: string | null;
  shiftCode?: string | null;
  shiftName?: string | null;
  scheduledStart?: string | null;
  lateCheckInMinutes?: number | null;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    departmentId: string | null;
    department: { id: string; name: string } | null;
  };
  punches?: AttendancePunchRecord[];
  adjustments?: AttendanceAdjustmentRecord[];
}

export interface PaginatedAttendanceResponse {
  data: AttendanceRecord[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface DailySummaryResponse {
  date: string;
  totalRecords: number;
  totals: Record<AttendanceStatus, number>;
  departments: Array<
    { departmentName: string; total: number } & Record<AttendanceStatus, number>
  >;
}

export interface CsvImportResponse {
  totalRows: number;
  imported: number;
  skipped: number;
  failed: number;
  errors: Array<{ row: number; message: string }>;
}

export async function fetchAttendanceList(params: {
  page?: number;
  limit?: number;
  date?: string;
  from?: string;
  to?: string;
  sundayOnly?: boolean;
  sundayWorkStatus?: string;
  employeeId?: string;
  departmentId?: string;
  status?: string;
}) {
  const res = await apiClient.get<PaginatedAttendanceResponse>('/attendance', {
    params,
  });
  return res.data;
}

export async function fetchAttendanceSummary(date?: string) {
  const res = await apiClient.get<DailySummaryResponse>(
    '/attendance/summary',
    { params: date ? { date } : undefined },
  );
  return res.data;
}

export async function fetchAttendanceById(id: string) {
  const res = await apiClient.get<AttendanceRecord>(`/attendance/${id}`);
  return res.data;
}

export async function fetchEmployeeAttendance(
  employeeId: string,
  params?: { page?: number; limit?: number },
) {
  const res = await apiClient.get<PaginatedAttendanceResponse>(
    `/attendance/employee/${employeeId}`,
    { params },
  );
  return res.data;
}

export async function recordCheckIn(payload: {
  employeeId: string;
  punchTime?: string;
  notes?: string;
}) {
  const res = await apiClient.post('/attendance/check-in', payload);
  return res.data;
}

export async function recordCheckOut(payload: {
  employeeId: string;
  punchTime?: string;
  notes?: string;
}) {
  const res = await apiClient.post('/attendance/check-out', payload);
  return res.data;
}

export async function createManualAttendance(payload: {
  employeeId: string;
  date: string;
  checkIn?: string;
  checkOut?: string;
  status?: AttendanceStatus;
  notes?: string;
}) {
  const res = await apiClient.post<AttendanceRecord>(
    '/attendance/manual',
    payload,
  );
  return res.data;
}

export async function correctAttendance(
  id: string,
  payload: {
    checkIn?: string | null;
    checkOut?: string | null;
    status?: AttendanceStatus;
    notes?: string | null;
  },
) {
  const res = await apiClient.patch<AttendanceRecord>(
    `/attendance/${id}`,
    payload,
  );
  return res.data;
}

export async function importAttendanceCsv(csv: string) {
  const res = await apiClient.post<CsvImportResponse>(
    '/attendance/import/csv',
    { csv },
  );
  return res.data;
}

export async function selfCheckIn() {
  const res = await apiClient.post('/attendance/me/check-in');
  return res.data;
}

export async function selfCheckOut() {
  const res = await apiClient.post('/attendance/me/check-out');
  return res.data;
}

export type AttendanceRequestType =
  | 'MISSING_CHECK_IN'
  | 'MISSING_CHECK_OUT'
  | 'INCORRECT_PUNCH';

export type AttendanceRequestStatus =
  | 'PENDING'
  | 'HR_PROPOSED'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED';

export interface AttendanceRequestRecord {
  id: string;
  employeeId: string;
  attendanceId: string | null;
  punchId: string | null;
  date: string;
  requestType: AttendanceRequestType;
  status: AttendanceRequestStatus;
  requestedCheckIn: string | null;
  requestedCheckOut: string | null;
  reason: string;
  proposedCheckIn: string | null;
  proposedCheckOut: string | null;
  proposedStatus: AttendanceStatus | null;
  hrReason: string | null;
  hrReviewedById: string | null;
  hrReviewedAt: string | null;
  ceoDecisionReason: string | null;
  ceoReviewedById: string | null;
  ceoReviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  employee?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    department?: { id: string; name: string } | null;
  };
  punch?: AttendancePunchRecord | null;
  attendance?: AttendanceRecord | null;
  hrReviewedBy?: { id: string; username: string } | null;
  ceoReviewedBy?: { id: string; username: string } | null;
}

export async function createMyAttendanceRequest(payload: {
  date: string;
  requestType: AttendanceRequestType;
  punchId?: string;
  requestedCheckIn?: string;
  requestedCheckOut?: string;
  reason: string;
}) {
  const res = await apiClient.post<AttendanceRequestRecord>(
    '/attendance/requests/me',
    payload,
  );
  return res.data;
}

export async function fetchMyAttendanceRequests() {
  const res = await apiClient.get<AttendanceRequestRecord[]>(
    '/attendance/requests/me',
  );
  return res.data;
}

export async function fetchAttendanceRequests(params: {
  status?: AttendanceRequestStatus | '';
  search?: string;
  page?: number;
  limit?: number;
}) {
  const res = await apiClient.get<{
    data: AttendanceRequestRecord[];
    total: number;
    page: number;
    limit: number;
  }>('/attendance/requests', { params });
  return res.data;
}

export async function proposeAttendanceCorrection(
  id: string,
  payload: {
    proposedCheckIn?: string | null;
    proposedCheckOut?: string | null;
    proposedStatus?: AttendanceStatus;
    hrReason: string;
  },
) {
  const res = await apiClient.patch<AttendanceRequestRecord>(
    `/attendance/requests/${id}/propose`,
    payload,
  );
  return res.data;
}

export async function approveAttendanceRequest(
  id: string,
  payload: { decisionReason?: string },
) {
  const res = await apiClient.post<AttendanceRequestRecord>(
    `/attendance/requests/${id}/approve`,
    payload,
  );
  return res.data;
}

export async function rejectAttendanceRequest(
  id: string,
  payload: { decisionReason: string },
) {
  const res = await apiClient.post<AttendanceRequestRecord>(
    `/attendance/requests/${id}/reject`,
    payload,
  );
  return res.data;
}

export type AttendanceReportType =
  | 'DAILY'
  | 'MONTHLY'
  | 'EMPLOYEE_WISE'
  | 'DEPARTMENT_WISE'
  | 'MUSTER_ROLL'
  | 'WORKING_HOURS'
  | 'MISSING_PUNCH'
  | 'DISCREPANCY';

export async function fetchAttendanceReport(params: {
  reportType: AttendanceReportType;
  date?: string;
  month?: string;
  from?: string;
  to?: string;
  sundayOnly?: boolean;
  sundayWorkStatus?: string;
  employeeId?: string;
  departmentId?: string;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const res = await apiClient.get<{
    reportType: AttendanceReportType;
    date?: string;
    month?: string;
    dates?: string[];
    data: Array<Record<string, unknown>>;
    total: number;
    page: number;
    limit: number;
  }>('/attendance/reports', { params });
  return res.data;
}

export type SundayWorkScope = 'ALL_EMPLOYEES' | 'SELECTED_DEPARTMENTS';
export type SundayWorkStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface SundayWorkProposalRecord {
  id: string;
  date: string;
  scope: SundayWorkScope;
  status: SundayWorkStatus;
  reason: string;
  proposedAt: string;
  reviewedAt: string | null;
  decisionReason: string | null;
  proposedBy?: { id: string; username: string; email?: string | null };
  reviewedBy?: { id: string; username: string; email?: string | null } | null;
  departments: Array<{
    department: { id: string; code: string; name: string };
  }>;
}

export async function proposeSundayWork(payload: {
  date: string;
  scope: SundayWorkScope;
  departmentIds?: string[];
  reason: string;
}) {
  const res = await apiClient.post<SundayWorkProposalRecord>(
    '/attendance/sunday-proposals',
    payload,
  );
  return res.data;
}

export async function fetchSundayWorkProposals(params?: {
  status?: SundayWorkStatus;
  from?: string;
  to?: string;
  departmentId?: string;
}) {
  const res = await apiClient.get<SundayWorkProposalRecord[]>(
    '/attendance/sunday-proposals',
    { params },
  );
  return res.data;
}

export async function approveSundayWorkProposal(
  id: string,
  decisionReason?: string,
) {
  const res = await apiClient.patch<SundayWorkProposalRecord>(
    `/attendance/sunday-proposals/${id}/approve`,
    { decisionReason },
  );
  return res.data;
}

export async function rejectSundayWorkProposal(
  id: string,
  decisionReason?: string,
) {
  const res = await apiClient.patch<SundayWorkProposalRecord>(
    `/attendance/sunday-proposals/${id}/reject`,
    { decisionReason },
  );
  return res.data;
}

export interface SimulatedPunchPayload {
  employeeId: string;
  biometricPin?: string;
  punchTimestamp: string;
  verificationMode?: 'PIN' | 'FINGERPRINT' | 'FACE' | 'CARD' | 'MANUAL_SIMULATION';
  reference?: string;
}

export async function submitSimulatedPunch(payload: SimulatedPunchPayload) {
  const res = await apiClient.post('/attendance/simulated-punches', payload);
  return res.data;
}

export interface CompanyGracePeriodSetting {
  gracePeriodMinutes: number;
  updatedAt: string | null;
  updatedById: string | null;
}

export async function fetchCompanyGracePeriodSetting() {
  const res = await apiClient.get<CompanyGracePeriodSetting>(
    '/attendance/settings/grace-period',
  );
  return res.data;
}

export async function updateCompanyGracePeriodSetting(gracePeriodMinutes: number) {
  const res = await apiClient.put<CompanyGracePeriodSetting>(
    '/attendance/settings/grace-period',
    { gracePeriodMinutes },
  );
  return res.data;
}

export async function fetchSimulatedPunches() {
  const res = await apiClient.get<Array<Record<string, unknown>>>('/attendance/simulated-punches');
  return res.data;
}

export async function fetchDailyLedger(params: {
  date: string;
  departmentId?: string;
  employeeId?: string;
  status?: string;
}) {
  const res = await apiClient.get<Array<Record<string, unknown>>>('/attendance/ledger/daily', {
    params,
  });
  return res.data;
}

export async function fetchMonthlyLedger(params: {
  month: string;
  departmentId?: string;
  employeeId?: string;
}) {
  const res = await apiClient.get<Array<Record<string, unknown>>>('/attendance/ledger/monthly', {
    params,
  });
  return res.data;
}
