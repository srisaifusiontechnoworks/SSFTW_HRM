import { useEffect, useState } from 'react';
import { type AttendanceRecord, fetchAttendanceList } from '../../../api/attendance';

export function SupervisorAttendancePage() {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchAttendanceList({ date, page: 1, limit: 50 })
      .then((res) => setRows(res.data))
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load team attendance.';
        setError(msg);
      })
      .finally(() => setLoading(false));
  }, [date]);

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">
            Team Attendance
          </h2>
          <p className="text-xs text-zinc-500">
            Daily attendance records within your assigned department scope.
          </p>
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-blue-500 focus:outline-none"
        />
      </div>

      {loading ? (
        <div className="py-8 text-xs text-zinc-500">Loading attendance...</div>
      ) : error ? (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      ) : rows.length === 0 ? (
        <div className="py-8 text-xs text-zinc-500">
          No attendance records found for {date}.
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                <th className="py-2 pr-4 font-medium">Employee</th>
                <th className="py-2 pr-4 font-medium">Date</th>
                <th className="py-2 pr-4 font-medium">Check In</th>
                <th className="py-2 pr-4 font-medium">Check Out</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="py-2 pr-4 text-zinc-900">
                    {row.employee
                      ? `${row.employee.employeeCode} — ${row.employee.firstName} ${row.employee.lastName}`
                      : row.employeeId}
                  </td>
                  <td className="py-2 pr-4 text-zinc-600">
                    {row.date.slice(0, 10)}
                  </td>
                  <td className="py-2 pr-4 text-zinc-600">
                    {row.checkIn ? row.checkIn.slice(11, 19) : '—'}
                  </td>
                  <td className="py-2 pr-4 text-zinc-600">
                    {row.checkOut ? row.checkOut.slice(11, 19) : '—'}
                  </td>
                  <td className="py-2 font-medium text-zinc-800">
                    {row.status}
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
