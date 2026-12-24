import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import {
  approveAttendanceRequest,
  fetchAttendanceRequests,
  proposeAttendanceCorrection,
  rejectAttendanceRequest,
  type AttendanceRequestRecord,
  type AttendanceRequestStatus,
  type AttendanceStatus,
} from '../api/attendance';
import { useAuth } from '../context/AuthContext';
import { formatIstTime } from '../utils/time';

const STATUS_BADGE: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-800',
  HR_PROPOSED: 'bg-blue-100 text-blue-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-rose-100 text-rose-800',
  CANCELLED: 'bg-slate-100 text-slate-700',
};

function toIstTimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hh}:${mm}`;
}

export function AttendanceRequestsPanel({
  initialRequestId,
  onApproved,
}: {
  initialRequestId?: string | null;
  onApproved?: () => void;
}) {
  const { user } = useAuth();
  const isHr = user?.category === 'HR';
  const isCeo = user?.category === 'CEO';

  const [requests, setRequests] = useState<AttendanceRequestRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<AttendanceRequestStatus | ''>(
    isCeo ? 'HR_PROPOSED' : '',
  );
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AttendanceRequestRecord | null>(null);

  const [proposedCheckIn, setProposedCheckIn] = useState('');
  const [proposedCheckOut, setProposedCheckOut] = useState('');
  const [proposedStatus, setProposedStatus] =
    useState<AttendanceStatus>('PRESENT');
  const [hrReason, setHrReason] = useState('');
  const [ceoReason, setCeoReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAttendanceRequests({
        status: statusFilter || undefined,
        search: search.trim() || undefined,
        page: 1,
        limit: 50,
      });
      setRequests(res.data);
      setTotal(res.total);
    } catch {
      setError('Failed to load attendance requests');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!initialRequestId) return;
    const found = requests.find((r) => r.id === initialRequestId);
    if (found) {
      openModal(found);
      return;
    }
    apiClient
      .get<AttendanceRequestRecord>(`/attendance/requests/${initialRequestId}`)
      .then((res) => {
        if (res.data) openModal(res.data);
      })
      .catch(() => {
        // Non-blocking if unauthorized or not found
      });
  }, [initialRequestId, requests]);

  const openModal = (req: AttendanceRequestRecord) => {
    setSelected(req);
    setError(null);
    const dateStr = req.date.slice(0, 10);
    setProposedCheckIn(
      toIstTimeInput(req.proposedCheckIn ?? req.requestedCheckIn),
    );
    setProposedCheckOut(
      toIstTimeInput(req.proposedCheckOut ?? req.requestedCheckOut),
    );
    setProposedStatus(req.proposedStatus ?? 'PRESENT');
    setHrReason(req.hrReason ?? '');
    setCeoReason(req.ceoDecisionReason ?? '');
    void dateStr;
  };

  const handlePropose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!hrReason.trim()) {
      setError('HR correction reason is required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const dateStr = selected.date.slice(0, 10);
    try {
      await proposeAttendanceCorrection(selected.id, {
        proposedCheckIn: proposedCheckIn
          ? new Date(`${dateStr}T${proposedCheckIn}:00+05:30`).toISOString()
          : null,
        proposedCheckOut: proposedCheckOut
          ? new Date(`${dateStr}T${proposedCheckOut}:00+05:30`).toISOString()
          : null,
        proposedStatus,
        hrReason: hrReason.trim(),
      });
      setSelected(null);
      await load();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to submit proposal',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async () => {
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    try {
      await approveAttendanceRequest(selected.id, {
        decisionReason: ceoReason.trim() || undefined,
      });
      setSelected(null);
      await load();
      onApproved?.();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to approve request',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!selected) return;
    if (!ceoReason.trim()) {
      setError('Rejection reason is required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await rejectAttendanceRequest(selected.id, {
        decisionReason: ceoReason.trim(),
      });
      setSelected(null);
      await load();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to reject request',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Attendance Regularization Requests ({total})
          </h3>
          <p className="text-xs text-slate-500">
            {isHr
              ? 'Review employee requests and propose corrections for CEO approval.'
              : 'Review HR-proposed attendance corrections and approve or reject.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee..."
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          />
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as AttendanceRequestStatus | '')
            }
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="HR_PROPOSED">HR_PROPOSED</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REJECTED">REJECTED</option>
          </select>
        </div>
      </div>

      {loading ? (
        <p className="mt-4 text-sm text-slate-500">Loading requests...</p>
      ) : requests.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">
          No attendance regularization requests found.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">Employee</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Reason</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.map((req) => (
                <tr key={req.id}>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">
                    {req.employee?.employeeCode} — {req.employee?.firstName}{' '}
                    {req.employee?.lastName}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">
                    {req.date.slice(0, 10)}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">
                    {req.requestType.replace(/_/g, ' ')}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[req.status] ?? 'bg-slate-100 text-slate-700'}`}
                    >
                      {req.status}
                    </span>
                  </td>
                  <td className="max-w-xs truncate py-2.5 pr-3 text-slate-600">
                    {req.reason}
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => openModal(req)}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {isHr && req.status === 'PENDING'
                        ? 'Review & Propose'
                        : isCeo && req.status === 'HR_PROPOSED'
                          ? 'Review & Decide'
                          : 'View'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h4 className="text-lg font-semibold text-slate-900">
                  {selected.employee?.employeeCode} —{' '}
                  {selected.employee?.firstName} {selected.employee?.lastName}
                </h4>
                <p className="text-xs text-slate-500">
                  Date: {selected.date.slice(0, 10)} •{' '}
                  {selected.requestType.replace(/_/g, ' ')} • Status:{' '}
                  {selected.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-sm text-slate-500 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-md bg-slate-50 p-3 text-xs text-slate-700">
              <p>
                <strong>Employee Reason:</strong> {selected.reason}
              </p>
              <p>
                <strong>Original Attendance:</strong> Check-In:{' '}
                {formatIstTime(selected.attendance?.checkIn)} | Check-Out:{' '}
                {formatIstTime(selected.attendance?.checkOut)} | Status:{' '}
                {selected.attendance?.status ?? 'None'}
              </p>
              {selected.punch && (
                <p>
                  <strong>Targeted Punch:</strong> {selected.punch.punchType} at{' '}
                  {formatIstTime(selected.punch.punchTime)} (
                  {selected.punch.source})
                </p>
              )}
              <p>
                <strong>Employee Requested:</strong> Check-In:{' '}
                {formatIstTime(selected.requestedCheckIn)} | Check-Out:{' '}
                {formatIstTime(selected.requestedCheckOut)}
              </p>
              {selected.hrReason && (
                <p className="text-blue-800">
                  <strong>HR Proposal ({selected.hrReviewedBy?.username}):</strong>{' '}
                  {selected.hrReason} | In:{' '}
                  {formatIstTime(selected.proposedCheckIn)} | Out:{' '}
                  {formatIstTime(selected.proposedCheckOut)} | Status:{' '}
                  {selected.proposedStatus}
                </p>
              )}
              {selected.ceoDecisionReason && (
                <p>
                  <strong>
                    CEO Decision ({selected.ceoReviewedBy?.username}):
                  </strong>{' '}
                  {selected.ceoDecisionReason}
                </p>
              )}
            </div>

            {isHr && selected.status === 'PENDING' && (
              <form onSubmit={handlePropose} className="mt-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Proposed Check-In (IST)
                    </label>
                    <input
                      type="time"
                      value={proposedCheckIn}
                      onChange={(e) => setProposedCheckIn(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Proposed Check-Out (IST)
                    </label>
                    <input
                      type="time"
                      value={proposedCheckOut}
                      onChange={(e) => setProposedCheckOut(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Proposed Status
                    </label>
                    <select
                      value={proposedStatus}
                      onChange={(e) =>
                        setProposedStatus(e.target.value as AttendanceStatus)
                      }
                      className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                    >
                      <option value="PRESENT">PRESENT</option>
                      <option value="HALF_DAY">HALF_DAY</option>
                      <option value="ABSENT">ABSENT</option>
                      <option value="ON_LEAVE">ON_LEAVE</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    HR Correction Reason *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={hrReason}
                    onChange={(e) => setHrReason(e.target.value)}
                    placeholder="Mandatory reason for CEO review..."
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                </div>
                {error && (
                  <p className="text-xs text-rose-600">{error}</p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {submitting ? 'Submitting...' : 'Submit Proposal to CEO'}
                  </button>
                </div>
              </form>
            )}

            {isCeo && selected.status === 'HR_PROPOSED' && (
              <div className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    CEO Decision Reason (optional for approve, required for reject)
                  </label>
                  <textarea
                    rows={2}
                    value={ceoReason}
                    onChange={(e) => setCeoReason(e.target.value)}
                    placeholder="Enter decision reason..."
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                </div>
                {error && (
                  <p className="text-xs text-rose-600">{error}</p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleReject}
                    className="rounded bg-rose-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleApprove}
                    className="rounded bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Approve & Apply
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
