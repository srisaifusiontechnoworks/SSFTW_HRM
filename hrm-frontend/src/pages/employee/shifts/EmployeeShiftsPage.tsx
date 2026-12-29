import { useEffect, useState } from 'react';
import {
  fetchMyShifts,
  type ShiftAssignmentItem,
  type ShiftDefinitionRecord,
} from '../../../api/shifts';

export function EmployeeShiftsPage() {
  const [todayShift, setTodayShift] = useState<ShiftAssignmentItem | null>(null);
  const [upcomingShifts, setUpcomingShifts] = useState<ShiftAssignmentItem[]>([]);
  const [shiftHistory, setShiftHistory] = useState<ShiftAssignmentItem[]>([]);
  const [defaultShift, setDefaultShift] = useState<ShiftDefinitionRecord | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchMyShifts()
      .then((res) => {
        setTodayShift(res.todayShift ?? null);
        setUpcomingShifts(res.upcomingShifts ?? []);
        setShiftHistory(res.shiftHistory ?? []);
        setDefaultShift(res.defaultShift ?? null);
      })
      .catch(() => setError('Failed to load your shift schedule.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="p-6 text-sm text-zinc-500">Loading your shifts...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900">My Shifts</h1>
        <p className="text-sm text-zinc-500">
          View your confirmed shift for today, upcoming shifts, and past shift history.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* A. Today's Shift */}
      <div className="rounded-lg border border-zinc-200 bg-white p-5 space-y-2">
        <h2 className="text-sm font-semibold text-zinc-800">Today&apos;s Shift</h2>
        {todayShift ? (
          <div className="space-y-1 text-sm text-zinc-700">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-zinc-900">
                {todayShift.shift.name} ({todayShift.shift.code})
              </span>
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                Ongoing
              </span>
              <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700">
                {todayShift.shift.isOvernight ? 'Night Shift' : 'Day Shift'}
              </span>
            </div>
            <div>
              Timing: {todayShift.shift.startTime} – {todayShift.shift.endTime}
              {todayShift.shift.isOvernight ? ' (Overnight)' : ''}
            </div>
            <div className="text-xs text-zinc-500">
              Effective Date: {todayShift.effectiveFrom.slice(0, 10)}
              {todayShift.effectiveTo ? ` to ${todayShift.effectiveTo.slice(0, 10)}` : ''} | Assigned by:{' '}
              <span className="font-medium text-zinc-700">
                {todayShift.assignedByName || todayShift.assignedByRole}
              </span>
            </div>
          </div>
        ) : defaultShift ? (
          <div className="text-sm text-zinc-700">
            Default Shift:{' '}
            <span className="font-medium text-zinc-900">
              {defaultShift.name} ({defaultShift.startTime} – {defaultShift.endTime})
            </span>
          </div>
        ) : (
          <div className="text-sm text-zinc-500">No shift assigned for today.</div>
        )}
      </div>

      {/* B. Upcoming Shifts */}
      <div className="rounded-lg border border-zinc-200 bg-white overflow-hidden">
        <div className="border-b border-zinc-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-zinc-800">Upcoming Shifts</h2>
        </div>
        {upcomingShifts.length === 0 ? (
          <div className="p-5 text-sm text-zinc-500">No upcoming shifts scheduled.</div>
        ) : (
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium text-zinc-500">
              <tr>
                <th className="px-4 py-2.5">Shift</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Effective Date(s)</th>
                <th className="px-4 py-2.5">Start – End</th>
                <th className="px-4 py-2.5">Assigned By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {upcomingShifts.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 font-medium text-zinc-900">
                    {a.shift.name}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-zinc-600">
                    {a.shift.isOvernight ? 'Night' : 'Day'}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="rounded bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800">
                      Upcoming
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    {a.effectiveFrom.slice(0, 10)}
                    {a.effectiveTo ? ` – ${a.effectiveTo.slice(0, 10)}` : ''}
                  </td>
                  <td className="px-4 py-2.5">
                    {a.shift.startTime} – {a.shift.endTime}
                    {a.shift.isOvernight ? ' (Overnight)' : ''}
                  </td>
                  <td className="px-4 py-2.5">
                    {a.assignedByName || a.assignedByRole}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* C. Shift History */}
      <div className="rounded-lg border border-zinc-200 bg-white overflow-hidden">
        <div className="border-b border-zinc-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-zinc-800">Shift History</h2>
        </div>
        {shiftHistory.length === 0 ? (
          <div className="p-5 text-sm text-zinc-500">No past shift history.</div>
        ) : (
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium text-zinc-500">
              <tr>
                <th className="px-4 py-2.5">Shift</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Date Worked</th>
                <th className="px-4 py-2.5">Start – End</th>
                <th className="px-4 py-2.5">Assigned By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {shiftHistory.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 font-medium text-zinc-900">
                    {a.shift.name}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-zinc-600">
                    {a.shift.isOvernight ? 'Night' : 'Day'}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700">
                      Completed
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    {a.effectiveFrom.slice(0, 10)}
                    {a.effectiveTo ? ` – ${a.effectiveTo.slice(0, 10)}` : ''}
                  </td>
                  <td className="px-4 py-2.5">
                    {a.shift.startTime} – {a.shift.endTime}
                    {a.shift.isOvernight ? ' (Overnight)' : ''}
                  </td>
                  <td className="px-4 py-2.5">
                    {a.assignedByName || a.assignedByRole}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
