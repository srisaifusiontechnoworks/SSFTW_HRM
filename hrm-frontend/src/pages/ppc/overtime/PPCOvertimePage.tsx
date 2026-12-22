import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Clock } from 'lucide-react';
import { extractApiErrorMessage } from '../../../api/client';
import { overtimeApi, type OvertimeRequestRecord } from '../../../api/overtime';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { OvertimeRequestCard } from '../../../components/overtime/OvertimeRequestCard';
import { OvertimeRequestDetailModal } from '../../../components/overtime/OvertimeRequestDetailModal';
import { useAuth } from '../../../context/AuthContext';

export function PPCOvertimePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OvertimeRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReq, setSelectedReq] =
    useState<OvertimeRequestRecord | null>(null);
  const [modalMode, setModalMode] = useState<'details' | 'timeline'>('details');

  const [jobName, setJobName] = useState('');
  const [workDescription, setWorkDescription] = useState('');
  const [jobCode, setJobCode] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [otReason, setOtReason] = useState('');
  const [requiredEmployees, setRequiredEmployees] = useState('1');
  const [otDate, setOtDate] = useState('');
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('20:00');
  const [supervisorUserId, setSupervisorUserId] = useState('');
  const [supervisors, setSupervisors] = useState<
    Array<{
      userId: string;
      employeeCode: string;
      fullName: string;
      departmentId: string;
      departmentName: string;
    }>
  >([]);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [res, supRes] = await Promise.all([
        overtimeApi.listRequests(),
        overtimeApi.getPpcSupervisors(),
      ]);
      setRequests(res.data);
      setSupervisors(Array.isArray(supRes.data) ? supRes.data : []);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load PPC OT requests'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData();
  }, [authLoading, user, loadData]);

  const handleCreatePlanned = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await overtimeApi.createPlanned({
        jobName,
        workDescription,
        jobCode: jobCode || undefined,
        departmentId,
        reason: otReason,
        requiredEmployees: Number(requiredEmployees),
        otDate,
        startTime,
        endTime,
        supervisorUserId,
      });
      setJobName('');
      setWorkDescription('');
      setOtReason('');
      void loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to create Planned OT'));
    }
  };

  if (authLoading) return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  if (!user) return null;

  const pendingPpcReview = requests.filter(
    (r) =>
      r.status === 'PENDING_APPROVAL' &&
      r.currentWorkflowStage === 'PPC' &&
      (r.assignments?.length ?? 0) > 0 &&
      (r.type !== 'PLANNED' ||
        (r.assignments?.length ?? 0) >= r.requiredEmployees),
  );
  const pendingIds = new Set(pendingPpcReview.map((r) => r.id));
  const otherRequests = requests.filter((r) => !pendingIds.has(r.id));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#182230]">
          PPC Planned Overtime
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Create Planned OT requirements, review supervisor assignments, and
          approve or return for reassignment.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Create Planned OT Requirement
        </h2>
        <form onSubmit={handleCreatePlanned} className="grid gap-3 sm:grid-cols-2">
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
              value={departmentName || 'Auto-assigned from Supervisor'}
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
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Required Number of Employees
            </label>
            <input
              type="number"
              min={1}
              required
              value={requiredEmployees}
              onChange={(e) => setRequiredEmployees(e.target.value)}
              placeholder="Enter required employee count"
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
            <p className="mt-1 text-[11px] text-[#64748B]">
              Specify how many employees are needed for this OT work.
            </p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Assigned Supervisor
            </label>
            <select
              required
              value={supervisorUserId}
              onChange={(e) => {
                const uid = e.target.value;
                setSupervisorUserId(uid);
                const sup = supervisors.find((s) => s.userId === uid);
                setDepartmentId(sup?.departmentId ?? '');
                setDepartmentName(sup?.departmentName ?? '');
              }}
              className="w-full rounded-[10px] border border-[#E5EAF0] bg-white px-3 py-2 text-sm"
            >
              <option value="">
                {supervisors.length === 0
                  ? 'No eligible supervisors available'
                  : 'Select Supervisor…'}
              </option>
              {supervisors.map((s) => (
                <option key={s.userId} value={s.userId}>
                  {s.fullName} ({s.employeeCode}) — {s.departmentName}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            required
            value={workDescription}
            onChange={(e) => setWorkDescription(e.target.value)}
            placeholder="Work Description"
            className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm sm:col-span-2"
          />
          <input
            type="text"
            required
            value={otReason}
            onChange={(e) => setOtReason(e.target.value)}
            placeholder="Reason for OT"
            className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm sm:col-span-2"
          />
          <button
            type="submit"
            className="rounded-[10px] bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white sm:col-span-2 sm:w-fit"
          >
            Create Planned OT
          </button>
        </form>
      </EnterpriseCard>

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Pending PPC Review ({pendingPpcReview.length})
        </h2>
        {loading ? (
          <p className="py-6 text-center text-sm text-[#64748B]">Loading…</p>
        ) : pendingPpcReview.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#64748B]">
            No Planned OT requests awaiting PPC review.
          </p>
        ) : (
          <div className="space-y-3">
            {pendingPpcReview.map((r) => (
              <OvertimeRequestCard
                key={r.id}
                request={r}
                userCategory={user.category}
                canApproveReject
                canReturn
                canEdit
                onView={(req) => {
                  setModalMode('details');
                  setSelectedReq(req);
                }}
                onTimeline={(req) => {
                  setModalMode('timeline');
                  setSelectedReq(req);
                }}
                onUpdated={() => void loadData()}
              />
            ))}
          </div>
        )}
      </EnterpriseCard>

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Other OT Requests &amp; History ({otherRequests.length})
        </h2>
        {loading ? (
          <p className="py-6 text-center text-sm text-[#64748B]">Loading…</p>
        ) : otherRequests.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#64748B]">No other OT requests found.</p>
        ) : (
          <div className="space-y-3">
            {otherRequests.map((r) => (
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
                    {r.otDate.slice(0, 10)} • {r.startTime} → {r.endTime} •
                    Assigned: {r.assignments?.length ?? 0} /{' '}
                    {r.requiredEmployees}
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
        mode={modalMode}
        onClose={() => setSelectedReq(null)}
        onUpdated={() => void loadData()}
      />
    </div>
  );
}
