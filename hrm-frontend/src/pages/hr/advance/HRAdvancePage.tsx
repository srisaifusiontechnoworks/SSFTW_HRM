import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import {
  advanceApi,
  type AdvanceCategory,
  type AdvancePolicyRecord,
  type AdvanceRequestRecord,
} from '../../../api/advance';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../context/AuthContext';

export function HRAdvancePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [policies, setPolicies] = useState<AdvancePolicyRecord[]>([]);
  const [requests, setRequests] = useState<AdvanceRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [category, setCategory] = useState<AdvanceCategory>('SALARY_ADVANCE');
  const [salaryComponents, setSalaryComponents] = useState<
    Array<{ code: string; name: string; active: boolean }>
  >([]);
  const [salaryComponent, setSalaryComponent] = useState('');
  const [maxConcurrent, setMaxConcurrent] = useState('1');
  const [maxDeduction, setMaxDeduction] = useState('10000');
  const [effectiveFrom, setEffectiveFrom] = useState('');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [polRes, reqRes, compRes] = await Promise.all([
        advanceApi.listPolicies(),
        advanceApi.listRequests(),
        advanceApi.getSalaryComponents().catch(() => ({ data: [] })),
      ]);
      setPolicies(polRes.data);
      setRequests(reqRes.data);
      const comps = Array.isArray(compRes.data) ? compRes.data : [];
      setSalaryComponents(comps);
      if (comps.length > 0 && !salaryComponent) {
        setSalaryComponent(comps[0].code);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load HR advance data'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData();
  }, [authLoading, user, loadData]);

  const handleCreatePolicy = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await advanceApi.createPolicy({
        category,
        salaryComponent,
        maxConcurrentAdvances: Number(maxConcurrent),
        maxMonthlyDeduction: Number(maxDeduction),
        repaymentStartMonthsAfter: 1,
        effectiveFrom,
      });
      void loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to submit advance policy'));
    }
  };

  if (authLoading) return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  if (!user) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#182230]">
          HR Advance &amp; Loan Administration
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Configure advance policies, review employee requests, and record
          disbursements or manual repayments.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Advance Requests ({requests.length})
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
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Earned Snap: ₹{Number(r.earnedSalarySnap ?? 0).toLocaleString()} •
                    Outstanding: ₹{Number(r.outstandingPrincipal).toLocaleString()}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={r.status} />
                  {r.status === 'PENDING_APPROVAL' && (
                    <button
                      type="button"
                      onClick={() =>
                        void advanceApi
                          .reviewRequest(r.id, 'APPROVED', 'HR verified')
                          .then(() => loadData())
                      }
                      className="rounded-lg bg-[#0F766E] px-3 py-1 text-xs font-semibold text-white"
                    >
                      HR Verify
                    </button>
                  )}
                  {r.status === 'APPROVED_AWAITING_DISBURSEMENT' && (
                    <button
                      type="button"
                      onClick={() =>
                        void advanceApi
                          .disburseRequest(r.id, `DISB-${Date.now()}`)
                          .then(() => loadData())
                      }
                      className="rounded-lg bg-[#2563EB] px-3 py-1 text-xs font-semibold text-white"
                    >
                      Disburse Full Amount
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </EnterpriseCard>

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Submit Advance Policy ({policies.length})
        </h2>
        <form onSubmit={handleCreatePolicy} className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Category *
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
              Salary Component *
            </label>
            {salaryComponents.length === 0 ? (
              <p className="rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Salary components are not configured yet. Advance policy
                configuration is unavailable until the trusted salary-component
                source is integrated.
              </p>
            ) : (
              <select
                required
                value={salaryComponent}
                onChange={(e) => setSalaryComponent(e.target.value)}
                className="w-full rounded-[10px] border border-[#E5EAF0] bg-white px-3 py-2 text-sm"
              >
                {salaryComponents.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Max Concurrent Advances *
            </label>
            <input
              type="number"
              min={1}
              required
              value={maxConcurrent}
              onChange={(e) => setMaxConcurrent(e.target.value)}
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Max Monthly Deduction *
            </label>
            <input
              type="number"
              min={1}
              required
              value={maxDeduction}
              onChange={(e) => setMaxDeduction(e.target.value)}
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#182230]">
              Effective From *
            </label>
            <input
              type="date"
              required
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={salaryComponents.length === 0 || !salaryComponent}
            className="rounded-[10px] bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2 sm:w-fit"
          >
            Submit Policy for Executive Approval
          </button>
        </form>
      </EnterpriseCard>
    </div>
  );
}
