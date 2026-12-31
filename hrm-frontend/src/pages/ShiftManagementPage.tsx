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
  enableSupervisorEditAccess,
  fetchMissingShiftAlerts,
  fetchShiftAssignableEmployees,
  fetchShiftAssignments,
  fetchShiftAuditLogs,
  fetchShiftChangeRequests,
  fetchShiftRotations,
  fetchShifts,
  fetchSundayDeclarations,
  fetchSupervisorEditGrants,
  fetchWeeklySchedule,
  managerReviewShiftChangeRequest,
  ppcForwardShiftToManager,
  ppcForwardToManager,
  ppcResubmitRejectedRequest,
  reviewShiftChangeRequest,
  saveShiftProposalAdjustment,
  supervisorResubmitRejectedRequest,
  type SupervisorEditGrantRecord,
  reviewSundayDeclaration,
  updateShift,
  updateWeeklySchedule,
  type ShiftAssignmentItem,
  type ShiftAuditLogRecord,
  type ShiftChangeRequestRecord,
  type ShiftDeactivationConfirmationPayload,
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

function formatRoleShortform(role?: string | null): string {
  const key = (role ?? '').toUpperCase();
  if (key.includes('MANAGER')) return 'Dept Manager';
  if (key.includes('SUPERVISOR')) return 'Prod Sup';
  if (key.includes('PPC')) return 'PPC';
  if (key.includes('HR')) return 'HR';
  if (key.includes('CEO')) return 'CEO';
  if (key.includes('CIO')) return 'CIO';
  return role || 'System';
}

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
  const [deactivationConfirm, setDeactivationConfirm] = useState<
    (ShiftDeactivationConfirmationPayload & {
      pendingPayload: Parameters<typeof updateShift>[1];
      fromEditModal: boolean;
    }) | null
  >(null);
  const [confirmingDeactivation, setConfirmingDeactivation] = useState(false);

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
  const [selectedHistoryShiftId, setSelectedHistoryShiftId] = useState<string | null>(null);
  const [selectedMasterShiftId, setSelectedMasterShiftId] = useState<string | null>(null);
  const [selectedApprovalShiftId, setSelectedApprovalShiftId] = useState<string | null>(null);
  const [adjustingReqId, setAdjustingReqId] = useState<string | null>(null);
  const [adjustShiftId, setAdjustShiftId] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustProposedEmployeeIds, setAdjustProposedEmployeeIds] = useState<string[]>([]);
  const [adjustAddedEmployeeIds, setAdjustAddedEmployeeIds] = useState<string[]>([]);
  const [adjustRemovedEmployeeIds, setAdjustRemovedEmployeeIds] = useState<string[]>([]);
  const [adjustTransfers, setAdjustTransfers] = useState<Array<{ employeeId: string; toShiftId: string }>>([]);
  const [adjustAddEmpId, setAdjustAddEmpId] = useState('');
  const [mgrRejectReqId, setMgrRejectReqId] = useState<string | null>(null);
  const [mgrRejectReason, setMgrRejectReason] = useState('');
  const [editGrants, setEditGrants] = useState<SupervisorEditGrantRecord[]>([]);
  const [ppcResubmitReqId, setPpcResubmitReqId] = useState<string | null>(null);
  const [ppcResubmitShiftId, setPpcResubmitShiftId] = useState('');
  const [ppcResubmitReason, setPpcResubmitReason] = useState('');
  const [grantReqId, setGrantReqId] = useState<string | null>(null);
  const [grantTask, setGrantTask] = useState('');
  const [grantReason, setGrantReason] = useState('');
  const [grantExpiry, setGrantExpiry] = useState('');
  const [supResubmitReqId, setSupResubmitReqId] = useState<string | null>(null);
  const [supResubmitShiftId, setSupResubmitShiftId] = useState('');
  const [supResubmitReason, setSupResubmitReason] = useState('');
  const [execRejectReqId, setExecRejectReqId] = useState<string | null>(null);
  const [execRejectReason, setExecRejectReason] = useState('');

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
        fetchShiftAssignableEmployees({
          shiftId: assignShiftId || undefined,
          effectiveFrom: effectiveFrom || undefined,
          effectiveTo: effectiveTo || undefined,
        }),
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

      if (isExec || isHr || isPpc || isSupervisor || isManager) {
        const logs = await fetchShiftAuditLogs().catch(() => []);
        setAuditLogs(logs);
      }
      if (isPpc || isSupervisor) {
        const grants = await fetchSupervisorEditGrants().catch(() => []);
        setEditGrants(grants);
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
      await executeShiftUpdate(
        editingShiftId,
        {
          name: editName.trim(),
          startTime: editStartTime,
          endTime: editEndTime,
          isOvernight: editIsOvernight,
          paidBreakMinutes: editPaidBreak,
          isActive: editIsActive,
          reason: editReason.trim() || undefined,
        },
        true,
      );
    } catch {
      // Error state handled inside executeShiftUpdate
    }
  };

  const executeShiftUpdate = async (
    shiftId: string,
    payload: Parameters<typeof updateShift>[1],
    fromEditModal: boolean,
  ) => {
    setError(null);
    setSuccess(null);
    try {
      await updateShift(shiftId, payload);
      setDeactivationConfirm(null);
      if (fromEditModal) {
        setEditingShiftId(null);
        setSuccess('Shift definition updated.');
      } else if (payload.isActive === false) {
        setSuccess('Shift deactivated.');
      } else if (payload.isActive === true) {
        setSuccess('Shift activated.');
      } else {
        setSuccess('Shift definition updated.');
      }
      await loadAll();
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, unknown> } })
        ?.response?.data;
      if (data?.code === 'SHIFT_DEACTIVATION_CONFIRMATION_REQUIRED') {
        setDeactivationConfirm({
          code: 'SHIFT_DEACTIVATION_CONFIRMATION_REQUIRED',
          message: typeof data.message === 'string' ? data.message : undefined,
          shiftId: String(data.shiftId ?? shiftId),
          shiftCode: String(data.shiftCode ?? ''),
          shiftName: String(data.shiftName ?? ''),
          affectedEmployeeCount: Number(data.affectedEmployeeCount ?? 0),
          currentCount: Number(data.currentCount ?? 0),
          futureCount: Number(data.futureCount ?? 0),
          pendingPayload: payload,
          fromEditModal,
        });
        return;
      }
      const msg = data?.message ?? 'Failed to update shift.';
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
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
              ...(!isManager ? [['assignments', 'Employee Assignments']] : []),
              [
                'approvals',
                `Change Requests & Approvals (${requests.filter((r) => r.status.startsWith('PENDING')).length})`,
              ],
              ['rotations', 'Rotations'],
              ['weekly', 'Weekly & Sundays'],
              ...(isExec || isHr || isPpc || isSupervisor || isManager ? [['audit', 'History']] : []),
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
                <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700">
                  <span>Paid Break Duration (minutes)</span>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={paidBreak}
                    onChange={(e) => setPaidBreak(Number(e.target.value))}
                    placeholder="Break (min)"
                    className="rounded border border-zinc-300 px-2.5 py-1.5 text-sm font-normal text-zinc-900"
                  />
                </label>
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
                  <tr
                    key={s.id}
                    onClick={() =>
                      setSelectedMasterShiftId(
                        selectedMasterShiftId === s.id ? null : s.id,
                      )
                    }
                    className={`cursor-pointer transition ${
                      selectedMasterShiftId === s.id
                        ? 'bg-indigo-50/70'
                        : 'hover:bg-zinc-50'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-medium text-indigo-700">
                      {s.code}
                    </td>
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
                      <td
                        className="px-4 py-2.5 space-x-2"
                        onClick={(e) => e.stopPropagation()}
                      >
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
                            void executeShiftUpdate(
                              s.id,
                              { isActive: !s.isActive },
                              false,
                            )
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

          {selectedMasterShiftId && (() => {
            const detailShift = shifts.find((s) => s.id === selectedMasterShiftId);
            if (!detailShift) return null;
            const shiftAssigns = assignments.filter((a) => a.shiftId === detailShift.id);
            const ppcInitial = shiftAssigns.filter((a) => a.assignedByRole === 'PPC');
            const approvedChanges = requests.filter(
              (r) => r.requestedShiftId === detailShift.id && r.status === 'APPROVED',
            );
            const pendingChanges = requests.filter(
              (r) =>
                r.requestedShiftId === detailShift.id &&
                r.status.startsWith('PENDING'),
            );
            const rejectedChanges = requests.filter(
              (r) => r.requestedShiftId === detailShift.id && r.status === 'REJECTED',
            );
            const currentEmployees = shiftAssigns.filter((a) => a.isActive);
            const hasPpcAssignedOnShift = currentEmployees.some(
              (a) => a.assignedByRole === 'PPC',
            );
            const activeGrantForShift = editGrants.find(
              (g) => g.shiftId === detailShift.id && g.isActiveGrant,
            );
            const isLockedForSup =
              isSupervisor &&
              !activeGrantForShift &&
              (hasPpcAssignedOnShift || pendingChanges.length > 0);
            return (
              <div className="rounded-lg border border-indigo-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900">
                      {detailShift.name} ({detailShift.code}) — {detailShift.startTime}–{detailShift.endTime}
                    </h3>
                    <p className="text-xs text-zinc-500">
                      Paid Break: {detailShift.paidBreakMinutes} min | Status: {detailShift.isActive ? 'Active' : 'Inactive'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {isSupervisor && !isLockedForSup && (
                      <button
                        type="button"
                        onClick={() => {
                          setAssignShiftId(detailShift.id);
                          setTab('assignments');
                        }}
                        className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        Assign Employees
                      </button>
                    )}
                    {(isSupervisor || isPpc || isManager) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedApprovalShiftId(detailShift.id);
                          setChangeReqShiftId(detailShift.id);
                          setTab('approvals');
                        }}
                        className="rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                      >
                        Raise Change Request
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedMasterShiftId(null)}
                      className="text-xs text-zinc-500 hover:text-zinc-800"
                    >
                      Close
                    </button>
                  </div>
                </div>
                {isSupervisor && (
                  <div
                    className={`rounded border px-3 py-2 text-xs ${
                      isLockedForSup
                        ? 'border-amber-200 bg-amber-50 text-amber-800'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    <strong>Supervisor Assignment Status:</strong>{' '}
                    {isLockedForSup
                      ? hasPpcAssignedOnShift
                        ? 'Disabled — PPC has already assigned employees to this shift. Raise a Change Request to modify.'
                        : `Disabled — ${pendingChanges.length} request(s) pending approval. Raise a Change Request for corrections.`
                      : activeGrantForShift
                        ? `Temporarily Enabled by PPC (${activeGrantForShift.permittedTask}).`
                        : 'Enabled — No PPC assignment exists yet; initial Supervisor assignment is allowed.'}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                  <div className="rounded border border-zinc-200 p-3 space-y-1">
                    <div className="font-semibold text-zinc-800">
                      PPC Initial Assignments ({ppcInitial.length})
                    </div>
                    {ppcInitial.length === 0 ? (
                      <div className="text-zinc-400">None</div>
                    ) : (
                      ppcInitial.map((a) => (
                        <div key={a.id}>
                          {a.employee?.employeeCode} — {a.employee?.firstName} {a.employee?.lastName} ({a.effectiveFrom.slice(0, 10)})
                        </div>
                      ))
                    )}
                  </div>
                  <div className="rounded border border-zinc-200 p-3 space-y-1">
                    <div className="font-semibold text-zinc-800">
                      Approved Changes ({approvedChanges.length})
                    </div>
                    {approvedChanges.length === 0 ? (
                      <div className="text-zinc-400">None</div>
                    ) : (
                      approvedChanges.map((r) => (
                        <div key={r.id} className="space-y-0.5">
                          <div>
                            {r.employee?.employeeCode} — {r.reason}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            By: {formatRoleShortform(r.requestedBy?.category ?? r.requestedByRole)}
                            {r.managerDecision ? ` | Dept Manager: ${r.managerDecision}` : ''}
                            {r.hrReviewedBy ? ` | HR` : ''}
                            {r.finalReviewedBy ? ` | Final: ${formatRoleShortform(r.finalReviewedBy.category)}` : ''}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="rounded border border-zinc-200 p-3 space-y-1">
                    <div className="font-semibold text-zinc-800">
                      Current Employees ({currentEmployees.length})
                    </div>
                    {currentEmployees.length === 0 ? (
                      <div className="text-zinc-400">None</div>
                    ) : (
                      currentEmployees.map((a) => (
                        <div key={a.id}>
                          {a.employee?.employeeCode} — {a.employee?.firstName} {a.employee?.lastName}
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                  <div className="rounded border border-zinc-200 p-3 space-y-1">
                    <div className="font-semibold text-zinc-800">
                      Pending Change Requests ({pendingChanges.length})
                    </div>
                    {pendingChanges.length === 0 ? (
                      <div className="text-zinc-400">None</div>
                    ) : (
                      pendingChanges.map((r) => (
                        <div key={r.id} className="space-y-0.5">
                          <div className="font-medium">
                            {r.employee?.employeeCode} — {r.status}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            By: {formatRoleShortform(r.requestedBy?.category ?? r.requestedByRole)} | Reason: {r.reason}
                            {r.managerDecision ? ` | Dept Manager: ${r.managerDecision}` : ''}
                            {r.hrRemarks ? ` | HR: ${r.hrRemarks}` : ''}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="rounded border border-zinc-200 p-3 space-y-1">
                    <div className="font-semibold text-zinc-800">
                      Rejected Requests & PPC Action ({rejectedChanges.length})
                    </div>
                    {rejectedChanges.length === 0 ? (
                      <div className="text-zinc-400">None</div>
                    ) : (
                      rejectedChanges.map((r) => {
                        const grant = editGrants.find(
                          (g) => g.requestId === r.id && g.isActiveGrant,
                        );
                        return (
                          <div key={r.id} className="space-y-0.5">
                            <div className="font-medium text-red-700">
                              {r.employee?.employeeCode} — Rejected ({r.finalRemarks || r.reason})
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {grant
                                ? `Supervisor Edit Access Enabled: ${grant.permittedTask}`
                                : 'Awaiting PPC reassignment or edit-access grant'}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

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
                <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700">
                  <span>Paid Break Duration (minutes)</span>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={editPaidBreak}
                    onChange={(e) => setEditPaidBreak(Number(e.target.value))}
                    placeholder="Paid Break (min)"
                    className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm font-normal text-zinc-900"
                  />
                </label>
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
                  <option
                    key={emp.id}
                    value={emp.id}
                    disabled={
                      emp.eligibilityStatus === 'ALREADY_ASSIGNED' ||
                      emp.eligibilityStatus === 'TIME_CONFLICT'
                    }
                  >
                    {emp.employeeCode} — {emp.firstName} {emp.lastName}
                    {emp.eligibilityStatus === 'ALREADY_ASSIGNED'
                      ? ' (Already Assigned)'
                      : emp.eligibilityStatus === 'TIME_CONFLICT'
                        ? ` (Time Conflict: ${emp.conflictDetails ?? ''})`
                        : emp.eligibilityStatus === 'AVAILABLE'
                          ? ' (Available)'
                          : ''}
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
              <label className="flex flex-col text-xs text-zinc-600">
                Effective From
                <input
                  type="date"
                  required
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="mt-1 rounded border border-zinc-300 px-2.5 py-1.5 text-sm text-zinc-900"
                />
              </label>
              <label className="flex flex-col text-xs text-zinc-600">
                Effective To (Optional)
                <input
                  type="date"
                  value={effectiveTo}
                  onChange={(e) => setEffectiveTo(e.target.value)}
                  className="mt-1 rounded border border-zinc-300 px-2.5 py-1.5 text-sm text-zinc-900"
                />
              </label>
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

          {selectedMasterShiftId && (() => {
            const detailShift = shifts.find((s) => s.id === selectedMasterShiftId);
            if (!detailShift) return null;
            const shiftAssigns = assignments.filter((a) => a.shiftId === detailShift.id);
            const ppcInitial = shiftAssigns.filter((a) => a.assignedByRole === 'PPC');
            const approvedChanges = requests.filter(
              (r) => r.requestedShiftId === detailShift.id && r.status === 'APPROVED',
            );
            const pendingChanges = requests.filter(
              (r) =>
                r.requestedShiftId === detailShift.id &&
                r.status.startsWith('PENDING'),
            );
            const rejectedChanges = requests.filter(
              (r) => r.requestedShiftId === detailShift.id && r.status === 'REJECTED',
            );
            const currentEmployees = shiftAssigns.filter((a) => a.isActive);
            const hasPpcAssignedOnShift = currentEmployees.some(
              (a) => a.assignedByRole === 'PPC',
            );
            const activeGrantForShift = editGrants.find(
              (g) => g.shiftId === detailShift.id && g.isActiveGrant,
            );
            const isLockedForSup =
              isSupervisor &&
              !activeGrantForShift &&
              (hasPpcAssignedOnShift || pendingChanges.length > 0);
            return (
              <div className="rounded-lg border border-indigo-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900">
                      {detailShift.name} ({detailShift.code}) — {detailShift.startTime}–{detailShift.endTime}
                    </h3>
                    <p className="text-xs text-zinc-500">
                      Paid Break: {detailShift.paidBreakMinutes} min | Status: {detailShift.isActive ? 'Active' : 'Inactive'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {isSupervisor && !isLockedForSup && (
                      <button
                        type="button"
                        onClick={() => {
                          setAssignShiftId(detailShift.id);
                          setTab('assignments');
                        }}
                        className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        Assign Employees
                      </button>
                    )}
                    {(isSupervisor || isPpc || isManager) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedApprovalShiftId(detailShift.id);
                          setChangeReqShiftId(detailShift.id);
                          setTab('approvals');
                        }}
                        className="rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                      >
                        Raise Change Request
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedMasterShiftId(null)}
                      className="text-xs text-zinc-500 hover:text-zinc-800"
                    >
                      Close
                    </button>
                  </div>
                </div>
                {isSupervisor && (
                  <div
                    className={`rounded border px-3 py-2 text-xs ${
                      isLockedForSup
                        ? 'border-amber-200 bg-amber-50 text-amber-800'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    <strong>Supervisor Assignment Status:</strong>{' '}
                    {isLockedForSup
                      ? hasPpcAssignedOnShift
                        ? 'Disabled — PPC has already assigned employees to this shift. Raise a Change Request to modify.'
                        : `Disabled — ${pendingChanges.length} request(s) pending approval. Raise a Change Request for corrections.`
                      : activeGrantForShift
                        ? `Temporarily Enabled by PPC (${activeGrantForShift.permittedTask}).`
                        : 'Enabled — No PPC assignment exists yet; initial Supervisor assignment is allowed.'}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                  <div className="rounded border border-zinc-200 p-3 space-y-1">
                    <div className="font-semibold text-zinc-800">
                      PPC Initial Assignments ({ppcInitial.length})
                    </div>
                    {ppcInitial.length === 0 ? (
                      <div className="text-zinc-400">None</div>
                    ) : (
                      ppcInitial.map((a) => (
                        <div key={a.id}>
                          {a.employee?.employeeCode} — {a.employee?.firstName} {a.employee?.lastName} ({a.effectiveFrom.slice(0, 10)})
                        </div>
                      ))
                    )}
                  </div>
                  <div className="rounded border border-zinc-200 p-3 space-y-1">
                    <div className="font-semibold text-zinc-800">
                      Approved Changes ({approvedChanges.length})
                    </div>
                    {approvedChanges.length === 0 ? (
                      <div className="text-zinc-400">None</div>
                    ) : (
                      approvedChanges.map((r) => (
                        <div key={r.id} className="space-y-0.5">
                          <div>
                            {r.employee?.employeeCode} — {r.reason}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            By: {formatRoleShortform(r.requestedBy?.category ?? r.requestedByRole)}
                            {r.managerDecision ? ` | Dept Manager: ${r.managerDecision}` : ''}
                            {r.hrReviewedBy ? ` | HR` : ''}
                            {r.finalReviewedBy ? ` | Final: ${formatRoleShortform(r.finalReviewedBy.category)}` : ''}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="rounded border border-zinc-200 p-3 space-y-1">
                    <div className="font-semibold text-zinc-800">
                      Current Employees ({currentEmployees.length})
                    </div>
                    {currentEmployees.length === 0 ? (
                      <div className="text-zinc-400">None</div>
                    ) : (
                      currentEmployees.map((a) => (
                        <div key={a.id}>
                          {a.employee?.employeeCode} — {a.employee?.firstName} {a.employee?.lastName}
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                  <div className="rounded border border-zinc-200 p-3 space-y-1">
                    <div className="font-semibold text-zinc-800">
                      Pending Change Requests ({pendingChanges.length})
                    </div>
                    {pendingChanges.length === 0 ? (
                      <div className="text-zinc-400">None</div>
                    ) : (
                      pendingChanges.map((r) => (
                        <div key={r.id} className="space-y-0.5">
                          <div className="font-medium">
                            {r.employee?.employeeCode} — {r.status}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            By: {formatRoleShortform(r.requestedBy?.category ?? r.requestedByRole)} | Reason: {r.reason}
                            {r.managerDecision ? ` | Dept Manager: ${r.managerDecision}` : ''}
                            {r.hrRemarks ? ` | HR: ${r.hrRemarks}` : ''}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="rounded border border-zinc-200 p-3 space-y-1">
                    <div className="font-semibold text-zinc-800">
                      Rejected Requests & PPC Action ({rejectedChanges.length})
                    </div>
                    {rejectedChanges.length === 0 ? (
                      <div className="text-zinc-400">None</div>
                    ) : (
                      rejectedChanges.map((r) => {
                        const grant = editGrants.find(
                          (g) => g.requestId === r.id && g.isActiveGrant,
                        );
                        return (
                          <div key={r.id} className="space-y-0.5">
                            <div className="font-medium text-red-700">
                              {r.employee?.employeeCode} — Rejected ({r.finalRemarks || r.reason})
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {grant
                                ? `Supervisor Edit Access Enabled: ${grant.permittedTask}`
                                : 'Awaiting PPC reassignment or edit-access grant'}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {tab === 'change-requests' && (isPpc || isSupervisor || isManager) && (
        <div className="rounded-lg border border-zinc-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-zinc-800">
            Submit Shift Change Request (
            {isPpc
              ? 'PPC → Manager → HR → CEO/CIO'
              : isSupervisor
                ? 'Supervisor → PPC / Manager'
                : 'Manager → HR → CEO/CIO'}
            )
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
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {shifts.map((s) => {
              const activeCount = assignments.filter(
                (a) => a.shiftId === s.id && a.isActive,
              ).length;
              const pendingCount = requests.filter(
                (r) => r.requestedShiftId === s.id && r.status.startsWith('PENDING'),
              ).length;
              const isSelected = selectedApprovalShiftId === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    const next = isSelected ? null : s.id;
                    setSelectedApprovalShiftId(next);
                    if (next) setChangeReqShiftId(next);
                  }}
                  className={`rounded-lg border p-3.5 text-left transition ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50'
                      : 'border-zinc-200 bg-white hover:border-zinc-300'
                  }`}
                >
                  <div className="text-sm font-semibold text-zinc-900">
                    {s.name} ({s.startTime}–{s.endTime})
                  </div>
                  <div className="mt-1 text-xs text-zinc-600">
                    Assigned: {activeCount} | Pending Changes: {pendingCount}
                  </div>
                </button>
              );
            })}
          </div>

          {(isPpc || isSupervisor || isManager) && (
            <>
              {isPpc && selectedApprovalShiftId && (() => {
                const selectedShiftObj = shifts.find((s) => s.id === selectedApprovalShiftId);
                const activeShiftAsgs = assignments.filter(
                  (a) => a.isActive && a.shiftId === selectedApprovalShiftId,
                );
                const hasActiveGrantOnShift = editGrants.some(
                  (g) => g.shiftId === selectedApprovalShiftId && g.isActiveGrant,
                );
                const hasPendingSupOnShift = requests.some(
                  (o) =>
                    o.requestedShiftId === selectedApprovalShiftId &&
                    o.requestedByRole === 'SUPERVISOR' &&
                    o.status === 'PENDING_PPC',
                );
                const inHierarchyReq = requests.find(
                  (o) =>
                    o.requestedShiftId === selectedApprovalShiftId &&
                    ['PENDING_MANAGER', 'PENDING_HR', 'PENDING_EXECUTIVE'].includes(o.status),
                );
                const forwardBlocked =
                  activeShiftAsgs.length === 0 ||
                  hasActiveGrantOnShift ||
                  hasPendingSupOnShift ||
                  Boolean(inHierarchyReq);
                const blockReason = hasActiveGrantOnShift
                  ? 'Cannot forward this shift yet. Temporary Supervisor edit access is active.'
                  : hasPendingSupOnShift
                    ? 'Cannot forward this shift yet. A Supervisor change request is awaiting PPC review.'
                    : inHierarchyReq
                      ? `Already forwarded to hierarchy (${inHierarchyReq.status}).`
                      : activeShiftAsgs.length === 0
                        ? 'Assign employees to this shift before forwarding.'
                        : null;
                return (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-zinc-900">
                          {selectedShiftObj?.name} ({selectedShiftObj?.startTime}–{selectedShiftObj?.endTime}) — Changes &amp; Approval
                        </h3>
                        <p className="text-xs text-zinc-600">
                          Assigned employees: {activeShiftAsgs.length}
                          {activeShiftAsgs.length > 0
                            ? ` (${activeShiftAsgs.map((a) => `${a.employee?.employeeCode || a.employeeId} [${a.assignedByRole || 'SYSTEM'}]`).join(', ')})`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={forwardBlocked}
                        title={blockReason || 'Forward shift assignments to Department Manager'}
                        onClick={() =>
                          void ppcForwardShiftToManager(selectedApprovalShiftId)
                            .then(() => {
                              setSuccess('Forwarded shift workflow to Department Manager.');
                              return loadAll();
                            })
                            .catch((err: unknown) => {
                              const msg =
                                (err as { response?: { data?: { message?: string | string[] } }; message?: string })
                                  ?.response?.data?.message ||
                                (err as { message?: string })?.message ||
                                'Failed to forward to Department Manager';
                              setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
                            })
                        }
                        className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        Forward to Department Manager
                      </button>
                    </div>
                    {blockReason && (
                      <div className="text-xs font-medium text-amber-800">
                        {blockReason}
                      </div>
                    )}
                  </div>
                );
              })()}

            <div className="rounded-lg border border-zinc-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-800">
                  Submit Shift Change Request (
                  {isPpc
                    ? 'PPC → Dept Manager → HR → CEO/CIO'
                    : isSupervisor
                      ? 'Prod Sup → PPC / Dept Manager'
                      : 'Dept Manager → HR → CEO/CIO'}
                  )
                </h2>
                {selectedApprovalShiftId && (
                  <button
                    type="button"
                    onClick={() => setSelectedApprovalShiftId(null)}
                    className="text-xs text-indigo-600 hover:underline"
                  >
                    Show All Shifts
                  </button>
                )}
              </div>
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
                <label className="flex flex-col text-xs text-zinc-600">
                  Effective From
                  <input
                    type="date"
                    value={changeReqFrom}
                    onChange={(e) => setChangeReqFrom(e.target.value)}
                    className="mt-1 rounded border border-zinc-300 px-2.5 py-1.5 text-sm text-zinc-900"
                  />
                </label>
                <label className="flex flex-col text-xs text-zinc-600">
                  Effective To (Optional)
                  <input
                    type="date"
                    value={changeReqTo}
                    onChange={(e) => setChangeReqTo(e.target.value)}
                    className="mt-1 rounded border border-zinc-300 px-2.5 py-1.5 text-sm text-zinc-900"
                  />
                </label>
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
              <div className="max-h-44 overflow-y-auto rounded border border-zinc-200 divide-y divide-zinc-100">
                {employees
                  .filter((emp) => {
                    const q = changeReqSearch.trim().toLowerCase();
                    return (
                      !q ||
                      emp.employeeCode.toLowerCase().includes(q) ||
                      `${emp.firstName} ${emp.lastName}`.toLowerCase().includes(q)
                    );
                  })
                  .map((emp) => {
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
                          {currentAssign
                            ? `Assigned: ${currentAssign.shift.name} (${formatRoleShortform(currentAssign.assignedByRole)})`
                            : 'Unassigned'}
                        </span>
                      </label>
                    );
                  })}
              </div>
              <button
                type="button"
                disabled={submittingChangeReq}
                onClick={async () => {
                  setError(null);
                  setSuccess(null);
                  if (changeReqEmpIds.length === 0) {
                    setError('Select at least one employee.');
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
            </>
          )}

          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded bg-amber-100 px-2.5 py-1 font-medium text-amber-800">
              PPC → Manager: {requests.filter((r) => r.workflowKind === 'PPC_TO_MANAGER_HR_EXEC' && r.status === 'PENDING_MANAGER').length}
            </span>
            <span className="rounded bg-amber-100 px-2.5 py-1 font-medium text-amber-800">
              Supervisor → Manager: {requests.filter((r) => r.workflowKind === 'MANAGER_TO_HR_EXEC' && r.status === 'PENDING_MANAGER').length}
            </span>
            <span className="rounded bg-indigo-100 px-2.5 py-1 font-medium text-indigo-800">
              Supervisor → PPC: {requests.filter((r) => r.status === 'PENDING_PPC').length}
            </span>
            <span className="rounded bg-blue-100 px-2.5 py-1 font-medium text-blue-800">
              Awaiting HR: {requests.filter((r) => r.status === 'PENDING_HR').length}
            </span>
            <span className="rounded bg-purple-100 px-2.5 py-1 font-medium text-purple-800">
              Awaiting CEO/CIO: {requests.filter((r) => r.status === 'PENDING_EXECUTIVE').length}
            </span>
            <span className="rounded bg-zinc-100 px-2.5 py-1 font-medium text-zinc-700">
              Completed / Rejected: {requests.filter((r) => r.status === 'APPROVED' || r.status === 'REJECTED').length}
            </span>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white divide-y divide-zinc-200">
          {requests.length === 0 ? (
            <div className="p-6 text-sm text-zinc-500">No shift change requests.</div>
          ) : (
            requests
              .filter(
                (r) =>
                  !selectedApprovalShiftId ||
                  r.requestedShiftId === selectedApprovalShiftId,
              )
              .map((r) => (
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
                  {r.managerDecision && (
                    <div className="text-xs text-zinc-500">
                      Manager: {r.managerDecision} {r.managerRemarks ? `— ${r.managerRemarks}` : ''}
                    </div>
                  )}
                  {r.proposalVersions && r.proposalVersions.length > 1 && (
                    <div className="text-[11px] text-indigo-700 mt-0.5">
                      Versions: {r.proposalVersions.map((v) => `v${v.version} (${v.stage})`).join(' → ')}
                    </div>
                  )}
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
                  {isManager && r.status === 'PENDING_MANAGER' && (
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void managerReviewShiftChangeRequest(r.id, {
                              decision: 'APPROVED',
                            })
                              .then(() => {
                                setSuccess('Manager approved and forwarded proposal to HR.');
                                return loadAll();
                              })
                              .catch((err: unknown) => {
                                const msg =
                                  (err as { response?: { data?: { message?: string | string[] } }; message?: string })
                                    ?.response?.data?.message ||
                                  (err as { message?: string })?.message ||
                                  'Failed to approve proposal';
                                setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
                              })
                          }
                          className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white"
                        >
                          Approve / Forward to HR
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (adjustingReqId === r.id) {
                              setAdjustingReqId(null);
                            } else {
                              const versions = Array.isArray(r.proposalVersions) ? r.proposalVersions : [];
                              const latestVer = (versions[versions.length - 1] ?? {}) as Record<string, unknown>;
                              const latestShift = (latestVer.shiftId as string | undefined) || r.requestedShiftId;
                              const confirmedForShift = assignments
                                .filter((a) => a.isActive && a.shiftId === latestShift)
                                .map((a) => a.employeeId);
                              const initialProposed = Array.isArray(latestVer.proposedEmployeeIds)
                                ? (latestVer.proposedEmployeeIds as string[])
                                : Array.from(new Set([...confirmedForShift, r.employeeId]));
                              setAdjustingReqId(r.id);
                              setAdjustShiftId(latestShift);
                              setAdjustReason('');
                              setAdjustProposedEmployeeIds(initialProposed);
                              setAdjustAddedEmployeeIds(
                                Array.isArray(latestVer.addedEmployeeIds)
                                  ? (latestVer.addedEmployeeIds as string[])
                                  : [],
                              );
                              setAdjustRemovedEmployeeIds(
                                Array.isArray(latestVer.removedEmployeeIds)
                                  ? (latestVer.removedEmployeeIds as string[])
                                  : [],
                              );
                              setAdjustTransfers(
                                Array.isArray(latestVer.transferredEmployees)
                                  ? (latestVer.transferredEmployees as Array<{ employeeId: string; toShiftId: string }>)
                                  : [],
                              );
                              setAdjustAddEmpId('');
                            }
                          }}
                          className="rounded bg-amber-600 px-3 py-1 text-xs font-medium text-white"
                        >
                          {adjustingReqId === r.id ? 'Close Change Assignment' : 'Change Assignment'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (mgrRejectReqId === r.id) {
                              setMgrRejectReqId(null);
                            } else {
                              setMgrRejectReqId(r.id);
                              setMgrRejectReason('');
                            }
                          }}
                          className="rounded bg-red-600 px-3 py-1 text-xs font-medium text-white"
                        >
                          {mgrRejectReqId === r.id ? 'Cancel Reject' : 'Reject / Forward to HR'}
                        </button>
                      </div>

                      {mgrRejectReqId === r.id && (
                        <div className="flex flex-wrap items-center gap-2 rounded border border-red-200 bg-red-50 p-2 w-full">
                          <input
                            type="text"
                            placeholder="Mandatory Manager rejection reason (min 3 chars)..."
                            value={mgrRejectReason}
                            onChange={(e) => setMgrRejectReason(e.target.value)}
                            className="rounded border border-zinc-300 px-2 py-1 text-xs flex-1 min-w-52"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              if (mgrRejectReason.trim().length < 3) {
                                setError('Mandatory Manager rejection reason (min 3 chars) is required.');
                                return;
                              }
                              try {
                                await managerReviewShiftChangeRequest(r.id, {
                                  decision: 'REJECTED',
                                  remarks: mgrRejectReason.trim(),
                                });
                                setMgrRejectReqId(null);
                                setSuccess('Manager rejection recorded and forwarded to HR.');
                                await loadAll();
                              } catch (err: unknown) {
                                const msg =
                                  (err as { response?: { data?: { message?: string | string[] } }; message?: string })
                                    ?.response?.data?.message ||
                                  (err as { message?: string })?.message ||
                                  'Failed to reject proposal';
                                setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
                              }
                            }}
                            className="rounded bg-red-700 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            Confirm Reject & Forward to HR
                          </button>
                        </div>
                      )}

                      {adjustingReqId === r.id && (
                        <div className="w-full space-y-3 rounded border border-amber-200 bg-amber-50 p-3 text-left">
                          <div className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                            CHANGE ASSIGNMENT — PROPOSED CHANGES
                          </div>

                          {/* Part A — Current Confirmed Assignment (Read-Only) */}
                          <div className="rounded border border-zinc-200 bg-white p-2.5">
                            <div className="text-[11px] font-semibold text-zinc-700 mb-1">
                              Part A — Current Confirmed Assignment (Read-Only)
                            </div>
                            <div className="text-xs text-zinc-600 space-y-1">
                              {(() => {
                                const confirmedList = assignments.filter(
                                  (a) => a.isActive && (a.shiftId === r.requestedShiftId || a.employeeId === r.employeeId),
                                );
                                if (confirmedList.length === 0) {
                                  return (
                                    <div>
                                      {r.employee?.employeeCode} — {r.employee?.firstName} {r.employee?.lastName} (No active confirmed assignment)
                                    </div>
                                  );
                                }
                                return confirmedList.map((a) => (
                                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-1 last:border-0">
                                    <span>
                                      <strong>{a.employee?.employeeCode || a.employeeId}</strong> — {a.employee?.firstName} {a.employee?.lastName}
                                    </span>
                                    <span className="text-[11px] text-zinc-500">
                                      Shift: {a.shift?.name || a.shiftId} | From: {a.effectiveFrom?.slice(0, 10)}
                                      {a.effectiveTo ? ` To: ${a.effectiveTo.slice(0, 10)}` : ' (Open)'} | Origin: {a.assignedByRole || 'SYSTEM'}
                                    </span>
                                  </div>
                                ));
                              })()}
                            </div>
                          </div>

                          {/* Part B — Latest Proposed Assignment (Editable) */}
                          <div className="rounded border border-zinc-200 bg-white p-2.5 space-y-2">
                            <div className="text-[11px] font-semibold text-zinc-700">
                              Part B — Latest Proposed Assignment (Editable)
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="text-xs text-zinc-600">Target Shift:</label>
                              <select
                                value={adjustShiftId}
                                onChange={(e) => setAdjustShiftId(e.target.value)}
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
                            </div>

                            <div className="space-y-1">
                              {adjustProposedEmployeeIds.map((empId) => {
                                const emp = employees.find((e) => e.id === empId) || (r.employee?.id === empId ? r.employee : undefined);
                                const activeAsg = assignments.find((a) => a.isActive && a.employeeId === empId);
                                const transferEntry = adjustTransfers.find((t) => t.employeeId === empId);
                                return (
                                  <div key={empId} className="flex flex-wrap items-center justify-between gap-2 rounded bg-zinc-50 px-2 py-1 text-xs">
                                    <span>
                                      <strong>{emp?.employeeCode || empId}</strong> — {emp?.firstName} {emp?.lastName}
                                      <span className="ml-2 text-[11px] text-zinc-500">
                                        {activeAsg ? `Current: ${activeAsg.shift?.name || activeAsg.shiftId}` : 'Unassigned'}
                                      </span>
                                      {transferEntry && (
                                        <span className="ml-2 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] text-blue-800">
                                          Transfer → {shifts.find((s) => s.id === transferEntry.toShiftId)?.name || transferEntry.toShiftId}
                                        </span>
                                      )}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <select
                                        value={transferEntry?.toShiftId || ''}
                                        onChange={(e) => {
                                          const toShiftId = e.target.value;
                                          if (!toShiftId) {
                                            setAdjustTransfers((prev) => prev.filter((t) => t.employeeId !== empId));
                                          } else {
                                            setAdjustTransfers((prev) => [
                                              ...prev.filter((t) => t.employeeId !== empId),
                                              { employeeId: empId, toShiftId },
                                            ]);
                                          }
                                        }}
                                        className="rounded border border-zinc-300 px-1.5 py-0.5 text-[11px]"
                                      >
                                        <option value="">Transfer to shift...</option>
                                        {shifts
                                          .filter((s) => s.isActive && s.id !== adjustShiftId)
                                          .map((s) => (
                                            <option key={s.id} value={s.id}>
                                              Transfer → {s.name}
                                            </option>
                                          ))}
                                      </select>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAdjustProposedEmployeeIds((prev) => prev.filter((id) => id !== empId));
                                          setAdjustRemovedEmployeeIds((prev) => Array.from(new Set([...prev, empId])));
                                          setAdjustAddedEmployeeIds((prev) => prev.filter((id) => id !== empId));
                                          setAdjustTransfers((prev) => prev.filter((t) => t.employeeId !== empId));
                                        }}
                                        className="rounded bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-700"
                                      >
                                        Remove
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <select
                                value={adjustAddEmpId}
                                onChange={(e) => setAdjustAddEmpId(e.target.value)}
                                className="rounded border border-zinc-300 px-2 py-1 text-xs flex-1 min-w-56"
                              >
                                <option value="">Add eligible employee to proposal...</option>
                                {employees
                                  .filter((e) => !adjustProposedEmployeeIds.includes(e.id))
                                  .map((e) => {
                                    const activeAsg = assignments.find((a) => a.isActive && a.employeeId === e.id);
                                    const statusLabel = activeAsg
                                      ? `Assigned (${activeAsg.shift?.name || activeAsg.shiftId})`
                                      : 'Unassigned';
                                    return (
                                      <option key={e.id} value={e.id}>
                                        {e.employeeCode} — {e.firstName} {e.lastName} [{statusLabel}]
                                      </option>
                                    );
                                  })}
                              </select>
                              <button
                                type="button"
                                disabled={!adjustAddEmpId}
                                onClick={() => {
                                  if (!adjustAddEmpId) return;
                                  setAdjustProposedEmployeeIds((prev) => Array.from(new Set([...prev, adjustAddEmpId])));
                                  setAdjustAddedEmployeeIds((prev) => Array.from(new Set([...prev, adjustAddEmpId])));
                                  setAdjustRemovedEmployeeIds((prev) => prev.filter((id) => id !== adjustAddEmpId));
                                  setAdjustAddEmpId('');
                                }}
                                className="rounded bg-zinc-800 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                              >
                                Add Employee
                              </button>
                            </div>
                          </div>

                          {/* Part C — Manager Adjustment Reason & Save */}
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              placeholder="Part C — Mandatory Manager adjustment reason (min 3 chars)..."
                              value={adjustReason}
                              onChange={(e) => setAdjustReason(e.target.value)}
                              className="rounded border border-zinc-300 px-2 py-1 text-xs flex-1 min-w-56"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                setError(null);
                                if (adjustReason.trim().length < 3) {
                                  setError('Mandatory adjustment reason (min 3 chars) is required.');
                                  return;
                                }
                                try {
                                  await saveShiftProposalAdjustment(r.id, {
                                    modifiedShiftId: adjustShiftId,
                                    proposedEmployeeIds: adjustProposedEmployeeIds,
                                    addedEmployeeIds: adjustAddedEmployeeIds,
                                    removedEmployeeIds: adjustRemovedEmployeeIds,
                                    transferredEmployees: adjustTransfers,
                                    reason: adjustReason.trim(),
                                  });
                                  setAdjustingReqId(null);
                                  setSuccess('Saved new Manager proposal version. Review and click Approve / Forward to HR or Reject / Forward to HR when ready.');
                                  await loadAll();
                                } catch (err: unknown) {
                                  const msg =
                                    (err as { response?: { data?: { message?: string | string[] } }; message?: string })
                                      ?.response?.data?.message ||
                                    (err as { message?: string })?.message ||
                                    'Failed to save proposal adjustment';
                                  setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
                                }
                              }}
                              className="rounded bg-emerald-700 px-3 py-1 text-xs font-medium text-white"
                            >
                              Save Adjustment
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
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
                        {(() => {
                          const hasActiveGrantOnShift = editGrants.some(
                            (g) => g.shiftId === r.requestedShiftId && g.isActiveGrant,
                          );
                          const hasOtherPendingSupOnShift = requests.some(
                            (o) =>
                              o.id !== r.id &&
                              o.requestedShiftId === r.requestedShiftId &&
                              o.requestedByRole === 'SUPERVISOR' &&
                              o.status === 'PENDING_PPC',
                          );
                          const forwardDisabled =
                            hasActiveGrantOnShift || hasOtherPendingSupOnShift;
                          return (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={forwardDisabled}
                                title={
                                  hasActiveGrantOnShift
                                    ? 'Cannot forward this shift yet. Temporary Supervisor edit access is active.'
                                    : hasOtherPendingSupOnShift
                                      ? 'Cannot forward this shift yet. Another Supervisor change request for this shift is awaiting PPC review.'
                                      : 'Forward to Department Manager'
                                }
                                onClick={() =>
                                  void ppcForwardToManager(r.id)
                                    .then(() => {
                                      setSuccess('Forwarded to Department Manager.');
                                      return loadAll();
                                    })
                                    .catch((err: unknown) => {
                                      const msg =
                                        (err as { response?: { data?: { message?: string | string[] } }; message?: string })
                                          ?.response?.data?.message ||
                                        (err as { message?: string })?.message ||
                                        'Failed to forward to Department Manager';
                                      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
                                    })
                                }
                                className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                              >
                                Forward to Department Manager
                              </button>
                              {forwardDisabled && (
                                <span className="text-[11px] text-amber-700">
                                  {hasActiveGrantOnShift
                                    ? 'Blocked: temporary Supervisor edit access active'
                                    : 'Blocked: another Supervisor request pending for this shift'}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        {r.requestedBy?.id && (
                          <button
                            type="button"
                            onClick={() => {
                              if (grantReqId === r.id) {
                                setGrantReqId(null);
                              } else {
                                setGrantReqId(r.id);
                                setGrantTask('Revise shift assignment proposal');
                                setGrantReason('');
                                setGrantExpiry('');
                              }
                            }}
                            className="rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white"
                          >
                            {grantReqId === r.id ? 'Cancel Grant' : 'Enable Supervisor Edit Access'}
                          </button>
                        )}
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
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex gap-2">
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
                          onClick={() => {
                            if (adjustingReqId === r.id) {
                              setAdjustingReqId(null);
                            } else {
                              setAdjustingReqId(r.id);
                              setAdjustShiftId(
                                r.proposalVersions?.[r.proposalVersions.length - 1]?.shiftId ??
                                  r.requestedShiftId,
                              );
                              setAdjustReason('');
                            }
                          }}
                          className="rounded bg-amber-600 px-3 py-1 text-xs font-medium text-white"
                        >
                          {adjustingReqId === r.id ? 'Cancel' : 'Adjust & Approve'}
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
                      </div>
                      {adjustingReqId === r.id && (
                        <div className="flex flex-wrap items-center gap-2 rounded border border-amber-200 bg-amber-50 p-2">
                          <select
                            value={adjustShiftId}
                            onChange={(e) => setAdjustShiftId(e.target.value)}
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
                            placeholder="Mandatory adjustment reason..."
                            value={adjustReason}
                            onChange={(e) => setAdjustReason(e.target.value)}
                            className="rounded border border-zinc-300 px-2 py-1 text-xs w-52"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              if (adjustReason.trim().length < 3) {
                                setError('Mandatory adjustment reason (min 3 chars) is required.');
                                return;
                              }
                              await reviewShiftChangeRequest(r.id, 'hr', 'approve', undefined, {
                                modifiedShiftId: adjustShiftId,
                                modificationReason: adjustReason.trim(),
                              });
                              setAdjustingReqId(null);
                              await loadAll();
                            }}
                            className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            Confirm HR Adjustment
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {isExec && r.status === 'PENDING_EXECUTIVE' && (
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex gap-2">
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
                          onClick={() => {
                            if (adjustingReqId === r.id) {
                              setAdjustingReqId(null);
                            } else {
                              setAdjustingReqId(r.id);
                              setAdjustShiftId(
                                r.proposalVersions?.[r.proposalVersions.length - 1]?.shiftId ??
                                  r.requestedShiftId,
                              );
                              setAdjustReason('');
                            }
                          }}
                          className="rounded bg-amber-600 px-3 py-1 text-xs font-medium text-white"
                        >
                          {adjustingReqId === r.id ? 'Cancel' : 'Adjust & Final Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (execRejectReqId === r.id) {
                              setExecRejectReqId(null);
                            } else {
                              setExecRejectReqId(r.id);
                              setExecRejectReason('');
                            }
                          }}
                          className="rounded bg-red-600 px-3 py-1 text-xs font-medium text-white"
                        >
                          {execRejectReqId === r.id ? 'Cancel Reject' : 'Final Reject'}
                        </button>
                      </div>
                      {execRejectReqId === r.id && (
                        <div className="flex flex-wrap items-center gap-2 rounded border border-red-200 bg-red-50 p-2">
                          <input
                            type="text"
                            placeholder="Mandatory rejection reason (min 3 chars)..."
                            value={execRejectReason}
                            onChange={(e) => setExecRejectReason(e.target.value)}
                            className="rounded border border-zinc-300 px-2 py-1 text-xs w-56"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              if (execRejectReason.trim().length < 3) {
                                setError('Mandatory rejection reason (min 3 chars) is required.');
                                return;
                              }
                              await reviewShiftChangeRequest(
                                r.id,
                                'executive',
                                'reject',
                                execRejectReason.trim(),
                              );
                              setExecRejectReqId(null);
                              await loadAll();
                            }}
                            className="rounded bg-red-700 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            Confirm Final Reject
                          </button>
                        </div>
                      )}
                      {adjustingReqId === r.id && (
                        <div className="flex flex-wrap items-center gap-2 rounded border border-amber-200 bg-amber-50 p-2">
                          <select
                            value={adjustShiftId}
                            onChange={(e) => setAdjustShiftId(e.target.value)}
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
                            placeholder="Mandatory adjustment reason..."
                            value={adjustReason}
                            onChange={(e) => setAdjustReason(e.target.value)}
                            className="rounded border border-zinc-300 px-2 py-1 text-xs w-52"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              if (adjustReason.trim().length < 3) {
                                setError('Mandatory adjustment reason (min 3 chars) is required.');
                                return;
                              }
                              await reviewShiftChangeRequest(r.id, 'executive', 'approve', undefined, {
                                modifiedShiftId: adjustShiftId,
                                modificationReason: adjustReason.trim(),
                              });
                              setAdjustingReqId(null);
                              await loadAll();
                            }}
                            className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            Confirm Final Adjustment
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {isPpc && r.status === 'REJECTED' && (
                    <div className="flex flex-col items-end gap-2">
                      <span className="rounded bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                        PPC Action Required (Rejected)
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (ppcResubmitReqId === r.id) {
                              setPpcResubmitReqId(null);
                            } else {
                              setPpcResubmitReqId(r.id);
                              setPpcResubmitShiftId(r.requestedShiftId);
                              setPpcResubmitReason('');
                            }
                          }}
                          className="rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white"
                        >
                          {ppcResubmitReqId === r.id ? 'Cancel' : 'PPC Reassign & Resubmit'}
                        </button>
                        {(() => {
                          const hasActiveGrantOnShift = editGrants.some(
                            (g) => g.shiftId === r.requestedShiftId && g.isActiveGrant,
                          );
                          const hasOtherPendingSupOnShift = requests.some(
                            (o) =>
                              o.id !== r.id &&
                              o.requestedShiftId === r.requestedShiftId &&
                              o.requestedByRole === 'SUPERVISOR' &&
                              o.status === 'PENDING_PPC',
                          );
                          const forwardDisabled =
                            hasActiveGrantOnShift || hasOtherPendingSupOnShift;
                          return (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={forwardDisabled}
                                title={
                                  hasActiveGrantOnShift
                                    ? 'Cannot forward this shift yet. Temporary Supervisor edit access is active.'
                                    : hasOtherPendingSupOnShift
                                      ? 'Cannot forward this shift yet. Another Supervisor change request for this shift is awaiting PPC review.'
                                      : 'Forward to Department Manager'
                                }
                                onClick={() =>
                                  void ppcForwardToManager(r.id)
                                    .then(() => {
                                      setSuccess('Forwarded to Department Manager.');
                                      return loadAll();
                                    })
                                    .catch((err: unknown) => {
                                      const msg =
                                        (err as { response?: { data?: { message?: string | string[] } }; message?: string })
                                          ?.response?.data?.message ||
                                        (err as { message?: string })?.message ||
                                        'Failed to forward to Department Manager';
                                      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
                                    })
                                }
                                className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                              >
                                Forward to Department Manager
                              </button>
                              {forwardDisabled && (
                                <span className="text-[11px] text-amber-700">
                                  {hasActiveGrantOnShift
                                    ? 'Blocked: temporary Supervisor edit access active'
                                    : 'Blocked: another Supervisor request pending for this shift'}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        {r.requestedBy?.id && (
                          <button
                            type="button"
                            onClick={() => {
                              if (grantReqId === r.id) {
                                setGrantReqId(null);
                              } else {
                                setGrantReqId(r.id);
                                setGrantTask('Revise rejected shift assignment');
                                setGrantReason('');
                                setGrantExpiry('');
                              }
                            }}
                            className="rounded bg-amber-600 px-3 py-1 text-xs font-medium text-white"
                          >
                            {grantReqId === r.id ? 'Cancel Grant' : 'Enable Supervisor Edit Access'}
                          </button>
                        )}
                      </div>
                      {ppcResubmitReqId === r.id && (
                        <div className="flex flex-wrap items-center gap-2 rounded border border-indigo-200 bg-indigo-50 p-2">
                          <select
                            value={ppcResubmitShiftId}
                            onChange={(e) => setPpcResubmitShiftId(e.target.value)}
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
                            placeholder="Mandatory explanation..."
                            value={ppcResubmitReason}
                            onChange={(e) => setPpcResubmitReason(e.target.value)}
                            className="rounded border border-zinc-300 px-2 py-1 text-xs w-52"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              if (ppcResubmitReason.trim().length < 3) {
                                setError('Mandatory explanation (min 3 chars) is required.');
                                return;
                              }
                              await ppcResubmitRejectedRequest(r.id, {
                                modifiedShiftId: ppcResubmitShiftId,
                                reason: ppcResubmitReason.trim(),
                              });
                              setPpcResubmitReqId(null);
                              setSuccess('Revised proposal resubmitted to Dept Manager → HR → CEO/CIO.');
                              await loadAll();
                            }}
                            className="rounded bg-indigo-700 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            Submit to Manager
                          </button>
                        </div>
                      )}
                      {grantReqId === r.id && r.requestedBy?.id && (
                        <div className="flex flex-wrap items-center gap-2 rounded border border-amber-200 bg-amber-50 p-2">
                          <input
                            type="text"
                            placeholder="Permitted task..."
                            value={grantTask}
                            onChange={(e) => setGrantTask(e.target.value)}
                            className="rounded border border-zinc-300 px-2 py-1 text-xs w-44"
                          />
                          <input
                            type="text"
                            placeholder="Reason for enabling access..."
                            value={grantReason}
                            onChange={(e) => setGrantReason(e.target.value)}
                            className="rounded border border-zinc-300 px-2 py-1 text-xs w-48"
                          />
                          <input
                            type="datetime-local"
                            value={grantExpiry}
                            onChange={(e) => setGrantExpiry(e.target.value)}
                            className="rounded border border-zinc-300 px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              if (grantReason.trim().length < 3 || !grantTask.trim()) {
                                setError('Permitted task and mandatory reason (min 3 chars) are required.');
                                return;
                              }
                              await enableSupervisorEditAccess(r.id, {
                                supervisorUserId: r.requestedBy!.id,
                                permittedTask: grantTask.trim(),
                                reason: grantReason.trim(),
                                expiresAt: grantExpiry ? new Date(grantExpiry).toISOString() : undefined,
                              });
                              setGrantReqId(null);
                              setSuccess('Temporary Supervisor edit access enabled.');
                              await loadAll();
                            }}
                            className="rounded bg-amber-700 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            Grant Access
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {isSupervisor &&
                    (r.status === 'REJECTED' || r.status === 'PENDING_PPC') &&
                    (() => {
                      const activeGrant = editGrants.find(
                        (g) => g.requestId === r.id && g.isActiveGrant,
                      );
                      if (!activeGrant) return null;
                      return (
                        <div className="flex flex-col items-end gap-2">
                          <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            Temporary Edit Access: {activeGrant.permittedTask}
                            {activeGrant.expiresAt
                              ? ` (Expires: ${new Date(activeGrant.expiresAt).toLocaleString()})`
                              : ' (Single-use)'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (supResubmitReqId === r.id) {
                                setSupResubmitReqId(null);
                              } else {
                                setSupResubmitReqId(r.id);
                                setSupResubmitShiftId(r.requestedShiftId);
                                setSupResubmitReason('');
                              }
                            }}
                            className="rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white"
                          >
                            {supResubmitReqId === r.id ? 'Cancel Edit' : 'Edit Assignment'}
                          </button>
                          {supResubmitReqId === r.id && (
                            <div className="flex flex-wrap items-center gap-2 rounded border border-indigo-200 bg-indigo-50 p-2">
                              <select
                                value={supResubmitShiftId}
                                onChange={(e) => setSupResubmitShiftId(e.target.value)}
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
                                placeholder="Mandatory explanation..."
                                value={supResubmitReason}
                                onChange={(e) => setSupResubmitReason(e.target.value)}
                                className="rounded border border-zinc-300 px-2 py-1 text-xs w-52"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  setError(null);
                                  if (supResubmitReason.trim().length < 3) {
                                    setError('Mandatory explanation (min 3 chars) is required.');
                                    return;
                                  }
                                  await supervisorResubmitRejectedRequest(r.id, {
                                    modifiedShiftId: supResubmitShiftId,
                                    reason: supResubmitReason.trim(),
                                  });
                                  setSupResubmitReqId(null);
                                  setSuccess('Revised proposal sent to PPC for review.');
                                  await loadAll();
                                }}
                                className="rounded bg-indigo-700 px-2.5 py-1 text-xs font-medium text-white"
                              >
                                Send to PPC
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                </div>
              </div>
            ))
          )}
          </div>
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
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {shifts.map((s) => {
              const shiftAssigns = assignments.filter((a) => a.shiftId === s.id);
              const ppcInitialCount = shiftAssigns.filter(
                (a) => a.assignedByRole === 'PPC',
              ).length;
              const approvedChanges = requests.filter(
                (r) => r.requestedShiftId === s.id && r.status === 'APPROVED',
              ).length;
              const pendingChanges = requests.filter(
                (r) =>
                  r.requestedShiftId === s.id &&
                  r.status !== 'APPROVED' &&
                  r.status !== 'REJECTED',
              ).length;
              const isSelected = selectedHistoryShiftId === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    setSelectedHistoryShiftId(isSelected ? null : s.id)
                  }
                  className={`rounded-lg border p-4 text-left transition ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50'
                      : 'border-zinc-200 bg-white hover:border-zinc-300'
                  }`}
                >
                  <div className="text-sm font-semibold text-zinc-900">
                    {s.name} ({s.startTime}–{s.endTime})
                  </div>
                  <div className="mt-1 text-xs text-zinc-600 space-y-0.5">
                    <div>Original PPC assignments: {ppcInitialCount}</div>
                    <div>Approved changes: {approvedChanges}</div>
                    <div>Pending changes: {pendingChanges}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {selectedHistoryShiftId && (
            <div className="rounded-lg border border-indigo-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900">
                  Shift Timeline:{' '}
                  {shifts.find((s) => s.id === selectedHistoryShiftId)?.name}
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedHistoryShiftId(null)}
                  className="text-xs text-zinc-500 hover:text-zinc-800"
                >
                  Close
                </button>
              </div>
              <div className="space-y-2 text-xs">
                <div className="font-medium text-zinc-700">
                  Current & Original Assignments
                </div>
                {assignments
                  .filter((a) => a.shiftId === selectedHistoryShiftId)
                  .map((a) => (
                    <div
                      key={a.id}
                      className="flex justify-between rounded border border-zinc-100 bg-zinc-50 px-3 py-1.5"
                    >
                      <span>
                        {a.employee?.employeeCode} — {a.employee?.firstName}{' '}
                        {a.employee?.lastName} ({a.assignedByRole})
                      </span>
                      <span>
                        {a.effectiveFrom.slice(0, 10)}{' '}
                        {a.isActive ? '• Active' : '• Ended'}
                      </span>
                    </div>
                  ))}
                <div className="font-medium text-zinc-700 pt-2">
                  Change Requests & Approvals
                </div>
                {requests
                  .filter((r) => r.requestedShiftId === selectedHistoryShiftId)
                  .map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-100 bg-zinc-50 px-3 py-1.5"
                    >
                      <div>
                        <div>
                          {r.employee?.employeeCode} — {r.reason}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          Requested by: {formatRoleShortform(r.requestedBy?.category ?? r.requestedByRole)}
                          {r.managerDecision ? ` | Dept Manager: ${r.managerDecision}` : ''}
                          {r.hrReviewedBy ? ` | HR: ${formatRoleShortform(r.hrReviewedBy.category)}` : ''}
                          {r.finalReviewedBy ? ` | Final: ${formatRoleShortform(r.finalReviewedBy.category)}` : ''}
                          {r.proposalVersions && r.proposalVersions.length > 0
                            ? ` | Versions: ${r.proposalVersions
                                .map((v) => `v${v.version}: ${formatRoleShortform(v.stage)}`)
                                .join(' → ')}`
                            : ''}
                        </div>
                      </div>
                      <span className="font-medium">{r.status}</span>
                    </div>
                  ))}
              </div>
            </div>
          )}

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
        </div>
      )}
      {deactivationConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="shift-deactivate-warning-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-5 shadow-xl space-y-4">
            <div className="space-y-1">
              <h3
                id="shift-deactivate-warning-title"
                className="text-base font-semibold text-zinc-900"
              >
                Confirm Shift Deactivation
              </h3>
              <p className="text-xs text-zinc-600">
                Shift:{' '}
                <span className="font-semibold text-zinc-900">
                  {deactivationConfirm.shiftCode} — {deactivationConfirm.shiftName}
                </span>
              </p>
            </div>

            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 space-y-1.5">
              <p className="font-medium">
                This shift has {deactivationConfirm.affectedEmployeeCount} affected{' '}
                {deactivationConfirm.affectedEmployeeCount === 1
                  ? 'employee'
                  : 'employees'}{' '}
                with active assignments:
              </p>
              <ul className="list-disc pl-5 space-y-0.5 text-amber-900">
                <li>
                  Current assignments: {deactivationConfirm.currentCount}
                </li>
                <li>
                  Future assignments: {deactivationConfirm.futureCount}
                </li>
              </ul>
              <p className="pt-1 text-amber-900">
                Existing assignment records will remain intact as historical records,
                but future Attendance punches for these employees will no longer
                resolve against this inactive shift until they receive a valid
                replacement assignment.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={confirmingDeactivation}
                onClick={() => setDeactivationConfirm(null)}
                className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmingDeactivation}
                onClick={() => {
                  setConfirmingDeactivation(true);
                  void executeShiftUpdate(
                    deactivationConfirm.shiftId,
                    {
                      ...deactivationConfirm.pendingPayload,
                      isActive: false,
                      confirmDeactivation: true,
                    },
                    deactivationConfirm.fromEditModal,
                  ).finally(() => setConfirmingDeactivation(false));
                }}
                className="rounded-md bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {confirmingDeactivation
                  ? 'Deactivating...'
                  : 'Confirm Deactivation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
