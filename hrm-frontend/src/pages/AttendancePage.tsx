import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  fetchBiometricInputLogs,
  type BiometricInputLogItem,
} from '../api/biometric';
import { AttendanceReportsPanel } from '../components/AttendanceReportsPanel';
import { SundayWorkProposalsPanel } from '../components/SundayWorkProposalsPanel';
import { AttendanceRequestsPanel } from '../components/AttendanceRequestsPanel';
import {
  AlertCircle,
  Calendar,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Eye,
  History,
  Search,
  Table as TableIcon,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  type AttendanceRecord,
  type AttendanceStatus,
  type CsvImportResponse,
  type DailySummaryResponse,
  correctAttendance,
  createManualAttendance,
  fetchAttendanceById,
  fetchAttendanceList,
  fetchAttendanceSummary,
  fetchCompanyGracePeriodSetting,
  fetchEmployeeAttendance,
  updateCompanyGracePeriodSetting,
  importAttendanceCsv,
  recordCheckIn,
  recordCheckOut,
} from '../api/attendance';
import { type DepartmentRecord, fetchDepartmentsList } from '../api/departments';
import { type EmployeeRecord, fetchEmployees } from '../api/employees';
import { useAuth } from '../context/AuthContext';
import { AttendanceLedgerSection } from '../components/attendance/AttendanceLedgerSection';
import { SimulatedBiometricSection } from '../components/attendance/SimulatedBiometricSection';
import { formatIstTime } from '../utils/time';

function getErrorMsg(err: unknown, fallback: string): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  const msg = (err as { response?: { data?: { message?: string } } })?.response
    ?.data?.message;
  if (status === 401) return 'Authentication required. Please sign in.';
  if (status === 403)
    return 'You do not have permission to perform this action.';
  return msg || fallback;
}

function formatTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? '—'
    : formatIstTime(iso);
}

