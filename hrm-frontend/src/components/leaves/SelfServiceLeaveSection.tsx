import { useState, type FormEvent } from 'react';
import { Calendar } from 'lucide-react';
import type {
  HalfDaySession,
  LeaveBalanceDto,
  LeaveLedgerRecord,
  LeaveRequestRecord,
} from '../../api/leaves';
import { LeaveStatsSection } from './LeaveStatsSection';
import { EnterpriseCard } from '../ui/Card';
import { StatusBadge } from '../ui/StatusBadge';

export interface SelfServiceLeaveSectionProps {
  balance: LeaveBalanceDto | null;
  selectedMonthLabel: string;
  selectedMonthValue: string;
  balanceLoading: boolean;
  balanceError: string | null;
  myRequests: LeaveRequestRecord[];
  myHistory: LeaveLedgerRecord[];
  loading: boolean;
  submitting: boolean;
  message: string | null;
  error: string | null;
  onMonthStep: (delta: number) => void;
  onMonthInputChange: (value: string) => void;
  onApplyLeave: (payload: {
    startDate: string;
    endDate: string;
    isHalfDay: boolean;
    halfDaySession: HalfDaySession;
    reason: string;
  }) => Promise<boolean>;
  onRequestCancellation: (
    requestId: string,
    cancelReason: string,
  ) => Promise<boolean>;
  onViewTimeline: (leaveRequestId: string) => void;
}

export function SelfServiceLeaveSection({
  balance,
  selectedMonthLabel,
  selectedMonthValue,
  balanceLoading,
  balanceError,
  myRequests,
  myHistory,
  loading,
  submitting,
  message,
  error,
  onMonthStep,
  onMonthInputChange,
  onApplyLeave,
  onRequestCancellation,
  onViewTimeline,
}: SelfServiceLeaveSectionProps) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDaySession, setHalfDaySession] =
    useState<HalfDaySession>('FIRST_HALF');
  const [reason, setReason] = useState('');

  const [cancelModalReq, setCancelModalReq] =
    useState<LeaveRequestRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const handleApply = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onApplyLeave({
      startDate,
      endDate,
      isHalfDay,
      halfDaySession,
      reason,
    });
    if (ok) {
      setStartDate('');
      setEndDate('');
      setIsHalfDay(false);
      setReason('');
    }
  };

  const handleCancelSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelModalReq) return;
    const ok = await onRequestCancellation(cancelModalReq.id, cancelReason);
    if (ok) {
      setCancelModalReq(null);
      setCancelReason('');
    }
  };

  return (
    <div className="space-y-6">
      <LeaveStatsSection
        balance={balance}
        selectedMonthLabel={selectedMonthLabel}
        selectedMonthValue={selectedMonthValue}
        balanceLoading={balanceLoading}
        balanceError={balanceError}
        onMonthStep={onMonthStep}
        onMonthInputChange={onMonthInputChange}
      />

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Apply for Casual Leave
        </h2>
        <form onSubmit={handleApply} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#182230]">
              Start Date
            </label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (isHalfDay || !endDate) setEndDate(e.target.value);
              }}
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#182230]">
              End Date
            </label>
            <input
              type="date"
              required
              disabled={isHalfDay}
              value={isHalfDay ? startDate : endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none disabled:bg-slate-50"
            />
          </div>

          <div className="flex items-center gap-3 sm:col-span-2">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-[#182230]">
              <input
                type="checkbox"
                checked={isHalfDay}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIsHalfDay(checked);
                  if (checked && startDate) setEndDate(startDate);
                }}
                className="h-4 w-4 rounded border-[#E5EAF0] text-[#2563EB]"
              />
              Half-day leave
            </label>

            {isHalfDay && (
              <select
                value={halfDaySession}
                onChange={(e) =>
                  setHalfDaySession(e.target.value as HalfDaySession)
                }
                className="rounded-[10px] border border-[#E5EAF0] px-3 py-1.5 text-sm focus:border-[#2563EB] focus:outline-none"
              >
                <option value="FIRST_HALF">First Half</option>
                <option value="SECOND_HALF">Second Half</option>
              </select>
            )}
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#182230]">
              Reason
            </label>
            <textarea
              required
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for leave request"
              className="w-full rounded-[10px] border border-[#E5EAF0] p-3 text-sm focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] rounded-[10px] bg-[#2563EB] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Leave Request'}
            </button>
          </div>
        </form>
      </EnterpriseCard>

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          My Leave Requests
        </h2>
        {loading ? (
          <p className="py-6 text-center text-sm text-[#64748B]">
            Loading your leave requests...
          </p>
        ) : myRequests.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#64748B]">
            You have not submitted any leave requests yet.
          </p>
        ) : (
          <div className="space-y-3">
            {myRequests.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF0] p-4"
              >
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[#182230]">
                    <Calendar className="h-4 w-4" aria-hidden="true" />
                    {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)} · CL:{' '}
                    {Number(r.clDays)} · LOP: {Number(r.lopDays)}
                    {r.isHalfDay ? ` · ${r.halfDaySession}` : ''}
                  </p>
                  {r.reason && (
                    <p className="mt-1 text-xs text-[#64748B]">{r.reason}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={r.status} />
                  <button
                    type="button"
                    onClick={() => onViewTimeline(r.id)}
                    className="min-h-[36px] rounded-lg border border-[#E5EAF0] bg-white px-3 py-1 text-xs font-semibold text-[#182230] hover:bg-slate-50"
                  >
                    Timeline
                  </button>
                  {(r.status === 'PENDING' || r.status === 'APPROVED') &&
                    (r.cancellations?.some((c) => c.status === 'PENDING') ? (
                      <span className="rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-semibold text-[#D97706]">
                        Cancellation Requested
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setCancelModalReq(r);
                          setCancelReason('');
                        }}
                        className="min-h-[36px] rounded-lg border border-[#D84B50]/30 bg-[#D84B50]/10 px-3 py-1 text-xs font-semibold text-[#D84B50] hover:bg-[#D84B50]/20"
                      >
                        Request Cancellation
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </EnterpriseCard>

      {myHistory.length > 0 && (
        <EnterpriseCard>
          <h2 className="mb-4 text-lg font-semibold text-[#182230]">
            My Leave Ledger History
          </h2>
          <div className="space-y-2">
            {myHistory.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5EAF0] px-3.5 py-2.5 text-xs"
              >
                <span className="font-semibold text-[#182230]">
                  {h.transactionType}
                </span>
                <span className="text-[#64748B]">
                  {h.year}-{String(h.month).padStart(2, '0')} • Qty:{' '}
                  {Number(h.quantity)}
                </span>
                {h.remarks && (
                  <span className="text-[#64748B]">{h.remarks}</span>
                )}
              </div>
            ))}
          </div>
        </EnterpriseCard>
      )}

      {cancelModalReq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-[#182230]">
              Request Leave Cancellation
            </h3>
            <p className="mt-1 text-sm text-[#64748B]">
              {cancelModalReq.startDate.slice(0, 10)} →{' '}
              {cancelModalReq.endDate.slice(0, 10)}
            </p>
            <form onSubmit={handleCancelSubmit} className="mt-4 space-y-4">
              <textarea
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation"
                className="w-full rounded-xl border border-[#E5EAF0] p-3 text-sm focus:border-[#2563EB] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelModalReq(null)}
                  className="min-h-[40px] rounded-xl border border-[#E5EAF0] px-4 text-sm font-medium text-[#182230]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !cancelReason.trim()}
                  className="min-h-[40px] rounded-xl bg-[#D84B50] px-4 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Submit Cancellation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
