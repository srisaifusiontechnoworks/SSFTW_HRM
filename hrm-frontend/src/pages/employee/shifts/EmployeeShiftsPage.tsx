import { useEffect, useMemo, useState } from 'react';
import { Calendar, CalendarOff, Clock, FileEdit, History, Info, Layers } from 'lucide-react';
import {
  fetchMyShifts,
  type ShiftAssignmentItem,
  type ShiftDefinitionRecord,
} from '../../../api/shifts';

type ShiftTab = 'overview' | 'calendar' | 'holidays' | 'history' | 'requests';

export function EmployeeShiftsPage() {
  const [activeTab, setActiveTab] = useState<ShiftTab>('overview');
  const [todayShift, setTodayShift] = useState<ShiftAssignmentItem | null>(null);
  const [upcomingShifts, setUpcomingShifts] = useState<ShiftAssignmentItem[]>([]);
  const [shiftHistory, setShiftHistory] = useState<ShiftAssignmentItem[]>([]);
  const [defaultShift, setDefaultShift] = useState<ShiftDefinitionRecord | null>(
    null,
  );
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchMyShifts()
      .then((res) => {
        if (!active) return;
        setTodayShift(res.todayShift ?? null);
        setUpcomingShifts(res.upcomingShifts ?? []);
        setShiftHistory(res.shiftHistory ?? []);
        setDefaultShift(res.defaultShift ?? null);
      })
      .catch(() => {
        if (active) setError('Failed to load your shift schedule.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const allAssignments = useMemo(() => {
    const list: ShiftAssignmentItem[] = [];
    if (todayShift) list.push(todayShift);
    list.push(...upcomingShifts, ...shiftHistory);
    return list;
  }, [todayShift, upcomingShifts, shiftHistory]);

  const monthDays = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const total = new Date(y, m, 0).getDate();
    return Array.from({ length: total }, (_, i) => {
      const d = `${month}-${String(i + 1).padStart(2, '0')}`;
      const match = allAssignments.find(
        (a) => a.effectiveFrom && a.effectiveFrom.slice(0, 10) === d,
      );
      return { date: d, day: i + 1, assignment: match ?? null };
    });
  }, [month, allAssignments]);

  const selectedDayAssignment = selectedDate
    ? monthDays.find((d) => d.date === selectedDate)?.assignment ?? null
    : null;

  if (loading) {
    return (
      <div className="rounded-xl border border-[#E5EAF0] bg-white p-6 text-sm text-[#64748B]">
        Loading your shifts...
      </div>
    );
  }

  const activeShift = todayShift?.shift ?? defaultShift ?? null;

  return (
    <div className="space-y-6">
      {/* A. Page Header */}
      <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-bold text-[#182230]">My Shift</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          View your confirmed shift for today, upcoming schedule, and assignment
          history.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#DC2626]/30 bg-[#FEE2E2] p-3 text-sm text-[#991B1B]">
          {error}
        </div>
      )}

