import { useEffect, useState } from 'react';
import { type AttendanceRecord } from '../../../api/attendance';
import { apiClient } from '../../../api/client';

export function EmployeeAttendancePage() {
  const [rows, setRows] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    apiClient
      .get<{ data: AttendanceRecord[] }>('/attendance/me', {
        params: { limit: 30 },
      })
      .then((res) => setRows(res.data.data))
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load your attendance.';
        setError(msg);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="text-base font-semibold text-zinc-900">My Attendance</h2>
        <p className="mt-1 text-xs text-zinc-500">
          Your recent daily attendance records.
        </p>

        {loading ? (
          <div className="py-8 text-xs text-zinc-500">
            Loading attendance...
          </div>
        ) : error ? (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : rows.length === 0 ? (
          <div className="py-8 text-xs text-zinc-500">
            No attendance records found.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 text-zinc-500">
                <tr>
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
    </div>
  );
}
