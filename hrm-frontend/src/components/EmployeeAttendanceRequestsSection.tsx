import { useEffect, useMemo, useState } from 'react';
import {
  createMyAttendanceRequest,
  fetchMyAttendanceRequests,
  type AttendanceRecord,
  type AttendanceRequestRecord,
  type AttendanceRequestType,
} from '../api/attendance';
import { formatIstTime } from '../utils/time';

interface Props {
  records: AttendanceRecord[];
  onSubmitted?: () => void;
}

const STATUS_BADGE: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-800',
  HR_PROPOSED: 'bg-blue-100 text-blue-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-rose-100 text-rose-800',
  CANCELLED: 'bg-slate-100 text-slate-700',
};

export function EmployeeAttendanceRequestsSection({
  records,
  onSubmitted,
}: Props) {
  const [requests, setRequests] = useState<AttendanceRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [requestType, setRequestType] =
    useState<AttendanceRequestType>('MISSING_CHECK_IN');
  const [punchId, setPunchId] = useState('');
  const [requestedCheckIn, setRequestedCheckIn] = useState('');
  const [requestedCheckOut, setRequestedCheckOut] = useState('');
  const [reason, setReason] = useState('');

  const loadRequests = async () => {
    setLoading(true);
    try {
      const data = await fetchMyAttendanceRequests();
      setRequests(data);
    } catch {
      setError('Failed to load attendance requests');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRequests();
  }, []);

  const punchesForDate = useMemo(() => {
    const rec = records.find((r) => r.date.slice(0, 10) === date);
    return rec?.punches ?? [];
  }, [records, date]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!reason.trim()) {
      setError('Reason is required.');
      return;
    }
    if (requestType === 'INCORRECT_PUNCH' && !punchId) {
      setError('Please select the exact punch record to correct.');
      return;
    }

    setSubmitting(true);
    try {
      await createMyAttendanceRequest({
        date,
        requestType,
        punchId: requestType === 'INCORRECT_PUNCH' ? punchId : undefined,
        requestedCheckIn: requestedCheckIn
          ? new Date(`${date}T${requestedCheckIn}:00+05:30`).toISOString()
          : undefined,
        requestedCheckOut: requestedCheckOut
          ? new Date(`${date}T${requestedCheckOut}:00+05:30`).toISOString()
          : undefined,
        reason: reason.trim(),
      });
      setReason('');
      setPunchId('');
      setRequestedCheckIn('');
      setRequestedCheckOut('');
      setSuccess('Attendance regularization request submitted.');
      await loadRequests();
      onSubmitted?.();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to submit request';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900">
          Submit Attendance Regularization Request
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Request correction for a missing check-in, missing check-out, or
          incorrect punch.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Attendance Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setPunchId('');
                }}
                required
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Request Type
              </label>
              <select
                value={requestType}
                onChange={(e) =>
                  setRequestType(e.target.value as AttendanceRequestType)
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              >
                <option value="MISSING_CHECK_IN">Missing Check-In</option>
                <option value="MISSING_CHECK_OUT">Missing Check-Out</option>
                <option value="INCORRECT_PUNCH">Incorrect Punch</option>
              </select>
            </div>
          </div>

          {requestType === 'INCORRECT_PUNCH' && (
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Select Punch Record
              </label>
              <select
                value={punchId}
                onChange={(e) => setPunchId(e.target.value)}
                required
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              >
                <option value="">-- Select punch for {date} --</option>
                {punchesForDate.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.punchType} at {formatIstTime(p.punchTime)} ({p.source})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(requestType === 'MISSING_CHECK_IN' ||
              requestType === 'INCORRECT_PUNCH') && (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Requested Check-In Time (IST)
                </label>
                <input
                  type="time"
                  value={requestedCheckIn}
                  onChange={(e) => setRequestedCheckIn(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            )}

            {(requestType === 'MISSING_CHECK_OUT' ||
              requestType === 'INCORRECT_PUNCH') && (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Requested Check-Out Time (IST)
                </label>
                <input
                  type="time"
                  value={requestedCheckOut}
                  onChange={(e) => setRequestedCheckOut(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Reason *
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              placeholder="Explain why regularization is needed..."
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>

          {error && (
            <p className="rounded bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
              {error}
            </p>
          )}
          {success && (
            <p className="rounded bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700">
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Request'}
          </button>
        </form>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900">
          My Regularization Requests
        </h3>
        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Loading requests...</p>
        ) : requests.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No attendance regularization requests submitted yet.
          </p>
        ) : (
          <div className="mt-4 max-h-96 space-y-3 overflow-y-auto pr-1">
            {requests.map((req) => (
              <div
                key={req.id}
                className="rounded-md border border-slate-200 p-3 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-900">
                    {req.date.slice(0, 10)} • {req.requestType.replace(/_/g, ' ')}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[req.status] ?? 'bg-slate-100 text-slate-700'}`}
                  >
                    {req.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Reason: {req.reason}
                </p>
                {req.punch && (
                  <p className="mt-1 text-xs text-slate-500">
                    Targeted Punch: {req.punch.punchType} at{' '}
                    {formatIstTime(req.punch.punchTime)}
                  </p>
                )}
                {req.hrReason && (
                  <p className="mt-1 text-xs text-blue-700">
                    HR Proposal: {req.hrReason}
                    {req.proposedCheckIn
                      ? ` | In: ${formatIstTime(req.proposedCheckIn)}`
                      : ''}
                    {req.proposedCheckOut
                      ? ` | Out: ${formatIstTime(req.proposedCheckOut)}`
                      : ''}
                  </p>
                )}
                {req.ceoDecisionReason && (
                  <p className="mt-1 text-xs text-slate-700">
                    CEO Decision: {req.ceoDecisionReason}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
