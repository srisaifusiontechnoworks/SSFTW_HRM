import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { fetchDepartmentsList, type DepartmentRecord } from '../api/departments';
import {
  acknowledgeMissingShiftAlert,
  assignEmployeeRotation,
  assignEmployeeShift,
  bulkAssignShifts,
  createBulkShiftChangeRequests,
  createShift,
  createShiftRotationPattern,
  declareSundayWork,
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
  updateWeeklySchedule,
  type ShiftAssignmentItem,
  type ShiftAuditLogRecord,
  type ShiftChangeRequestRecord,
  type ShiftDefinitionRecord,
  type ShiftAssignableEmployee,
  type ShiftMissingAlertRecord,
  type ShiftRotationPatternRecord,
  type ShiftSundayDeclarationRecord,
  type ShiftType,
  type WeeklyScheduleConfigRecord,
} from '../api/shifts';
import { useAuth } from '../context/AuthContext';

type TabKey =
  | 'shifts'
  | 'assignments'
  | 'change-requests'
  | 'approvals'
  | 'rotations'
  | 'weekly'
  | 'audit';

export function ShiftManagementPage() {
  const { user } = useAuth();
  const role = user?.category ?? 'EMPLOYEE';
  const isPpc = role === 'PPC';
  const isSupervisor = role === 'SUPERVISOR';
  const isManager = role === 'MANAGER';
  const isHr = role === 'HR';
  const isCeo = role === 'CEO';
  const isExec = isCeo || role === 'CIO';

  const [tab, setTab] = useState<TabKey>('shifts');
  const [shifts, setShifts] = useState<ShiftDefinitionRecord[]>([]);
  const [assignments, setAssignments] = useState<ShiftAssignmentItem[]>([]);
  const [requests, setRequests] = useState<ShiftChangeRequestRecord[]>([]);
  const [rotations, setRotations] = useState<ShiftRotationPatternRecord[]>([]);
  const [weekly, setWeekly] = useState<WeeklyScheduleConfigRecord | null>(null);
  const [sundayDecls, setSundayDecls] = useState<ShiftSundayDeclarationRecord[]>([]);
  const [alerts, setAlerts] = useState<ShiftMissingAlertRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<ShiftAuditLogRecord[]>([]);
  const [employees, setEmployees] = useState<ShiftAssignableEmployee[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Shift form (PPC)
  const [shiftCode, setShiftCode] = useState('');
  const [shiftName, setShiftName] = useState('');
  const [shiftType, setShiftType] = useState<ShiftType>('CUSTOM');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('18:00');
  const [paidBreak, setPaidBreak] = useState(30);
  const [isDefault, setIsDefault] = useState(false);

  // Edit Shift modal/form state (H2)
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editStartTime, setEditStartTime] = useState('09:00');
  const [editEndTime, setEditEndTime] = useState('18:00');
  const [editIsOvernight, setEditIsOvernight] = useState(false);
  const [editPaidBreak, setEditPaidBreak] = useState(0);
  const [editIsActive, setEditIsActive] = useState(true);
  const [editReason, setEditReason] = useState('');

  // Assignment / Bulk / Change Request state (H1)
  const [deptFilter, setDeptFilter] = useState('');
  const [empSearch, setEmpSearch] = useState('');
  const [assignEmpId, setAssignEmpId] = useState('');
  const [assignShiftId, setAssignShiftId] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [effectiveTo, setEffectiveTo] = useState('');
  const [assignNotes, setAssignNotes] = useState('');
  const [bulkEmpIds, setBulkEmpIds] = useState<string[]>([]);

  // Dedicated Change Request tab state
  const [changeReqEmpIds, setChangeReqEmpIds] = useState<string[]>([]);
  const [changeReqShiftId, setChangeReqShiftId] = useState('');
  const [changeReqFrom, setChangeReqFrom] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [changeReqTo, setChangeReqTo] = useState('');
  const [changeReqReason, setChangeReqReason] = useState('');
  const [changeReqSearch, setChangeReqSearch] = useState('');
  const [submittingChangeReq, setSubmittingChangeReq] = useState(false);

  // PPC Modify & Approve state
  const [ppcEditingReqId, setPpcEditingReqId] = useState<string | null>(null);
  const [ppcModifyShiftId, setPpcModifyShiftId] = useState('');
  const [ppcModifyReason, setPpcModifyReason] = useState('');

  // Multi-step Rotation form (H3)
  const [rotName, setRotName] = useState('');
  const [rotSteps, setRotSteps] = useState<Array<{ shiftId: string; durationDays: number }>>([
    { shiftId: '', durationDays: 7 },
  ]);
  const [rotAssignEmpId, setRotAssignEmpId] = useState('');
  const [rotAssignPatternId, setRotAssignPatternId] = useState('');

  // Sunday declaration form (HR)
  const [sunDate, setSunDate] = useState('');
  const [sunScope, setSunScope] = useState<'ALL_EMPLOYEES' | 'SELECTED_DEPARTMENTS'>(
    'ALL_EMPLOYEES',
  );
  const [sunDeptIds, setSunDeptIds] = useState<string[]>([]);
  const [sunReason, setSunReason] = useState('');

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [sh, asg, reqs, rots, wk, sds, al, emps, depts] = await Promise.all([
        fetchShifts(true),
        fetchShiftAssignments({ departmentId: deptFilter || undefined }),
        fetchShiftChangeRequests(),
        fetchShiftRotations(),
        fetchWeeklySchedule(),
        fetchSundayDeclarations(),
        fetchMissingShiftAlerts(),
        fetchShiftAssignableEmployees(),
        fetchDepartmentsList().catch(() => []),
      ]);
      setShifts(sh);
      setAssignments(asg);
      setRequests(reqs);
      setRotations(rots);
      setWeekly(wk);
      setSundayDecls(sds);
      setAlerts(al);
      setEmployees(emps);
      setDepartments(depts);

      if (isExec || isHr || isPpc || isSupervisor) {
        const logs = await fetchShiftAuditLogs().catch(() => []);
        setAuditLogs(logs);
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response
          ?.data?.message ?? 'Failed to load shift management data.';
      setError(Array.isArray(msg) ? msg.join(', ') : msg);
    }
  }, [deptFilter, isExec, isHr, isPpc, isSupervisor]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateShift = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await createShift({
        code: shiftCode,
        name: shiftName,
        shiftType,
        startTime,
        endTime,
        paidBreakMinutes: paidBreak,
        isDefault,
      });
      setSuccess('Shift definition created.');
      setShiftCode('');
      setShiftName('');
      await loadAll();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to create shift.';
      setError(String(msg));
    }
  };

  const handleAssign = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await assignEmployeeShift({
        employeeId: assignEmpId,
        shiftId: assignShiftId,
        effectiveFrom,
        effectiveTo: effectiveTo || undefined,
        notes: assignNotes || undefined,
      });
      setSuccess('Shift assigned.');
      await loadAll();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Assignment failed.';
      setError(String(msg));
    }
  };

  const handleBulkAssign = async () => {
    setError(null);
    setSuccess(null);
    if (bulkEmpIds.length === 0) {
      setError('Select at least one employee for bulk assignment.');
      return;
    }
    if (!assignShiftId) {
      setError('Select an active shift before bulk assigning.');
      return;
    }
    try {
      await bulkAssignShifts({
        employeeIds: bulkEmpIds,
        shiftId: assignShiftId,
        effectiveFrom,
        effectiveTo: effectiveTo || undefined,
        notes: assignNotes || undefined,
      });
      setSuccess(`Bulk assigned ${bulkEmpIds.length} employees.`);
      setBulkEmpIds([]);
      await loadAll();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Bulk assignment failed.';
      setError(String(msg));
    }
  };

  const openEditShift = (s: ShiftDefinitionRecord) => {
    setEditingShiftId(s.id);
    setEditName(s.name);
    setEditStartTime(s.startTime);
    setEditEndTime(s.endTime);
    setEditIsOvernight(s.isOvernight);
    setEditPaidBreak(s.paidBreakMinutes);
    setEditIsActive(s.isActive);
    setEditReason('');
  };

  const handleSaveEditShift = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingShiftId) return;
    setError(null);
    setSuccess(null);
    if (!editName.trim()) {
      setError('Shift name is required.');
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(editStartTime) || !/^\d{2}:\d{2}$/.test(editEndTime)) {
      setError('Start time and end time must be in HH:mm format.');
      return;
    }
    try {
      await updateShift(editingShiftId, {
        name: editName.trim(),
        startTime: editStartTime,
        endTime: editEndTime,
        isOvernight: editIsOvernight,
        paidBreakMinutes: editPaidBreak,
        isActive: editIsActive,
        reason: editReason.trim() || undefined,
      });
      setSuccess('Shift definition updated.');
      setEditingShiftId(null);
      await loadAll();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to update shift.';
      setError(String(msg));
    }
  };

  const handleSaveRotationPattern = async () => {
    setError(null);
    setSuccess(null);
    if (!rotName.trim()) {
      setError('Rotation pattern name is required.');
      return;
    }
    if (
      rotSteps.length === 0 ||
      rotSteps.some((s) => !s.shiftId || !Number.isFinite(s.durationDays) || s.durationDays < 1)
    ) {
      setError('Every rotation step must have a valid shift and duration (>= 1 day).');
      return;
    }
    try {
      await createShiftRotationPattern({
        name: rotName.trim(),
        steps: rotSteps.map((s, idx) => ({
          stepOrder: idx + 1,
          shiftId: s.shiftId,
          durationDays: s.durationDays,
        })),
      });
      setSuccess('Rotation pattern created.');
      setRotName('');
      setRotSteps([{ shiftId: '', durationDays: 7 }]);
      await loadAll();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to create rotation pattern.';
      setError(String(msg));
    }
  };


  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">Shift Management</h1>
          <p className="text-sm text-zinc-500">
            Configure shifts, employee assignments, rotations, weekly schedule, and approvals.
          </p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-md border border-zinc-200 bg-zinc-100 p-1">
          {(
            [
              ['shifts', 'Shifts Master'],
              ['assignments', 'Employee Assignments'],
              ...(isSupervisor || isManager
                ? [['change-requests', 'Change Requests']]
                : []),
              ['approvals', `Approvals (${requests.filter((r) => r.status.startsWith('PENDING')).length})`],
              ['rotations', 'Rotations'],
              ['weekly', 'Weekly & Sundays'],
              ...(isExec || isHr || isPpc || isSupervisor ? [['audit', 'History']] : []),
            ] as Array<[TabKey, string]>
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setError(null);
                setSuccess(null);
                setTab(k);
              }}
              className={`rounded px-3 py-1.5 text-xs font-medium ${
                tab === k ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          {success}
        </div>
      )}

      {alerts.length > 0 && (isPpc || isSupervisor) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-2">
          <div className="text-sm font-semibold text-amber-900">
            Missing Shift Assignment Alerts ({alerts.length})
          </div>
          {alerts.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-2 text-xs text-amber-800">
              <span>{a.message}</span>
              <button
                type="button"
                onClick={() => void acknowledgeMissingShiftAlert(a.id).then(loadAll)}
                className="rounded border border-amber-400 bg-white px-2 py-1 font-medium text-amber-900 hover:bg-amber-100"
              >
                Acknowledge
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'shifts' && (
        <div className="space-y-6">
          {isPpc && (
            <form
              onSubmit={handleCreateShift}
              className="rounded-lg border border-zinc-200 bg-white p-5 space-y-4"
            >
              <h2 className="text-sm font-semibold text-zinc-800">
                Create Shift Definition (PPC Only)
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
                <input
                  required
                  placeholder="Code (e.g. GENERAL)"
                  value={shiftCode}
                  onChange={(e) => setShiftCode(e.target.value)}
                  className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                />
                <input
                  required
                  placeholder="Name"
                  value={shiftName}
                  onChange={(e) => setShiftName(e.target.value)}
                  className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                />
                <select
                  value={shiftType}
                  onChange={(e) => setShiftType(e.target.value as ShiftType)}
                  className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                >
                  <option value="GENERAL">GENERAL</option>
                  <option value="NIGHT">NIGHT</option>
                  <option value="CUSTOM">CUSTOM</option>
                </select>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                />
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                />
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={paidBreak}
                  onChange={(e) => setPaidBreak(Number(e.target.value))}
                  placeholder="Break (min)"
                  className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-sm text-zinc-700">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                  />
                  Set as Organization Default Shift
                </label>
                <button
                  type="submit"
                  className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  Create Shift
                </button>
              </div>
            </form>
          )}

          <div className="rounded-lg border border-zinc-200 bg-white overflow-hidden">
            <table className="min-w-full divide-y divide-zinc-200 text-sm">
              <thead className="bg-zinc-50 text-left text-xs font-medium text-zinc-500">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Timing</th>
                  <th className="px-4 py-2.5">Paid Break</th>
                  <th className="px-4 py-2.5">Status</th>
                  {(isPpc || isHr || isExec) && (
                    <th className="px-4 py-2.5">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {shifts.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-medium">{s.code}</td>
                    <td className="px-4 py-2.5">
                      {s.name}{' '}
                      {s.isDefault && (
                        <span className="ml-1 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                          DEFAULT
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">{s.shiftType}</td>
                    <td className="px-4 py-2.5">
                      {s.startTime} – {s.endTime} {s.isOvernight ? '(Overnight)' : ''}
                    </td>
                    <td className="px-4 py-2.5">{s.paidBreakMinutes} min</td>
                    <td className="px-4 py-2.5">
                      {s.isActive ? 'Active' : 'Inactive'}
                    </td>
                    {(isPpc || isHr || isExec) && (
                      <td className="px-4 py-2.5 space-x-2">
                        <button
                          type="button"
                          onClick={() => openEditShift(s)}
                          className="text-xs text-zinc-700 hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void updateShift(s.id, { isActive: !s.isActive }).then(loadAll)
                          }
                          className="text-xs text-indigo-600 hover:underline"
                        >
                          {s.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        {isPpc && !s.isDefault && (
                          <button
                            type="button"
                            onClick={() =>
                              void updateShift(s.id, { isDefault: true }).then(loadAll)
                            }
                            className="text-xs text-emerald-600 hover:underline"
                          >
                            Set Default
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editingShiftId && (isPpc || isManager || isHr || isExec) && (
            <form
              onSubmit={handleSaveEditShift}
              className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900">Edit Shift Definition</h3>
                <button
                  type="button"
                  onClick={() => setEditingShiftId(null)}
                  className="text-xs text-zinc-500 hover:underline"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Shift Name"
                  className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"
                />
                <input
                  type="time"
                  required
                  value={editStartTime}
                  onChange={(e) => setEditStartTime(e.target.value)}
                  className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"
                />
                <input
                  type="time"
                  required
                  value={editEndTime}
                  onChange={(e) => setEditEndTime(e.target.value)}
                  className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"
                />
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={editPaidBreak}
                  onChange={(e) => setEditPaidBreak(Number(e.target.value))}
                  placeholder="Paid Break (min)"
                  className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"
                />
                <input
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Reason (optional)"
                  className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 text-sm text-zinc-700">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={editIsOvernight}
                      onChange={(e) => setEditIsOvernight(e.target.checked)}
                    />
                    Overnight Shift
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={editIsActive}
                      onChange={(e) => setEditIsActive(e.target.checked)}
                    />
                    Active
                  </label>
                </div>
                <button
                  type="submit"
                  className="rounded-md bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Save Changes
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {tab === 'assignments' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAssign}
            className="rounded-lg border border-zinc-200 bg-white p-5 space-y-4"
          >
            <h2 className="text-sm font-semibold text-zinc-800">
              Assign Shift / Submit Change Request
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <select
                value={assignEmpId}
                onChange={(e) => setAssignEmpId(e.target.value)}
                className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
              >
                <option value="">Select Employee...</option>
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
                className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
              >
                <option value="">Select Shift...</option>
                {shifts
                  .filter((s) => s.isActive)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.startTime}–{s.endTime})
                    </option>
                  ))}
              </select>
              <input
                type="date"
                required
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
              />
              <input
                type="date"
                value={effectiveTo}
                onChange={(e) => setEffectiveTo(e.target.value)}
                className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <input
              type="text"
              placeholder="Reason / Notes (mandatory for Supervisor/Manager change requests)"
              value={assignNotes}
              onChange={(e) => setAssignNotes(e.target.value)}
              className="w-full rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
            />
            <div className="flex flex-wrap gap-2">
              {!isManager && (
                <button
                  type="submit"
                  className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  Assign Individual
                </button>
              )}
              {!isManager && (
                <button
                  type="button"
                  disabled={bulkEmpIds.length === 0 || !assignShiftId}
                  onClick={() => void handleBulkAssign()}
                  className="rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Bulk Assign Shift ({bulkEmpIds.length} selected)
                </button>
              )}
            </div>
          </form>

          {!isManager && employees.length > 0 && (
            <div className="rounded-lg border border-zinc-200 bg-white overflow-hidden">
              <div className="border-b border-zinc-200 px-4 py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-700">
                  Bulk Employee Selection — Selected: {bulkEmpIds.length} / {employees.length}
                </span>
                <label className="inline-flex items-center gap-1.5 font-medium text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      employees.length > 0 && bulkEmpIds.length === employees.length
                    }
                    onChange={(e) =>
                      setBulkEmpIds(
                        e.target.checked ? employees.map((emp) => emp.id) : [],
                      )
                    }
                  />
                  Select All
                </label>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-zinc-100">
                {employees.map((emp) => (
                  <label
                    key={emp.id}
                    className="flex items-center gap-3 px-4 py-2 text-sm hover:bg-zinc-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={bulkEmpIds.includes(emp.id)}
                      onChange={() =>
                        setBulkEmpIds((prev) =>
                          prev.includes(emp.id)
                            ? prev.filter((id) => id !== emp.id)
                            : [...prev, emp.id],
                        )
                      }
                    />
                    <span className="font-medium text-zinc-800">{emp.employeeCode}</span>
                    <span className="text-zinc-600">
                      {emp.firstName} {emp.lastName}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Search employee code or name..."
              value={empSearch}
              onChange={(e) => setEmpSearch(e.target.value)}
              className="rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm"
            />
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-lg border border-zinc-200 bg-white overflow-hidden">
            <table className="min-w-full divide-y divide-zinc-200 text-sm">
              <thead className="bg-zinc-50 text-left text-xs font-medium text-zinc-500">
                <tr>
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-4 py-2.5">Department</th>
                  <th className="px-4 py-2.5">Shift</th>
                  <th className="px-4 py-2.5">Effective</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {assignments
                  .filter((a) => {
                    if (!empSearch.trim()) return true;
                    const q = empSearch.trim().toLowerCase();
                    return (
                      a.employee?.employeeCode.toLowerCase().includes(q) ||
                      `${a.employee?.firstName ?? ''} ${a.employee?.lastName ?? ''}`
                        .toLowerCase()
                        .includes(q)
                    );
                  })
                  .map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5">
                      {a.employee?.employeeCode} — {a.employee?.firstName} {a.employee?.lastName}
                    </td>
                    <td className="px-4 py-2.5">{a.employee?.department?.name ?? '—'}</td>
                    <td className="px-4 py-2.5 font-medium">{a.shift.name}</td>
                    <td className="px-4 py-2.5">
                      {a.effectiveFrom.slice(0, 10)} →{' '}
                      {a.effectiveTo ? a.effectiveTo.slice(0, 10) : 'Ongoing'}
                    </td>
                    <td className="px-4 py-2.5">
                      {a.isActive ? 'Active' : 'Historical'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'change-requests' && (isSupervisor || isManager) && (
        <div className="rounded-lg border border-zinc-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-zinc-800">
            Submit Shift Change Request ({isSupervisor ? 'Supervisor → PPC' : 'Manager → HR → CEO/CIO'})
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <select
              value={changeReqShiftId}
              onChange={(e) => setChangeReqShiftId(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
            >
              <option value="">Select Replacement Shift...</option>
              {shifts
                .filter((s) => s.isActive)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.startTime}–{s.endTime})
                  </option>
                ))}
            </select>
            <input
              type="date"
              value={changeReqFrom}
              onChange={(e) => setChangeReqFrom(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
            />
            <input
              type="date"
              value={changeReqTo}
              onChange={(e) => setChangeReqTo(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
            />
          </div>
          <input
            type="text"
            placeholder="Mandatory reason for shift change (min 3 characters)..."
            value={changeReqReason}
            onChange={(e) => setChangeReqReason(e.target.value)}
            className="w-full rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
          />
          <input
            type="text"
            placeholder="Search employees by name or ID..."
            value={changeReqSearch}
            onChange={(e) => setChangeReqSearch(e.target.value)}
            className="w-full rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
          />
          <div className="max-h-48 overflow-y-auto rounded border border-zinc-200 divide-y divide-zinc-100">
            {(() => {
              const q = changeReqSearch.trim().toLowerCase();
              const filteredEmps = employees.filter(
                (emp) =>
                  !q ||
                  emp.employeeCode.toLowerCase().includes(q) ||
                  `${emp.firstName} ${emp.lastName}`.toLowerCase().includes(q),
              );
              if (filteredEmps.length === 0) {
                return (
                  <div className="p-3 text-xs text-zinc-500">
                    No eligible employees found.
                  </div>
                );
              }
              return filteredEmps.map((emp) => {
                const currentAssign = assignments.find(
                  (a) => a.employeeId === emp.id && a.isActive,
                );
                return (
                  <label
                    key={emp.id}
                    className="flex items-center justify-between px-3 py-2 text-sm hover:bg-zinc-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={changeReqEmpIds.includes(emp.id)}
                        onChange={() =>
                          setChangeReqEmpIds((prev) =>
                            prev.includes(emp.id)
                              ? prev.filter((id) => id !== emp.id)
                              : [...prev, emp.id],
                          )
                        }
                      />
                      <span className="font-medium">{emp.employeeCode}</span>
                      <span>
                        {emp.firstName} {emp.lastName}
                      </span>
                    </span>
                    <span className="text-xs text-zinc-500">
                      Current: {currentAssign ? currentAssign.shift.name : 'Unassigned'}
                    </span>
                  </label>
                );
              });
            })()}
          </div>
          <button
            type="button"
            disabled={submittingChangeReq}
            onClick={async () => {
              setError(null);
              setSuccess(null);
              if (changeReqEmpIds.length === 0) {
                setError('Select at least one assigned employee.');
                return;
              }
              if (!changeReqShiftId) {
                setError('Select a replacement shift.');
                return;
              }
              if (changeReqReason.trim().length < 3) {
                setError('Mandatory reason must be at least 3 characters.');
                return;
              }
              setSubmittingChangeReq(true);
              try {
                await createBulkShiftChangeRequests({
                  employeeIds: changeReqEmpIds,
                  requestedShiftId: changeReqShiftId,
                  effectiveFrom: changeReqFrom,
                  effectiveTo: changeReqTo || undefined,
                  reason: changeReqReason.trim(),
                });
                setSuccess(`Submitted ${changeReqEmpIds.length} shift change request(s).`);
                setChangeReqEmpIds([]);
                setChangeReqReason('');
                await loadAll();
              } catch (err: unknown) {
                const msg =
                  (err as { response?: { data?: { message?: string | string[] } } })
                    ?.response?.data?.message ?? 'Failed to submit change request.';
                setError(Array.isArray(msg) ? msg.join(', ') : msg);
              } finally {
                setSubmittingChangeReq(false);
              }
            }}
            className="rounded-md bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {submittingChangeReq
              ? 'Submitting...'
              : `Submit Change Request (${changeReqEmpIds.length} selected)`}
          </button>
        </div>
      )}

      {tab === 'approvals' && (
        <div className="rounded-lg border border-zinc-200 bg-white divide-y divide-zinc-200">
          {requests.length === 0 ? (
            <div className="p-6 text-sm text-zinc-500">No shift change requests.</div>
          ) : (
            requests.map((r) => (
              <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-zinc-900">
                    {r.employee?.employeeCode} — {r.employee?.firstName} {r.employee?.lastName} |{' '}
                    {r.currentAssignment?.shift?.name ?? 'None'} → {r.requestedShift?.name}
                  </div>
                  <div className="text-xs text-zinc-500">
                    ID: {r.id} | {r.workflowKind} | Status: {r.status} | Effective:{' '}
                    {r.effectiveFrom.slice(0, 10)}
                  </div>
                  <div className="text-xs text-zinc-700 mt-1">Reason: {r.reason}</div>
                  {r.hrReviewedBy && (
                    <div className="text-xs text-zinc-500">
                      HR ({r.hrReviewedBy.username}): {r.hrRemarks || 'Reviewed'}
                    </div>
                  )}
                  {r.finalReviewedBy && (
                    <div className="text-xs text-zinc-500">
                      Final ({r.finalReviewedBy.category} {r.finalReviewedBy.username}):{' '}
                      {r.finalRemarks || r.status}
                    </div>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  {isPpc && r.status === 'PENDING_PPC' && (
                    <>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void reviewShiftChangeRequest(r.id, 'ppc', 'approve').then(loadAll)
                          }
                          className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white"
                        >
                          PPC Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (ppcEditingReqId === r.id) {
                              setPpcEditingReqId(null);
                            } else {
                              setPpcEditingReqId(r.id);
                              setPpcModifyShiftId(r.requestedShiftId);
                              setPpcModifyReason('');
                            }
                          }}
                          className="rounded bg-amber-600 px-3 py-1 text-xs font-medium text-white"
                        >
                          {ppcEditingReqId === r.id ? 'Cancel Modify' : 'Modify & Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void reviewShiftChangeRequest(r.id, 'ppc', 'reject').then(loadAll)
                          }
                          className="rounded bg-red-600 px-3 py-1 text-xs font-medium text-white"
                        >
                          PPC Reject
                        </button>
                      </div>
                      {ppcEditingReqId === r.id && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded border border-amber-200 bg-amber-50 p-2">
                          <select
                            value={ppcModifyShiftId}
                            onChange={(e) => setPpcModifyShiftId(e.target.value)}
                            className="rounded border border-zinc-300 px-2 py-1 text-xs"
                          >
                            {shifts
                              .filter((s) => s.isActive)
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name} ({s.startTime}–{s.endTime})
                                </option>
                              ))}
                          </select>
                          <input
                            type="text"
                            placeholder="Mandatory modification reason..."
                            value={ppcModifyReason}
                            onChange={(e) => setPpcModifyReason(e.target.value)}
                            className="rounded border border-zinc-300 px-2 py-1 text-xs w-56"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              if (
                                ppcModifyShiftId !== r.requestedShiftId &&
                                ppcModifyReason.trim().length < 3
                              ) {
                                setError('Mandatory modification reason (min 3 chars) is required.');
                                return;
                              }
                              await reviewShiftChangeRequest(r.id, 'ppc', 'approve', undefined, {
                                modifiedShiftId: ppcModifyShiftId,
                                modificationReason: ppcModifyReason.trim() || undefined,
                              });
                              setPpcEditingReqId(null);
                              await loadAll();
                            }}
                            className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            Confirm Modified Approval
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  {isHr && r.status === 'PENDING_HR' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void reviewShiftChangeRequest(r.id, 'hr', 'approve').then(loadAll)
                        }
                        className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white"
                      >
                        HR Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void reviewShiftChangeRequest(r.id, 'hr', 'reject').then(loadAll)
                        }
                        className="rounded bg-red-600 px-3 py-1 text-xs font-medium text-white"
                      >
                        HR Reject
                      </button>
                    </>
                  )}
                  {isExec && r.status === 'PENDING_EXECUTIVE' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void reviewShiftChangeRequest(r.id, 'executive', 'approve').then(loadAll)
                        }
                        className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white"
                      >
                        Final Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void reviewShiftChangeRequest(r.id, 'executive', 'reject').then(loadAll)
                        }
                        className="rounded bg-red-600 px-3 py-1 text-xs font-medium text-white"
                      >
                        Final Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'rotations' && (
        <div className="space-y-6">
          {(isPpc || isHr || isExec) && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Create Rotation Pattern</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setRotSteps((prev) => [...prev, { shiftId: '', durationDays: 7 }])
                    }
                    className="rounded border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    + Add Step
                  </button>
                </div>
                <input
                  placeholder="Pattern Name"
                  value={rotName}
                  onChange={(e) => setRotName(e.target.value)}
                  className="w-full rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                />
                <div className="space-y-2">
                  {rotSteps.map((step, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-14 text-xs font-semibold text-zinc-500">
                        Step #{idx + 1}
                      </span>
                      <select
                        value={step.shiftId}
                        onChange={(e) =>
                          setRotSteps((prev) =>
                            prev.map((s, i) =>
                              i === idx ? { ...s, shiftId: e.target.value } : s,
                            ),
                          )
                        }
                        className="flex-1 rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                      >
                        <option value="">Select Shift...</option>
                        {shifts.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={step.durationDays}
                        onChange={(e) =>
                          setRotSteps((prev) =>
                            prev.map((s, i) =>
                              i === idx
                                ? { ...s, durationDays: Number(e.target.value) }
                                : s,
                            ),
                          )
                        }
                        className="w-20 rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                      />
                      {rotSteps.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setRotSteps((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-xs text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveRotationPattern()}
                  className="rounded bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Save Pattern
                </button>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-3">
                <h3 className="text-sm font-semibold">Assign Employee Rotation</h3>
                <select
                  value={rotAssignEmpId}
                  onChange={(e) => setRotAssignEmpId(e.target.value)}
                  className="w-full rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                >
                  <option value="">Select Employee...</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.employeeCode} — {e.firstName} {e.lastName}
                    </option>
                  ))}
                </select>
                <select
                  value={rotAssignPatternId}
                  onChange={(e) => setRotAssignPatternId(e.target.value)}
                  className="w-full rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                >
                  <option value="">Select Pattern...</option>
                  {rotations.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    void assignEmployeeRotation({
                      employeeId: rotAssignEmpId,
                      patternId: rotAssignPatternId,
                      effectiveFrom,
                    }).then(loadAll)
                  }
                  className="rounded bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Assign Rotation
                </button>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-zinc-200 bg-white divide-y divide-zinc-200">
            {rotations.map((r) => (
              <div key={r.id} className="p-4 text-sm">
                <div className="font-semibold">{r.name}</div>
                <div className="text-xs text-zinc-500 mt-1">
                  Steps: {r.steps.map((s) => `${s.shift.name} (${s.durationDays}d)`).join(' → ')} |
                  Active employees: {r.assignments.length}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'weekly' && weekly && (
        <div className="space-y-6">
          <div className="rounded-lg border border-zinc-200 bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-zinc-800">
              Common Weekly Schedule (Normal Working Days)
            </h2>
            <div className="flex flex-wrap gap-4 text-sm">
              {(
                ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const
              ).map((day) => (
                <label key={day} className="inline-flex items-center gap-1.5 capitalize">
                  <input
                    type="checkbox"
                    checked={weekly[day]}
                    disabled={!isHr && !isPpc && !isExec}
                    onChange={(e) =>
                      setWeekly({ ...weekly, [day]: e.target.checked })
                    }
                  />
                  {day}
                </label>
              ))}
            </div>
            {(isHr || isPpc || isExec) && (
              <button
                type="button"
                onClick={() =>
                  void updateWeeklySchedule({
                    monday: weekly.monday,
                    tuesday: weekly.tuesday,
                    wednesday: weekly.wednesday,
                    thursday: weekly.thursday,
                    friday: weekly.friday,
                    saturday: weekly.saturday,
                    sunday: weekly.sunday,
                  }).then(loadAll)
                }
                className="rounded bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Save Weekly Schedule
              </button>
            )}
          </div>

          {isHr && (
            <div className="rounded-lg border border-zinc-200 bg-white p-5 space-y-3">
              <h2 className="text-sm font-semibold text-zinc-800">
                Advance Sunday Working Declaration (HR)
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <input
                  type="date"
                  value={sunDate}
                  onChange={(e) => setSunDate(e.target.value)}
                  className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                />
                <select
                  value={sunScope}
                  onChange={(e) =>
                    setSunScope(
                      e.target.value as 'ALL_EMPLOYEES' | 'SELECTED_DEPARTMENTS',
                    )
                  }
                  className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
                >
                  <option value="ALL_EMPLOYEES">All Employees</option>
                  <option value="SELECTED_DEPARTMENTS">Selected Departments</option>
                </select>
              </div>
              {sunScope === 'SELECTED_DEPARTMENTS' && (
                <div className="flex flex-wrap gap-2">
                  {departments.map((d) => (
                    <label key={d.id} className="inline-flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={sunDeptIds.includes(d.id)}
                        onChange={() =>
                          setSunDeptIds((prev) =>
                            prev.includes(d.id)
                              ? prev.filter((x) => x !== d.id)
                              : [...prev, d.id],
                          )
                        }
                      />
                      {d.name}
                    </label>
                  ))}
                </div>
              )}
              <input
                placeholder="Mandatory reason..."
                value={sunReason}
                onChange={(e) => setSunReason(e.target.value)}
                className="w-full rounded border border-zinc-300 px-2.5 py-1.5 text-sm"
              />
              <button
                type="button"
                onClick={() =>
                  void declareSundayWork({
                    date: sunDate,
                    scope: sunScope,
                    departmentIds:
                      sunScope === 'SELECTED_DEPARTMENTS' ? sunDeptIds : undefined,
                    reason: sunReason,
                  }).then(loadAll)
                }
                className="rounded bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Declare Sunday Working Day
              </button>
            </div>
          )}

          <div className="rounded-lg border border-zinc-200 bg-white divide-y divide-zinc-200">
            {sundayDecls.map((sd) => (
              <div key={sd.id} className="p-4 flex items-center justify-between gap-3">
                <div className="text-sm">
                  <span className="font-semibold">{sd.date.slice(0, 10)}</span> ({sd.scope}) —{' '}
                  <span className="font-medium">{sd.status}</span>
                  <div className="text-xs text-zinc-600">Reason: {sd.reason}</div>
                </div>
                {isCeo && sd.status === 'PENDING' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void reviewSundayDeclaration(sd.id, 'approve').then(loadAll)
                      }
                      className="rounded bg-emerald-600 px-3 py-1 text-xs text-white"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void reviewSundayDeclaration(sd.id, 'reject').then(loadAll)
                      }
                      className="rounded bg-red-600 px-3 py-1 text-xs text-white"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="rounded-lg border border-zinc-200 bg-white overflow-hidden">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-left font-medium text-zinc-500">
              <tr>
                <th className="px-3 py-2">Timestamp</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Entity</th>
                <th className="px-3 py-2">Actor Role</th>
                <th className="px-3 py-2">Decision</th>
                <th className="px-3 py-2">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-3 py-2">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="px-3 py-2 font-medium">{l.action}</td>
                  <td className="px-3 py-2">{l.entityType}</td>
                  <td className="px-3 py-2">{l.actorRole}</td>
                  <td className="px-3 py-2">{l.decision ?? '—'}</td>
                  <td className="px-3 py-2">{l.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
