import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Calendar, CheckCircle2, XCircle } from 'lucide-react';
import { extractApiErrorMessage } from '../../../api/client';
import {
  leavesApi,
  type HalfDaySession,
  type LeaveRequestRecord,
} from '../../../api/leaves';
import { LeaveStatsSection } from '../../../components/leaves/LeaveStatsSection';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useLeaveMyData } from '../../../hooks/useLeaveMyData';
import { useI18n } from '../../../i18n/I18nContext';

export function SupervisorLeavePage() {
  const { t } = useI18n();
  const {
    user,
    authLoading,
    balance,
    selectedMonthLabel,
    selectedMonthValue,
    balanceLoading,
    balanceError,
    myRequests,
    myHistory,
    loading: myLoading,
    submitting: mySubmitting,
    message: myMessage,
    error: myError,
    handleMonthStep,
    handleMonthInputChange,
    applyLeave,
    requestCancellation,
  } = useLeaveMyData();

  const [tab, setTab] = useState<'my' | 'approvals'>('approvals');

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDaySession, setHalfDaySession] =
    useState<HalfDaySession>('FIRST_HALF');
  const [reason, setReason] = useState('');

  const [cancelModalReq, setCancelModalReq] =
    useState<LeaveRequestRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const [teamRequests, setTeamRequests] = useState<LeaveRequestRecord[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamSubmitting, setTeamSubmitting] = useState(false);
  const [teamMessage, setTeamMessage] = useState<string | null>(null);
  const [teamError, setTeamError] = useState<string | null>(null);

  const [reviewModal, setReviewModal] = useState<{
    req: LeaveRequestRecord;
    decision: 'APPROVED' | 'REJECTED';
  } | null>(null);
  const [reviewRemarks, setReviewRemarks] = useState('');

  const loadTeamRequests = useCallback(async () => {
    if (!user) return;
    setTeamLoading(true);
    setTeamError(null);
    try {
      const res = await leavesApi.listRequests();
      setTeamRequests(res.data);
    } catch (err: unknown) {
      setTeamError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setTeamLoading(false);
    }
  }, [user, t]);

  useEffect(() => {
    if (authLoading || !user || tab !== 'approvals') return;
    void loadTeamRequests();
  }, [authLoading, user, tab, loadTeamRequests]);

  const handleApply = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await applyLeave({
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

  const submitCancellation = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelModalReq) return;
    const ok = await requestCancellation(cancelModalReq.id, cancelReason);
    if (ok) {
      setCancelModalReq(null);
      setCancelReason('');
    }
  };

  const submitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewModal || teamSubmitting) return;
    if (reviewModal.decision === 'REJECTED' && !reviewRemarks.trim()) {
      setTeamError('Rejection remarks are required.');
      return;
    }
    setTeamSubmitting(true);
    setTeamError(null);
    setTeamMessage(null);
    try {
      await leavesApi.supervisorReview(
        reviewModal.req.id,
        reviewModal.decision,
        reviewRemarks.trim() || undefined,
      );
      setTeamMessage(`Request ${reviewModal.decision.toLowerCase()}.`);
      setReviewModal(null);
      setReviewRemarks('');
      await loadTeamRequests();
    } catch (err: unknown) {
      setTeamError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setTeamSubmitting(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="py-8 text-center text-sm text-[#64748B]">
        {t('app.loading')}
      </div>
    );
  }

  const activeMessage = tab === 'my' ? myMessage : teamMessage;
  const activeError = tab === 'my' ? myError : teamError;

  return (
    <div className="space-y-6 text-[#172B45]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#142D4E]">{t('nav.leave')}</h1>
          <p className="text-sm text-[#64748B]">
            Supervisor Leave Management &amp; Team Approvals
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('my')}
            className={`min-h-[44px] rounded-xl px-5 py-2.5 text-sm font-semibold transition ${
              tab === 'my'
                ? 'bg-[#356DF3] text-white shadow-xs'
                : 'border border-[#E5EAF1] bg-white text-[#172B45] hover:bg-[#F5F7FA]'
            }`}
          >
            {t('dashboard.myRequests')}
          </button>
          <button
            type="button"
            onClick={() => setTab('approvals')}
            className={`min-h-[44px] rounded-xl px-5 py-2.5 text-sm font-semibold transition ${
              tab === 'approvals'
                ? 'bg-[#356DF3] text-white shadow-xs'
                : 'border border-[#E5EAF1] bg-white text-[#172B45] hover:bg-[#F5F7FA]'
            }`}
          >
            {t('dashboard.pendingApprovals')}
          </button>
        </div>
      </div>

      {activeMessage && (
        <div className="rounded-xl border border-[#159B69]/30 bg-[#159B69]/10 p-4 text-sm font-medium text-[#159B69]">
          {activeMessage}
        </div>
      )}
      {activeError && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-4 text-sm font-medium text-[#D84B50]">
          {activeError}
        </div>
      )}

      {tab === 'my' && (
        <div className="space-y-6">
          <LeaveStatsSection
            balance={balance}
            selectedMonthLabel={selectedMonthLabel}
            selectedMonthValue={selectedMonthValue}
            balanceLoading={balanceLoading}
            balanceError={balanceError}
            onMonthStep={(delta) => void handleMonthStep(delta)}
            onMonthInputChange={(value) => void handleMonthInputChange(value)}
          />

          <EnterpriseCard>
            <form onSubmit={handleApply} className="space-y-4">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-[#142D4E]">
                <Calendar className="h-5 w-5 text-[#356DF3]" />
                {t('dashboard.applyLeave')}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-[#172B45]">
                    Start Date
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] px-3 text-base focus:border-[#356DF3] focus:outline-none"
                  />
                </div>
                {!isHalfDay && (
                  <div>
                    <label className="mb-1 block text-sm font-medium text-[#172B45]">
                      End Date
                    </label>
                    <input
                      type="date"
                      required
                      value={endDate}
                      min={startDate || undefined}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] px-3 text-base focus:border-[#356DF3] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-base text-[#172B45]">
                  <input
                    type="checkbox"
                    checked={isHalfDay}
                    onChange={(e) => setIsHalfDay(e.target.checked)}
                    className="h-5 w-5 accent-[#356DF3]"
                  />
                  Half-Day Leave (0.5 day)
                </label>
                {isHalfDay && (
                  <select
                    value={halfDaySession}
                    onChange={(e) =>
                      setHalfDaySession(e.target.value as HalfDaySession)
                    }
                    className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base focus:border-[#356DF3] focus:outline-none"
                  >
                    <option value="FIRST_HALF">First Half (Morning)</option>
                    <option value="SECOND_HALF">Second Half (Afternoon)</option>
                  </select>
                )}
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-[#172B45]">
                  Reason (Optional)
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason for leave"
                  className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] px-3 text-base focus:border-[#356DF3] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={mySubmitting}
                className="min-h-[44px] rounded-xl bg-[#356DF3] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#2858D6] disabled:opacity-50"
              >
                {mySubmitting ? t('app.loading') : t('app.submit')}
              </button>
            </form>
          </EnterpriseCard>

          <EnterpriseCard>
            <h3 className="mb-4 text-lg font-semibold text-[#142D4E]">
              {t('dashboard.myRequests')}
            </h3>
            {myLoading ? (
              <p className="text-base text-[#64748B]">{t('app.loading')}</p>
            ) : myRequests.length === 0 ? (
              <p className="text-base text-[#64748B]">{t('app.noData')}</p>
            ) : (
              <div className="space-y-3">
                {myRequests.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF1] p-4"
                  >
                    <div>
                      <p className="text-base font-semibold text-[#172B45]">
                        {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)}
                      </p>
                      <p className="text-sm text-[#64748B]">
                        {[
                          Number(r.clDays) > 0
                            ? `CL – ${Number(r.clDays)} ${Number(r.clDays) === 1 ? 'day' : 'days'}`
                            : null,
                          Number(r.lopDays) > 0
                            ? `LOP – ${Number(r.lopDays)} ${Number(r.lopDays) === 1 ? 'day' : 'days'}`
                            : null,
                          Number(r.bridgedDays) > 0
                            ? `${Number(r.bridgedDays)} bridged`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' | ')}
                        {r.isHalfDay ? ` · ${r.halfDaySession}` : ''}
                      </p>
                      {r.reason && (
                        <p className="mt-1 text-sm text-[#64748B]">
                          Reason: &quot;{r.reason}&quot;
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={r.status} />
                      {(r.status === 'PENDING' || r.status === 'APPROVED') &&
                        (r.cancellations?.some(
                          (c) => c.status === 'PENDING',
                        ) ? (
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
                            className="min-h-[40px] rounded-xl border border-[#D84B50]/40 px-3 text-sm font-medium text-[#D84B50] hover:bg-[#D84B50]/10"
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

          <EnterpriseCard>
            <h3 className="mb-4 text-lg font-semibold text-[#142D4E]">
              My Leave History
            </h3>
            {myLoading ? (
              <p className="text-base text-[#64748B]">{t('app.loading')}</p>
            ) : myHistory.length === 0 ? (
              <p className="text-base text-[#64748B]">{t('app.noData')}</p>
            ) : (
              <div className="space-y-2">
                {myHistory.map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5EAF1] px-4 py-3 text-sm"
                  >
                    <div>
                      <span className="font-semibold text-[#172B45]">
                        {h.transactionType}
                      </span>
                      <span className="ml-2 text-[#64748B]">
                        {h.effectiveDate
                          ? h.effectiveDate.slice(0, 10)
                          : h.startDate
                            ? h.endDate && h.endDate !== h.startDate
                              ? `${h.startDate.slice(0, 10)} → ${h.endDate.slice(0, 10)}`
                              : h.startDate.slice(0, 10)
                            : (h.createdAt?.slice(0, 10) ?? '')}
                      </span>
                      {h.remarks && (
                        <span className="ml-2 text-[#64748B]">
                          · {h.remarks}
                        </span>
                      )}
                    </div>
                    <span className="font-semibold text-[#142D4E]">
                      {Number(h.quantity) > 0
                        ? `+${Number(h.quantity)}`
                        : Number(h.quantity)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </EnterpriseCard>
        </div>
      )}

      {tab === 'approvals' && (
        <EnterpriseCard>
          <h2 className="mb-4 text-lg font-semibold text-[#142D4E]">
            Assigned Team Leave Requests ({teamRequests.length})
          </h2>
          {teamLoading ? (
            <p className="text-base text-[#64748B]">{t('app.loading')}</p>
          ) : teamRequests.length === 0 ? (
            <p className="text-base text-[#64748B]">{t('app.noData')}</p>
          ) : (
            <div className="space-y-3">
              {teamRequests.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF1] p-4"
                >
                  <div>
                    <p className="text-base font-semibold text-[#172B45]">
                      {r.employee?.firstName} {r.employee?.lastName} –{' '}
                      {r.employee?.employeeCode}
                    </p>
                    <p className="text-sm text-[#64748B]">
                      {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)} ·{' '}
                      {[
                        Number(r.clDays) > 0
                          ? `CL – ${Number(r.clDays)} ${Number(r.clDays) === 1 ? 'day' : 'days'}`
                          : null,
                        Number(r.lopDays) > 0
                          ? `LOP – ${Number(r.lopDays)} ${Number(r.lopDays) === 1 ? 'day' : 'days'}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' | ')}
                      {r.isHalfDay ? ` · ${r.halfDaySession}` : ''}
                    </p>
                    {r.reason && (
                      <p className="mt-1 text-sm text-[#64748B]">
                        Reason: &quot;{r.reason}&quot;
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <StatusBadge status={r.status} />
                      <StatusBadge status={r.supervisorStatus} />
                    </div>
                  </div>
                  {r.supervisorStatus === 'PENDING' && r.status === 'PENDING' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setReviewModal({ req: r, decision: 'APPROVED' });
                          setReviewRemarks('');
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#27996B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1F7C56]"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewModal({ req: r, decision: 'REJECTED' });
                          setReviewRemarks('');
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-sm font-semibold text-white hover:bg-[#B91C1C]"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </EnterpriseCard>
      )}

      {cancelModalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-[#142D4E]">
              Request Leave Cancellation
            </h3>
            <p className="mt-1 text-sm text-[#64748B]">
              {cancelModalReq.startDate.slice(0, 10)} →{' '}
              {cancelModalReq.endDate.slice(0, 10)}
            </p>
            <form onSubmit={submitCancellation} className="mt-4 space-y-4">
              <textarea
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation"
                className="w-full rounded-xl border border-[#E5EAF1] p-3 text-sm focus:border-[#356DF3] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelModalReq(null)}
                  className="min-h-[40px] rounded-xl border border-[#E5EAF1] px-4 text-sm font-medium text-[#172B45]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={mySubmitting || !cancelReason.trim()}
                  className="min-h-[40px] rounded-xl bg-[#D84B50] px-4 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Submit Cancellation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-[#142D4E]">
              {reviewModal.decision === 'APPROVED'
                ? 'Approve Leave Request'
                : 'Reject Leave Request'}
            </h3>
            <p className="mt-1 text-sm text-[#64748B]">
              {reviewModal.req.employee?.firstName}{' '}
              {reviewModal.req.employee?.lastName} ·{' '}
              {reviewModal.req.startDate.slice(0, 10)} →{' '}
              {reviewModal.req.endDate.slice(0, 10)}
            </p>
            <form onSubmit={submitReview} className="mt-4 space-y-4">
              <textarea
                required={reviewModal.decision === 'REJECTED'}
                rows={3}
                value={reviewRemarks}
                onChange={(e) => setReviewRemarks(e.target.value)}
                placeholder={
                  reviewModal.decision === 'REJECTED'
                    ? 'Rejection remarks (required)'
                    : 'Remarks (optional)'
                }
                className="w-full rounded-xl border border-[#E5EAF1] p-3 text-sm focus:border-[#356DF3] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewModal(null)}
                  className="min-h-[40px] rounded-xl border border-[#E5EAF1] px-4 text-sm font-medium text-[#172B45]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    teamSubmitting ||
                    (reviewModal.decision === 'REJECTED' &&
                      !reviewRemarks.trim())
                  }
                  className={`min-h-[40px] rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50 ${
                    reviewModal.decision === 'APPROVED'
                      ? 'bg-[#27996B]'
                      : 'bg-[#DC2626]'
                  }`}
                >
                  Confirm {reviewModal.decision === 'APPROVED' ? 'Approval' : 'Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
