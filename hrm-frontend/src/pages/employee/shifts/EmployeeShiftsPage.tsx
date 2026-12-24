import { useEffect, useState } from 'react';
import {
  fetchMyShifts,
  type ShiftAssignmentItem,
  type ShiftDefinitionRecord,
  type ShiftRotationPatternRecord,
} from '../../../api/shifts';

export function EmployeeShiftsPage() {
  const [assignments, setAssignments] = useState<ShiftAssignmentItem[]>([]);
  const [rotations, setRotations] = useState<
    Array<{
      id: string;
      effectiveFrom: string;
      effectiveTo: string | null;
      pattern: ShiftRotationPatternRecord;
    }>
  >([]);
  const [defaultShift, setDefaultShift] = useState<ShiftDefinitionRecord | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchMyShifts()
      .then((res) => {
        setAssignments(res.assignments);
        setRotations(res.rotations);
        setDefaultShift(res.defaultShift);
      })
      .catch(() => setError('Failed to load your shift schedule.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="p-6 text-sm text-zinc-500">Loading your shifts...</div>;
  }

  const activeAssignment = assignments.find((a) => a.isActive);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900">My Shifts</h1>
        <p className="text-sm text-zinc-500">
          View your current shift assignment, rotation pattern, and history.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-zinc-200 bg-white p-5 space-y-2">
        <h2 className="text-sm font-semibold text-zinc-800">Current Active Shift</h2>
        {activeAssignment ? (
          <div className="text-sm text-zinc-700">
            <span className="font-medium text-zinc-900">
              {activeAssignment.shift.name} ({activeAssignment.shift.code})
            </span>{' '}
            — {activeAssignment.shift.startTime} to {activeAssignment.shift.endTime}
            {activeAssignment.shift.isOvernight ? ' (Overnight)' : ''} | Paid Break:{' '}
            {activeAssignment.shift.paidBreakMinutes} min | Effective from{' '}
            {activeAssignment.effectiveFrom.slice(0, 10)}
          </div>
        ) : defaultShift ? (
          <div className="text-sm text-zinc-700">
            Using Organization Default Shift:{' '}
            <span className="font-medium text-zinc-900">
              {defaultShift.name} ({defaultShift.startTime} – {defaultShift.endTime})
            </span>
          </div>
        ) : (
          <div className="text-sm text-amber-700">
            No individual shift or default shift is currently assigned.
          </div>
        )}
      </div>

      {rotations.length > 0 && (
        <div className="rounded-lg border border-zinc-200 bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-zinc-800">Assigned Shift Rotation</h2>
          {rotations.map((rot) => (
            <div key={rot.id} className="text-sm text-zinc-700">
              <div className="font-medium text-zinc-900">
                {rot.pattern.name} (from {rot.effectiveFrom.slice(0, 10)})
              </div>
              <div className="mt-1 flex flex-wrap gap-2">
                {rot.pattern.steps.map((s) => (
                  <span
                    key={s.id}
                    className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-xs"
                  >
                    #{s.stepOrder}: {s.shift.name} ({s.durationDays}d)
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-zinc-200 bg-white overflow-hidden">
        <div className="border-b border-zinc-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-zinc-800">Assignment History</h2>
        </div>
        {assignments.length === 0 ? (
          <div className="p-5 text-sm text-zinc-500">No shift assignment history.</div>
        ) : (
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium text-zinc-500">
              <tr>
                <th className="px-4 py-2.5">Shift</th>
                <th className="px-4 py-2.5">Timing</th>
                <th className="px-4 py-2.5">Effective From</th>
                <th className="px-4 py-2.5">Effective To</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {assignments.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 font-medium">{a.shift.name}</td>
                  <td className="px-4 py-2.5">
                    {a.shift.startTime} – {a.shift.endTime}
                  </td>
                  <td className="px-4 py-2.5">{a.effectiveFrom.slice(0, 10)}</td>
                  <td className="px-4 py-2.5">
                    {a.effectiveTo ? a.effectiveTo.slice(0, 10) : 'Ongoing'}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        a.isActive
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-zinc-100 text-zinc-600'
                      }`}
                    >
                      {a.isActive ? 'Active' : 'Historical'}
                    </span>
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
