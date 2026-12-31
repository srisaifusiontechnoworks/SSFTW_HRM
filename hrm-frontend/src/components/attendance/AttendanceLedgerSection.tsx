import { useCallback, useEffect, useState } from 'react';
import { fetchDailyLedger, fetchMonthlyLedger } from '../../api/attendance';

export function AttendanceLedgerSection({
  refreshKey = 0,
}: {
  refreshKey?: number;
} = {}) {
  const [mode, setMode] = useState<'daily' | 'monthly'>('daily');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data =
        mode === 'daily'
          ? await fetchDailyLedger({ date })
          : await fetchMonthlyLedger({ month });
      setRows(data);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to load attendance ledger.';
      setError(String(msg));
    } finally {
      setLoading(false);
    }
  }, [mode, date, month]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger, refreshKey]);

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">
            Attendance Ledger (Daily & Monthly)
          </h2>
          <p className="text-xs text-zinc-500">
            Seven-category backend-aggregated Attendance Ledger for Overtime & Payroll readiness.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('daily')}
            className={`rounded px-3 py-1 text-xs font-medium ${
              mode === 'daily'
                ? 'bg-zinc-900 text-white'
                : 'border border-zinc-300 text-zinc-700'
            }`}
          >
            Daily Ledger
          </button>
          <button
            type="button"
            onClick={() => setMode('monthly')}
            className={`rounded px-3 py-1 text-xs font-medium ${
              mode === 'monthly'
                ? 'bg-zinc-900 text-white'
                : 'border border-zinc-300 text-zinc-700'
            }`}
          >
            Monthly Ledger
          </button>
          {mode === 'daily' ? (
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded border border-zinc-300 px-2 py-1 text-xs"
            />
          ) : (
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded border border-zinc-300 px-2 py-1 text-xs"
            />
          )}
        </div>
      </div>

      {error && (
        <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-xs text-zinc-500">Loading ledger...</div>
      ) : rows.length === 0 ? (
        <div className="text-xs text-zinc-500">No ledger records for the selected period.</div>
      ) : mode === 'daily' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                <th className="py-2 pr-3">Employee</th>
                <th className="py-2 pr-3">Shift</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Late Difference</th>
                <th className="py-2 pr-3">Calendar</th>
                <th className="py-2 pr-3">Work (min)</th>
                <th className="py-2 pr-3">Verified / Lock</th>
                <th className="py-2 pr-3">Ver</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((r) => {
                const lateMin =
                  typeof r.lateCheckInMinutes === 'number' ? r.lateCheckInMinutes : null;
                const shiftLabel = r.shiftCode
                  ? `${String(r.shiftCode)}${r.scheduledStart ? ` (${String(r.scheduledStart)})` : ''}`
                  : '—';
                return (
                  <tr key={String(r.employeeId)}>
                    <td className="py-2 pr-3 font-medium">
                      {String(r.employeeCode)} — {String(r.employeeName)}
                    </td>
                    <td className="py-2 pr-3 text-zinc-700">{shiftLabel}</td>
                    <td className="py-2 pr-3">{String(r.status)}</td>
                    <td className="py-2 pr-3">
                      {lateMin === null ? (
                        <span className="text-zinc-400">—</span>
                      ) : lateMin > 0 ? (
                        <span className="font-medium text-amber-700">{lateMin} min</span>
                      ) : (
                        <span className="text-emerald-700">0 min</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">{String(r.calendarContext)}</td>
                    <td className="py-2 pr-3">
                      {String(r.actualWorkingMinutes)} / {String(r.scheduledMinutes)}
                    </td>
                    <td className="py-2 pr-3">
                      {String(r.verificationStatus)} / {String(r.lockStatus)}
                    </td>
                    <td className="py-2 pr-3">v{String(r.version)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                <th className="py-2 pr-3">Employee</th>
                <th className="py-2 pr-3">Cal / Sched</th>
                <th className="py-2 pr-3">P / A / HD</th>
                <th className="py-2 pr-3">Hol / WO</th>
                <th className="py-2 pr-3">Paid / Unpaid Lv</th>
                <th className="py-2 pr-3">Work (min)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((r) => (
                <tr key={String(r.employeeId)}>
                  <td className="py-2 pr-3 font-medium">
                    {String(r.employeeCode)} — {String(r.employeeName)}
                  </td>
                  <td className="py-2 pr-3">
                    {String(r.calendarDays)} / {String(r.scheduledWorkingDays)}
                  </td>
                  <td className="py-2 pr-3">
                    {String(r.presentDays)} / {String(r.absentDays)} / {String(r.halfDays)}
                  </td>
                  <td className="py-2 pr-3">
                    {String(r.holidays)} / {String(r.weeklyOffs)}
                  </td>
                  <td className="py-2 pr-3">
                    {String(r.paidLeaveDays)} / {String(r.unpaidLeaveDays)}
                  </td>
                  <td className="py-2 pr-3">
                    {String(r.totalActualWorkingMinutes)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