function StatusBadge({ status }: { status: AttendanceStatus }) {
  const map: Record<AttendanceStatus, string> = {
    PRESENT: 'bg-emerald-100 text-emerald-800',
    ABSENT: 'bg-red-100 text-red-800',
    LATE: 'bg-yellow-100 text-yellow-900',
    HALF_DAY: 'bg-amber-100 text-amber-800',
    ON_LEAVE: 'bg-zinc-200 text-zinc-800',
<<<<<<< HEAD
    CANCELLED: 'bg-zinc-200 text-zinc-700',
  };
  const labelMap: Partial<Record<AttendanceStatus, string>> = {
    CANCELLED: 'Cancelled (Overnight Reassociated)',
=======
    CANCELLED: 'bg-zinc-100 text-zinc-500 line-through',
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
  };
  return (
    <span
      className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${map[status]}`}
    >
      {labelMap[status] ?? status}
    </span>
  );
}

export function AttendancePage() {
  const { token, user, hasPermission } = useAuth();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [dateFilter, setDateFilter] = useState(todayStr);
  const [ledgerRefreshKey, setLedgerRefreshKey] = useState(0);
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sundayOnlyFilter, setSundayOnlyFilter] = useState(false);
  const [sundayWorkStatusFilter, setSundayWorkStatusFilter] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const initialRequestId = searchParams.get('requestId');
  const [viewMode, setViewMode] = useState<
    'table' | 'calendar' | 'requests' | 'reports' | 'sunday'
  >(initialTab === 'regularization' ? 'requests' : 'table');

  useEffect(() => {
    if (initialTab === 'regularization') {
      setViewMode('requests');
    }
  }, [initialTab]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [summary, setSummary] = useState<DailySummaryResponse | null>(null);
  const [totalEmployees, setTotalEmployees] = useState<number>(0);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [selectedDetails, setSelectedDetails] =
    useState<AttendanceRecord | null>(null);
  const [correctingRecord, setCorrectingRecord] =
    useState<AttendanceRecord | null>(null);
  const [historyTarget, setHistoryTarget] = useState<{
    employeeId: string;
    name: string;
    rows: AttendanceRecord[];
  } | null>(null);

  const [punchModal, setPunchModal] = useState<'CHECK_IN' | 'CHECK_OUT' | null>(
    null,
  );
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState<number | null>(null);
  const [graceInput, setGraceInput] = useState<string>('');
  const [savingGrace, setSavingGrace] = useState(false);

  const canManageGrace =
    user?.category === 'HR' && hasPermission('attendance:manage');
  const entryModeStorageKey = user?.id ? `attendance_entry_mode:${user.id}` : null;
  const [entryMode, setEntryMode] = useState<'MANUAL' | 'BIOMETRIC'>(() => {
    if (!entryModeStorageKey) return 'MANUAL';
    try {
      const saved = window.localStorage.getItem(entryModeStorageKey);
      return saved === 'BIOMETRIC' ? 'BIOMETRIC' : 'MANUAL';
    } catch {
      return 'MANUAL';
    }
  });

  useEffect(() => {
    if (!entryModeStorageKey) {
      setEntryMode('MANUAL');
      return;
    }
    try {
      const saved = window.localStorage.getItem(entryModeStorageKey);
      setEntryMode(saved === 'BIOMETRIC' ? 'BIOMETRIC' : 'MANUAL');
    } catch {
      setEntryMode('MANUAL');
    }
  }, [entryModeStorageKey]);

  const handleEntryModeChange = (mode: 'MANUAL' | 'BIOMETRIC') => {
    setEntryMode(mode);
    if (entryModeStorageKey) {
      try {
        window.localStorage.setItem(entryModeStorageKey, mode);
      } catch {
        // Ignore storage write failures
      }
    }
  };

  const [showManualModal, setShowManualModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [listRes, summaryRes] = await Promise.all([
        fetchAttendanceList({
          page,
          limit: 15,
          date: sundayOnlyFilter || sundayWorkStatusFilter ? undefined : dateFilter || undefined,
          departmentId: departmentFilter || undefined,
          status: statusFilter || undefined,
          sundayOnly: sundayOnlyFilter || undefined,
          sundayWorkStatus: sundayWorkStatusFilter || undefined,
        }),
        fetchAttendanceSummary(dateFilter || undefined),
      ]);
      setRecords(listRes.data);
      setTotalRecords(listRes.meta.total);
      setTotalPages(Math.max(listRes.meta.totalPages, 1));
      setSummary(summaryRes);
    } catch (err) {
      setError(getErrorMsg(err, 'Failed to load attendance data'));
    } finally {
      setLoading(false);
    }
  }, [token, page, dateFilter, departmentFilter, statusFilter, sundayOnlyFilter, sundayWorkStatusFilter]);

  useEffect(() => {
    if (!token) return;
    Promise.all([
      fetchDepartmentsList().catch(() => []),
      hasPermission('employee:read')
        ? fetchEmployees({ page: 1, limit: 100 })
        : Promise.resolve(null),
    ]).then(([depts, empRes]) => {
      setDepartments(depts);
      if (empRes) {
        setEmployees(empRes.data);
        setTotalEmployees(empRes.meta.total);
      }
    });
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const incompleteCount = records.filter((r) => r.checkIn && !r.checkOut).length;

  useEffect(() => {
    if (!token) return;
    fetchCompanyGracePeriodSetting()
      .then((res) => {
        setGracePeriodMinutes(res.gracePeriodMinutes);
        setGraceInput(String(res.gracePeriodMinutes));
      })
      .catch(() => undefined);
  }, [token]);

  const handleSaveGracePeriod = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const trimmed = graceInput.trim();
    if (!/^\d+$/.test(trimmed)) {
      setError('Grace period must be a whole number between 0 and 240.');
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 240) {
      setError('Grace period must be between 0 and 240 minutes.');
      return;
    }
    setSavingGrace(true);
    try {
      const updated = await updateCompanyGracePeriodSetting(parsed);
      setGracePeriodMinutes(updated.gracePeriodMinutes);
      setGraceInput(String(updated.gracePeriodMinutes));
      setSuccessMsg(
        `Company grace period updated to ${updated.gracePeriodMinutes} minute(s) (applies prospectively).`,
      );
    } catch (err) {
      setError(getErrorMsg(err, 'Failed to update grace period'));
    } finally {
      setSavingGrace(false);
    }
  };

  const handleOpenDetails = async (id: string) => {
    setError(null);
    try {
      const detail = await fetchAttendanceById(id);
      setSelectedDetails(detail);
    } catch (err) {
      setError(getErrorMsg(err, 'Failed to load attendance details'));
    }
  };

  const handleOpenHistory = async (rec: AttendanceRecord) => {
    setError(null);
    try {
      const res = await fetchEmployeeAttendance(rec.employeeId, {
        page: 1,
        limit: 20,
      });
      setHistoryTarget({
        employeeId: rec.employeeId,
        name: `${rec.employee.firstName} ${rec.employee.lastName} - ${rec.employee.employeeCode}`,
        rows: res.data,
      });
    } catch (err) {
      setError(getErrorMsg(err, 'Failed to load employee history'));
    }
  };

  if (!token) {
    return (
      <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center">
        <h2 className="text-base font-semibold text-zinc-900">
          Authentication Required
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Sign in with an authorized account to view and manage attendance.
        </p>
        <Link
          to="/login"
          className="mt-4 inline-block rounded-md bg-yellow-400 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-yellow-300"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Total Employees"
          value={totalEmployees}
          icon={Users}
        />
        <KpiCard
          label="Present"
          value={summary?.totals.PRESENT ?? 0}
          icon={UserCheck}
        />
        <KpiCard
          label="Absent"
          value={summary?.totals.ABSENT ?? 0}
          icon={AlertCircle}
        />
        <KpiCard
          label="Late"
          value={summary?.totals.LATE ?? 0}
          icon={Clock}
        />
        <KpiCard
          label="Incomplete Punches"
          value={incompleteCount}
          icon={CalendarCheck}
        />
      </div>

      {/* Company-Wide Grace Period Setting */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm">
        <div>
          <span className="font-semibold text-zinc-900">
            Company Grace Period (minutes):
          </span>{' '}
          <span className="font-mono text-zinc-700">
            {gracePeriodMinutes === null ? 'Loading...' : `${gracePeriodMinutes} min`}
          </span>
          <span className="ml-2 text-xs text-zinc-500">
            Applies company-wide to all shifts and employees (prospective only).
          </span>
        </div>
        {canManageGrace && (
          <form onSubmit={handleSaveGracePeriod} className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={240}
              step={1}
              value={graceInput}
              onChange={(e) => setGraceInput(e.target.value)}
              className="w-24 rounded-md border border-zinc-300 px-2.5 py-1 text-sm"
              aria-label="Company Grace Period (minutes)"
            />
            <button
              type="submit"
              disabled={savingGrace}
              className="rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-yellow-400 hover:bg-zinc-800 disabled:opacity-50"
            >
              {savingGrace ? 'Saving...' : 'Save'}
            </button>
          </form>
        )}
      </div>

      {/* Filters & Action Buttons */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setPage(1);
              setDateFilter(e.target.value);
            }}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
          />
          <select
            value={departmentFilter}
            onChange={(e) => {
              setPage(1);
              setDepartmentFilter(e.target.value);
            }}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
          >
            <option value="">All Statuses</option>
            {(['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE', 'CANCELLED'] as AttendanceStatus[]).map(
              (st) => (
                <option key={st} value={st}>
                  {st === 'CANCELLED' ? 'CANCELLED (Overnight Reassociated)' : st}
                </option>
              ),
            )}
          </select>
          <label className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-2.5 py-2 text-xs font-medium text-zinc-700">
            <input
              type="checkbox"
              checked={sundayOnlyFilter}
              onChange={(e) => {
                setPage(1);
                setSundayOnlyFilter(e.target.checked);
              }}
            />
            Sunday Only
          </label>
          <select
            value={sundayWorkStatusFilter}
            onChange={(e) => {
              setPage(1);
              setSundayWorkStatusFilter(e.target.value);
            }}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
          >
            <option value="">All Sunday Status</option>
            <option value="APPROVED">Approved Sunday Work</option>
            <option value="UNAPPROVED">Unapproved Sunday</option>
            <option value="UNEXPECTED_PUNCH">Unexpected Sunday Punch</option>
          </select>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-zinc-400" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Search ID or name..."
              className="rounded-md border border-zinc-300 bg-white py-2 pl-8 pr-3 text-sm focus:border-zinc-900 focus:outline-none"
            />
          </div>
          <div className="inline-flex rounded-md border border-zinc-300 bg-zinc-50 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'table'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600'
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" /> Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'calendar'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" /> Calendar
            </button>
            <button
              type="button"
              onClick={() => setViewMode('requests')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'requests'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600'
              }`}
            >
              Regularization Requests
            </button>
            <button
              type="button"
              onClick={() => setViewMode('reports')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'reports'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600'
              }`}
            >
              Reports
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sunday')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'sunday'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600'
              }`}
            >
              Sunday Schedule
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user?.category === 'HR' && (
            <>
              <div
                role="group"
                aria-label="Attendance Entry Mode"
                className="inline-flex rounded-md border border-zinc-300 bg-zinc-50 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => handleEntryModeChange('MANUAL')}
                  className={`rounded px-2.5 py-1.5 text-xs font-semibold ${
                    entryMode === 'MANUAL'
                      ? 'bg-zinc-950 text-yellow-400 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  HR Manual Entry
                </button>
                <button
                  type="button"
                  onClick={() => handleEntryModeChange('BIOMETRIC')}
                  className={`rounded px-2.5 py-1.5 text-xs font-semibold ${
                    entryMode === 'BIOMETRIC'
                      ? 'bg-zinc-950 text-yellow-400 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Biometric Simulation
                </button>
              </div>
              {entryMode === 'MANUAL' && (
                <>
                  <button
                    type="button"
                    onClick={() => setPunchModal('CHECK_IN')}
                    className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3 py-2 text-xs font-semibold text-yellow-400 hover:bg-zinc-800"
                  >
                    <Clock className="h-4 w-4" /> Record Check-In
                  </button>
                  <button
                    type="button"
                    onClick={() => setPunchModal('CHECK_OUT')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 hover:bg-zinc-100"
                  >
                    <Clock className="h-4 w-4" /> Record Check-Out
                  </button>
                </>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => setShowCsvModal(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 hover:bg-zinc-100"
          >
            <Upload className="h-4 w-4" /> Import CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <span>{successMsg}</span>
          <button type="button" onClick={() => setSuccessMsg(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {viewMode === 'requests' && (
        <AttendanceRequestsPanel
          initialRequestId={initialRequestId}
          onApproved={() => void loadData()}
        />
      )}

      {viewMode === 'reports' && <AttendanceReportsPanel />}

      {viewMode === 'sunday' && (
        <SundayWorkProposalsPanel departments={departments} />
      )}

      {/* Daily Attendance Table */}
      {(viewMode === 'table' || viewMode === 'calendar') && (
      <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
        {viewMode === 'calendar' ? (
          <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4 md:grid-cols-7">
            {records
              .filter((r) => {
                const q = searchFilter.trim().toLowerCase();
                if (!q) return true;
                return (
                  r.employee?.employeeCode.toLowerCase().includes(q) ||
                  `${r.employee?.firstName ?? ''} ${r.employee?.lastName ?? ''}`
                    .toLowerCase()
                    .includes(q)
                );
              })
              .map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => handleOpenDetails(rec.id)}
                  className="rounded-md border border-zinc-200 p-2.5 text-left hover:border-blue-400"
                >
                  <div className="font-mono text-xs font-semibold text-zinc-900">
                    {rec.employee?.employeeCode ?? rec.date.slice(0, 10)}
                  </div>
                  <div className="truncate text-[11px] text-zinc-600">
                    {rec.employee
                      ? `${rec.employee.firstName} ${rec.employee.lastName}`
                      : ''}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-blue-700">
                    {rec.status}
                  </div>
                  <div className="mt-0.5 text-[10px] text-zinc-500">
                    {formatIstTime(rec.checkIn)} - {formatIstTime(rec.checkOut)}
                  </div>
                </button>
              ))}
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Shift</th>
                <th className="px-4 py-3">Check In</th>
                <th className="px-4 py-3">Check Out</th>
                <th className="px-4 py-3">Late Difference</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-zinc-500">
                    Loading attendance...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-zinc-500">
                    No attendance records for the selected filters.
                  </td>
                </tr>
              ) : (
                records
                  .filter((r) => {
                    const q = searchFilter.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      r.employee?.employeeCode.toLowerCase().includes(q) ||
                      `${r.employee?.firstName ?? ''} ${r.employee?.lastName ?? ''}`
                        .toLowerCase()
                        .includes(q)
                    );
                  })
                  .map((rec) => (
                  <tr key={rec.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-zinc-900">
                      {rec.employee.employeeCode}
                    </td>
                    <td className="px-4 py-3 font-medium text-zinc-900">
                      {rec.employee.firstName} {rec.employee.lastName}
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {rec.employee.department?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-zinc-700">
                      {rec.shiftCode
                        ? `${rec.shiftCode}${rec.scheduledStart ? ` (${rec.scheduledStart})` : ''}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-zinc-700">
                      {formatTime(rec.checkIn)}
                    </td>
                    <td className="px-4 py-3 text-zinc-700">
                      {formatTime(rec.checkOut)}
                    </td>
                    <td className="px-4 py-3">
                      {rec.lateCheckInMinutes === null ||
                      rec.lateCheckInMinutes === undefined ? (
                        <span className="text-zinc-400">—</span>
                      ) : rec.lateCheckInMinutes > 0 ? (
                        <span className="font-medium text-amber-700">
                          {rec.lateCheckInMinutes} min
                        </span>
                      ) : (
                        <span className="text-emerald-700">0 min</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={rec.status} />
                        {rec.notes?.includes('SHIFT_NOT_ASSIGNED') && (
                          <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            Shift Not Assigned
                          </span>
                        )}
                        {rec.status !== 'CANCELLED' &&
                          rec.notes?.includes('PROVISIONAL_CANCELLED') && (
                            <span className="rounded bg-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                              Cancelled (Overnight Reassociated)
                            </span>
                          )}
                        {rec.notes?.includes('AMBIGUOUS_SHIFT') && (
                          <span className="rounded bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-800">
                            Ambiguous Shift (HR Review)
                          </span>
                        )}
                        {(rec.notes?.includes('AMBIGUOUS_PUNCH_SEQUENCE') ||
                          rec.notes?.includes('HAS_DUPLICATE_OR_UNEXPLAINED_PUNCHES') ||
                          rec.notes?.includes('UNEXPLAINED_INTERMEDIATE_PUNCH')) && (
                          <span className="rounded bg-purple-100 px-2 py-0.5 text-[11px] font-medium text-purple-800">
                            Ambiguous Punch Sequence (HR Review)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenDetails(rec.id)}
                          className="rounded p-1.5 text-zinc-600 hover:bg-zinc-100"
                          title="View punch details"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCorrectingRecord(rec)}
                          className="rounded p-1.5 text-zinc-600 hover:bg-zinc-100"
                          title="Correct attendance"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenHistory(rec)}
                          className="rounded p-1.5 text-zinc-600 hover:bg-zinc-100"
                          title="Employee history"
                        >
                          <History className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        )}

        <div className="flex items-center justify-between border-t border-zinc-200 px-4 py-3 text-xs text-zinc-600">
          <span>
            Total: <strong>{totalRecords}</strong> records • Page{' '}
            <strong>{page}</strong> of <strong>{totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2.5 py-1 hover:bg-zinc-100 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2.5 py-1 hover:bg-zinc-100 disabled:opacity-40"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
      )}

      {/* Modals & Drawers */}
      {punchModal && (
        <PunchModal
          type={punchModal}
          employees={employees}
          onClose={() => setPunchModal(null)}
          onSaved={(msg) => {
            setPunchModal(null);
            setSuccessMsg(msg);
            loadData();
            setLedgerRefreshKey((k) => k + 1);
          }}
        />
      )}

      {(user?.category === 'HR' ||
        user?.category === 'CEO' ||
        user?.category === 'CIO') && <BiometricInputLogsSection />}

      {showManualModal && (
        <ManualAttendanceModal
          employees={employees}
          defaultDate={dateFilter || todayStr}
          onClose={() => setShowManualModal(false)}
          onSaved={() => {
            setShowManualModal(false);
            setSuccessMsg('Manual attendance recorded.');
            loadData();
          }}
        />
      )}

      {correctingRecord && (
        <CorrectAttendanceModal
          record={correctingRecord}
          onClose={() => setCorrectingRecord(null)}
          onSaved={() => {
            setCorrectingRecord(null);
            setSuccessMsg('Attendance corrected and audited.');
            loadData();
          }}
        />
      )}

      <AttendanceLedgerSection refreshKey={ledgerRefreshKey} />

      {user?.category === 'HR' && entryMode === 'BIOMETRIC' && (
        <SimulatedBiometricSection
          onPunchSubmitted={() => setLedgerRefreshKey((k) => k + 1)}
        />
      )}

      {showCsvModal && (
        <CsvImportModal
          onClose={() => setShowCsvModal(false)}
          onImported={() => {
            loadData();
          }}
        />
      )}

      {selectedDetails && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  {selectedDetails.employee.firstName}{' '}
                  {selectedDetails.employee.lastName}
                </h2>
                <p className="text-xs text-zinc-500">
                  {selectedDetails.employee.employeeCode} •{' '}
                  {selectedDetails.date.slice(0, 10)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetails(null)}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 p-3">
                <span className="text-zinc-600">Daily Status</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={selectedDetails.status} />
                  {selectedDetails.notes?.includes('SHIFT_NOT_ASSIGNED') && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                      Shift Not Assigned
                    </span>
                  )}
                  {selectedDetails.status !== 'CANCELLED' &&
                    selectedDetails.notes?.includes('PROVISIONAL_CANCELLED') && (
                      <span className="rounded bg-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                        Cancelled (Overnight Reassociated)
                      </span>
                    )}
                  {selectedDetails.notes?.includes('AMBIGUOUS_SHIFT') && (
                    <span className="rounded bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-800">
                      Ambiguous Shift (HR Review)
                    </span>
                  )}
                  {(selectedDetails.notes?.includes('AMBIGUOUS_PUNCH_SEQUENCE') ||
                    selectedDetails.notes?.includes('HAS_DUPLICATE_OR_UNEXPLAINED_PUNCHES') ||
                    selectedDetails.notes?.includes('UNEXPLAINED_INTERMEDIATE_PUNCH')) && (
                    <span className="rounded bg-purple-100 px-2 py-0.5 text-[11px] font-medium text-purple-800">
                      Ambiguous Punch Sequence (HR Review)
                    </span>
                  )}
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Punch History ({selectedDetails.punches?.length ?? 0})
                </h3>
                {!selectedDetails.punches ||
                selectedDetails.punches.length === 0 ? (
                  <p className="text-zinc-500">No individual punches recorded.</p>
                ) : (
                  <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
                    {selectedDetails.punches.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center justify-between px-3 py-2"
                      >
                        <div>
                          <div className="font-medium text-zinc-900">
                            {p.punchType}
                          </div>
                          <div className="text-xs text-zinc-500">
                            Source: {p.source}
                          </div>
                        </div>
                        <span className="font-mono text-xs text-zinc-700">
                          {formatTime(p.punchTime)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Adjustment History ({selectedDetails.adjustments?.length ?? 0})
                </h3>
                {!selectedDetails.adjustments ||
                selectedDetails.adjustments.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    No adjustments recorded.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {selectedDetails.adjustments.map((adj) => (
                      <li
                        key={adj.id}
                        className="rounded border border-zinc-200 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-zinc-900">
                            {adj.user?.username ?? 'system'}
                          </span>
                          <span className="font-mono text-zinc-400">
                            {adj.createdAt.slice(0, 19).replace('T', ' ')}
                          </span>
                        </div>
                        {adj.metadata && (
                          <div className="mt-1 text-zinc-600">
                            {adj.metadata.before?.status ?? '—'} →{' '}
                            {adj.metadata.after?.status ?? '—'}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {historyTarget && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  Attendance History
                </h2>
                <p className="text-xs text-zinc-500">{historyTarget.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 text-sm">
              {historyTarget.rows.length === 0 ? (
                <p className="text-zinc-500">No attendance history found.</p>
              ) : (
                <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
                  {historyTarget.rows.map((r) => (
                    <li
                      key={r.id}
                      className="flex items-center justify-between px-3 py-2.5"
                    >
                      <div>
                        <div className="font-medium text-zinc-900">
                          {r.date.slice(0, 10)}
                        </div>
                        <div className="text-xs text-zinc-500">
                          In: {formatTime(r.checkIn)} • Out:{' '}
                          {formatTime(r.checkOut)}
                        </div>
                      </div>
                      <StatusBadge status={r.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: typeof Users;
}) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          {label}
        </span>
        <div className="rounded bg-zinc-900 p-1.5 text-yellow-400">
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-2 text-2xl font-bold text-zinc-900">{value}</div>
    </div>
  );
}

function PunchModal({
  type,
  employees,
  onClose,
  onSaved,
}: {
  type: 'CHECK_IN' | 'CHECK_OUT';
  employees: EmployeeRecord[];
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [employeeId, setEmployeeId] = useState(employees[0]?.id ?? '');
  const [punchType, setPunchType] = useState<'CHECK_IN' | 'CHECK_OUT'>(type);
  const [punchTimestamp, setPunchTimestamp] = useState(() => {
    const now = new Date();
    const offsetMs = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
  });
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!employeeId) {
      setFormError('Please select an employee.');
      return;
    }
    const parsedTime = new Date(punchTimestamp);
    if (!punchTimestamp || Number.isNaN(parsedTime.getTime())) {
      setFormError('Please enter a valid punch date and time.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        employeeId,
        punchTime: parsedTime.toISOString(),
        notes: notes.trim() || undefined,
      };
      if (punchType === 'CHECK_IN') {
        const res = await recordCheckIn(payload);
        onSaved(
          res?.exception === 'SHIFT_NOT_ASSIGNED'
            ? 'Check-in saved with Shift Not Assigned exception (raw timestamp preserved).'
            : 'Check-in recorded.',
        );
      } else {
        const res = await recordCheckOut(payload);
        onSaved(
          res?.exception === 'SHIFT_NOT_ASSIGNED'
            ? 'Check-out saved with Shift Not Assigned exception (raw timestamp preserved).'
            : 'Check-out recorded.',
        );
      }
    } catch (err) {
      setFormError(getErrorMsg(err, 'Failed to record punch'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h2 className="text-base font-semibold text-zinc-900">
            {punchType === 'CHECK_IN' ? 'Record Check-In' : 'Record Check-Out'}
          </h2>
          <button type="button" onClick={onClose}>
            <X className="h-5 w-5 text-zinc-500" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-sm">
          {formError && (
            <div className="rounded bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Employee *
            </label>
            <select
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="w-full rounded-md border border-zinc-300 px-3 py-2"
            >
              <option value="">Select employee</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} — {emp.firstName} {emp.lastName}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Punch Type *
              </label>
              <select
                value={punchType}
                onChange={(e) =>
                  setPunchType(e.target.value as 'CHECK_IN' | 'CHECK_OUT')
                }
                className="w-full rounded-md border border-zinc-300 px-3 py-2"
              >
                <option value="CHECK_IN">Check-In</option>
                <option value="CHECK_OUT">Check-Out</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Punch Timestamp *
              </label>
              <input
                type="datetime-local"
                required
                value={punchTimestamp}
                onChange={(e) => setPunchTimestamp(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-zinc-300 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-300 px-4 py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-zinc-950 px-4 py-2 font-semibold text-yellow-400 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Submit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ManualAttendanceModal({
  employees,
  defaultDate,
  onClose,
  onSaved,
}: {
  employees: EmployeeRecord[];
  defaultDate: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [employeeId, setEmployeeId] = useState(employees[0]?.id ?? '');
  const [date, setDate] = useState(defaultDate);
  const [status, setStatus] = useState<AttendanceStatus>('PRESENT');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await createManualAttendance({
        employeeId,
        date,
        status,
        notes: notes.trim() || undefined,
      });
      onSaved();
    } catch (err) {
      setFormError(getErrorMsg(err, 'Failed to create manual attendance'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h2 className="text-base font-semibold text-zinc-900">
            Manual Attendance Entry
          </h2>
          <button type="button" onClick={onClose}>
            <X className="h-5 w-5 text-zinc-500" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-sm">
          {formError && (
            <div className="rounded bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Employee *
            </label>
            <select
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="w-full rounded-md border border-zinc-300 px-3 py-2"
            >
              <option value="">Select employee</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} — {emp.firstName} {emp.lastName}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Date *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Status *
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2"
              >
                {(['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE'] as AttendanceStatus[]).map(
                  (st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ),
                )}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-zinc-300 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-300 px-4 py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-zinc-950 px-4 py-2 font-semibold text-yellow-400"
            >
              {submitting ? 'Saving...' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CorrectAttendanceModal({
  record,
  onClose,
  onSaved,
}: {
  record: AttendanceRecord;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState<AttendanceStatus>(record.status);
  const [notes, setNotes] = useState(record.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await correctAttendance(record.id, {
        status,
        notes: notes.trim() || null,
      });
      onSaved();
    } catch (err) {
      setFormError(getErrorMsg(err, 'Failed to correct attendance'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h2 className="text-base font-semibold text-zinc-900">
            Correct Attendance ({record.employee.employeeCode})
          </h2>
          <button type="button" onClick={onClose}>
            <X className="h-5 w-5 text-zinc-500" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-sm">
          {formError && (
            <div className="rounded bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
              className="w-full rounded-md border border-zinc-300 px-3 py-2"
            >
              {(['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE'] as AttendanceStatus[]).map(
                (st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ),
              )}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Correction Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-zinc-300 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-300 px-4 py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-zinc-950 px-4 py-2 font-semibold text-yellow-400"
            >
              {submitting ? 'Saving...' : 'Save Correction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CsvImportModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => void;
}) {
  const [csv, setCsv] = useState(
    'employeeCode,punchTime,punchType\nDEV001,2026-12-12T09:00:00Z,CHECK_IN',
  );
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<CsvImportResponse | null>(null);

  const handleFileChange = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    setCsv(text);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await importAttendanceCsv(csv);
      setResult(res);
      onImported();
    } catch (err) {
      setFormError(getErrorMsg(err, 'CSV import failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-lg bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h2 className="text-base font-semibold text-zinc-900">
            Import Attendance CSV
          </h2>
          <button type="button" onClick={onClose}>
            <X className="h-5 w-5 text-zinc-500" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-sm">
          <div className="rounded bg-zinc-100 px-3 py-2 text-xs text-zinc-700">
            Expected columns: <code>employeeCode,punchTime,punchType</code>{' '}
            (<code>CHECK_IN</code> or <code>CHECK_OUT</code>)
          </div>
          {formError && (
            <div className="rounded bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </div>
          )}
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => handleFileChange(e.target.files?.[0])}
            className="block w-full text-xs text-zinc-600"
          />
          <textarea
            rows={5}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            className="w-full rounded-md border border-zinc-300 p-2 font-mono text-xs"
          />
          {result && (
            <div className="rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs">
              <div>
                Total: <strong>{result.totalRows}</strong> • Imported:{' '}
                <strong className="text-emerald-700">{result.imported}</strong> •
                Skipped: <strong>{result.skipped}</strong> • Failed:{' '}
                <strong className="text-red-700">{result.failed}</strong>
              </div>
              {result.errors.length > 0 && (
                <ul className="mt-2 list-disc pl-4 text-red-700">
                  {result.errors.map((err, idx) => (
                    <li key={idx}>
                      Row {err.row}: {err.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-300 px-4 py-2"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-zinc-950 px-4 py-2 font-semibold text-yellow-400"
            >
              {submitting ? 'Importing...' : 'Import CSV'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function BiometricInputLogsSection() {
  const [items, setItems] = useState<BiometricInputLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [date, setDate] = useState('');
  const [deviceUserPin, setDeviceUserPin] = useState('');
  const [mappingStatus, setMappingStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchBiometricInputLogs({
        page,
        limit: 20,
        date: date || undefined,
        deviceUserPin: deviceUserPin.trim() || undefined,
        mappingStatus: mappingStatus || undefined,
      });
      setItems(res.items ?? []);
      setTotal(res.total ?? 0);
    } catch (err) {
      setError(getErrorMsg(err, 'Failed to load biometric input logs'));
    } finally {
      setLoading(false);
    }
  }, [page, date, deviceUserPin, mappingStatus]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">
            Biometric Input Logs (Raw Device Events)
          </h2>
          <p className="text-xs text-zinc-500">
            Raw punches from the biometric machine, including unmapped and
            uninterpreted (attState 255) events.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs()}
          disabled={loading}
          className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          aria-label="Filter by date"
          value={date}
          onChange={(e) => {
            setPage(1);
            setDate(e.target.value);
          }}
          className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs"
        />
        <input
          type="text"
          aria-label="Filter by Device PIN"
          placeholder="Device PIN"
          value={deviceUserPin}
          onChange={(e) => {
            setPage(1);
            setDeviceUserPin(e.target.value);
          }}
          className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs"
        />
        <select
          aria-label="Filter by Mapping Status"
          value={mappingStatus}
          onChange={(e) => {
            setPage(1);
            setMappingStatus(e.target.value);
          }}
          className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs"
        >
          <option value="">All Mapping Statuses</option>
          <option value="MAPPED">MAPPED</option>
          <option value="UNMAPPED">UNMAPPED</option>
        </select>
      </div>

      {error && (
        <div className="rounded-md bg-red-50 p-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-zinc-500">Loading biometric input logs...</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-zinc-500">
          No biometric input logs found for the selected filters.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-left font-semibold text-zinc-600">
              <tr>
                <th className="px-3 py-2">Employee</th>
                <th className="px-3 py-2">Device PIN</th>
                <th className="px-3 py-2">Device Serial</th>
                <th className="px-3 py-2">Timestamp</th>
                <th className="px-3 py-2">attState</th>
                <th className="px-3 py-2">Mapping</th>
                <th className="px-3 py-2">Processing</th>
                <th className="px-3 py-2">Raw ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-3 py-2">
                    {item.employeeName
                      ? `${item.employeeName} (${item.employeeCode ?? item.employeeId})`
                      : 'Unmapped'}
                  </td>
                  <td className="px-3 py-2 font-mono">{item.deviceUserPin}</td>
                  <td className="px-3 py-2 font-mono">{item.serialNumber}</td>
                  <td className="px-3 py-2">
                    {new Date(item.punchTime).toLocaleString()}
                  </td>
                  <td className="px-3 py-2">{item.attState ?? '-'}</td>
                  <td className="px-3 py-2">
                    <span
                      className={
                        item.mappingStatus === 'MAPPED'
                          ? 'text-emerald-700 font-medium'
                          : 'text-amber-700 font-medium'
                      }
                    >
                      {item.mappingStatus}
                    </span>
                  </td>
                  <td className="px-3 py-2">{item.processingStatus}</td>
                  <td className="px-3 py-2 font-mono text-zinc-400">
                    {item.id}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-zinc-600">
        <span>Total: {total}</span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded border border-zinc-300 px-2.5 py-1 disabled:opacity-50"
          >
            Previous
          </button>
          <span>Page {page}</span>
          <button
            type="button"
            disabled={page * 20 >= total || loading}
            onClick={() => setPage((p) => p + 1)}
            className="rounded border border-zinc-300 px-2.5 py-1 disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
