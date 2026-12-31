import { useState } from 'react';
import { overtimeApi, type OvertimeRequestRecord } from '../../api/overtime';
import { formatTime12h } from '../../utils/timeFormat';

interface Props {
  requests: OvertimeRequestRecord[];
  mode: 'EMPLOYEE' | 'SUPERVISOR' | 'PPC' | 'MANAGER' | 'HR' | 'CEO' | 'CIO';
  onUpdated: () => void;
}

export function OvertimeInvestigationQueue({ requests, mode, onUpdated }: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkResult, setBulkResult] = useState<
    Array<{ assignmentId: string; ok: boolean; error?: string }> | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const assignments = requests.flatMap((r) =>
    (r.assignments ?? []).map((a: any) => ({ ...a, request: r })),
  );

  const filtered = assignments.filter((a) => {
    if (mode === 'EMPLOYEE') {
      return a.outcome === 'MISSING_IN' || a.outcome === 'MISSING_OUT';
    }
    if (mode === 'SUPERVISOR') {
      return (
        a.finalApprovalStatus === 'PENDING_SUPERVISOR' ||
        a.outcome === 'MISSING_IN' ||
        a.outcome === 'MISSING_OUT' ||
        ((a.outcome === 'LATE_IN' ||
          a.outcome === 'EARLY_CHECKOUT' ||
          a.outcome === 'LATE_OUT_BEYOND_GRACE') &&
          a.finalApprovalStatus === 'NOT_REQUIRED')
      );
    }
    if (mode === 'PPC') return a.finalApprovalStatus === 'PENDING_PPC';
    if (mode === 'MANAGER') {
      return (
        a.finalApprovalStatus === 'PENDING_MANAGER' ||
        a.finalApprovalStatus === 'REJECTED'
      );
    }
    if (mode === 'HR') {
      return (
        a.finalApprovalStatus === 'PENDING_HR' ||
        a.finalApprovalStatus === 'REJECTED'
      );
    }
    if (mode === 'CEO' || mode === 'CIO') {
      return (
        a.finalApprovalStatus === 'PENDING_CEO' ||
        a.finalApprovalStatus === 'REJECTED'
      );
    }
    return false;
  });

  if (filtered.length === 0) return null;

  const handleReverify = async (assignmentId: string) => {
    setBusyId(assignmentId);
    setError(null);
    setMessage(null);
    try {
      const res = await overtimeApi.reverifyAssignment(assignmentId);
      const outcome = res.data?.outcome;
      if (outcome === 'MISSING_IN' || outcome === 'MISSING_OUT') {
        setError(
          `Attendance is still incomplete (${outcome}). Complete Attendance correction before re-verifying.`,
        );
      } else {
        setMessage('Attendance re-verification succeeded. Routed to Supervisor approval.');
      }
      onUpdated();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Re-verification failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleInvestigate = async (
    assignmentId: string,
    decision: 'NET_HOURS' | 'FULL_SCHEDULED',
  ) => {
    const reason = reasons[assignmentId]?.trim() || '';
    if (decision === 'FULL_SCHEDULED' && !reason) {
      setError('Reason is mandatory when selecting FULL_SCHEDULED.');
      return;
    }
    setBusyId(assignmentId);
    setError(null);
    setMessage(null);
    try {
      await overtimeApi.investigateAssignment(assignmentId, { decision, reason });
      setMessage('Investigation submitted for PPC → Manager → CEO approval.');
      onUpdated();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Investigation failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleReview = async (
    assignmentId: string,
    decision: 'APPROVED' | 'REJECTED' | 'FULL_OT' | 'WORKED_OT',
  ) => {
    const remarks = reasons[assignmentId]?.trim() || '';
    if (decision === 'REJECTED' && !remarks) {
      setError('Reason is mandatory when rejecting OT.');
      return;
    }
    setBusyId(assignmentId);
    setError(null);
    setMessage(null);
    try {
      await overtimeApi.reviewInvestigation(assignmentId, {
        decision,
        remarks: remarks || undefined,
      });
      setMessage(`Investigation ${decision.toLowerCase()}.`);
      onUpdated();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Review failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleOverride = async (
    assignmentId: string,
    decision: 'FULL_OT' | 'WORKED_OT' | 'REJECTED',
  ) => {
    const justification = reasons[assignmentId]?.trim() || '';
    if (!justification) {
      setError('Mandatory justification is required to override a rejection.');
      return;
    }
    setBusyId(assignmentId);
    setError(null);
    setMessage(null);
    try {
      await overtimeApi.overrideRejection(assignmentId, {
        decision,
        justification,
      });
      const nextLabel =
        mode === 'MANAGER' ? 'HR' : mode === 'HR' ? 'CEO' : 'Final Approved';
      setMessage(`Rejection overridden (${decision}); routed to ${nextLabel}.`);
      onUpdated();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Override failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return;
    setBusyId('BULK');
    setError(null);
    setBulkResult(null);
    try {
      const res = await overtimeApi.bulkReviewInvestigations(
        selectedIds.map((assignmentId) => ({
          assignmentId,
          decision: 'APPROVED',
        })),
      );
      setBulkResult(res.data);
      setSelectedIds([]);
      onUpdated();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Bulk review failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-zinc-900">
          {mode === 'EMPLOYEE'
            ? 'Missing-Punch Re-verification'
            : mode === 'SUPERVISOR'
              ? 'OT Attendance Mismatch Investigations'
              : `Pending Investigation Approvals (${mode})`}
        </h3>
        {(mode === 'PPC' || mode === 'MANAGER' || mode === 'CEO' || mode === 'CIO') && selectedIds.length > 0 && (
          <button
            type="button"
            disabled={busyId === 'BULK'}
            onClick={handleBulkApprove}
            className="rounded bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:bg-zinc-800"
          >
            Bulk Approve ({selectedIds.length})
          </button>
        )}
      </div>
      {error && <div className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}
      {message && <div className="rounded bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{message}</div>}
      {bulkResult && (
        <div className="rounded border border-zinc-200 bg-zinc-50 p-2 text-xs">
          {bulkResult.map((r) => (
            <div key={r.assignmentId}>
              {r.assignmentId}: {r.ok ? 'APPROVED' : `FAILED (${r.error})`}
            </div>
          ))}
        </div>
      )}
      <div className="divide-y divide-zinc-100">
        {filtered.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
            <div className="flex items-center gap-2">
              {(mode === 'PPC' || mode === 'MANAGER' || mode === 'CEO' || mode === 'CIO') && (
                <input
                  type="checkbox"
                  checked={selectedIds.includes(a.id)}
                  onChange={(e) =>
                    setSelectedIds((prev) =>
                      e.target.checked ? [...prev, a.id] : prev.filter((x) => x !== a.id),
                    )
                  }
                />
              )}
              <div>
                <div className="font-medium text-zinc-900">
                  {a.request.jobName} ({a.request.otDate.slice(0, 10)} {formatTime12h(a.request.startTime)}–{formatTime12h(a.request.endTime)})
                </div>
                <div className="text-zinc-500">
                  Outcome: {a.outcome} • Scheduled: {a.scheduledMinutes ?? 0}m • Eligible: {a.netEligibleMinutes ?? 0}m • Payable: {a.payableMinutes ?? 0}m
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {mode === 'EMPLOYEE' && (
                <button
                  type="button"
                  disabled={busyId === a.id}
                  onClick={() => handleReverify(a.id)}
                  className="rounded bg-blue-600 px-2.5 py-1 text-white hover:bg-blue-700"
                >
                  Re-verify Attendance
                </button>
              )}
              {mode !== 'EMPLOYEE' && (
                <input
                  type="text"
                  placeholder={mode === 'SUPERVISOR' ? 'Reason (mandatory for Full)' : 'Remarks'}
                  value={reasons[a.id] ?? ''}
                  onChange={(e) => setReasons((p) => ({ ...p, [a.id]: e.target.value }))}
                  className="rounded border border-zinc-300 px-2 py-1 text-xs"
                />
              )}
              {mode === 'SUPERVISOR' &&
                (a.outcome === 'MISSING_IN' || a.outcome === 'MISSING_OUT') && (
                  <span className="rounded bg-red-50 px-2 py-1 text-red-700">
                    Ineligible — Awaiting Employee Attendance Correction &amp; Re-verification
                  </span>
                )}
              {mode === 'SUPERVISOR' &&
                a.outcome !== 'MISSING_IN' &&
                a.outcome !== 'MISSING_OUT' && (
                <>
                  <button
                    type="button"
                    disabled={busyId === a.id}
                    onClick={() => handleInvestigate(a.id, 'NET_HOURS')}
                    className="rounded border border-zinc-300 px-2 py-1 hover:bg-zinc-50"
                  >
                    Net Hours
                  </button>
                  <button
                    type="button"
                    disabled={busyId === a.id}
                    onClick={() => handleInvestigate(a.id, 'FULL_SCHEDULED')}
                    className="rounded bg-zinc-900 px-2 py-1 text-white hover:bg-zinc-800"
                  >
                    Full Scheduled
                  </button>
                </>
              )}
              {(mode === 'PPC' || mode === 'MANAGER' || mode === 'HR' || mode === 'CEO' || mode === 'CIO') &&
                a.finalApprovalStatus !== 'REJECTED' && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => handleReview(a.id, 'FULL_OT')}
                      className="rounded bg-emerald-600 px-2 py-1 text-white hover:bg-emerald-700"
                    >
                      Full OT
                    </button>
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => handleReview(a.id, 'WORKED_OT')}
                      className="rounded border border-emerald-600 px-2 py-1 text-emerald-700 hover:bg-emerald-50"
                    >
                      Worked OT
                    </button>
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => handleReview(a.id, 'REJECTED')}
                      className="rounded bg-red-600 px-2 py-1 text-white hover:bg-red-700"
                    >
                      Reject
                    </button>
                  </>
                )}
              {(mode === 'MANAGER' || mode === 'HR' || mode === 'CEO' || mode === 'CIO') &&
                a.finalApprovalStatus === 'REJECTED' && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => handleOverride(a.id, 'FULL_OT')}
                      className="rounded bg-amber-600 px-2 py-1 text-white hover:bg-amber-700"
                    >
                      Override (Full OT)
                    </button>
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => handleOverride(a.id, 'WORKED_OT')}
                      className="rounded border border-amber-600 px-2 py-1 text-amber-700 hover:bg-amber-50"
                    >
                      Override (Worked OT)
                    </button>
                    {(mode === 'CEO' || mode === 'CIO') && (
                      <button
                        type="button"
                        disabled={busyId === a.id}
                        onClick={() => handleOverride(a.id, 'REJECTED')}
                        className="rounded bg-red-600 px-2 py-1 text-white hover:bg-red-700"
                      >
                        Override (Final Reject)
                      </button>
                    )}
                  </>
                )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
