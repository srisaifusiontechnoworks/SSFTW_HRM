import { useEffect, useState } from 'react';
import { Calendar, Eye, Table as TableIcon, X } from 'lucide-react';
import { type AttendanceRecord } from '../../../api/attendance';
import { apiClient } from '../../../api/client';
import { SelfAttendanceCard } from '../../../components/SelfAttendanceCard';
import { AttendanceReportsPanel } from '../../../components/AttendanceReportsPanel';
import { EmployeeAttendanceRequestsSection } from '../../../components/EmployeeAttendanceRequestsSection';
import { formatIstTime } from '../../../utils/time';

export function EmployeeAttendancePage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [viewMode, setViewMode] = useState<'table' | 'calendar' | 'reports'>(
    'table',
  );
  const [rows, setRows] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<AttendanceRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    const [year, mon] = month.split('-').map(Number);
    const from = `${month}-01`;
    const lastDay = new Date(year, mon, 0).getDate();
    const to = `${month}-${String(lastDay).padStart(2, '0')}`;

    setLoading(true);
    setError(null);
    apiClient
      .get<{ data: AttendanceRecord[] }>('/attendance/me', {
        params: { from, to, limit: 31 },
      })
      .then((res) => setRows(res.data.data))
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load your attendance.';
        setError(msg);
      })
      .finally(() => setLoading(false));
  }, [month]);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const { data } = await apiClient.get<AttendanceRecord>(
        `/attendance/me/${id}`,
      );
      setDetail(data);
    } catch {
      setError('Failed to load attendance details.');
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <SelfAttendanceCard />
      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">
              My Attendance
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Daily and monthly attendance ledger.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-blue-500 focus:outline-none"
            />
            <div className="inline-flex rounded-md border border-zinc-300 bg-zinc-50 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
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
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                  viewMode === 'calendar'
                    ? 'bg-white text-zinc-900 shadow-sm'
                    : 'text-zinc-600'
                }`}
              >
                <Calendar className="h-3.5 w-3.5" /> Calendar
              </button>
              <button
                type="button"
                onClick={() => setViewMode('reports')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                  viewMode === 'reports'
                    ? 'bg-white text-zinc-900 shadow-sm'
                    : 'text-zinc-600'
                }`}
              >
                Reports
              </button>
            </div>
          </div>
        </div>

        {viewMode === 'reports' ? (
          <AttendanceReportsPanel />
        ) : loading ? (
          <div className="py-8 text-xs text-zinc-500">
            Loading attendance...
          </div>
        ) : error ? (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : rows.length === 0 ? (
          <div className="py-8 text-xs text-zinc-500">
            No attendance records found for {month}.
          </div>
        ) : viewMode === 'table' ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 text-zinc-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 pr-4 font-medium">Check In</th>
                  <th className="py-2 pr-4 font-medium">Check Out</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2 pr-4 text-zinc-900">
                      {row.date.slice(0, 10)}
                    </td>
                    <td className="py-2 pr-4 text-zinc-600">
                      {row.checkIn ? row.checkIn.slice(11, 19) : '—'}
                    </td>
                    <td className="py-2 pr-4 text-zinc-600">
                      {row.checkOut ? row.checkOut.slice(11, 19) : '—'}
                    </td>
                    <td className="py-2 pr-4 font-medium text-zinc-800">
                      {row.status}
                      {row.notes?.includes('[DEV_TEST_DATA]') && (
                        <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          TEST DATA
                        </span>
                      )}
                    </td>
                    <td className="py-2">
                      <button
                        type="button"
                        onClick={() => openDetail(row.id)}
                        className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7">
            {rows.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => openDetail(row.id)}
                className="rounded-md border border-zinc-200 p-2.5 text-left hover:border-blue-400"
              >
                <div className="font-mono text-xs font-semibold text-zinc-900">
                  {row.date.slice(0, 10)}
                </div>
                <div className="mt-1 text-[11px] font-medium text-blue-700">
                  {row.status}
                </div>
                <div className="mt-0.5 text-[10px] text-zinc-500">
                  {row.checkIn ? row.checkIn.slice(11, 16) : '—'} -{' '}
                  {row.checkOut ? row.checkOut.slice(11, 16) : '—'}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {(detail || detailLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-zinc-200 bg-white shadow-lg">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3">
              <h3 className="text-sm font-semibold text-zinc-900">
                Attendance Details
              </h3>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {detailLoading ? (
              <div className="p-5 text-xs text-zinc-500">Loading...</div>
            ) : detail ? (
              <div className="space-y-4 p-5 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-zinc-500">Date:</span>{' '}
                    <span className="font-medium">{detail.date.slice(0, 10)}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Status:</span>{' '}
                    <span className="font-medium">{detail.status}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Check In:</span>{' '}
                    <span className="font-medium">
                      {formatIstTime(detail.checkIn)}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Check Out:</span>{' '}
                    <span className="font-medium">
                      {formatIstTime(detail.checkOut)}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="mb-2 font-semibold text-zinc-700">
                    Original Punch Records ({detail.punches?.length ?? 0})
                  </div>
                  {!detail.punches || detail.punches.length === 0 ? (
                    <div className="text-zinc-400">No punch records.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {detail.punches.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded border border-zinc-200 px-3 py-1.5"
                        >
                          <span className="font-medium">{p.punchType}</span>
                          <span className="text-zinc-500">{p.source}</span>
                          <span className="font-mono">
                            {formatIstTime(p.punchTime)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <div className="mb-2 font-semibold text-zinc-700">
                    Adjustment History ({detail.adjustments?.length ?? 0})
                  </div>
                  {!detail.adjustments || detail.adjustments.length === 0 ? (
                    <div className="text-zinc-400">No adjustments recorded.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {detail.adjustments.map((adj) => (
                        <div
                          key={adj.id}
                          className="rounded border border-zinc-200 px-3 py-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-zinc-800">
                              {adj.user?.username ?? 'system'}
                            </span>
                            <span className="font-mono text-zinc-400">
                              {adj.createdAt.slice(0, 19).replace('T', ' ')}
                            </span>
                          </div>
                          {adj.metadata && (
                            <div className="mt-1 text-[11px] text-zinc-600">
                              {adj.metadata.before?.status ?? '—'} →{' '}
                              {adj.metadata.after?.status ?? '—'}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      <EmployeeAttendanceRequestsSection records={rows} />
    </div>
  );
}