<<<<<<< HEAD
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
=======
      {/* Five-Tab Navigation (matching HROvertimePage) */}
      <div
        role="tablist"
        aria-label="My Shift sections"
        className="flex flex-wrap gap-2 border-b border-[#E5EAF0] pb-2"
      >
        {(
          [
            ['overview', 'Overview'],
            ['calendar', 'Calendar & Schedule'],
            ['holidays', 'Weekly Offs & Holidays'],
            ['history', 'Assignment History'],
            ['requests', 'Change Requests'],
          ] as Array<[ShiftTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            onClick={() => setActiveTab(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#2563EB] ${
              activeTab === key
                ? 'bg-[#182230] text-white'
                : 'bg-[#F8FAFC] text-[#64748B] hover:bg-[#E5EAF0]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* B. Current Shift Overview */}
      <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2 border-b border-[#E5EAF0] pb-2">
          <Clock className="h-4 w-4 text-[#182230]" />
          <h2 className="text-base font-semibold text-[#182230]">
            Current Shift Overview
          </h2>
        </div>
        {activeShift ? (
          <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
            <div>
              <div className="text-xs text-[#64748B]">Assigned Shift</div>
              <div className="mt-0.5 font-semibold text-[#182230]">
                {activeShift.name}
              </div>
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
            </div>
            <div>
              <div className="text-xs text-[#64748B]">Scheduled Timing</div>
              <div className="mt-0.5 font-mono text-[#182230]">
                {activeShift.startTime} – {activeShift.endTime}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748B]">Effective Date</div>
              <div className="mt-0.5 text-[#182230]">
                {todayShift?.effectiveFrom
                  ? todayShift.effectiveFrom.slice(0, 10)
                  : 'Default Shift'}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#64748B]">No active shift assigned.</p>
        )}
      </div>

          {/* 6. Shift Information */}
          <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2 border-b border-[#E5EAF0] pb-2">
              <Info className="h-4 w-4 text-[#182230]" />
              <h2 className="text-base font-semibold text-[#182230]">
                Shift Information
              </h2>
            </div>
            {activeShift ? (
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                <div>
                  <div className="text-xs text-[#64748B]">Shift Window</div>
                  <div className="mt-0.5 font-mono text-[#182230]">
                    {activeShift.startTime} – {activeShift.endTime}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B]">Effective Date</div>
                  <div className="mt-0.5 text-[#182230]">
                    {todayShift?.effectiveFrom
                      ? todayShift.effectiveFrom.slice(0, 10)
                      : 'Default Shift'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B]">Break Details</div>
                  <div className="mt-0.5 text-xs text-[#64748B]">
                    Configured per shift policy
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">
                No shift information available.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Calendar & Schedule */}
      {activeTab === 'calendar' && (
        <div className="space-y-6">
          {/* C. My Shift Calendar */}
      <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#182230]" />
            <h2 className="text-base font-semibold text-[#182230]">
              My Shift Calendar
            </h2>
          </div>
          <input
            type="month"
            aria-label="Select shift month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-[10px] border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs text-[#182230]"
          />
        </div>
        <div className="grid grid-cols-7 gap-2 text-xs">
          {monthDays.map((d) => (
            <button
              key={d.date}
              type="button"
              onClick={() => setSelectedDate(d.date)}
              className={`rounded-lg border p-2 text-left transition-colors ${
                selectedDate === d.date
                  ? 'border-[#182230] bg-[#F1F5F9]'
                  : 'border-[#E5EAF0] hover:bg-[#FAFAFA]'
              }`}
            >
              <div className="font-semibold text-[#182230]">{d.day}</div>
              {d.assignment?.shift && (
                <span className="mt-1 inline-block rounded bg-[#DBEAFE] px-1.5 py-0.5 text-[10px] font-medium text-[#1E40AF]">
                  {d.assignment.shift.name}
                </span>
              )}
            </button>
          ))}
        </div>
        {selectedDate && (
          <div className="rounded-lg border border-[#E5EAF0] bg-[#FAFAFA] p-3 text-xs text-[#182230]">
            <strong>{selectedDate}:</strong>{' '}
            {selectedDayAssignment?.shift
              ? `${selectedDayAssignment.shift.name} (${selectedDayAssignment.shift.startTime} – ${selectedDayAssignment.shift.endTime})`
              : 'No explicit shift assignment recorded on this date.'}
          </div>
        )}
      </div>

      {/* D. Upcoming Shift Schedule */}
      <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2 border-b border-[#E5EAF0] pb-2">
          <Layers className="h-4 w-4 text-[#182230]" />
          <h2 className="text-base font-semibold text-[#182230]">
            Upcoming Shift Schedule
          </h2>
        </div>
        {upcomingShifts.length === 0 ? (
          <p className="text-xs text-[#64748B]">No upcoming shift changes.</p>
        ) : (
<<<<<<< HEAD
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
=======
          <ul className="divide-y divide-[#E5EAF0] text-sm">
            {upcomingShifts.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between py-2"
              >
                <span className="font-medium text-[#182230]">
                  {item.shift?.name ?? 'Shift'}
                </span>
                <span className="font-mono text-xs text-[#64748B]">
                  {item.effectiveFrom?.slice(0, 10) ?? '—'} ·{' '}
                  {item.shift?.startTime} – {item.shift?.endTime}
                </span>
              </li>
            ))}
          </ul>
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
        )}
      </div>
        </div>
      )}

      {/* TAB 3: Weekly Offs & Holidays */}
      {activeTab === 'holidays' && (
        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF0] pb-2">
          <div className="flex items-center gap-2">
            <CalendarOff className="h-4 w-4 text-[#182230]" />
            <h2 className="text-base font-semibold text-[#182230]">
              Weekly Offs &amp; Holidays
            </h2>
          </div>
          <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-medium text-[#92400E]">
            Backend integration pending
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-[10px] border border-dashed border-[#E5EAF0] bg-[#FAFAFA] p-4">
            <div className="text-xs font-semibold text-[#182230]">
              Weekly-Off Pattern
            </div>
            <p className="mt-1 text-xs text-[#64748B]">
              Backend integration pending — authoritative weekly-off rules will
              appear here once connected.
            </p>
          </div>
          <div className="rounded-[10px] border border-dashed border-[#E5EAF0] bg-[#FAFAFA] p-4">
            <div className="text-xs font-semibold text-[#182230]">
              Company Holiday Calendar
            </div>
            <p className="mt-1 text-xs text-[#64748B]">
              Backend integration pending — applicable company holidays will
              appear here once connected.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64748B]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded bg-[#DBEAFE]" /> Assigned Shift
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded bg-[#EDE9FE]" /> Weekly Off
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded bg-[#F1F5F9]" /> Holiday
          </span>
        </div>
      </div>
      )}

      {/* TAB 4: Assignment History */}
      {activeTab === 'history' && (
        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2 border-b border-[#E5EAF0] pb-2">
          <History className="h-4 w-4 text-[#182230]" />
          <h2 className="text-base font-semibold text-[#182230]">
            Assignment History
          </h2>
        </div>
        {shiftHistory.length === 0 ? (
          <p className="text-xs text-[#64748B]">No past shift history.</p>
        ) : (
<<<<<<< HEAD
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
=======
          <ul className="divide-y divide-[#E5EAF0] text-sm">
            {shiftHistory.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between py-2"
              >
                <span className="font-medium text-[#182230]">
                  {item.shift?.name ?? 'Shift'}
                </span>
                <span className="font-mono text-xs text-[#64748B]">
                  {item.effectiveFrom?.slice(0, 10) ?? '—'} ·{' '}
                  {item.shift?.startTime} – {item.shift?.endTime}
                </span>
              </li>
            ))}
          </ul>
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
        )}
      </div>
      )}

      {/* TAB 5: Change Requests */}
      {activeTab === 'requests' && (
        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF0] pb-2">
          <div className="flex items-center gap-2">
            <FileEdit className="h-4 w-4 text-[#182230]" />
            <h2 className="text-base font-semibold text-[#182230]">
              Shift Change Requests
            </h2>
          </div>
          <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-medium text-[#92400E]">
            Backend integration pending
          </span>
        </div>

        <p className="text-xs text-[#64748B]">
          Employee self-service shift-change submission and request history will
          become available after backend integration.
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#64748B]">
              Current Shift
            </label>
            <input
              type="text"
              disabled
              value={activeShift?.name ?? 'Not Assigned'}
              className="w-full rounded-[10px] border border-[#E5EAF0] bg-[#F1F5F9] px-3 py-2 text-sm text-[#64748B]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#64748B]">
              Requested Shift
            </label>
            <select
              disabled
              className="w-full rounded-[10px] border border-[#E5EAF0] bg-[#F1F5F9] px-3 py-2 text-sm text-[#94A3B8]"
            >
              <option>Backend integration pending</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#64748B]">
              Effective Date
            </label>
            <input
              type="date"
              disabled
              className="w-full rounded-[10px] border border-[#E5EAF0] bg-[#F1F5F9] px-3 py-2 text-sm text-[#94A3B8]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#64748B]">
              Reason / Remarks
            </label>
            <input
              type="text"
              disabled
              placeholder="Backend integration pending"
              className="w-full rounded-[10px] border border-[#E5EAF0] bg-[#F1F5F9] px-3 py-2 text-sm text-[#94A3B8]"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled
            className="rounded-[10px] bg-[#182230] px-4 py-2 text-xs font-medium text-white opacity-50"
          >
            Submit Shift Change Request
          </button>
        </div>

        <div className="rounded-[10px] border border-dashed border-[#E5EAF0] bg-[#FAFAFA] p-4 text-center text-xs text-[#64748B]">
          Request History — Backend integration pending.
        </div>
        </div>
      )}
    </div>
  );
}
