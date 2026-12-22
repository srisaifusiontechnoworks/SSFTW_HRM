import { useCallback, useEffect, useState, type FormEvent } from 'react';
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

export function HROvertimePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OvertimeRequestRecord[]>([]);
  const [rates, setRates] = useState<OvertimeRateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReq, setSelectedReq] =
    useState<OvertimeRequestRecord | null>(null);
  const [modalMode, setModalMode] = useState<'details' | 'timeline'>('details');

  const [rateMultiplier, setRateMultiplier] = useState('1.5');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [rateReason, setRateReason] = useState('');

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
      setError(extractApiErrorMessage(err, 'Failed to load HR overtime data'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData();
  }, [authLoading, user, loadData]);

  const handleProposeRate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await overtimeApi.proposeRate({
        rateMultiplier: Number(rateMultiplier),
        effectiveFrom,
        reason: rateReason,
      });
      setRateReason('');
      void loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to propose OT rate'));
    }
  };

  if (authLoading) return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  if (!user) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#182230]">
          HR Overtime Administration
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          HR OT approval queue, full-interval attendance verification, payroll
          readiness, and rate proposals.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Overtime Requests ({requests.length})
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
                canApproveReject={
                  r.status === 'PENDING_APPROVAL' &&
                  r.currentWorkflowStage === 'HR'
                }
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
          Propose OT Rate Change
        </h2>
        <form onSubmit={handleProposeRate} className="mb-4 grid gap-3 sm:grid-cols-3">
          <input
            type="number"
            step="0.1"
            required
            value={rateMultiplier}
            onChange={(e) => setRateMultiplier(e.target.value)}
            placeholder="Multiplier"
            className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
          />
          <input
            type="date"
            required
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
            className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            value={rateReason}
            onChange={(e) => setRateReason(e.target.value)}
            placeholder="Reason"
            className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-[10px] bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white sm:col-span-3 sm:w-fit"
          >
            Propose Rate Change
          </button>
        </form>
        <div className="space-y-2">
          {rates.map((rt) => (
            <div
              key={rt.id}
              className="flex items-center justify-between rounded-lg border border-[#E5EAF0] px-3.5 py-2.5 text-xs"
            >
              <span>
                {Number(rt.rateMultiplier)}x • Effective {rt.effectiveFrom.slice(0, 10)} •{' '}
                {rt.reason}
              </span>
              <StatusBadge status={rt.status} />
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
