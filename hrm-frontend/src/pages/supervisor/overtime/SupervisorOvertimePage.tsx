import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Clock, UserPlus, X } from 'lucide-react';
import { extractApiErrorMessage } from '../../../api/client';
import { overtimeApi, type OvertimeRequestRecord } from '../../../api/overtime';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { OvertimeInvestigationQueue } from '../../../components/overtime/OvertimeInvestigationQueue';
import { OvertimeRequestCard } from '../../../components/overtime/OvertimeRequestCard';
import { OvertimeRequestDetailModal } from '../../../components/overtime/OvertimeRequestDetailModal';
import { useAuth } from '../../../context/AuthContext';
import { formatTime12h } from '../../../utils/timeFormat';

type SupervisorTab = 'overview' | 'records' | 'emergency' | 'history';
const PAGE_SIZE = 10;

export function SupervisorOvertimePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OvertimeRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReq, setSelectedReq] =
    useState<OvertimeRequestRecord | null>(null);
  const [modalMode, setModalMode] = useState<'details' | 'timeline'>('details');
  const [activeTab, setActiveTab] = useState<SupervisorTab>('overview');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [appliedFilters, setAppliedFilters] = useState({
    from: '',
    to: '',
    status: 'ALL',
    type: 'ALL',
  });
  const [page, setPage] = useState(1);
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

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      const d = r.otDate.slice(0, 10);
      if (appliedFilters.from && d < appliedFilters.from) return false;
      if (appliedFilters.to && d > appliedFilters.to) return false;
      if (appliedFilters.status !== 'ALL' && r.status !== appliedFilters.status) {
        return false;
      }
      if (appliedFilters.type !== 'ALL' && r.type !== appliedFilters.type) {
        return false;
      }
      return true;
    });
  }, [requests, appliedFilters]);

  const totalPages = Math.max(1, Math.ceil(filteredRequests.length / PAGE_SIZE));
  const pagedRequests = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredRequests.slice(start, start + PAGE_SIZE);
  }, [filteredRequests, page]);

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

  const allAssignments = requests.flatMap((r) => r.assignments ?? []);
  const pendingRequestApprovals = requests.filter(
    (r) =>
      r.status === 'PENDING_APPROVAL' && r.currentWorkflowStage === 'SUPERVISOR',
  );
  const pendingSupervisorCount =
    allAssignments.filter((a) => a.finalApprovalStatus === 'PENDING_SUPERVISOR')
      .length + pendingRequestApprovals.length;
  const earlyCheckoutCount = allAssignments.filter(
    (a) => a.outcome === 'EARLY_CHECKOUT',
  ).length;
  const lateArrivalCount = allAssignments.filter(
    (a) => a.outcome === 'LATE_IN',
  ).length;
  const missingPunchCount = allAssignments.filter(
    (a) => a.outcome === 'MISSING_IN' || a.outcome === 'MISSING_OUT',
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#182230]">
            Supervisor Team OT & Attendance Exceptions
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Investigate team attendance discrepancies (early checkout, late arrival,
            late checkout), assign eligible employees to Planned OT, and submit
            Emergency OT requests.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadData()}
          className="rounded-lg border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#182230] hover:bg-[#F8FAFC] disabled:opacity-50"
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Pending Supervisor</p>
          <p className="mt-1 text-2xl font-bold text-[#182230]">{pendingSupervisorCount}</p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Early Checkout</p>
          <p className="mt-1 text-2xl font-bold text-[#D97706]">{earlyCheckoutCount}</p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Late Arrival</p>
          <p className="mt-1 text-2xl font-bold text-[#2563EB]">{lateArrivalCount}</p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Missing Punches</p>
          <p className="mt-1 text-2xl font-bold text-[#D84B50]">{missingPunchCount}</p>
        </EnterpriseCard>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[#E5EAF0] pb-2">
        {(
          [
            ['overview', 'Overview & Discrepancies'],
            ['records', 'Team OT Records'],
            ['emergency', 'Create Emergency OT'],
            ['history', 'Approval History'],
          ] as Array<[SupervisorTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === key
                ? 'bg-[#182230] text-white'
                : 'bg-[#F8FAFC] text-[#64748B] hover:bg-[#E5EAF0]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-4">
          {pendingRequestApprovals.length > 0 && (
            <EnterpriseCard>
              <h2 className="mb-3 text-base font-semibold text-[#182230]">
                Pending Supervisor Request Approvals ({pendingRequestApprovals.length})
              </h2>
              <div className="space-y-3">
                {pendingRequestApprovals.map((r) => (
                  <OvertimeRequestCard
                    key={r.id}
                    request={r}
                    userCategory={user.category}
                    canApproveReject={true}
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
            </EnterpriseCard>
          )}
          <OvertimeInvestigationQueue
            requests={requests}
            mode="SUPERVISOR"
            onUpdated={() => void loadData()}
          />
        </div>
      )}

      {activeTab === 'records' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-2 rounded-xl border border-[#E5EAF0] bg-[#F8FAFC] p-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">From</label>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="rounded-lg border border-[#E5EAF0] bg-white px-2.5 py-1 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">To</label>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="rounded-lg border border-[#E5EAF0] bg-white px-2.5 py-1 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">Type</label>
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-lg border border-[#E5EAF0] bg-white px-2.5 py-1 text-xs">
                <option value="ALL">All Types</option>
                <option value="PLANNED">Planned</option>
                <option value="EMERGENCY">Emergency</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">Status</label>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-[#E5EAF0] bg-white px-2.5 py-1 text-xs">
                <option value="ALL">All Statuses</option>
                <option value="PENDING_APPROVAL">Pending Approval</option>
                <option value="ATTENDANCE_MISMATCH">Attendance Mismatch</option>
                <option value="PAYROLL_READY">Payroll Ready</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
            <button type="button" onClick={() => { setAppliedFilters({ from: dateFrom, to: dateTo, status: statusFilter, type: typeFilter }); setPage(1); }} className="rounded-lg bg-[#182230] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F172A]">Apply Filters</button>
            <button type="button" onClick={() => { setDateFrom(''); setDateTo(''); setStatusFilter('ALL'); setTypeFilter('ALL'); setAppliedFilters({ from: '', to: '', status: 'ALL', type: 'ALL' }); setPage(1); }} className="rounded-lg border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#64748B] hover:bg-[#F1F5F9]">Clear Filters</button>
          </div>
          <EnterpriseCard>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF0] text-[#64748B]">
                    <th className="py-2 pr-3">OT Date</th>
                    <th className="py-2 pr-3">Job</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Assigned</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF0]">
                  {pagedRequests.length === 0 ? (
                    <tr><td colSpan={7} className="py-6 text-center text-[#64748B]">No team OT records match your filters.</td></tr>
                  ) : (
                    pagedRequests.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3 font-medium text-[#182230]">{r.otDate.slice(0, 10)}</td>
                        <td className="py-2.5 pr-3">{r.jobName}</td>
                        <td className="py-2.5 pr-3">{r.type}</td>
                        <td className="py-2.5 pr-3">{formatTime12h(r.startTime)}–{formatTime12h(r.endTime)}</td>
                        <td className="py-2.5 pr-3">{r.assignments?.length ?? 0}</td>
                        <td className="py-2.5 pr-3"><StatusBadge status={r.status} /></td>
                        <td className="py-2.5">
                          <button type="button" onClick={() => { setModalMode('details'); setSelectedReq(r); }} className="rounded border border-[#E5EAF0] px-2 py-1 text-xs font-medium text-[#2563EB] hover:bg-[#F8FAFC]">View Details</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {filteredRequests.length > PAGE_SIZE && (
              <div className="mt-4 flex items-center justify-between border-t border-[#E5EAF0] pt-3 text-xs text-[#64748B]">
                <span>Page {page} of {totalPages}</span>
                <div className="flex gap-2">
                  <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="rounded border border-[#E5EAF0] px-2.5 py-1 disabled:opacity-40">Previous</button>
                  <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="rounded border border-[#E5EAF0] px-2.5 py-1 disabled:opacity-40">Next</button>
                </div>
              </div>
            )}
          </EnterpriseCard>
        </div>
      )}

      {activeTab === 'history' && (
        <EnterpriseCard>
          <h2 className="mb-3 text-base font-semibold text-[#182230]">Team OT Approval History</h2>
          <div className="divide-y divide-[#E5EAF0]">
            {requests.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <div><span className="font-semibold text-[#182230]">{r.otDate.slice(0, 10)}</span> • {r.jobName} ({formatTime12h(r.startTime)}–{formatTime12h(r.endTime)})</div>
                <button type="button" onClick={() => { setModalMode('timeline'); setSelectedReq(r); }} className="rounded border border-[#E5EAF0] px-2.5 py-1 text-xs font-medium text-[#182230] hover:bg-[#F8FAFC]">View Timeline</button>
              </div>
            ))}
          </div>
        </EnterpriseCard>
      )}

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

      {activeTab === 'overview' && (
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
      )}

      {activeTab === 'emergency' && (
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
      )}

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
      {selectedReq && (
        <OvertimeRequestDetailModal
          request={selectedReq}
          mode={modalMode}
          userCategory={user.category}
          onUpdated={() => void loadData()}
          onClose={() => setSelectedReq(null)}
        />
      )}
    </div>
  );
}
