import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Clock, UserPlus, X } from 'lucide-react';
import { extractApiErrorMessage } from '../../../api/client';
import { overtimeApi, type OvertimeRequestRecord } from '../../../api/overtime';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { OvertimeRequestDetailModal } from '../../../components/overtime/OvertimeRequestDetailModal';
import { useAuth } from '../../../context/AuthContext';

export function SupervisorOvertimePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OvertimeRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReq, setSelectedReq] =
    useState<OvertimeRequestRecord | null>(null);
  const [assignTarget, setAssignTarget] =
    useState<OvertimeRequestRecord | null>(null);
  const [eligibleEmployees, setEligibleEmployees] = useState<
    Array<{ id: string; employeeCode: string; fullName: string }>
  >([]);
  const [loadingEmployees, setLoadingEmployees] = useState(false);
  const [empLoadStatus, setEmpLoadStatus] = useState<
    'idle' | 'ok' | 'no_employees' | 'none_eligible' | 'error'
  >('idle');
  const [empLoadError, setEmpLoadError] = useState<string | null>(null);
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [assignReason, setAssignReason] = useState('');
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [jobName, setJobName] = useState('');
  const [workDescription, setWorkDescription] = useState('');
  const [jobCode, setJobCode] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [otReason, setOtReason] = useState('');
  const [otDate, setOtDate] = useState('');
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('20:00');
  const [emergencyEmpIds, setEmergencyEmpIds] = useState<string[]>([]);
  const [supervisorEmps, setSupervisorEmps] = useState<
    Array<{
      id: string;
      employeeCode: string;
      fullName: string;
      eligible: boolean;
    }>
  >([]);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [res, deptRes, empRes] = await Promise.all([
        overtimeApi.listRequests(),
        overtimeApi.getSupervisorDepartment().catch(() => null),
        overtimeApi.getSupervisorEmployees().catch(() => null),
      ]);
      setRequests(res.data);
      if (deptRes?.data) {
        setDepartmentId(deptRes.data.departmentId);
        setDepartmentName(deptRes.data.departmentName);
      }
      if (empRes?.data) {
        setSupervisorEmps(empRes.data.filter((e) => e.eligible));
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load Supervisor OT requests'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData();
  }, [authLoading, user, loadData]);

  const handleCreateEmergency = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await overtimeApi.createEmergency({
        jobName,
        workDescription,
        jobCode: jobCode || undefined,
        departmentId,
        reason: otReason,
        otDate,
        startTime,
        endTime,
        employeeIds: emergencyEmpIds,
      });
      setJobName('');
      setWorkDescription('');
      setOtReason('');
      setEmergencyEmpIds([]);
      void loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to create Emergency OT'));
    }
  };

  const openAssignModal = async (req: OvertimeRequestRecord) => {
    setAssignTarget(req);
    setSelectedEmpIds(req.assignments?.map((a) => a.employeeId) ?? []);
    setAssignReason('');
    setError(null);
    setSuccessMsg(null);
    setEmpLoadStatus('idle');
    setEmpLoadError(null);
    setLoadingEmployees(true);
    try {
      const empRes = await overtimeApi.getSupervisorEmployees();
      const list = Array.isArray(empRes.data) ? empRes.data : [];
      if (list.length === 0) {
        setEligibleEmployees([]);
        setEmpLoadStatus('no_employees');
        return;
      }
      const eligible = list.filter((emp) => emp.eligible);
      setEligibleEmployees(eligible);
      setEmpLoadStatus(eligible.length === 0 ? 'none_eligible' : 'ok');
    } catch (err) {
      setEligibleEmployees([]);
      setEmpLoadStatus('error');
      setEmpLoadError(
        extractApiErrorMessage(err, 'Failed to load assigned employees'),
      );
    } finally {
      setLoadingEmployees(false);
    }
  };

  const toggleEmployeeSelection = (empId: string) => {
    setSelectedEmpIds((prev) =>
      prev.includes(empId)
        ? prev.filter((id) => id !== empId)
        : [...prev, empId],
    );
  };

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignTarget) return;
    setAssignSubmitting(true);
    setError(null);
    try {
      await overtimeApi.assignEmployees(
        assignTarget.id,
        selectedEmpIds,
        assignReason.trim() || undefined,
      );
      setSuccessMsg(
        `Assigned ${selectedEmpIds.length} employee(s) to "${assignTarget.jobName}".`,
      );
      setAssignTarget(null);
      void loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to assign employees'));
    } finally {
      setAssignSubmitting(false);
    }
  };

  if (authLoading) return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  if (!user) return null;

  const pendingAssignments = requests.filter(
    (r) =>
      r.type === 'PLANNED' &&
      (r.status === 'PENDING_APPROVAL' ||
        r.status === 'RETURNED_TO_SUPERVISOR') &&
      (!r.supervisorUserId ||
        r.supervisorUserId === user.id ||
        r.supervisorUserId === user.username),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#182230]">
          Supervisor Overtime Operations
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Assign eligible employees to Planned OT and submit Emergency OT
          requests.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-[#0F766E]/30 bg-[#0F766E]/10 p-3 text-sm text-[#0F766E]">
          {successMsg}
        </div>
      )}

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Pending Employee Assignment ({pendingAssignments.length})
        </h2>
        {loading ? (
          <p className="py-4 text-center text-sm text-[#64748B]">Loading…</p>
        ) : pendingAssignments.length === 0 ? (
          <p className="py-4 text-center text-sm text-[#64748B]">
            No Planned OT requests awaiting employee assignment.
          </p>
        ) : (
          <div className="space-y-3">
            {pendingAssignments.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF0] p-4"
              >
                <div>
                  <p className="text-base font-semibold text-[#182230]">
                    {r.jobName}
                  </p>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Reason: {r.reason}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-[#64748B]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {r.otDate.slice(0, 10)} • {r.startTime} → {r.endTime} •
                    Required: {r.requiredEmployees} • Assigned:{' '}
                    {r.assignments?.length ?? 0}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.status} />
                  <button
                    type="button"
                    onClick={() => void openAssignModal(r)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Assign Employees
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </EnterpriseCard>

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Create Emergency OT Request
        </h2>
        <form onSubmit={handleCreateEmergency} className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Job / Work Name *
            </label>
            <input
              type="text"
              required
              value={jobName}
              onChange={(e) => setJobName(e.target.value)}
              placeholder="Job / Work Name"
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Job Code (optional)
            </label>
            <input
              type="text"
              value={jobCode}
              onChange={(e) => setJobCode(e.target.value)}
              placeholder="Job Code (optional)"
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Department
            </label>
            <input
              type="text"
              readOnly
              value={departmentName || 'Loading department…'}
              placeholder="Department"
              className="w-full rounded-[10px] border border-[#E5EAF0] bg-slate-50 px-3 py-2 text-sm text-[#64748B]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              OT Date *
            </label>
            <input
              type="date"
              required
              value={otDate}
              onChange={(e) => setOtDate(e.target.value)}
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Start Time *
            </label>
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              End Time *
            </label>
            <input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <p className="mb-1 text-xs font-medium text-[#182230]">
              Eligible Employees ({emergencyEmpIds.length} selected)
            </p>
            {supervisorEmps.length === 0 ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                No OT-eligible employees assigned to you.
              </p>
            ) : (
              <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-[10px] border border-[#E5EAF0] p-2.5">
                {supervisorEmps.map((emp) => (
                  <label
                    key={emp.id}
                    className="flex cursor-pointer items-center gap-2 text-xs text-[#182230]"
                  >
                    <input
                      type="checkbox"
                      checked={emergencyEmpIds.includes(emp.id)}
                      onChange={() =>
                        setEmergencyEmpIds((prev) =>
                          prev.includes(emp.id)
                            ? prev.filter((x) => x !== emp.id)
                            : [...prev, emp.id],
                        )
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>
                      {emp.fullName} ({emp.employeeCode})
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Work Description *
            </label>
            <input
              type="text"
              required
              value={workDescription}
              onChange={(e) => setWorkDescription(e.target.value)}
              placeholder="Work Description"
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Emergency Reason *
            </label>
            <input
              type="text"
              required
              value={otReason}
              onChange={(e) => setOtReason(e.target.value)}
              placeholder="Emergency Reason"
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-[10px] bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white sm:col-span-2 sm:w-fit"
          >
            Submit Emergency OT
          </button>
        </form>
      </EnterpriseCard>

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Team OT Requests ({requests.length})
        </h2>
        {loading ? (
          <p className="py-6 text-center text-sm text-[#64748B]">Loading…</p>
        ) : requests.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#64748B]">No OT requests found.</p>
        ) : (
          <div className="space-y-3">
            {requests.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF0] p-4"
              >
                <div>
                  <p className="text-base font-semibold text-[#182230]">
                    {r.jobName} ({r.type})
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-[#64748B]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {r.otDate.slice(0, 10)} • {r.startTime} → {r.endTime}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.status} />
                  <button
                    type="button"
                    onClick={() => setSelectedReq(r)}
                    className="min-h-[36px] rounded-lg border border-[#E5EAF0] bg-white px-3 py-1 text-xs font-semibold text-[#182230] hover:bg-slate-50"
                  >
                    Details
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </EnterpriseCard>

      <OvertimeRequestDetailModal
        request={selectedReq}
        userCategory={user.category}
        onClose={() => setSelectedReq(null)}
        onUpdated={() => void loadData()}
      />

      {assignTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#E5EAF0] pb-3">
              <div>
                <h2 className="text-lg font-semibold text-[#182230]">
                  Assign Employees — {assignTarget.jobName}
                </h2>
                <p className="text-xs text-[#64748B]">
                  Required headcount: {assignTarget.requiredEmployees} •
                  Selected: {selectedEmpIds.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close assignment modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAssignSubmit} className="space-y-4">
              {loadingEmployees ? (
                <p className="py-4 text-center text-sm text-[#64748B]">
                  Loading eligible employees…
                </p>
              ) : empLoadStatus === 'error' ? (
                <p className="rounded-lg border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-xs text-[#D84B50]">
                  {empLoadError ?? 'Failed to load employees or eligibility.'}
                </p>
              ) : empLoadStatus === 'no_employees' ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  No employees found under your supervision.
                </p>
              ) : eligibleEmployees.length === 0 ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Employees exist, but none are currently marked OT Eligible by
                  HR/Executive.
                </p>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-[#E5EAF0] p-3">
                  {eligibleEmployees.map((emp) => (
                    <label
                      key={emp.id}
                      className="flex cursor-pointer items-center gap-2.5 text-sm text-[#182230]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedEmpIds.includes(emp.id)}
                        onChange={() => toggleEmployeeSelection(emp.id)}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      <span>
                        {emp.fullName} ({emp.employeeCode})
                      </span>
                    </label>
                  ))}
                </div>
              )}

              <input
                type="text"
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder="Assignment / Reassignment Reason (optional)"
                className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
              />

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAssignTarget(null)}
                  className="rounded-[10px] border border-[#E5EAF0] px-4 py-2 text-xs font-semibold text-[#182230]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={assignSubmitting || selectedEmpIds.length === 0}
                  className="rounded-[10px] bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {assignSubmitting ? 'Submitting…' : 'Submit Assignments'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
