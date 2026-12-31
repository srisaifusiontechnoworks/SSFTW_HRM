import { useEffect, useState } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import { payrollApi, type PayrollRunRecord } from '../../../api/payroll';

export function CEOPayrollPage() {
  const [runs, setRuns] = useState<PayrollRunRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectRemarks, setRejectRemarks] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRuns = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await payrollApi.listRuns();
      setRuns(data);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to load payroll runs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRuns();
  }, []);

  const handleReview = async (
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    remarks?: string,
  ) => {
    if (submittingId) return;
    if (decision === 'REJECTED' && !remarks?.trim()) {
      setError('Please enter rejection remarks before rejecting.');
      return;
    }
    setSubmittingId(id);
    setError(null);
    setStatusMessage(null);
    try {
      await payrollApi.reviewRun(id, { decision, remarks: remarks?.trim() });
      setRejectingId(null);
      setRejectRemarks('');
      setStatusMessage(
        decision === 'APPROVED'
          ? 'Payroll run approved.'
          : 'Payroll run rejected and returned to DRAFT for HR correction.',
      );
      await loadRuns();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, 'Failed to review payroll run'));
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-zinc-900">Executive Payroll Approval</h1>
        <p className="text-sm text-zinc-600">
          Review, approve, or reject prepared payroll runs.
        </p>
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {statusMessage}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-zinc-200 bg-white shadow-xs">
        {loading ? (
          <div className="p-4 text-sm text-zinc-500">Loading payroll runs...</div>
        ) : runs.length === 0 ? (
          <div className="p-4 text-sm text-zinc-500">No payroll runs available.</div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {runs.map((run) => (
              <div key={run.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <div className="text-sm font-medium text-zinc-900">
                    Run #{run.id.slice(-6)} ({run.month}/{run.year})
                  </div>
                  <div className="text-xs text-zinc-500">
                    Status: {run.status} • Payment: {run.paymentStatus}
                  </div>
                </div>
                {run.status === 'DRAFT' && (
                  <div className="flex flex-col items-end gap-2">
                    <div className="flex gap-2">
                      <button
                        disabled={submittingId === run.id}
                        onClick={() => handleReview(run.id, 'APPROVED')}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        disabled={submittingId === run.id}
                        onClick={() => {
                          setRejectingId(rejectingId === run.id ? null : run.id);
                          setRejectRemarks('');
                          setError(null);
                        }}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                    {rejectingId === run.id && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={rejectRemarks}
                          onChange={(e) => setRejectRemarks(e.target.value)}
                          placeholder="Rejection remarks (required)"
                          className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs"
                        />
                        <button
                          disabled={submittingId === run.id}
                          onClick={() => handleReview(run.id, 'REJECTED', rejectRemarks)}
                          className="rounded-lg bg-red-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          Confirm Reject
                        </button>
                      </div>
                    )}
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
export default CEOPayrollPage;
