import { useCallback, useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  fetchAttendanceReport,
  type AttendanceReportType,
} from '../api/attendance';
import { apiClient } from '../api/client';
import { formatIstTime } from '../utils/time';

const REPORT_LABELS: Record<AttendanceReportType, string> = {
  DAILY: 'Daily Attendance Report',
  MONTHLY: 'Monthly Attendance Report',
  EMPLOYEE_WISE: 'Employee-wise Report',
  DEPARTMENT_WISE: 'Department-wise Report',
  MUSTER_ROLL: 'Muster Roll',
  WORKING_HOURS: 'Working Hours Report',
  MISSING_PUNCH: 'Missing Punch Report',
  DISCREPANCY: 'Attendance Discrepancy Report',
};

function todayIst(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
    new Date(),
  );
}

export function AttendanceReportsPanel() {
  const [reportType, setReportType] = useState<AttendanceReportType>('DAILY');
  const [date, setDate] = useState(() => todayIst());
  const [month, setMonth] = useState(() => todayIst().slice(0, 7));
  const [from, setFrom] = useState(() => `${todayIst().slice(0, 7)}-01`);
  const [to, setTo] = useState(() => todayIst());
  const [departmentId, setDepartmentId] = useState('');
  const [sundayOnly, setSundayOnly] = useState(false);
  const [sundayWorkStatus, setSundayWorkStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [departments, setDepartments] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [dates, setDates] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<{ data?: Array<{ id: string; name: string }> } | Array<{ id: string; name: string }>>(
        '/departments',
      )
      .then((res) => {
        const list = Array.isArray(res.data)
          ? res.data
          : (res.data?.data ?? []);
        setDepartments(list);
      })
      .catch(() => {
        // Non-blocking if user lacks department:read
      });
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAttendanceReport({
        reportType,
        date: reportType === 'DAILY' ? date : undefined,
        month:
          reportType === 'MONTHLY' || reportType === 'MUSTER_ROLL'
            ? month
            : undefined,
        from:
          reportType !== 'DAILY' &&
          reportType !== 'MONTHLY' &&
          reportType !== 'MUSTER_ROLL'
            ? from
            : undefined,
        to:
          reportType !== 'DAILY' &&
          reportType !== 'MONTHLY' &&
          reportType !== 'MUSTER_ROLL'
            ? to
            : undefined,
        departmentId: departmentId || undefined,
        sundayOnly: sundayOnly || undefined,
        sundayWorkStatus: sundayWorkStatus || undefined,
        search: search.trim() || undefined,
        page,
        limit: 50,
      });
      setRows(res.data);
      setDates(res.dates ?? []);
      setTotal(res.total);
    } catch {
      setError('Failed to load attendance report.');
    } finally {
      setLoading(false);
    }
  }, [reportType, date, month, from, to, departmentId, sundayOnly, sundayWorkStatus, search, page]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const fetchAllForExport = async () => {
    const res = await fetchAttendanceReport({
      reportType,
      date: reportType === 'DAILY' ? date : undefined,
      month:
        reportType === 'MONTHLY' || reportType === 'MUSTER_ROLL'
          ? month
          : undefined,
      from:
        reportType !== 'DAILY' &&
        reportType !== 'MONTHLY' &&
        reportType !== 'MUSTER_ROLL'
          ? from
          : undefined,
      to:
        reportType !== 'DAILY' &&
        reportType !== 'MONTHLY' &&
        reportType !== 'MUSTER_ROLL'
          ? to
          : undefined,
      departmentId: departmentId || undefined,
      search: search.trim() || undefined,
      page: 1,
      limit: 10000,
    });
    return res;
  };

  const buildExportTable = (
    exportRows: Array<Record<string, unknown>>,
    exportDates: string[],
  ) => {
    if (reportType === 'MUSTER_ROLL') {
      const headers = ['Code', 'Employee', 'Department', ...exportDates];
      const body = exportRows.map((r) => {
        const days = (r.days as Record<string, string>) ?? {};
        return [
          String(r.employeeCode ?? ''),
          String(r.employeeName ?? ''),
          String(r.departmentName ?? ''),
          ...exportDates.map((d) => days[d] ?? '-'),
        ];
      });
      return { headers, body };
    }
    const headers = Object.keys(exportRows[0]).filter(
      (k) => k !== 'id' && k !== 'employeeId',
    );
    const body = exportRows.map((r) =>
      headers.map((h) => {
        const v = r[h];
        if ((h === 'checkIn' || h === 'checkOut') && typeof v === 'string') {
          return formatIstTime(v);
        }
        return v === null || v === undefined ? '—' : String(v);
      }),
    );
    return { headers, body };
  };

  const exportCsvExcel = async () => {
    if (rows.length === 0) return;
    const res = await fetchAllForExport();
    if (res.data.length === 0) return;
    const { headers, body } = buildExportTable(res.data, res.dates ?? []);
    const ws = XLSX.utils.aoa_to_sheet([headers, ...body]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, reportType.slice(0, 31));
    XLSX.writeFile(wb, `attendance_${reportType.toLowerCase()}_${todayIst()}.xlsx`);
  };

  const exportPdfPrint = async () => {
    if (rows.length === 0) return;
    const res = await fetchAllForExport();
    if (res.data.length === 0) return;
    const { headers, body } = buildExportTable(res.data, res.dates ?? []);
    const doc = new jsPDF({
      orientation: headers.length > 8 ? 'landscape' : 'portrait',
    });
    doc.setFontSize(13);
    doc.text(REPORT_LABELS[reportType], 14, 15);
    doc.setFontSize(9);
    doc.text(`Generated: ${todayIst()} (IST) | Total records: ${res.total}`, 14, 21);
    autoTable(doc, {
      startY: 26,
      head: [headers],
      body,
      styles: { fontSize: 7 },
    });
    doc.save(`attendance_${reportType.toLowerCase()}_${todayIst()}.pdf`);
  };

  return (
    <div className="mt-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            {REPORT_LABELS[reportType]}
          </h3>
          <p className="text-xs text-slate-500">
            Total matching records: {total}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsvExcel}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={exportPdfPrint}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" /> Export PDF
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600">
            Report Type
          </label>
          <select
            value={reportType}
            onChange={(e) => {
              setReportType(e.target.value as AttendanceReportType);
              setPage(1);
            }}
            className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
          >
            {Object.entries(REPORT_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {reportType === 'DAILY' && (
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Date
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setPage(1);
              }}
              className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
            />
          </div>
        )}

        {(reportType === 'MONTHLY' || reportType === 'MUSTER_ROLL') && (
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Month
            </label>
            <input
              type="month"
              value={month}
              onChange={(e) => {
                setMonth(e.target.value);
                setPage(1);
              }}
              className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
            />
          </div>
        )}

        {reportType !== 'DAILY' &&
          reportType !== 'MONTHLY' &&
          reportType !== 'MUSTER_ROLL' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  From
                </label>
                <input
                  type="date"
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  To
                </label>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
            </>
          )}

        {departments.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Department
            </label>
            <select
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                setPage(1);
              }}
              className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {(reportType === 'EMPLOYEE_WISE' || reportType === 'DEPARTMENT_WISE') && (
          <>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-1.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={sundayOnly}
                  onChange={(e) => {
                    setSundayOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="rounded border-slate-300"
                />
                Sunday Only
              </label>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Sunday Status
              </label>
              <select
                value={sundayWorkStatus}
                onChange={(e) => {
                  setSundayWorkStatus(e.target.value);
                  setPage(1);
                }}
                className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
              >
                <option value="">All</option>
                <option value="APPROVED">Approved Sunday Work</option>
                <option value="UNAPPROVED">Unapproved Sunday</option>
                <option value="UNEXPECTED_PUNCH">Unexpected Sunday Punch</option>
              </select>
            </div>
          </>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-600">
            Search Employee
          </label>
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Code or name..."
            className="mt-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
          />
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </p>
      )}

      {loading ? (
        <p className="mt-4 text-sm text-slate-500">Loading report...</p>
      ) : rows.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">
          No records found for the selected filters.
        </p>
      ) : reportType === 'MUSTER_ROLL' ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="p-2">Code</th>
                <th className="p-2">Employee</th>
                <th className="p-2">Department</th>
                {dates.map((d) => (
                  <th key={d} className="p-1.5 text-center">
                    {d.slice(8)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, idx) => {
                const days = (r.days as Record<string, string>) ?? {};
                return (
                  <tr key={idx}>
                    <td className="p-2 font-medium">{String(r.employeeCode)}</td>
                    <td className="p-2">{String(r.employeeName)}</td>
                    <td className="p-2">{String(r.departmentName)}</td>
                    {dates.map((d) => (
                      <td key={d} className="p-1.5 text-center font-mono">
                        {days[d] === 'PRESENT'
                          ? 'P'
                          : days[d] === 'ABSENT'
                            ? 'A'
                            : days[d] === 'HALF_DAY'
                              ? 'HD'
                              : days[d] === 'ON_LEAVE'
                                ? 'L'
                                : days[d] === 'CANCELLED'
                                  ? 'C'
                                  : '-'}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                {Object.keys(rows[0])
                  .filter((k) => k !== 'id' && k !== 'employeeId')
                  .map((h) => (
                    <th key={h} className="py-2 pr-3">
                      {h}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, idx) => (
                <tr key={idx}>
                  {Object.keys(rows[0])
                    .filter((k) => k !== 'id' && k !== 'employeeId')
                    .map((h) => {
                      const v = r[h];
                      const display =
                        (h === 'checkIn' || h === 'checkOut') &&
                        typeof v === 'string'
                          ? formatIstTime(v)
                          : v === null || v === undefined
                            ? '—'
                            : String(v);
                      return (
                        <td key={h} className="py-2 pr-3 text-slate-700">
                          {display}
                        </td>
                      );
                    })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 50 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded border border-slate-300 px-2.5 py-1 disabled:opacity-50"
          >
            Prev
          </button>
          <span>Page {page}</span>
          <button
            type="button"
            disabled={page * 50 >= total}
            onClick={() => setPage((p) => p + 1)}
            className="rounded border border-slate-300 px-2.5 py-1 disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
