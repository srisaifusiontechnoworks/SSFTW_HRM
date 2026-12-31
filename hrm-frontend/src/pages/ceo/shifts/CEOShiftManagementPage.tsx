import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Plus,
  Search,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { fetchDepartmentsList, type DepartmentRecord } from '../../../api/departments';
import {
  acknowledgeMissingShiftAlert,
  assignEmployeeShift,
  createShift,
  createShiftRotationPattern,
  fetchMissingShiftAlerts,
  fetchShiftAssignableEmployees,
  fetchShiftAssignments,
  fetchShiftAuditLogs,
  fetchShiftChangeRequests,
  fetchShiftRotations,
  fetchShifts,
  fetchSundayDeclarations,
  fetchWeeklySchedule,
  reviewShiftChangeRequest,
  reviewSundayDeclaration,
  updateShift,
} from '../../../api/shifts';
import { useAuth } from '../../../context/AuthContext';

type CeoShiftTab =
  | 'overview'
  | 'schedule'
  | 'approvals'
  | 'configuration'
  | 'audit';

export function CEOShiftManagementPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<CeoShiftTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [shifts, setShifts] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [changeRequests, setChangeRequests] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [rotations, setRotations] = useState<any[]>([]);
  const [weeklySchedule, setWeeklySchedule] = useState<any[]>([]);
  const [sundayDeclarations, setSundayDeclarations] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Schedule filters
  const [deptFilter, setDeptFilter] = useState('');
  const [shiftFilter, setShiftFilter] = useState('');
  const [empSearch, setEmpSearch] = useState('');

  // Quick assignment form
  const [assignEmpId, setAssignEmpId] = useState('');
  const [assignShiftId, setAssignShiftId] = useState('');
  const [assignDate, setAssignDate] = useState('');

  // Create shift form
  const [newShiftName, setNewShiftName] = useState('');
  const [newShiftCode, setNewShiftCode] = useState('');
  const [newStartTime, setNewStartTime] = useState('09:00');
  const [newEndTime, setNewEndTime] = useState('18:00');
  const [newCrossMidnight, setNewCrossMidnight] = useState(false);

  // Create rotation form
  const [rotName, setRotName] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        shiftRes,
        assignRes,
        empRes,
        deptRes,
        reqRes,
        alertRes,
        rotRes,
        weekRes,
        sunRes,
        auditRes,
      ] = await Promise.all([
        fetchShifts(true).catch(() => []),
        fetchShiftAssignments().catch(() => []),
        fetchShiftAssignableEmployees().catch(() => []),
        fetchDepartmentsList().catch(() => []),
        fetchShiftChangeRequests().catch(() => []),
        fetchMissingShiftAlerts().catch(() => []),
        fetchShiftRotations().catch(() => []),
        fetchWeeklySchedule().catch(() => []),
        fetchSundayDeclarations().catch(() => []),
        fetchShiftAuditLogs().catch(() => []),
      ]);
      setShifts(Array.isArray(shiftRes) ? shiftRes : []);
      setAssignments(Array.isArray(assignRes) ? assignRes : []);
      setEmployees(Array.isArray(empRes) ? empRes : []);
      setDepartments(Array.isArray(deptRes) ? deptRes : []);
      setChangeRequests(Array.isArray(reqRes) ? reqRes : []);
      setAlerts(Array.isArray(alertRes) ? alertRes : []);
      setRotations(Array.isArray(rotRes) ? rotRes : []);
      setWeeklySchedule(Array.isArray(weekRes) ? weekRes : []);
      setSundayDeclarations(Array.isArray(sunRes) ? sunRes : []);
      setAuditLogs(Array.isArray(auditRes) ? auditRes : []);
    } catch (err: unknown) {
      setError(
        (err as { message?: string })?.message ||
          'Failed to load CEO shift management data.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeShifts = useMemo(
    () => shifts.filter((s) => s.isActive !== false),
    [shifts],
  );
  const pendingRequests = useMemo(
    () =>
      changeRequests.filter((r) =>
        String(r.status || '').startsWith('PENDING'),
      ),
    [changeRequests],
  );
  const unackAlerts = useMemo(
    () => alerts.filter((a) => !a.acknowledgedAt),
    [alerts],
  );

  const filteredAssignments = useMemo(() => {
    return assignments.filter((a) => {
      if (deptFilter && a.employee?.departmentId !== deptFilter) return false;
      if (shiftFilter && a.shiftId !== shiftFilter) return false;
      if (empSearch.trim()) {
        const q = empSearch.trim().toLowerCase();
        const name =
          `${a.employee?.firstName ?? ''} ${a.employee?.lastName ?? ''} ${a.employee?.employeeCode ?? ''}`.toLowerCase();
        if (!name.includes(q)) return false;
      }
      return true;
    });
  }, [assignments, deptFilter, shiftFilter, empSearch]);

  if (user?.category !== 'CEO') {
    return (
      <div className="rounded-lg border border-[#DC2626]/20 bg-[#DC2626]/5 p-4 text-sm text-[#DC2626]">
        Access denied. This workspace is restricted to the CEO.
      </div>
    );
  }

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignEmpId || !assignShiftId || !assignDate) return;
    setError(null);
    setStatusMessage(null);
    try {
      await assignEmployeeShift({
        employeeId: assignEmpId,
        shiftId: assignShiftId,
        effectiveFrom: assignDate,
      });
      setStatusMessage('Employee shift assignment saved.');
      await loadAll();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || 'Failed to assign shift.',
      );
    }
  };

  const handleCreateShift = async (e: FormEvent) => {
    e.preventDefault();
    if (!newShiftName.trim() || !newShiftCode.trim()) return;
    setError(null);
    setStatusMessage(null);
    try {
      await createShift({
        name: newShiftName.trim(),
        code: newShiftCode.trim(),
        startTime: newStartTime,
        endTime: newEndTime,
        isOvernight: newCrossMidnight,
      });
      setNewShiftName('');
      setNewShiftCode('');
      setStatusMessage('Shift definition created.');
      await loadAll();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || 'Failed to create shift.',
      );
    }
  };

  return (
    <div className="min-h-full space-y-5 bg-[#FAFAFA] p-1">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[#182230]">
            CEO Shift Management
          </h1>
          <p className="text-xs text-[#64748B]">
            Executive shift governance, workforce coverage, approvals, and audit
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[#E5EAF0] pb-2">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'schedule', label: 'Schedule & Workforce' },
            { id: 'approvals', label: 'Approvals & Exceptions' },
            { id: 'configuration', label: 'Shift Configuration' },
            { id: 'audit', label: 'Analytics & Audit' },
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

      {statusMessage && (
        <div className="flex items-center gap-2 rounded-lg border border-[#16A34A]/20 bg-[#16A34A]/5 p-3 text-xs text-[#16A34A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-[#E5EAF0] bg-white p-8 text-center text-xs text-[#64748B]">
          Loading CEO Shift Management...
        </div>
      ) : (
        <>
          {activeTab === 'overview' && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('configuration')}
                  className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-left hover:bg-[#F1F5F9]"
                >
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>Active Shift Definitions</span>
                    <Clock className="h-4 w-4 text-[#182230]" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-[#182230]">
                    {activeShifts.length}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('schedule')}
                  className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-left hover:bg-[#F1F5F9]"
                >
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>Active Assignments</span>
                    <Users className="h-4 w-4 text-[#16A34A]" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-[#16A34A]">
                    {assignments.length}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('approvals')}
                  className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-left hover:bg-[#F1F5F9]"
                >
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>Pending Change Requests</span>
                    <CalendarClock className="h-4 w-4 text-[#D97706]" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-[#D97706]">
                    {pendingRequests.length}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('approvals')}
                  className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-left hover:bg-[#F1F5F9]"
                >
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>Missing Assignment Alerts</span>
                    <ShieldAlert className="h-4 w-4 text-[#DC2626]" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-[#DC2626]">
                    {unackAlerts.length}
                  </p>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'schedule' && (
            <div className="space-y-4">
              <form
                onSubmit={handleAssignSubmit}
                className="grid gap-3 rounded-lg border border-[#E5EAF0] bg-white p-4 sm:grid-cols-4"
              >
                <select
                  required
                  value={assignEmpId}
                  onChange={(e) => setAssignEmpId(e.target.value)}
                  className="rounded border border-[#E5EAF0] px-2.5 py-1.5 text-xs text-[#182230]"
                >
                  <option value="">Select Employee</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employeeCode} — {emp.firstName} {emp.lastName}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={assignShiftId}
                  onChange={(e) => setAssignShiftId(e.target.value)}
                  className="rounded border border-[#E5EAF0] px-2.5 py-1.5 text-xs text-[#182230]"
                >
                  <option value="">Select Shift</option>
                  {activeShifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.startTime}–{s.endTime})
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  required
                  value={assignDate}
                  onChange={(e) => setAssignDate(e.target.value)}
                  className="rounded border border-[#E5EAF0] px-2.5 py-1.5 text-xs text-[#182230]"
                />
                <button
                  type="submit"
                  className="rounded bg-[#182230] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#182230]/90"
                >
                  Assign Shift
                </button>
              </form>

              <div className="flex flex-wrap gap-2">
                <div className="relative w-full sm:w-56">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
                  <input
                    type="text"
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                    placeholder="Search employee..."
                    className="w-full rounded border border-[#E5EAF0] bg-white py-1.5 pl-8 pr-3 text-xs text-[#182230]"
                  />
                </div>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="rounded border border-[#E5EAF0] bg-white px-2.5 py-1.5 text-xs text-[#182230]"
                >
                  <option value="">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <select
                  value={shiftFilter}
                  onChange={(e) => setShiftFilter(e.target.value)}
                  className="rounded border border-[#E5EAF0] bg-white px-2.5 py-1.5 text-xs text-[#182230]"
                >
                  <option value="">All Shifts</option>
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-hidden rounded-lg border border-[#E5EAF0] bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E5EAF0] bg-[#FAFAFA] font-semibold uppercase text-[#64748B]">
                    <tr>
                      <th className="px-4 py-2.5">Employee</th>
                      <th className="px-4 py-2.5">Shift</th>
                      <th className="px-4 py-2.5">Effective From</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAF0]">
                    {filteredAssignments.length === 0 ? (
                      <tr>
                        <td
                          colSpan={3}
                          className="px-4 py-6 text-center text-[#64748B]"
                        >
                          No shift assignments found.
                        </td>
                      </tr>
                    ) : (
                      filteredAssignments.map((a) => (
                        <tr key={a.id} className="hover:bg-[#F1F5F9]">
                          <td className="px-4 py-2.5 font-medium text-[#182230]">
                            {a.employee?.employeeCode ?? a.employeeId} —{' '}
                            {a.employee?.firstName ?? ''}{' '}
                            {a.employee?.lastName ?? ''}
                          </td>
                          <td className="px-4 py-2.5 text-[#64748B]">
                            {a.shift?.name ?? a.shiftId}
                          </td>
                          <td className="px-4 py-2.5 text-[#64748B]">
                            {String(a.effectiveFrom || '').slice(0, 10) || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {weeklySchedule.length > 0 && (
                <div className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-xs text-[#64748B]">
                  Weekly schedule entries loaded: {weeklySchedule.length}
                </div>
              )}
            </div>
          )}

          {activeTab === 'approvals' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#E5EAF0] bg-white">
                <div className="border-b border-[#E5EAF0] px-4 py-3">
                  <h2 className="text-sm font-semibold text-[#182230]">
                    Shift Change Requests ({changeRequests.length})
                  </h2>
                </div>
                {changeRequests.length === 0 ? (
                  <div className="p-4 text-xs text-[#64748B]">
                    No shift change requests.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E5EAF0]">
                    {changeRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-[#182230]">
                            {req.employee?.employeeCode ?? req.employeeId}
                          </span>{' '}
                          • <span className="text-[#64748B]">{req.status}</span>
                          {req.reason && (
                            <div className="text-[#64748B]">
                              Reason: {req.reason}
                            </div>
                          )}
                        </div>
                        {String(req.status || '').startsWith('PENDING') && (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                await reviewShiftChangeRequest(
                                  req.id,
                                  'executive',
                                  'approve',
                                );
                                setStatusMessage('Request approved.');
                                await loadAll();
                              }}
                              className="rounded bg-[#16A34A] px-2.5 py-1 font-semibold text-white hover:bg-[#16A34A]/90"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await reviewShiftChangeRequest(
                                  req.id,
                                  'executive',
                                  'reject',
                                  'Rejected by CEO',
                                );
                                setStatusMessage('Request rejected.');
                                await loadAll();
                              }}
                              className="rounded bg-[#DC2626] px-2.5 py-1 font-semibold text-white hover:bg-[#DC2626]/90"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-[#E5EAF0] bg-white">
                <div className="border-b border-[#E5EAF0] px-4 py-3">
                  <h2 className="text-sm font-semibold text-[#182230]">
                    Missing Assignment Alerts ({unackAlerts.length})
                  </h2>
                </div>
                {unackAlerts.length === 0 ? (
                  <div className="p-4 text-xs text-[#64748B]">
                    No unacknowledged alerts.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E5EAF0]">
                    {unackAlerts.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between px-4 py-2.5 text-xs"
                      >
                        <span className="text-[#182230]">
                          Employee {a.employeeId} — {a.alertDate?.slice(0, 10)}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await acknowledgeMissingShiftAlert(a.id);
                            await loadAll();
                          }}
                          className="rounded border border-[#E5EAF0] px-2.5 py-1 font-medium text-[#182230] hover:bg-[#F1F5F9]"
                        >
                          Acknowledge
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {sundayDeclarations.length > 0 && (
                <div className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-xs">
                  <h3 className="font-semibold text-[#182230]">
                    Sunday Declarations ({sundayDeclarations.length})
                  </h3>
                  <div className="mt-2 divide-y divide-[#E5EAF0]">
                    {sundayDeclarations.map((sd) => (
                      <div
                        key={sd.id}
                        className="flex items-center justify-between py-2"
                      >
                        <span>
                          {sd.workDate?.slice(0, 10)} — {sd.status}
                        </span>
                        {sd.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await reviewSundayDeclaration(sd.id, 'approve');
                              await loadAll();
                            }}
                            className="rounded bg-[#16A34A] px-2 py-0.5 text-white"
                          >
                            Approve
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'configuration' && (
            <div className="space-y-4">
              <form
                onSubmit={handleCreateShift}
                className="grid gap-3 rounded-lg border border-[#E5EAF0] bg-white p-4 sm:grid-cols-6"
              >
                <input
                  type="text"
                  required
                  value={newShiftName}
                  onChange={(e) => setNewShiftName(e.target.value)}
                  placeholder="Shift Name"
                  className="rounded border border-[#E5EAF0] px-2.5 py-1.5 text-xs text-[#182230]"
                />
                <input
                  type="text"
                  required
                  value={newShiftCode}
                  onChange={(e) => setNewShiftCode(e.target.value)}
                  placeholder="Code"
                  className="rounded border border-[#E5EAF0] px-2.5 py-1.5 text-xs text-[#182230]"
                />
                <input
                  type="time"
                  value={newStartTime}
                  onChange={(e) => setNewStartTime(e.target.value)}
                  className="rounded border border-[#E5EAF0] px-2.5 py-1.5 text-xs text-[#182230]"
                />
                <input
                  type="time"
                  value={newEndTime}
                  onChange={(e) => setNewEndTime(e.target.value)}
                  className="rounded border border-[#E5EAF0] px-2.5 py-1.5 text-xs text-[#182230]"
                />
                <label className="inline-flex items-center gap-1.5 text-xs text-[#182230]">
                  <input
                    type="checkbox"
                    checked={newCrossMidnight}
                    onChange={(e) => setNewCrossMidnight(e.target.checked)}
                  />
                  Cross-midnight
                </label>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1 rounded bg-[#182230] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#182230]/90"
                >
                  <Plus className="h-3.5 w-3.5 text-[#EAB308]" />
                  Add Shift
                </button>
              </form>

              <div className="overflow-hidden rounded-lg border border-[#E5EAF0] bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E5EAF0] bg-[#FAFAFA] font-semibold uppercase text-[#64748B]">
                    <tr>
                      <th className="px-4 py-2.5">Code</th>
                      <th className="px-4 py-2.5">Name</th>
                      <th className="px-4 py-2.5">Timing</th>
                      <th className="px-4 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAF0]">
                    {shifts.map((s) => (
                      <tr key={s.id} className="hover:bg-[#F1F5F9]">
                        <td className="px-4 py-2.5 font-mono font-semibold text-[#182230]">
                          {s.code}
                        </td>
                        <td className="px-4 py-2.5 text-[#182230]">{s.name}</td>
                        <td className="px-4 py-2.5 text-[#64748B]">
                          {s.startTime} – {s.endTime}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await updateShift(s.id, { isActive: !s.isActive });
                              await loadAll();
                            }}
                            className={`rounded px-2 py-0.5 font-semibold ${
                              s.isActive !== false
                                ? 'bg-[#16A34A]/10 text-[#16A34A]'
                                : 'bg-[#64748B]/10 text-[#64748B]'
                            }`}
                          >
                            {s.isActive !== false ? 'Active' : 'Inactive'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-xs">
                <h3 className="font-semibold text-[#182230]">
                  Rotation Patterns ({rotations.length})
                </h3>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={rotName}
                    onChange={(e) => setRotName(e.target.value)}
                    placeholder="New rotation pattern name..."
                    className="rounded border border-[#E5EAF0] px-2.5 py-1 text-xs text-[#182230]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!rotName.trim() || !activeShifts[0]) return;
                      await createShiftRotationPattern({
                        name: rotName.trim(),
                        steps: [{ stepOrder: 1, shiftId: activeShifts[0].id, durationDays: 7 }],
                      });
                      setRotName('');
                      await loadAll();
                    }}
                    className="rounded bg-[#182230] px-3 py-1 font-semibold text-white"
                  >
                    Create Rotation
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="rounded-lg border border-[#E5EAF0] bg-white">
              <div className="flex items-center gap-2 border-b border-[#E5EAF0] px-4 py-3">
                <FileText className="h-4 w-4 text-[#182230]" />
                <h2 className="text-sm font-semibold text-[#182230]">
                  Shift Audit History ({auditLogs.length})
                </h2>
              </div>
              {auditLogs.length === 0 ? (
                <div className="p-4 text-xs text-[#64748B]">
                  No shift audit logs found.
                </div>
              ) : (
                <div className="divide-y divide-[#E5EAF0]">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                    >
                      <span className="font-medium text-[#182230]">
                        {log.action}
                      </span>
                      <span className="text-[#64748B]">
                        {String(log.createdAt || '').slice(0, 19)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
