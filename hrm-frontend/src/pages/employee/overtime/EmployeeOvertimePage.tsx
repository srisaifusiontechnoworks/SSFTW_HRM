import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { extractApiErrorMessage } from '../../../api/client';
import { overtimeApi, type OvertimeRequestRecord } from '../../../api/overtime';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { OvertimeInvestigationQueue } from '../../../components/overtime/OvertimeInvestigationQueue';
import { OvertimeRequestDetailModal } from '../../../components/overtime/OvertimeRequestDetailModal';
import { useAuth } from '../../../context/AuthContext';
import { computeDurationMinutes, formatTime12h } from '../../../utils/timeFormat';

type EmployeeTab = 'overview' | 'records' | 'verification' | 'history';

const PAGE_SIZE = 10;

export function EmployeeOvertimePage() {
  const { user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [requests, setRequests] = useState<OvertimeRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<EmployeeTab>('overview');

  // Filters & pagination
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

  const [selectedReq, setSelectedReq] =
    useState<OvertimeRequestRecord | null>(null);
  const [modalMode, setModalMode] = useState<'details' | 'timeline'>('details');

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
        setError(extractApiErrorMessage(err, 'Failed to load your OT assignments'));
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
    () =>
      requests.flatMap((r) =>
        (r.assignments ?? []).map((a) => ({ ...a, request: r })),
      ),
    [requests],
  );

  const assignedMinutesTotal = useMemo(
    () =>
      allAssignments
        .filter(
          (a) =>
            a.request.status !== 'REJECTED' &&
            a.request.status !== 'CANCELLED',
        )
        .reduce(
          (sum, a) =>
            sum +
            (a.scheduledMinutes ??
              computeDurationMinutes(a.request.startTime, a.request.endTime)),
          0,
        ),
    [allAssignments],
  );

  const pendingApprovalCount = useMemo(
    () =>
      requests.filter(
        (r) =>
          r.status === 'PENDING_APPROVAL' ||
          r.status === 'APPROVED_AWAITING_ATTENDANCE' ||
          r.status === 'ATTENDANCE_MISMATCH',
      ).length,
    [requests],
  );

  const approvedMinutesTotal = useMemo(
    () =>
      allAssignments
        .filter((a) => a.finalApprovalStatus === 'APPROVED')
        .reduce((sum, a) => sum + (a.payableMinutes ?? 0), 0),
    [allAssignments],
  );

  const payrollReadyCount = useMemo(
    () => requests.filter((r) => r.status === 'PAYROLL_READY').length,
    [requests],
  );

  const missingPunchAssignments = useMemo(
    () =>
      allAssignments.filter(
        (a) => a.outcome === 'MISSING_IN' || a.outcome === 'MISSING_OUT',
      ),
    [allAssignments],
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

  const handleApplyFilters = () => {
    setAppliedFilters({
      from: dateFrom,
      to: dateTo,
      status: statusFilter,
      type: typeFilter,
    });
    setPage(1);
  };

  const handleClearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setStatusFilter('ALL');
    setTypeFilter('ALL');
    setAppliedFilters({ from: '', to: '', status: 'ALL', type: 'ALL' });
    setPage(1);
  };

  if (authLoading) {
    return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  }
  if (!user) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#182230]">My Overtime</h1>
          <p className="mt-1 text-sm text-[#64748B]">
            View your assigned OT periods, attendance verification, missing-punch
            re-verification, approval progress, and payroll readiness.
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

      {/* Four Real-Data Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-4">
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Assigned OT</p>
          <p className="mt-1 text-2xl font-bold text-[#182230]">
            {(assignedMinutesTotal / 60).toFixed(2)}h
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Pending Approval</p>
          <p className="mt-1 text-2xl font-bold text-[#D97706]">
            {pendingApprovalCount}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Approved OT</p>
          <p className="mt-1 text-2xl font-bold text-[#2563EB]">
            {(approvedMinutesTotal / 60).toFixed(2)}h
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Payroll Ready</p>
          <p className="mt-1 text-2xl font-bold text-[#0F766E]">
            {payrollReadyCount}
          </p>
        </EnterpriseCard>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5EAF0] pb-2">
        {(
          [
            ['overview', 'Overview'],
            ['records', 'My OT Records'],
            ['verification', 'Attendance Verification'],
            ['history', 'Approval History'],
          ] as Array<[EmployeeTab, string]>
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

      {/* SECTION A — OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          {missingPunchAssignments.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <div>
                <strong>Attendance Alert:</strong> You have{' '}
                {missingPunchAssignments.length} OT assignment(s) with missing IN/OUT
                punches (ineligible for OT until corrected and re-verified).
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('verification')}
                className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
              >
                Go to Verification
              </button>
            </div>
          )}

          <EnterpriseCard>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#182230]">
                Recent OT Records
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('records')}
                  className="text-xs font-semibold text-[#2563EB] hover:underline"
                >
                  View All OT
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className="text-xs font-semibold text-[#64748B] hover:underline"
                >
                  View History
                </button>
              </div>
            </div>
            {loading ? (
              <p className="py-4 text-center text-sm text-[#64748B]">Loading…</p>
            ) : requests.length === 0 ? (
              <p className="py-4 text-center text-sm text-[#64748B]">
                No OT records found.
              </p>
            ) : (
              <div className="divide-y divide-[#E5EAF0]">
                {requests.slice(0, 5).map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[#182230]">
                        {r.otDate.slice(0, 10)}
                      </span>{' '}
                      • {r.type} • {formatTime12h(r.startTime)}–
                      {formatTime12h(r.endTime)} ({r.jobName})
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={r.status} />
                      <button
                        type="button"
                        onClick={() => {
                          setModalMode('details');
                          setSelectedReq(r);
                        }}
                        className="rounded border border-[#E5EAF0] px-2.5 py-1 text-xs font-medium text-[#182230] hover:bg-[#F8FAFC]"
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </EnterpriseCard>
        </div>
      )}

      {/* SECTION B — MY OT RECORDS */}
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
                <option value="APPROVED_AWAITING_ATTENDANCE">Awaiting Attendance</option>
                <option value="ATTENDANCE_MISMATCH">Attendance Mismatch</option>
                <option value="PAYROLL_READY">Payroll Ready</option>
                <option value="REJECTED">Rejected</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleApplyFilters}
              className="rounded-lg bg-[#182230] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F172A]"
            >
              Apply Filters
            </button>
            <button
              type="button"
              onClick={handleClearFilters}
              className="rounded-lg border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#64748B] hover:bg-[#F1F5F9]"
            >
              Clear Filters
            </button>
          </div>

          <EnterpriseCard>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF0] text-[#64748B]">
                    <th className="py-2 pr-3">OT Date</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Assigned Time</th>
                    <th className="py-2 pr-3">Assigned Dur.</th>
                    <th className="py-2 pr-3">Approved Dur.</th>
                    <th className="py-2 pr-3">Stage</th>
                    <th className="py-2 pr-3">Eligibility</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF0]">
                  {pagedRequests.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-[#64748B]">
                        No OT records match your filters.
                      </td>
                    </tr>
                  ) : (
                    pagedRequests.map((r) => {
                      const a = r.assignments?.[0];
                      return (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-3 font-medium text-[#182230]">
                            {r.otDate.slice(0, 10)}
                          </td>
                          <td className="py-2.5 pr-3">{r.type}</td>
                          <td className="py-2.5 pr-3">
                            {formatTime12h(r.startTime)}–{formatTime12h(r.endTime)}
                          </td>
                          <td className="py-2.5 pr-3">
                            {a?.scheduledMinutes != null
                              ? `${a.scheduledMinutes}m`
                              : '-'}
                          </td>
                          <td className="py-2.5 pr-3">
                            {a?.payableMinutes != null
                              ? `${a.payableMinutes}m`
                              : '-'}
                          </td>
                          <td className="py-2.5 pr-3">
                            {a?.finalApprovalStatus ?? r.currentWorkflowStage ?? '-'}
                          </td>
                          <td className="py-2.5 pr-3">
                            {a?.outcome ?? a?.attendanceStatus ?? '-'}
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
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {filteredRequests.length > PAGE_SIZE && (
              <div className="mt-4 flex items-center justify-between border-t border-[#E5EAF0] pt-3 text-xs text-[#64748B]">
                <span>
                  Page {page} of {totalPages} ({filteredRequests.length} records)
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

      {/* SECTION C — ATTENDANCE VERIFICATION */}
      {activeTab === 'verification' && (
        <div className="space-y-4">
          <EnterpriseCard>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[#182230]">
                  Attendance Eligibility & Missing-Punch Rule
                </h2>
                <p className="text-xs text-[#64748B]">
                  <strong>Rule:</strong> If either check-in OR checkout is missing,
                  you are ineligible for OT. Submit an attendance correction in the
                  Attendance module, wait for approval, then click{' '}
                  <strong>Re-verify Attendance</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/employee/attendance')}
                className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Open Attendance
              </button>
            </div>
          </EnterpriseCard>

          <OvertimeInvestigationQueue
            requests={requests}
            mode="EMPLOYEE"
            onUpdated={() => void loadData(true)}
          />
        </div>
      )}

      {/* SECTION D — APPROVAL HISTORY */}
      {activeTab === 'history' && (
        <EnterpriseCard>
          <h2 className="mb-3 text-base font-semibold text-[#182230]">
            Approval & Verification History
          </h2>
          <p className="mb-4 text-xs text-[#64748B]">
            Read-only timeline: Supervisor → PPC → Manager → HR → CEO/CIO (final).
          </p>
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
