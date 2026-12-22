import { useCallback, useEffect, useState } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import {
  advanceApi,
  type AdvancePolicyRecord,
  type AdvanceRequestRecord,
} from '../../../api/advance';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../context/AuthContext';

export function CEOAdvancePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [policies, setPolicies] = useState<AdvancePolicyRecord[]>([]);
  const [requests, setRequests] = useState<AdvanceRequestRecord[]>([]);
  const [summary, setSummary] = useState<{
    totalDisbursedThisMonth: number;
    totalOutstandingPrincipal: number;
    pendingCount: number;
    approvedUndisbursedCount: number;
  } | null>(null);
  const [selectedContext, setSelectedContext] = useState<
    Awaited<ReturnType<typeof advanceApi.getRequestFinancialContext>>['data'] | null
  >(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [polRes, reqRes, sumRes] = await Promise.all([
        advanceApi.listPolicies(),
        advanceApi.listRequests(),
        advanceApi.getExecutiveSummary().catch(() => null),
      ]);
      setPolicies(polRes.data);
      setRequests(reqRes.data);
      if (sumRes?.data) setSummary(sumRes.data);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load executive advance data'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData();
  }, [authLoading, user, loadData]);

  if (authLoading) return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  if (!user) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#182230]">
          Executive Advance &amp; Loan Governance
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Final executive approval for employee advances, above-ceiling
          exceptions, and HR advance policies.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Disbursed This Month
          </p>
          <p className="mt-1 text-2xl font-bold text-[#182230]">
            ₹{(summary?.totalDisbursedThisMonth ?? 0).toLocaleString()}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Outstanding Principal
          </p>
          <p className="mt-1 text-2xl font-bold text-[#0F766E]">
            ₹{(summary?.totalOutstandingPrincipal ?? 0).toLocaleString()}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Pending Approval
          </p>
          <p className="mt-1 text-2xl font-bold text-[#2563EB]">
            {summary?.pendingCount ?? 0}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Awaiting Disbursement
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-700">
            {summary?.approvedUndisbursedCount ?? 0}
          </p>
        </EnterpriseCard>
      </div>

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Employee Advance Requests ({requests.length})
        </h2>
        {loading ? (
          <p className="py-6 text-center text-sm text-[#64748B]">Loading…</p>
        ) : requests.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#64748B]">No advance requests.</p>
        ) : (
          <div className="space-y-3">
            {requests.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF0] p-4"
              >
                <div>
                  <p className="text-base font-semibold text-[#182230]">
                    {r.employee
                      ? `${r.employee.firstName} ${r.employee.lastName} (${r.employee.employeeCode})`
                      : 'Employee'}{' '}
                    • {r.category} • ₹{Number(r.requestedAmount).toLocaleString()}
                    {r.isAboveCeiling && (
                      <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                        Above Ceiling
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Earned Snap: ₹{Number(r.earnedSalarySnap ?? 0).toLocaleString()} •
                    Outstanding: ₹{Number(r.outstandingPrincipal).toLocaleString()}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={r.status} />
                  <button
                    type="button"
                    onClick={() => {
                      setContextLoading(true);
                      void advanceApi
                        .getRequestFinancialContext(r.id)
                        .then((res) => setSelectedContext(res.data))
                        .catch((err) =>
                          setError(
                            extractApiErrorMessage(
                              err,
                              'Failed to load financial context',
                            ),
                          ),
                        )
                        .finally(() => setContextLoading(false));
                    }}
                    className="rounded-lg border border-[#E5EAF0] bg-white px-3 py-1 text-xs font-semibold text-[#182230] hover:bg-slate-50"
                  >
                    Financial Context
                  </button>
                  {r.status === 'PENDING_APPROVAL' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void advanceApi
                            .reviewRequest(
                              r.id,
                              'APPROVED',
                              'Executive approved',
                              r.isAboveCeiling ? 'Executive exception approved' : undefined,
                            )
                            .then(() => loadData())
                        }
                        className="rounded-lg bg-[#0F766E] px-3 py-1 text-xs font-semibold text-white"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void advanceApi
                            .reviewRequest(r.id, 'REJECTED', 'Rejected by executive')
                            .then(() => loadData())
                        }
                        className="rounded-lg bg-[#DC2626] px-3 py-1 text-xs font-semibold text-white"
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

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Advance Policy Approvals ({policies.length})
        </h2>
        <div className="space-y-2">
          {policies.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5EAF0] px-3.5 py-2.5 text-xs"
            >
              <span>
                {p.category} v{p.version} • Component: {p.salaryComponent} • Max
                Concurrent: {p.maxConcurrentAdvances} • Effective:{' '}
                {p.effectiveFrom.slice(0, 10)}
              </span>
              <div className="flex items-center gap-2">
                <StatusBadge status={p.status} />
                {p.status === 'PENDING_APPROVAL' && (
                  <button
                    type="button"
                    onClick={() =>
                      void advanceApi
                        .reviewPolicy(p.id, 'APPROVED')
                        .then(() => loadData())
                    }
                    className="rounded bg-[#0F766E] px-2.5 py-1 text-white"
                  >
                    Approve Policy
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </EnterpriseCard>

      {(contextLoading || selectedContext) && (
        <EnterpriseCard>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#182230]">
              Executive Request Financial Context
            </h2>
            <button
              type="button"
              onClick={() => setSelectedContext(null)}
              className="rounded-lg border border-[#E5EAF0] px-2.5 py-1 text-xs font-semibold text-[#182230]"
            >
              Close
            </button>
          </div>
          {contextLoading ? (
            <p className="text-sm text-[#64748B]">Loading financial context…</p>
          ) : selectedContext ? (
            <div className="grid gap-3 text-xs sm:grid-cols-3">
              <div>
                <span className="text-[#64748B]">Concurrent Advances:</span>{' '}
                <strong>
                  {selectedContext.concurrentActiveCount} /{' '}
                  {selectedContext.maxConcurrentAdvances}
                </strong>
              </div>
              <div>
                <span className="text-[#64748B]">Earned Salary Snap:</span>{' '}
                <strong>
                  ₹{selectedContext.earnedSalarySnap.toLocaleString()}
                </strong>
              </div>
              <div>
                <span className="text-[#64748B]">Remaining Eligibility:</span>{' '}
                <strong>
                  ₹{selectedContext.remainingNormalEligibility.toLocaleString()}
                </strong>
              </div>
              <div>
                <span className="text-[#64748B]">Disbursed This Month:</span>{' '}
                <strong>
                  ₹{selectedContext.totalDisbursedThisMonth.toLocaleString()}
                </strong>
              </div>
              <div>
                <span className="text-[#64748B]">Outstanding Principal:</span>{' '}
                <strong>
                  ₹{selectedContext.totalOutstandingPrincipal.toLocaleString()}
                </strong>
              </div>
              <div>
                <span className="text-[#64748B]">Excess Over Ceiling:</span>{' '}
                <strong>
                  ₹{selectedContext.excessAmount.toLocaleString()}
                </strong>
              </div>
            </div>
          ) : null}
        </EnterpriseCard>
      )}
    </div>
  );
}
