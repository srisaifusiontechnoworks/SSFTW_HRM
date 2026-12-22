import { useCallback, useEffect, useState } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import {
  overtimeApi,
  type OvertimeRateRecord,
  type OvertimeRequestRecord,
} from '../../../api/overtime';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { OvertimeRequestCard } from '../../../components/overtime/OvertimeRequestCard';
import { OvertimeRequestDetailModal } from '../../../components/overtime/OvertimeRequestDetailModal';
import { useAuth } from '../../../context/AuthContext';

export function CEOOvertimePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OvertimeRequestRecord[]>([]);
  const [rates, setRates] = useState<OvertimeRateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReq, setSelectedReq] =
    useState<OvertimeRequestRecord | null>(null);
  const [modalMode, setModalMode] = useState<'details' | 'timeline'>('details');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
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
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData();
  }, [authLoading, user, loadData]);

  if (authLoading) return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  if (!user) return null;

  const pendingApprovals = requests.filter((r) => r.status === 'PENDING_APPROVAL');
  const payrollReady = requests.filter((r) => r.status === 'PAYROLL_READY');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#182230]">
          Executive Overtime Overview
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Final executive OT approvals, attendance verification monitoring,
          payroll-ready summary, and OT rate governance.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Pending Final Approval</p>
          <p className="mt-1 text-2xl font-bold text-[#182230]">{pendingApprovals.length}</p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Payroll Ready</p>
          <p className="mt-1 text-2xl font-bold text-[#0F766E]">{payrollReady.length}</p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Total OT Requests</p>
          <p className="mt-1 text-2xl font-bold text-[#2563EB]">{requests.length}</p>
        </EnterpriseCard>
      </div>

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          All Overtime Requests
        </h2>
        {loading ? (
          <p className="py-6 text-center text-sm text-[#64748B]">Loading…</p>
        ) : requests.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#64748B]">No OT requests found.</p>
        ) : (
          <div className="space-y-3">
            {requests.map((r) => (
              <OvertimeRequestCard
                key={r.id}
                request={r}
                userCategory={user.category}
                canApproveReject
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
          OT Rate Proposals &amp; History
        </h2>
        <div className="space-y-2">
          {rates.map((rt) => (
            <div
              key={rt.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5EAF0] px-3.5 py-2.5 text-xs"
            >
              <span>
                Multiplier: <strong>{Number(rt.rateMultiplier)}x</strong> • Effective:{' '}
                {rt.effectiveFrom.slice(0, 10)} • {rt.reason}
              </span>
              <div className="flex items-center gap-2">
                <StatusBadge status={rt.status} />
                {rt.status === 'PENDING' && (
                  <button
                    type="button"
                    onClick={() =>
                      void overtimeApi.reviewRate(rt.id, 'APPROVED').then(() => loadData())
                    }
                    className="rounded bg-[#0F766E] px-2.5 py-1 text-white"
                  >
                    Approve Rate
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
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
