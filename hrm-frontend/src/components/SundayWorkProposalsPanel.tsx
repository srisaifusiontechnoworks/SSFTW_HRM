import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  approveSundayWorkProposal,
  fetchSundayWorkProposals,
  proposeSundayWork,
  rejectSundayWorkProposal,
  type SundayWorkProposalRecord,
  type SundayWorkScope,
} from '../api/attendance';
import { useAuth } from '../context/AuthContext';

interface DepartmentOption {
  id: string;
  name: string;
  code: string;
}

export function SundayWorkProposalsPanel({
  departments,
}: {
  departments: DepartmentOption[];
}) {
  const { user } = useAuth();
  const isHr = user?.category === 'HR';
  const isCeo = user?.category === 'CEO';

  const [proposals, setProposals] = useState<SundayWorkProposalRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [date, setDate] = useState('');
  const [scope, setScope] = useState<SundayWorkScope>('ALL_EMPLOYEES');
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchSundayWorkProposals();
      setProposals(list);
    } catch {
      setError('Failed to load Sunday working day proposals.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleDept = (id: string) => {
    setSelectedDeptIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handlePropose = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await proposeSundayWork({
        date,
        scope,
        departmentIds: scope === 'SELECTED_DEPARTMENTS' ? selectedDeptIds : undefined,
        reason,
      });
      setSuccess('Sunday working day proposal submitted for CEO approval.');
      setDate('');
      setReason('');
      setSelectedDeptIds([]);
      await load();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response
          ?.data?.message ?? 'Failed to submit Sunday proposal.';
      setError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReview = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setError(null);
    setSuccess(null);
    setReviewingId(id);
    try {
      const decReason = reviewReasons[id]?.trim() || undefined;
      if (decision === 'APPROVED') {
        await approveSundayWorkProposal(id, decReason);
      } else {
        await rejectSundayWorkProposal(id, decReason);
      }
      setSuccess(`Proposal ${decision.toLowerCase()} successfully.`);
      await load();
    } catch {
      setError('Failed to review proposal.');
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {isHr && (
        <form
          onSubmit={handlePropose}
          className="rounded-lg border border-slate-200 bg-white p-5 space-y-4"
        >
          <h3 className="text-base font-semibold text-slate-800">
            Propose Sunday Working Day (HR)
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Sunday Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Scope
              </label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as SundayWorkScope)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="ALL_EMPLOYEES">All Employees</option>
                <option value="SELECTED_DEPARTMENTS">Selected Departments</option>
              </select>
            </div>
          </div>

          {scope === 'SELECTED_DEPARTMENTS' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Select Departments
              </label>
              <div className="flex flex-wrap gap-2">
                {departments.map((d) => (
                  <label
                    key={d.id}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-200 px-2.5 py-1 text-xs cursor-pointer hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={selectedDeptIds.includes(d.id)}
                      onChange={() => toggleDept(d.id)}
                    />
                    {d.name}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600">
              Reason / Remarks
            </label>
            <textarea
              required
              minLength={3}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why Sunday working is required..."
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Proposal to CEO'}
          </button>
        </form>
      )}

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          {success}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-800">
            Sunday Working Day Proposals
          </h3>
          <button
            type="button"
            onClick={() => void load()}
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading proposals...</div>
        ) : proposals.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">
            No Sunday working day proposals found.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {proposals.map((p) => (
              <div key={p.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900">
                      {p.date.slice(0, 10)} (Sunday)
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        p.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : p.status === 'REJECTED'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {p.status}
                    </span>
                    <span className="text-xs text-slate-500">
                      {p.scope === 'ALL_EMPLOYEES'
                        ? 'All Employees'
                        : `Departments: ${p.departments.map((d) => d.department.name).join(', ')}`}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500">
                    Proposed by {p.proposedBy?.username || 'HR'}
                  </span>
                </div>
                <p className="text-sm text-slate-700">{p.reason}</p>
                {p.decisionReason && (
                  <p className="text-xs text-slate-600">
                    CEO Remarks: {p.decisionReason}
                  </p>
                )}

                {isCeo && p.status === 'PENDING' && (
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <input
                      type="text"
                      placeholder="Optional CEO decision remarks..."
                      value={reviewReasons[p.id] ?? ''}
                      onChange={(e) =>
                        setReviewReasons((prev) => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))
                      }
                      className="flex-1 min-w-[200px] rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={reviewingId === p.id}
                      onClick={() => void handleReview(p.id, 'APPROVED')}
                      className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={reviewingId === p.id}
                      onClick={() => void handleReview(p.id, 'REJECTED')}
                      className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
