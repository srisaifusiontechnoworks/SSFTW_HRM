import { useCallback, useEffect, useMemo, useState } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import {
  overtimeApi,
  type OvertimeRateRecord,
  type OvertimeRequestRecord,
} from '../../../api/overtime';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { OvertimeDashboardPanel } from '../../../components/overtime/OvertimeDashboardPanel';
import { OvertimeInvestigationQueue } from '../../../components/overtime/OvertimeInvestigationQueue';
import { OvertimeRequestCard } from '../../../components/overtime/OvertimeRequestCard';
import { OvertimeRequestDetailModal } from '../../../components/overtime/OvertimeRequestDetailModal';
import { useAuth } from '../../../context/AuthContext';
import { formatTime12h } from '../../../utils/timeFormat';

type CeoTab = 'pending' | 'records' | 'exceptions' | 'history' | 'rates';
const PAGE_SIZE = 10;

export function CEOOvertimePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OvertimeRequestRecord[]>([]);
  const [rates, setRates] = useState<OvertimeRateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CeoTab>('pending');

  const [selectedReq, setSelectedReq] =
    useState<OvertimeRequestRecord | null>(null);
  const [modalMode, setModalMode] = useState<'details' | 'timeline'>('details');
  const [reviewingRateId, setReviewingRateId] = useState<string | null>(null);
  const [simSelectedIds, setSimSelectedIds] = useState<string[]>([]);
  const [simConfirm, setSimConfirm] = useState(false);
  const [simRunning, setSimRunning] = useState(false);
  const [simResults, setSimResults] = useState<
    Array<{ requestId: string; ok: boolean; error?: string }> | null
  >(null);

  // All OT Records filters & pagination
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [appliedFilters, setAppliedFilters] = useState({
    search: '',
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
        const [reqRes, rateRes] = await Promise.all([
          overtimeApi.listRequests(),
          overtimeApi.listRates(),
        ]);
        setRequests(reqRes.data);
        setRates(rateRes.data);
      } catch (err) {
        setError(extractApiErrorMessage(err, 'Failed to load executive OT data'));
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
          r.currentWorkflowStage === 'EXECUTIVE',
      ),
    [requests],
  );
  const pendingCeoCount = useMemo(
    () =>
      allAssignments.filter((a) => a.finalApprovalStatus === 'PENDING_CEO')
        .length + pendingRequestApprovals.length,
    [allAssignments, pendingRequestApprovals],
  );
  const rejectedCount = useMemo(
    () =>
      allAssignments.filter((a) => a.finalApprovalStatus === 'REJECTED')
        .length,
    [allAssignments],
  );
  const payrollReadyCount = useMemo(
    () => requests.filter((r) => r.status === 'PAYROLL_READY').length,
    [requests],
  );

  const filteredRequests = useMemo(() => {
    const q = appliedFilters.search.trim().toLowerCase();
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
      if (
        q &&
        !r.jobName.toLowerCase().includes(q) &&
        !(r.jobCode ?? '').toLowerCase().includes(q)
      ) {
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

  const handleReviewRate = async (
    rateId: string,
    decision: 'APPROVED' | 'REJECTED',
  ) => {
    setReviewingRateId(rateId);
    setError(null);
    setSuccessMsg(null);
    try {
      await overtimeApi.reviewRate(rateId, decision);
      setSuccessMsg(`OT rate proposal ${decision.toLowerCase()}.`);
      await loadData(true);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to review OT rate proposal'));
    } finally {
      setReviewingRateId(null);
    }
  };

  if (authLoading) {
    return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  }
  if (!user) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#182230]">
            Executive Overtime Control
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Final executive OT decisions, permitted rejection overrides,
            company-wide exception monitoring, and OT rate governance.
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
      {successMsg && (
        <div className="rounded-xl border border-[#0F766E]/30 bg-[#0F766E]/10 p-3 text-sm text-[#0F766E]">
          {successMsg}
        </div>
      )}

      {/* Four Persistent KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-4">
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Pending Final Approval (Assignments)
          </p>
          <p className="mt-1 text-2xl font-bold text-[#182230]">
            {pendingCeoCount}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Rejected Assignments (Info)
          </p>
          <p className="mt-1 text-2xl font-bold text-[#D84B50]">
            {rejectedCount}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Payroll-Ready Requests
          </p>
          <p className="mt-1 text-2xl font-bold text-[#0F766E]">
            {payrollReadyCount}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Total OT Requests
          </p>
          <p className="mt-1 text-2xl font-bold text-[#2563EB]">
            {requests.length}
          </p>
        </EnterpriseCard>
      </div>

      {/* Single Navigation Bar (5 Tabs) */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5EAF0] pb-2">
        {(
          [
            ['pending', 'Pending Final Decisions'],
            ['records', 'All OT Records'],
            ['exceptions', 'Exceptions & Reports'],
            ['history', 'Approval History'],
            ['rates', 'OT Rate Governance'],
          ] as Array<[CeoTab, string]>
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

      {/* TAB 1 — PENDING FINAL DECISIONS */}
      {activeTab === 'pending' && (
        <div className="space-y-4">
          {loading ? (
            <p className="py-6 text-center text-sm text-[#64748B]">Loading…</p>
          ) : pendingCeoCount === 0 && rejectedCount === 0 ? (
            <EnterpriseCard>
              <p className="py-6 text-center text-sm text-[#64748B]">
                No OT assignments currently awaiting final executive decision or
                override.
              </p>
            </EnterpriseCard>
          ) : (
            <div className="space-y-4">
              {pendingRequestApprovals.length > 0 && (
                <EnterpriseCard>
                  <h2 className="mb-3 text-base font-semibold text-[#182230]">
                    Pending Executive Request Approvals ({pendingRequestApprovals.length})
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
                mode="CEO"
                onUpdated={() => void loadData(true)}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 2 — ALL OT RECORDS */}
      {activeTab === 'records' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-2 rounded-xl border border-[#E5EAF0] bg-[#F8FAFC] p-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                Search
              </label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Job or code…"
                className="w-40 rounded-lg border border-[#E5EAF0] bg-white px-2.5 py-1 text-xs"
              />
            </div>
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
                  search,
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
                setSearch('');
                setDateFrom('');
                setDateTo('');
                setStatusFilter('ALL');
                setTypeFilter('ALL');
                setAppliedFilters({
                  search: '',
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
                    <th className="py-2 pr-3">Scheduled</th>
                    <th className="py-2 pr-3">Payable</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF0]">
                  {pagedRequests.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-[#64748B]">
                        No OT records match your filters.
                      </td>
                    </tr>
                  ) : (
                    pagedRequests.map((r) => {
                      const payableSum = (r.assignments ?? []).reduce(
                        (s, a) => s + (a.payableMinutes ?? 0),
                        0,
                      );
                      return (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-3 font-medium text-[#182230]">
                            {r.otDate.slice(0, 10)}
                          </td>
                          <td className="py-2.5 pr-3">{r.jobName}</td>
                          <td className="py-2.5 pr-3">{r.type}</td>
                          <td className="py-2.5 pr-3">
                            {formatTime12h(r.startTime)}–
                            {formatTime12h(r.endTime)}
                          </td>
                          <td className="py-2.5 pr-3">{payableSum}m</td>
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
                      );
                    })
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

      {/* TAB 3 — EXCEPTIONS & REPORTS */}
      {activeTab === 'exceptions' && (
        <div className="space-y-4">
          <EnterpriseCard>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#182230]">
                  UAT EOD Simulation — Temporary
                </h2>
                <p className="text-xs text-[#64748B]">
                  Temporary UAT-only utility: runs normal EOD attendance
                  verification for selected future-dated requests on{' '}
                  <code>hrm_leave_e2e_test</code>. Does not replace scheduled EOD.
                </p>
              </div>
              <button
                type="button"
                disabled={simRunning || simSelectedIds.length === 0 || !simConfirm}
                onClick={async () => {
                  setSimRunning(true);
                  setError(null);
                  setSimResults(null);
                  try {
                    const res = await overtimeApi.simulateEod(simSelectedIds);
                    setSimResults(res.data);
                    setSimSelectedIds([]);
                    setSimConfirm(false);
                    await loadData(true);
                  } catch (err) {
                    setError(
                      extractApiErrorMessage(err, 'UAT EOD simulation failed'),
                    );
                  } finally {
                    setSimRunning(false);
                  }
                }}
                className="rounded-lg bg-[#182230] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F172A] disabled:opacity-50"
              >
                {simRunning
                  ? 'Simulating…'
                  : `Simulate EOD (${simSelectedIds.length})`}
              </button>
            </div>
            {requests.filter(
              (r) =>
                r.status === 'APPROVED_AWAITING_ATTENDANCE' ||
                r.status === 'ATTENDANCE_MISMATCH',
            ).length === 0 ? (
              <p className="text-xs text-[#64748B]">
                No OT requests currently awaiting attendance verification.
              </p>
            ) : (
              <div className="space-y-2">
                {requests
                  .filter(
                    (r) =>
                      r.status === 'APPROVED_AWAITING_ATTENDANCE' ||
                      r.status === 'ATTENDANCE_MISMATCH',
                  )
                  .map((r) => (
                    <label
                      key={r.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#E5EAF0] px-3 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={simSelectedIds.includes(r.id)}
                          onChange={(e) =>
                            setSimSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, r.id]
                                : prev.filter((id) => id !== r.id),
                            )
                          }
                        />
                        <span>
                          <strong>{r.otDate.slice(0, 10)}</strong> • {r.jobName}{' '}
                          ({formatTime12h(r.startTime)}–{formatTime12h(r.endTime)})
                        </span>
                      </span>
                      <StatusBadge status={r.status} />
                    </label>
                  ))}
                <label className="mt-2 flex items-center gap-2 text-xs text-[#64748B]">
                  <input
                    type="checkbox"
                    checked={simConfirm}
                    onChange={(e) => setSimConfirm(e.target.checked)}
                  />
                  Confirm temporary UAT EOD simulation for selected requests
                </label>
              </div>
            )}
            {simResults && (
              <div className="mt-3 rounded-lg border border-[#E5EAF0] bg-[#F8FAFC] p-2.5 text-xs">
                {simResults.map((res) => (
                  <div key={res.requestId}>
                    {res.requestId}:{' '}
                    {res.ok ? 'VERIFIED' : `FAILED (${res.error})`}
                  </div>
                ))}
              </div>
            )}
          </EnterpriseCard>

          <OvertimeDashboardPanel canConfigureGrace={false} />
        </div>
      )}

      {/* TAB 4 — APPROVAL HISTORY */}
      {activeTab === 'history' && (
        <EnterpriseCard>
          <h2 className="mb-3 text-base font-semibold text-[#182230]">
            Executive OT Approval & Audit History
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

      {/* TAB 5 — OT RATE GOVERNANCE */}
      {activeTab === 'rates' && (
        <EnterpriseCard>
          <h2 className="mb-3 text-base font-semibold text-[#182230]">
            OT Rate Proposals
          </h2>
          {rates.length === 0 ? (
            <p className="py-4 text-center text-sm text-[#64748B]">
              No OT rate proposals found.
            </p>
          ) : (
            <div className="space-y-2">
              {rates.map((rt) => (
                <div
                  key={rt.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5EAF0] px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#182230]">
                      {rt.rateMultiplier}x
                    </span>{' '}
                    <span className="text-[#64748B]">
                      effective {rt.effectiveFrom.slice(0, 10)} — {rt.reason}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={rt.status} />
                    {rt.status === 'PENDING' && (
                      <>
                        <button
                          type="button"
                          disabled={reviewingRateId === rt.id}
                          onClick={() =>
                            void handleReviewRate(rt.id, 'APPROVED')
                          }
                          className="rounded bg-[#0F766E] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0D9488] disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={reviewingRateId === rt.id}
                          onClick={() =>
                            void handleReviewRate(rt.id, 'REJECTED')
                          }
                          className="rounded bg-[#D84B50] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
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
