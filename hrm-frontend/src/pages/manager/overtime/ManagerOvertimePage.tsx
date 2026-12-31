import { useCallback, useEffect, useMemo, useState } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import { overtimeApi, type OvertimeRequestRecord } from '../../../api/overtime';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { OvertimeInvestigationQueue } from '../../../components/overtime/OvertimeInvestigationQueue';
import { OvertimeRequestCard } from '../../../components/overtime/OvertimeRequestCard';
import { OvertimeRequestDetailModal } from '../../../components/overtime/OvertimeRequestDetailModal';
import { useAuth } from '../../../context/AuthContext';
import { formatTime12h } from '../../../utils/timeFormat';

type ManagerTab = 'pending' | 'records' | 'history';
const PAGE_SIZE = 10;

export function ManagerOvertimePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OvertimeRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ManagerTab>('pending');

  const [selectedReq, setSelectedReq] =
    useState<OvertimeRequestRecord | null>(null);
  const [modalMode, setModalMode] = useState<'details' | 'timeline'>('details');

  // Department OT Records filters & pagination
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

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (!user) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await overtimeApi.listRequests();
        setRequests(res.data);
      } catch (err) {
        setError(extractApiErrorMessage(err, 'Failed to load department OT requests'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user],
  );

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData(false);
  }, [authLoading, user, loadData]);

  const allAssignments = useMemo(
    () => requests.flatMap((r) => r.assignments ?? []),
    [requests],
  );
  const pendingRequestApprovals = useMemo(
    () =>
      requests.filter(
        (r) =>
          r.status === 'PENDING_APPROVAL' &&
          (r.currentWorkflowStage === 'MANAGER' ||
            r.currentWorkflowStage === 'DEPARTMENT_MANAGER'),
      ),
    [requests],
  );
  const pendingManagerCount = useMemo(
    () =>
      allAssignments.filter((a) => a.finalApprovalStatus === 'PENDING_MANAGER')
        .length + pendingRequestApprovals.length,
    [allAssignments, pendingRequestApprovals],
  );
  const rejectedCount = useMemo(
    () =>
      allAssignments.filter((a) => a.finalApprovalStatus === 'REJECTED')
        .length,
    [allAssignments],
  );
  const plannedCount = useMemo(
    () => requests.filter((r) => r.type === 'PLANNED').length,
    [requests],
  );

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

  if (authLoading) {
    return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  }
  if (!user) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#182230]">
            Department Overtime
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Department-scoped Manager approvals, eligible Supervisor/PPC
            rejection overrides (routing to HR), and OT history.
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing || loading}
          onClick={() => void loadData(true)}
          className="rounded-lg border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#182230] hover:bg-[#F8FAFC] disabled:opacity-50"
        >
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      {/* Four Persistent KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-4">
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Pending Manager Approval
          </p>
          <p className="mt-1 text-2xl font-bold text-[#182230]">
            {pendingManagerCount}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Rejected in Department
          </p>
          <p className="mt-1 text-2xl font-bold text-[#D84B50]">
            {rejectedCount}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Department OT Requests
          </p>
          <p className="mt-1 text-2xl font-bold text-[#2563EB]">
            {requests.length}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Planned OT Requests
          </p>
          <p className="mt-1 text-2xl font-bold text-[#0F766E]">
            {plannedCount}
          </p>
        </EnterpriseCard>
      </div>

      {/* Single Navigation Bar (3 Tabs) */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5EAF0] pb-2">
        {(
          [
            ['pending', 'Pending Approvals & Overrides'],
            ['records', 'Department OT Records'],
            ['history', 'Approval History'],
          ] as Array<[ManagerTab, string]>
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

      {/* TAB 1 — PENDING APPROVALS & OVERRIDES */}
      {activeTab === 'pending' && (
        <div className="space-y-4">
          {loading ? (
            <p className="py-6 text-center text-sm text-[#64748B]">Loading…</p>
          ) : pendingManagerCount === 0 && rejectedCount === 0 ? (
            <EnterpriseCard>
              <p className="py-6 text-center text-sm text-[#64748B]">
                No department OT assignments awaiting Manager approval or
                override.
              </p>
            </EnterpriseCard>
          ) : (
            <div className="space-y-4">
              {pendingRequestApprovals.length > 0 && (
                <EnterpriseCard>
                  <h2 className="mb-3 text-base font-semibold text-[#182230]">
                    Pending Manager Request Approvals ({pendingRequestApprovals.length})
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
                        onUpdated={() => void loadData(true)}
                      />
                    ))}
                  </div>
                </EnterpriseCard>
              )}
              <OvertimeInvestigationQueue
                requests={requests}
                mode="MANAGER"
                onUpdated={() => void loadData(true)}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 2 — DEPARTMENT OT RECORDS */}
      {activeTab === 'records' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-2 rounded-xl border border-[#E5EAF0] bg-[#F8FAFC] p-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                From
              </label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-lg border border-[#E5EAF0] bg-white px-2.5 py-1 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                To
              </label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-lg border border-[#E5EAF0] bg-white px-2.5 py-1 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                Type
              </label>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-lg border border-[#E5EAF0] bg-white px-2.5 py-1 text-xs"
              >
                <option value="ALL">All Types</option>
                <option value="PLANNED">Planned</option>
                <option value="EMERGENCY">Emergency</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-[#E5EAF0] bg-white px-2.5 py-1 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING_APPROVAL">Pending Approval</option>
                <option value="ATTENDANCE_MISMATCH">Attendance Mismatch</option>
                <option value="PAYROLL_READY">Payroll Ready</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                setAppliedFilters({
                  from: dateFrom,
                  to: dateTo,
                  status: statusFilter,
                  type: typeFilter,
                });
                setPage(1);
              }}
              className="rounded-lg bg-[#182230] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F172A]"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setStatusFilter('ALL');
                setTypeFilter('ALL');
                setAppliedFilters({
                  from: '',
                  to: '',
                  status: 'ALL',
                  type: 'ALL',
                });
                setPage(1);
              }}
              className="rounded-lg border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#64748B] hover:bg-[#F1F5F9]"
            >
              Clear
            </button>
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
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-[#64748B]">
                        No department OT records match your filters.
                      </td>
                    </tr>
                  ) : (
                    pagedRequests.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3 font-medium text-[#182230]">
                          {r.otDate.slice(0, 10)}
                        </td>
                        <td className="py-2.5 pr-3">{r.jobName}</td>
                        <td className="py-2.5 pr-3">{r.type}</td>
                        <td className="py-2.5 pr-3">
                          {formatTime12h(r.startTime)}–{formatTime12h(r.endTime)}
                        </td>
                        <td className="py-2.5 pr-3">
                          {r.assignments?.length ?? 0}
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setModalMode('details');
                              setSelectedReq(r);
                            }}
                            className="rounded border border-[#E5EAF0] px-2 py-1 text-xs font-medium text-[#2563EB] hover:bg-[#F8FAFC]"
                          >
                            View Details
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {filteredRequests.length > PAGE_SIZE && (
              <div className="mt-4 flex items-center justify-between border-t border-[#E5EAF0] pt-3 text-xs text-[#64748B]">
                <span>
                  Page {page} of {totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-[#E5EAF0] px-2.5 py-1 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded border border-[#E5EAF0] px-2.5 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </EnterpriseCard>
        </div>
      )}

      {/* TAB 3 — APPROVAL HISTORY */}
      {activeTab === 'history' && (
        <EnterpriseCard>
          <h2 className="mb-3 text-base font-semibold text-[#182230]">
            Department OT Approval History
          </h2>
          {requests.length === 0 ? (
            <p className="py-4 text-center text-sm text-[#64748B]">
              No OT history available.
            </p>
          ) : (
            <div className="divide-y divide-[#E5EAF0]">
              {requests.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#182230]">
                      {r.otDate.slice(0, 10)}
                    </span>{' '}
                    • {r.jobName} ({formatTime12h(r.startTime)}–
                    {formatTime12h(r.endTime)})
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModalMode('timeline');
                      setSelectedReq(r);
                    }}
                    className="rounded border border-[#E5EAF0] px-2.5 py-1 text-xs font-medium text-[#182230] hover:bg-[#F8FAFC]"
                  >
                    View Timeline
                  </button>
                </div>
              ))}
            </div>
          )}
        </EnterpriseCard>
      )}

      {/* Single Shared Detail Modal */}
      {selectedReq && (
        <OvertimeRequestDetailModal
          request={selectedReq}
          mode={modalMode}
          userCategory={user.category}
          onUpdated={() => void loadData(true)}
          onClose={() => setSelectedReq(null)}
        />
      )}
    </div>
  );
}
