import { apiClient } from './client';

export type AttendanceStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'LATE'
  | 'HALF_DAY'
  | 'ON_LEAVE';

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

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  status: AttendanceStatus;
  notes: string | null;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    departmentId: string | null;
    department: { id: string; name: string } | null;
  };
  punches?: AttendancePunchRecord[];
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
