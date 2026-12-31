import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarCheck,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Table as TableIcon,
  Timer,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  fetchMyAttendanceRequests,
  type AttendanceRecord,
} from '../../../api/attendance';
import { fetchMyShifts } from '../../../api/shifts';
import { apiClient } from '../../../api/client';
import { AttendanceReportsPanel } from '../../../components/AttendanceReportsPanel';
import { EmployeeAttendanceRequestsSection } from '../../../components/EmployeeAttendanceRequestsSection';
import { formatIstTime } from '../../../utils/time';

function statusBadgeClass(status: string): string {
  const s = status.toUpperCase();
  if (s === 'PRESENT') return 'bg-[#DCFCE7] text-[#166534]';
  if (s === 'ABSENT') return 'bg-[#FEE2E2] text-[#991B1B]';
  if (s === 'LATE' || s === 'HALF_DAY') return 'bg-[#FEF3C7] text-[#92400E]';
  if (s === 'ON_LEAVE') return 'bg-[#DBEAFE] text-[#1E40AF]';
  if (s === 'CANCELLED') return 'bg-[#F1F5F9] text-[#334155] line-through';
  return 'bg-[#F1F5F9] text-[#334155]';
}

export function EmployeeAttendancePage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [viewMode, setViewMode] = useState<'table' | 'calendar' | 'reports'>(
    'table',
  );
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [rows, setRows] = useState<AttendanceRecord[]>([]);
  const [myShift, setMyShift] = useState<any>(null);
  const [pendingRequestsCount, setPendingRequestsCount] = useState<number | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<AttendanceRecord | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  useEffect(() => {
    const [year, mon] = month.split('-').map(Number);
    const from = `${month}-01`;
    const lastDay = new Date(year, mon, 0).getDate();
    const to = `${month}-${String(lastDay).padStart(2, '0')}`;

    setLoading(true);
    setError(null);
    Promise.all([
      apiClient.get<{ data: AttendanceRecord[] }>('/attendance/me', {
        params: { from, to, limit: 31 },
      }),
      fetchMyAttendanceRequests().catch(() => null),
      fetchMyShifts().catch(() => null),
    ])
      .then(([attRes, reqs, shiftsData]) => {
        setRows(attRes.data.data ?? []);
        if (Array.isArray(reqs)) {
          setPendingRequestsCount(
            reqs.filter((r) => r.status === 'PENDING').length,
          );
        }
        if (shiftsData) {
          setMyShift(shiftsData);
        }
      })
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load your attendance.';
        setError(msg);
      })
      .finally(() => setLoading(false));
  }, [month]);

  const summary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let totalMinutes = 0;
    for (const r of rows) {
      if (r.status === 'PRESENT') present++;
      else if (r.status === 'ABSENT') absent++;
      else if (r.status === 'LATE') {
        late++;
        present++;
      }
      if (r.checkIn && r.checkOut) {
        const diff =
          (new Date(r.checkOut).getTime() - new Date(r.checkIn).getTime()) /
          60000;
        if (diff > 0) totalMinutes += diff;
      }
    }
    const hours = (totalMinutes / 60).toFixed(1);
    return { present, absent, late, hours };
  }, [rows]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayRow = rows.find((r) => r.date.slice(0, 10) === todayStr) ?? null;

  const filteredRows = useMemo(() => {
    if (!statusFilter) return rows;
    return rows.filter((r) => r.status === statusFilter);
  }, [rows, statusFilter]);

  const exportPdf = () => {
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(`My Attendance Report (${month})`, 14, 16);
    autoTable(doc, {
      startY: 22,
      head: [['Date', 'Status', 'First IN', 'Last OUT']],
      body: filteredRows.map((r) => [
        r.date.slice(0, 10),
        r.status,
        r.checkIn ? formatIstTime(r.checkIn) : '—',
        r.checkOut ? formatIstTime(r.checkOut) : '—',
      ]),
    });
    doc.save(`my-attendance-${month}.pdf`);
  };

  const exportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(
      filteredRows.map((r) => ({
        Date: r.date.slice(0, 10),
        Status: r.status,
        'First IN': r.checkIn ? formatIstTime(r.checkIn) : '—',
        'Last OUT': r.checkOut ? formatIstTime(r.checkOut) : '—',
      })),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
    XLSX.writeFile(wb, `my-attendance-${month}.xlsx`);
  };

  const openDetail = (row: AttendanceRecord) => {
    setDetail(row);
  };

  const selectedDayRow = selectedDate
    ? rows.find((r) => r.date.slice(0, 10) === selectedDate) ?? null
    : null;

  return (
    <div className="space-y-6">
      {/* SECTION A — PAGE HEADER */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#182230]">My Attendance</h1>
          <p className="mt-1 text-sm text-[#64748B]">
            View your attendance, biometric punch records, working hours and
            attendance requests.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            aria-label="Select month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-[10px] border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs font-medium text-[#182230]"
          />
          <button
            type="button"
            onClick={exportPdf}
            disabled={loading || filteredRows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#182230] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#182230]/90 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> PDF Export
          </button>
          <button
            type="button"
            onClick={exportExcel}
            disabled={loading || filteredRows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs font-medium text-[#182230] hover:bg-[#F1F5F9] disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel Export
          </button>
        </div>
      </div>

      {/* SECTION B — 6 ATTENDANCE SUMMARY CARDS */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <SummaryCard
          icon={UserCheck}
          label="Present Days"
          value={loading ? '…' : String(summary.present)}
          sub="Selected month"
          tone="text-[#166534]"
        />
        <SummaryCard
          icon={UserX}
          label="Absent Days"
          value={loading ? '…' : String(summary.absent)}
          sub="Confirmed ledger"
          tone="text-[#991B1B]"
        />
        <SummaryCard
          icon={AlertCircle}
          label="Late Arrivals"
          value={loading ? '…' : String(summary.late)}
          sub="Selected month"
          tone="text-[#92400E]"
        />
        <SummaryCard
          icon={Clock}
          label="Early Departures"
          value="—"
          sub="Ledger summary"
          tone="text-[#64748B]"
        />
        <SummaryCard
          icon={Timer}
          label="Working Hours"
          value={loading ? '…' : `${summary.hours}h`}
          sub="Recorded IN/OUT"
          tone="text-[#182230]"
        />
        <SummaryCard
          icon={CalendarCheck}
          label="Pending Requests"
          value={
            pendingRequestsCount === null ? '—' : String(pendingRequestsCount)
          }
          sub="Awaiting review"
          tone="text-[#92400E]"
        />
      </div>

      {/* SECTION C — TODAY'S ATTENDANCE (BIOMETRIC-ONLY) */}
      <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF0] pb-3">
          <h2 className="text-base font-semibold text-[#182230]">
            Today&apos;s Attendance ({todayStr})
          </h2>
          <span className="rounded-full bg-[#DBEAFE] px-3 py-1 text-xs font-medium text-[#1E40AF]">
            Attendance captured through biometric device
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[#64748B]">Status</span>
              <span className="font-semibold text-[#182230]">
                {todayRow?.status ?? 'No punch recorded today'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">First Biometric IN</span>
              <span className="font-mono text-[#182230]">
                {todayRow?.checkIn ? formatIstTime(todayRow.checkIn) : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Last Biometric OUT</span>
              <span className="font-mono text-[#182230]">
                {todayRow?.checkOut ? formatIstTime(todayRow.checkOut) : '—'}
              </span>
            </div>
          </div>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[#64748B]">Capture Mode</span>
              <span className="font-medium text-[#182230]">
                Biometric Device Only
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Self Check-In / Out</span>
              <span className="text-xs text-[#64748B]">
                Disabled by company policy
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION D & H — MY SHIFT + WORKING HOURS SUMMARY */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm">
          <h2 className="mb-3 border-b border-[#E5EAF0] pb-2 text-base font-semibold text-[#182230]">
            My Shift
          </h2>
          {(() => {
            const activeShift =
              myShift?.todayShift?.shift ??
              myShift?.assignments?.[0]?.shift ??
              myShift?.defaultShift ??
              null;
            const effectiveDate =
              myShift?.todayShift?.effectiveDate ??
              myShift?.assignments?.[0]?.effectiveDate ??
              null;
            if (!activeShift) {
              return (
                <p className="text-xs text-[#64748B]">
                  No active shift assignment found.
                </p>
              );
            }
            return (
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Assigned Shift</span>
                  <span className="font-semibold text-[#182230]">
                    {activeShift.name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Timing</span>
                  <span className="font-mono text-[#182230]">
                    {activeShift.startTime} – {activeShift.endTime}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Effective From</span>
                  <span className="text-[#182230]">
                    {effectiveDate ? String(effectiveDate).slice(0, 10) : 'Default'}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>

        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm">
          <h2 className="mb-3 border-b border-[#E5EAF0] pb-2 text-base font-semibold text-[#182230]">
            Working Hours &amp; Overtime
          </h2>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[#64748B]">Recorded Working Hours</span>
              <span className="font-semibold text-[#182230]">
                {loading ? '…' : `${summary.hours}h`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Overtime</span>
              <span className="text-xs text-[#64748B]">
                View approved/pending OT in My Overtime
              </span>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#DC2626]/30 bg-[#FEE2E2] p-3 text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      {/* SECTION E & F — CALENDAR / RECORDS / REPORTS */}
      <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-[10px] border border-[#E5EAF0] bg-[#FAFAFA] p-1">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                viewMode === 'table'
                  ? 'bg-[#182230] text-white'
                  : 'text-[#64748B] hover:text-[#182230]'
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" /> Records
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                viewMode === 'calendar'
                  ? 'bg-[#182230] text-white'
                  : 'text-[#64748B] hover:text-[#182230]'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" /> Calendar
            </button>
            <button
              type="button"
              onClick={() => setViewMode('reports')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                viewMode === 'reports'
                  ? 'bg-[#182230] text-white'
                  : 'text-[#64748B] hover:text-[#182230]'
              }`}
            >
              Reports
            </button>
          </div>

          {viewMode === 'table' && (
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-[10px] border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs text-[#182230]"
            >
              <option value="">All Statuses</option>
              <option value="PRESENT">PRESENT</option>
              <option value="ABSENT">ABSENT</option>
              <option value="LATE">LATE</option>
              <option value="HALF_DAY">HALF_DAY</option>
              <option value="ON_LEAVE">ON_LEAVE</option>
            </select>
          )}
        </div>

        {viewMode === 'reports' ? (
          <AttendanceReportsPanel />
        ) : loading ? (
          <div className="py-8 text-center text-xs text-[#64748B]">
            Loading attendance records...
          </div>
        ) : viewMode === 'calendar' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-7 gap-2 text-center text-xs">
              {rows.map((r) => {
                const d = r.date.slice(0, 10);
                const dayNum = d.slice(8, 10);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedDate(d)}
                    className={`rounded-lg border p-2 text-left transition-colors ${
                      selectedDate === d
                        ? 'border-[#182230] bg-[#F1F5F9]'
                        : 'border-[#E5EAF0] hover:bg-[#FAFAFA]'
                    }`}
                  >
                    <div className="font-semibold text-[#182230]">{dayNum}</div>
                    <span
                      className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${statusBadgeClass(r.status)}`}
                    >
                      {r.status}
                    </span>
                  </button>
                );
              })}
            </div>
            {selectedDayRow && (
              <div className="rounded-lg border border-[#E5EAF0] bg-[#FAFAFA] p-3 text-xs">
                <span className="font-semibold text-[#182230]">
                  {selectedDayRow.date.slice(0, 10)}:
                </span>{' '}
                {selectedDayRow.status} · IN:{' '}
                {selectedDayRow.checkIn
                  ? formatIstTime(selectedDayRow.checkIn)
                  : '—'}{' '}
                · OUT:{' '}
                {selectedDayRow.checkOut
                  ? formatIstTime(selectedDayRow.checkOut)
                  : '—'}
              </div>
            )}
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#64748B]">
            No attendance records found for {month}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E5EAF0] text-xs">
              <thead className="bg-[#FAFAFA] text-left font-semibold text-[#64748B]">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">First IN</th>
                  <th className="px-3 py-2.5">Last OUT</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF0]">
                {filteredRows.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F1F5F9]/60">
                    <td className="px-3 py-2.5 font-medium text-[#182230]">
                      {r.date.slice(0, 10)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[#182230]">
                      {r.checkIn ? formatIstTime(r.checkIn) : '—'}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[#182230]">
                      {r.checkOut ? formatIstTime(r.checkOut) : '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${statusBadgeClass(r.status)}`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openDetail(r)}
                        className="inline-flex items-center gap-1 rounded border border-[#E5EAF0] px-2 py-1 text-xs font-medium text-[#182230] hover:bg-[#F1F5F9]"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SECTION I — MY ATTENDANCE REQUESTS */}
      <EmployeeAttendanceRequestsSection records={rows} />

      {/* SECTION G — BIOMETRIC PUNCH TIMELINE MODAL */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-lg space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-3">
              <h3 className="text-base font-semibold text-[#182230]">
                Biometric Punch Timeline — {detail.date.slice(0, 10)}
              </h3>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="rounded p-1 text-[#64748B] hover:bg-[#F1F5F9]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {!detail.punches || detail.punches.length === 0 ? (
                <p className="text-[#64748B]">No punch records.</p>
              ) : (
                detail.punches.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg border border-[#E5EAF0] bg-[#FAFAFA] px-3 py-2"
                  >
                    <span className="font-semibold text-[#182230]">
                      {p.punchType}
                    </span>
                    <span className="font-mono text-[#182230]">
                      {formatIstTime(p.punchTime)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: typeof UserCheck;
  label: string;
  value: string;
  sub: string;
  tone: string;
}) {
  return (
    <div className="rounded-xl border border-[#E5EAF0] bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#64748B]">{label}</span>
        <Icon className={`h-4 w-4 ${tone}`} />
      </div>
      <div className={`mt-2 text-2xl font-bold ${tone}`}>{value}</div>
      <div className="mt-0.5 text-[11px] text-[#94A3B8]">{sub}</div>
    </div>
  );
}
