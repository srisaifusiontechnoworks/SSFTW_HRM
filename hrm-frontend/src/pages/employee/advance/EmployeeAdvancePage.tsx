import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import {
  advanceApi,
  type AdvanceCategory,
  type AdvanceRequestRecord,
} from '../../../api/advance';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../context/AuthContext';

export function EmployeeAdvancePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [requests, setRequests] = useState<AdvanceRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [category, setCategory] = useState<AdvanceCategory>('SALARY_ADVANCE');
  const [requestedAmount, setRequestedAmount] = useState('5000');
  const [tenureMonths, setTenureMonths] = useState('1');
  const [reason, setReason] = useState('');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await advanceApi.listRequests();
      setRequests(res.data);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load advance requests'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData();
  }, [authLoading, user, loadData]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await advanceApi.applyAdvance({
        category,
        requestedAmount: Number(requestedAmount),
        tenureMonths: Number(tenureMonths),
        reason,
      });
      setReason('');
      setSuccess('Advance request submitted.');
      void loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to submit advance request'));
    }
  };

  if (authLoading) return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  if (!user) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#182230]">
          My Advances &amp; Loans
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Apply for an interest-free salary advance or loan and track
          disbursement and repayments.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-xl border border-[#0F766E]/30 bg-[#0F766E]/10 p-3 text-sm text-[#0F766E]">
          {success}
        </div>
      )}

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Apply for Advance
        </h2>
        <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Advance Category *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as AdvanceCategory)}
              className="w-full rounded-[10px] border border-[#E5EAF0] bg-white px-3 py-2 text-sm"
            >
              <option value="SALARY_ADVANCE">Salary Advance</option>
              <option value="LOAN">Loan</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Requested Amount *
            </label>
            <input
              type="number"
              min={1}
              required
              value={requestedAmount}
              onChange={(e) => setRequestedAmount(e.target.value)}
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Repayment Tenure (Months) *
            </label>
            <input
              type="number"
              min={1}
              required
              value={tenureMonths}
              onChange={(e) => setTenureMonths(e.target.value)}
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Reason *
            </label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for advance"
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-[10px] bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white sm:col-span-2 sm:w-fit"
          >
            Submit Advance Request
          </button>
        </form>
      </EnterpriseCard>

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          My Advance Requests ({requests.length})
        </h2>
        {loading ? (
          <p className="py-6 text-center text-sm text-[#64748B]">Loading…</p>
        ) : requests.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#64748B]">
            No advance requests found.
          </p>
        ) : (
          <div className="space-y-3">
            {requests.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF0] p-4"
              >
                <div>
                  <p className="text-base font-semibold text-[#182230]">
                    {r.category} • ₹{Number(r.requestedAmount).toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Tenure: {r.tenureMonths} mo • Outstanding: ₹
                    {Number(r.outstandingPrincipal).toLocaleString()} •{' '}
                    {r.reason}
                  </p>
                </div>
                <StatusBadge status={r.status} />
              </div>
            ))}
          </div>
        )}
      </EnterpriseCard>
    </div>
  );
}
