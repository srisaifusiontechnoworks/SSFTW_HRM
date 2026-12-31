import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Clock,
  Search,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import {
  fetchAttendanceList,
  fetchAttendanceRequests,
  fetchAttendanceSummary,
  fetchDailyLedger,
  fetchMonthlyLedger,
} from '../../../api/attendance';
import { fetchDepartmentsList, type DepartmentRecord } from '../../../api/departments';
import { apiClient } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';

type CeoAttendanceTab = 'overview' | 'records' | 'exceptions' | 'governance';

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'PRESENT':
      return 'bg-[#16A34A]/10 text-[#16A34A] border border-[#16A34A]/20';
    case 'HALF_DAY':
    case 'LATE':
      return 'bg-[#D97706]/10 text-[#D97706] border border-[#D97706]/20';
    case 'ABSENT':
      return 'bg-[#DC2626]/10 text-[#DC2626] border border-[#DC2626]/20';
    default:
      return 'bg-[#64748B]/10 text-[#64748B] border border-[#64748B]/20';
  }
}

export function CEOAttendancePage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<CeoAttendanceTab>('overview');
  const [selectedDate, setSelectedDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [selectedMonth, setSelectedMonth] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [ledgerMode, setLedgerMode] = useState<'daily' | 'monthly'>('daily');
  const [deptFilter, setDeptFilter] = useState('');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [summary, setSummary] = useState<any>(null);
  const [dailyRows, setDailyRows] = useState<any[]>([]);
  const [monthlyRows, setMonthlyRows] = useState<any[]>([]);
  const [attendanceList, setAttendanceList] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [graceSetting, setGraceSetting] = useState<any>(null);
  const [graceConfigs, setGraceConfigs] = useState<any[]>([]);
  const [syncLogs, setSyncLogs] = useState<any[]>([]);
  const [detailRow, setDetailRow] = useState<any | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        sumRes,
        dailyRes,
        monthlyRes,
        listRes,
        reqRes,
        deptRes,
        graceRes,
        graceCfgRes,
        syncRes,
      ] = await Promise.all([
        fetchAttendanceSummary(selectedDate).catch(() => null),
        fetchDailyLedger({ date: selectedDate }).catch(() => ({ rows: [] })),
        fetchMonthlyLedger({
          month: selectedMonth,
        }).catch(() => ({ rows: [] })),
        fetchAttendanceList({ date: selectedDate, limit: 100 }).catch(() => ({
          data: [],
        })),
        fetchAttendanceRequests({ limit: 50 }).catch(() => ({ data: [] })),
        fetchDepartmentsList().catch(() => []),
        apiClient
          .get('/attendance/settings/grace-period')
          .then((r) => r.data)
          .catch(() => null),
        apiClient
          .get('/attendance/grace-period-config')
          .then((r) => r.data)
          .catch(() => []),
        apiClient
          .get('/biometric/sync-logs')
          .then((r) => r.data)
          .catch(() => []),
      ]);

      setSummary(sumRes);
      setDailyRows(
        Array.isArray((dailyRes as any)?.rows)
          ? (dailyRes as any).rows
          : Array.isArray(dailyRes)
            ? dailyRes
            : [],
      );
      setMonthlyRows(
        Array.isArray((monthlyRes as any)?.rows)
          ? (monthlyRes as any).rows
          : Array.isArray(monthlyRes)
            ? monthlyRes
            : [],
      );
      setAttendanceList(
        Array.isArray((listRes as any)?.data) ? (listRes as any).data : [],
      );
      setRequests(
        Array.isArray((reqRes as any)?.data)
          ? (reqRes as any).data
          : Array.isArray(reqRes)
            ? reqRes
            : [],
      );
      setDepartments(Array.isArray(deptRes) ? deptRes : []);
      setGraceSetting(graceRes);
      setGraceConfigs(Array.isArray(graceCfgRes) ? graceCfgRes : []);
      setSyncLogs(
        Array.isArray((syncRes as any)?.data)
          ? (syncRes as any).data
          : Array.isArray(syncRes)
            ? syncRes
            : [],
      );
    } catch (err: unknown) {
      setError(
        (err as { message?: string })?.message ||
          'Failed to load CEO attendance data.',
      );
    } finally {
      setLoading(false);
    }
  }, [selectedDate, selectedMonth]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredDailyRows = useMemo(() => {
    const base = dailyRows.length > 0 ? dailyRows : attendanceList;
    return base.filter((row: any) => {
      if (deptFilter && row.departmentId !== deptFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const text =
          `${row.employeeCode ?? ''} ${row.employeeName ?? ''} ${row.firstName ?? ''} ${row.lastName ?? ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [dailyRows, attendanceList, deptFilter, search]);

  const exceptions = useMemo(() => {
    return filteredDailyRows.filter(
      (r: any) =>
        r.isLate ||
        r.isEarlyDeparture ||
        (r.status === 'PRESENT' && (!r.checkIn || !r.checkOut)) ||
        r.status === 'ABSENT',
    );
  }, [filteredDailyRows]);

  const presentCount =
    summary?.present ??
    filteredDailyRows.filter((r: any) => r.status === 'PRESENT').length;
  const absentCount =
    summary?.absent ??
    filteredDailyRows.filter((r: any) => r.status === 'ABSENT').length;
  const expectedCount = summary?.totalEmployees ?? filteredDailyRows.length;

  const deptComparison = useMemo(() => {
    const map = new Map<
      string,
      { name: string; present: number; absent: number; total: number }
    >();
    for (const r of filteredDailyRows) {
      const name = r.departmentName ?? 'Unassigned';
      const entry = map.get(name) ?? { name, present: 0, absent: 0, total: 0 };
      entry.total += 1;
      if (r.status === 'PRESENT') entry.present += 1;
      if (r.status === 'ABSENT') entry.absent += 1;
      map.set(name, entry);
    }
    return Array.from(map.values());
  }, [filteredDailyRows]);

  if (user?.category !== 'CEO') {
    return (
      <div className="rounded-lg border border-[#DC2626]/20 bg-[#DC2626]/5 p-4 text-sm text-[#DC2626]">
        Access denied. This workspace is restricted to the CEO.
      </div>
    );
  }

  return (
    <div className="min-h-full space-y-5 bg-[#FAFAFA] p-1">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[#182230]">
            CEO Attendance Management
          </h1>
          <p className="text-xs text-[#64748B]">
            Executive workforce attendance overview, ledger, exceptions, and
            governance
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded border border-[#E5EAF0] bg-white px-2.5 py-1.5 text-xs text-[#182230] focus:border-[#2563EB] focus:outline-none"
          />
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded border border-[#E5EAF0] bg-white px-2.5 py-1.5 text-xs text-[#182230] focus:border-[#2563EB] focus:outline-none"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[#E5EAF0] pb-2">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'records', label: 'Attendance Records' },
            { id: 'exceptions', label: 'Exceptions' },
            { id: 'governance', label: 'Approvals & Governance' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#2563EB] ${
              activeTab === tab.id
                ? 'bg-[#182230] text-[#EAB308]'
                : 'text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#182230]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-[#DC2626]/20 bg-[#DC2626]/5 p-3 text-xs text-[#DC2626]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-[#E5EAF0] bg-white p-8 text-center text-xs text-[#64748B]">
          Loading CEO Attendance data...
        </div>
      ) : (
        <>
          {activeTab === 'overview' && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('records')}
                  className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-left hover:bg-[#F1F5F9]"
                >
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>Expected Employees</span>
                    <Users className="h-4 w-4 text-[#182230]" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-[#182230]">
                    {expectedCount}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('records')}
                  className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-left hover:bg-[#F1F5F9]"
                >
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>Present</span>
                    <Clock className="h-4 w-4 text-[#16A34A]" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-[#16A34A]">
                    {presentCount}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('records')}
                  className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-left hover:bg-[#F1F5F9]"
                >
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>Absent</span>
                    <Calendar className="h-4 w-4 text-[#DC2626]" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-[#DC2626]">
                    {absentCount}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('exceptions')}
                  className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-left hover:bg-[#F1F5F9]"
                >
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>Exceptions</span>
                    <ShieldAlert className="h-4 w-4 text-[#D97706]" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-[#D97706]">
                    {exceptions.length}
                  </p>
                </button>
              </div>

              <div className="rounded-lg border border-[#E5EAF0] bg-white p-4">
                <h2 className="text-sm font-semibold text-[#182230]">
                  Department-Wise Attendance Comparison
                </h2>
                {deptComparison.length === 0 ? (
                  <p className="mt-2 text-xs text-[#64748B]">
                    No department attendance data for {selectedDate}.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {deptComparison.map((d) => {
                      const pct =
                        d.total > 0 ? Math.round((d.present / d.total) * 100) : 0;
                      return (
                        <div key={d.name} className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="font-medium text-[#182230]">
                              {d.name}
                            </span>
                            <span className="text-[#64748B]">
                              {d.present}/{d.total} present ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded bg-[#F1F5F9]">
                            <div
                              className="h-full bg-[#16A34A]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'records' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setLedgerMode('daily')}
                    className={`rounded px-3 py-1 text-xs font-semibold ${
                      ledgerMode === 'daily'
                        ? 'bg-[#182230] text-white'
                        : 'border border-[#E5EAF0] bg-white text-[#64748B]'
                    }`}
                  >
                    Daily Ledger
                  </button>
                  <button
                    type="button"
                    onClick={() => setLedgerMode('monthly')}
                    className={`rounded px-3 py-1 text-xs font-semibold ${
                      ledgerMode === 'monthly'
                        ? 'bg-[#182230] text-white'
                        : 'border border-[#E5EAF0] bg-white text-[#64748B]'
                    }`}
                  >
                    Monthly Ledger
                  </button>
                </div>

                {ledgerMode === 'monthly' && (
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="rounded border border-[#E5EAF0] bg-white px-2.5 py-1 text-xs text-[#182230]"
                  />
                )}

                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search employee..."
                    className="w-full rounded border border-[#E5EAF0] bg-white py-1.5 pl-8 pr-3 text-xs text-[#182230]"
                  />
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border border-[#E5EAF0] bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E5EAF0] bg-[#FAFAFA] font-semibold uppercase text-[#64748B]">
                      <tr>
                        <th className="px-4 py-2.5">Employee ID</th>
                        <th className="px-4 py-2.5">Name</th>
                        <th className="px-4 py-2.5">Department</th>
                        <th className="px-4 py-2.5">Shift</th>
                        <th className="px-4 py-2.5">Check-in</th>
                        <th className="px-4 py-2.5">Check-out</th>
                        <th className="px-4 py-2.5">Working Hours</th>
                        <th className="px-4 py-2.5">Source</th>
                        <th className="px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5EAF0]">
                      {(ledgerMode === 'daily'
                        ? filteredDailyRows
                        : monthlyRows
                      ).length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-4 py-6 text-center text-[#64748B]"
                          >
                            No attendance records found for the selected filter.
                          </td>
                        </tr>
                      ) : (
                        (ledgerMode === 'daily'
                          ? filteredDailyRows
                          : monthlyRows
                        ).map((row: any, idx: number) => (
                          <tr
                            key={row.id ?? row.employeeId ?? idx}
                            onClick={() => setDetailRow(row)}
                            className="cursor-pointer hover:bg-[#F1F5F9]"
                          >
                            <td className="px-4 py-2.5 font-mono font-semibold text-[#182230]">
                              {row.employeeCode ?? row.employeeId ?? '—'}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-[#182230]">
                              {row.employeeName ??
                                `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim()}
                            </td>
                            <td className="px-4 py-2.5 text-[#64748B]">
                              {row.departmentName ?? '—'}
                            </td>
                            <td className="px-4 py-2.5 text-[#64748B]">
                              {row.shiftName ?? '—'}
                            </td>
                            <td className="px-4 py-2.5 text-[#64748B]">
                              {row.checkIn ? String(row.checkIn).slice(11, 16) : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-[#64748B]">
                              {row.checkOut
                                ? String(row.checkOut).slice(11, 16)
                                : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-[#64748B]">
                              {row.workingHours ?? row.workedHours ?? '—'}
                            </td>
                            <td className="px-4 py-2.5 text-[#64748B]">
                              {row.source ?? '—'}
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-flex rounded px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                                  row.status ?? 'UNKNOWN',
                                )}`}
                              >
                                {row.status ?? '—'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'exceptions' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#E5EAF0] bg-white">
                <div className="border-b border-[#E5EAF0] px-4 py-3">
                  <h2 className="text-sm font-semibold text-[#182230]">
                    Attendance Exceptions ({exceptions.length})
                  </h2>
                </div>
                {exceptions.length === 0 ? (
                  <div className="p-4 text-xs text-[#64748B]">
                    No attendance exceptions detected for {selectedDate}.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E5EAF0]">
                    {exceptions.map((ex: any, idx: number) => (
                      <div
                        key={ex.id ?? idx}
                        className="flex items-center justify-between px-4 py-2.5 text-xs"
                      >
                        <span className="font-medium text-[#182230]">
                          {ex.employeeCode ?? ex.employeeId} —{' '}
                          {ex.employeeName ?? ''}
                        </span>
                        <span className="rounded bg-[#D97706]/10 px-2 py-0.5 font-semibold text-[#D97706]">
                          {ex.isLate
                            ? 'Late Arrival'
                            : ex.isEarlyDeparture
                              ? 'Early Departure'
                              : ex.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-[#E5EAF0] bg-white">
                <div className="border-b border-[#E5EAF0] px-4 py-3">
                  <h2 className="text-sm font-semibold text-[#182230]">
                    Biometric Sync Logs ({syncLogs.length})
                  </h2>
                </div>
                {syncLogs.length === 0 ? (
                  <div className="p-4 text-xs text-[#64748B]">
                    No biometric sync logs available.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E5EAF0]">
                    {syncLogs.slice(0, 10).map((log: any, idx: number) => (
                      <div
                        key={log.id ?? idx}
                        className="flex items-center justify-between px-4 py-2.5 text-xs"
                      >
                        <span className="text-[#182230]">
                          {log.deviceSerial ?? log.deviceId ?? 'Device'} —{' '}
                          {log.status ?? 'SYNC'}
                        </span>
                        <span className="text-[#64748B]">
                          {String(log.syncedAt ?? log.createdAt ?? '').slice(
                            0,
                            19,
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'governance' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-xs">
                <h2 className="text-sm font-semibold text-[#182230]">
                  Grace-Period Governance
                </h2>
                <p className="mt-1 text-[#64748B]">
                  Current grace period:{' '}
                  <strong className="text-[#182230]">
                    {graceSetting?.graceMinutes ??
                      graceSetting?.lateGraceMinutes ??
                      '—'}{' '}
                    mins
                  </strong>{' '}
                  • Configuration records: {graceConfigs.length}
                </p>
              </div>

              <div className="rounded-lg border border-[#E5EAF0] bg-white">
                <div className="border-b border-[#E5EAF0] px-4 py-3">
                  <h2 className="text-sm font-semibold text-[#182230]">
                    Attendance Correction &amp; Regularisation Requests (
                    {requests.length})
                  </h2>
                </div>
                {requests.length === 0 ? (
                  <div className="p-4 text-xs text-[#64748B]">
                    No attendance requests found.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E5EAF0]">
                    {requests.map((req: any) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between px-4 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-[#182230]">
                            {req.employee?.employeeCode ?? req.employeeId}
                          </span>{' '}
                          • <span className="text-[#64748B]">{req.status}</span>
                          {req.reason && (
                            <span className="ml-2 text-[#64748B]">
                              — {req.reason}
                            </span>
                          )}
                        </div>
                        <span className="text-[#64748B]">
                          {String(
                            req.attendanceDate || req.createdAt || '',
                          ).slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {detailRow && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="h-full w-full max-w-md bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-3">
              <h3 className="text-sm font-semibold text-[#182230]">
                Attendance Detail
              </h3>
              <button
                type="button"
                onClick={() => setDetailRow(null)}
                className="rounded p-1 text-[#94A3B8] hover:bg-[#F1F5F9]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <p>
                <strong>Employee:</strong>{' '}
                {detailRow.employeeCode ?? detailRow.employeeId} —{' '}
                {detailRow.employeeName ?? ''}
              </p>
              <p>
                <strong>Department:</strong> {detailRow.departmentName ?? '—'}
              </p>
              <p>
                <strong>Shift:</strong> {detailRow.shiftName ?? '—'}
              </p>
              <p>
                <strong>Status:</strong> {detailRow.status ?? '—'}
              </p>
              <p>
                <strong>Check-in:</strong> {detailRow.checkIn ?? '—'}
              </p>
              <p>
                <strong>Check-out:</strong> {detailRow.checkOut ?? '—'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
