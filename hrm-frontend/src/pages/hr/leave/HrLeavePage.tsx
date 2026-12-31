import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Calendar, CheckCircle2, XCircle } from 'lucide-react';
import { apiClient, extractApiErrorMessage } from '../../../api/client';
import {
  leavesApi,
  type HalfDaySession,
  type LeaveRequestRecord,
} from '../../../api/leaves';
import { LeaveStatsSection } from '../../../components/leaves/LeaveStatsSection';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { LeaveWorkflowHistoryModal } from '../../../components/workflow/LeaveWorkflowHistoryModal';
import { useLeaveMyData } from '../../../hooks/useLeaveMyData';
import { useI18n } from '../../../i18n/I18nContext';

interface AdminEmployeeOption {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
}

export function HrLeavePage() {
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

  const [tab, setTab] = useState<'my' | 'approvals' | 'admin' | 'uninformed'>(
    'approvals',
  );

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
  const [hrPendingIds, setHrPendingIds] = useState<Set<string>>(new Set());
  const [hrLoading, setHrLoading] = useState(false);
  const [hrSubmitting, setHrSubmitting] = useState(false);
  const [hrMessage, setHrMessage] = useState<string | null>(null);
  const [hrError, setHrError] = useState<string | null>(null);

  const [reviewModal, setReviewModal] = useState<{
    req: LeaveRequestRecord;
    mode: 'hr' | 'exception';
    decision: 'APPROVED' | 'REJECTED';
  } | null>(null);
  const [workflowRequestId, setWorkflowRequestId] = useState<string | null>(
    null,
  );
  const [reviewRemarks, setReviewRemarks] = useState('');

  const [adminEmployees, setAdminEmployees] = useState<AdminEmployeeOption[]>(
    [],
  );
  const [adminEmpId, setAdminEmpId] = useState('');
  const [absDate, setAbsDate] = useState('');
  const [absEndDate, setAbsEndDate] = useState('');
  const [absSelectedDates, setAbsSelectedDates] = useState<
    Record<string, number>
  >({});
  const [absDecision, setAbsDecision] = useState<'REGULARIZE_CL' | 'MARK_LOP'>(
    'MARK_LOP',
  );
  const [absReason, setAbsReason] = useState('');
  const [isRegularizing, setIsRegularizing] = useState(false);

  const loadApprovals = useCallback(async () => {
    if (!user) return;
    setHrLoading(true);
    setHrError(null);
    try {
      const [reqRes, pendingRes] = await Promise.all([
        leavesApi.listRequests(),
        leavesApi.getMyPendingApprovals(),
      ]);
      setTeamRequests(reqRes.data);
      setHrPendingIds(
        new Set(pendingRes.data.map((item) => item.leaveRequest.id)),
      );
    } catch (err: unknown) {
      setHrError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setHrLoading(false);
    }
  }, [user, t]);

  const loadAdminEmployees = useCallback(async () => {
    if (!user) return;
    try {
      const empRes = await apiClient.get<{
        data?: AdminEmployeeOption[];
        items?: AdminEmployeeOption[];
      }>('/employees?limit=100');
      const list = Array.isArray(empRes.data)
        ? empRes.data
        : (empRes.data.data ?? empRes.data.items ?? []);
      setAdminEmployees(list);
    } catch (err: unknown) {
      setHrError(extractApiErrorMessage(err, t('app.error')));
    }
  }, [user, t]);

  useEffect(() => {
    if (authLoading || !user) return;
    if (tab === 'approvals') {
      void loadApprovals();
    } else if (tab === 'admin') {
      void loadAdminEmployees();
    }
  }, [authLoading, user, tab, loadApprovals, loadAdminEmployees]);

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
    if (!reviewModal || hrSubmitting) return;
    if (reviewModal.decision === 'REJECTED' && !reviewRemarks.trim()) {
      setHrError('Rejection remarks are required.');
      return;
    }
    setHrSubmitting(true);
    setHrError(null);
    setHrMessage(null);
    try {
      if (reviewModal.mode === 'exception') {
        await leavesApi.exceptionReview(
          reviewModal.req.id,
          reviewModal.decision,
          reviewRemarks.trim() || undefined,
        );
      } else {
        await leavesApi.hrReview(
          reviewModal.req.id,
          reviewModal.decision,
          reviewRemarks.trim() || undefined,
        );
      }
      setHrMessage(`Request ${reviewModal.decision.toLowerCase()}.`);
      setReviewModal(null);
      setReviewRemarks('');
      await loadApprovals();
    } catch (err: unknown) {
      setHrError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setHrSubmitting(false);
    }
  };

  const handleRegularizeAbsence = async (e: FormEvent) => {
    e.preventDefault();
    if (isRegularizing) return;
    setHrMessage(null);
    setHrError(null);
    const effectiveEndDate =
      absDecision === 'MARK_LOP' && absEndDate ? absEndDate : absDate;
    const isMultiDay =
      absDecision === 'MARK_LOP' &&
      Boolean(absDate) &&
      Boolean(effectiveEndDate) &&
      effectiveEndDate > absDate;

    const selectedEntries = Object.entries(absSelectedDates)
      .filter(([, days]) => days === 0.5 || days === 1)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, lopDays]) => ({ date, lopDays }));

    if (isMultiDay && selectedEntries.length === 0) {
      setHrError('Select at least one LOP date within the absence range.');
      return;
    }

    const markLopDates =
      absDecision === 'MARK_LOP'
        ? selectedEntries.length > 0
          ? selectedEntries
          : [{ date: absDate, lopDays: 1 }]
        : undefined;
    const totalLopDays = markLopDates
      ? markLopDates.reduce((sum, item) => sum + item.lopDays, 0)
      : 0;

    setIsRegularizing(true);
    try {
      await leavesApi.regularizeAbsence({
        employeeId: adminEmpId,
        startDate: absDate,
        endDate: effectiveEndDate,
        investigationReason: absReason,
        decision: absDecision,
        clDays: absDecision === 'REGULARIZE_CL' ? 1 : 0,
        lopDays: totalLopDays,
        selectedDates: markLopDates,
      });
      setHrMessage('Uninformed absence regularized.');
      setAbsReason('');
      setAbsSelectedDates({});
    } catch (err: unknown) {
      setHrError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setIsRegularizing(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="py-8 text-center text-sm text-[#64748B]">
        {t('app.loading')}
      </div>
    );
  }

  const hrExceptionList = teamRequests.filter(
    (r) =>
      r.status === 'PENDING' &&
      r.employee?.category === 'MANAGER' &&
      r.requiresHrException === true &&
      r.exceptionStatus === 'PENDING',
  );
  const hrEmployeeReviewList = teamRequests.filter(
    (r) =>
      r.status === 'PENDING' &&
      hrPendingIds.has(r.id) &&
      !hrExceptionList.some((x) => x.id === r.id),
  );
  const hrHistoryList = teamRequests.filter(
    (r) =>
      !hrExceptionList.some((x) => x.id === r.id) &&
      !hrEmployeeReviewList.some((x) => x.id === r.id),
  );

  const activeMessage = tab === 'my' ? myMessage : hrMessage;
  const activeError = tab === 'my' ? myError : hrError;

  return (
    <div className="space-y-6 text-[#172B45]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#142D4E]">{t('nav.leave')}</h1>
          <p className="text-sm text-[#64748B]">
            HR Leave Reviews, Cancellations, and Absence Regularization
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
          <button
            type="button"
            onClick={() => setTab('admin')}
            className={`min-h-[44px] rounded-xl px-5 py-2.5 text-sm font-semibold transition ${
              tab === 'admin'
                ? 'bg-[#356DF3] text-white shadow-xs'
                : 'border border-[#E5EAF1] bg-white text-[#172B45] hover:bg-[#F5F7FA]'
            }`}
          >
            Leave Admin
          </button>
          <button
            type="button"
            onClick={() => setTab('uninformed')}
            className={`min-h-[44px] rounded-xl px-5 py-2.5 text-sm font-semibold transition ${
              tab === 'uninformed'
                ? 'bg-[#356DF3] text-white shadow-xs'
                : 'border border-[#E5EAF1] bg-white text-[#172B45] hover:bg-[#F5F7FA]'
            }`}
          >
            Uninformed Absences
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
                        ]
                          .filter(Boolean)
                          .join(' | ')}
                        {r.isHalfDay ? ` · ${r.halfDaySession}` : ''}
                      </p>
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
        <div className="space-y-6">
          <EnterpriseCard>
            <h2 className="mb-4 text-lg font-semibold text-[#142D4E]">
              Supervisor / PM Exception Reviews ({hrExceptionList.length})
            </h2>
            {hrLoading ? (
              <p className="text-sm text-[#64748B]">{t('app.loading')}</p>
            ) : hrExceptionList.length === 0 ? (
              <p className="text-sm text-[#64748B]">
                No pending exception reviews.
              </p>
            ) : (
              <div className="space-y-3">
                {hrExceptionList.map((r) => (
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
                        {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setWorkflowRequestId(r.id)}
                        className="inline-flex min-h-[44px] items-center rounded-xl border border-[#E5EAF1] bg-white px-3.5 py-2 text-sm font-semibold text-[#172B45] hover:bg-slate-50"
                      >
                        Timeline
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewModal({
                            req: r,
                            mode: 'exception',
                            decision: 'APPROVED',
                          });
                          setReviewRemarks('');
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#27996B] px-4 py-2 text-sm font-semibold text-white"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewModal({
                            req: r,
                            mode: 'exception',
                            decision: 'REJECTED',
                          });
                          setReviewRemarks('');
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-sm font-semibold text-white"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </EnterpriseCard>

          <EnterpriseCard>
            <h2 className="mb-4 text-lg font-semibold text-[#142D4E]">
              Employee Leave Reviews ({hrEmployeeReviewList.length})
            </h2>
            {hrLoading ? (
              <p className="text-sm text-[#64748B]">{t('app.loading')}</p>
            ) : hrEmployeeReviewList.length === 0 ? (
              <p className="text-sm text-[#64748B]">
                No pending employee leave reviews.
              </p>
            ) : (
              <div className="space-y-3">
                {hrEmployeeReviewList.map((r) => (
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
                        {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setReviewModal({
                            req: r,
                            mode: 'hr',
                            decision: 'APPROVED',
                          });
                          setReviewRemarks('');
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#27996B] px-4 py-2 text-sm font-semibold text-white"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewModal({
                            req: r,
                            mode: 'hr',
                            decision: 'REJECTED',
                          });
                          setReviewRemarks('');
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-sm font-semibold text-white"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </EnterpriseCard>

          <EnterpriseCard>
            <h2 className="mb-4 text-lg font-semibold text-[#142D4E]">
              Decision History ({hrHistoryList.length})
            </h2>
            {hrHistoryList.length === 0 ? (
              <p className="text-sm text-[#64748B]">{t('app.noData')}</p>
            ) : (
              <div className="space-y-3">
                {hrHistoryList.map((r) => (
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
                        {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)}
                      </p>
                    </div>
                    <StatusBadge status={r.status} />
                  </div>
                ))}
              </div>
            )}
          </EnterpriseCard>
        </div>
      )}

      {tab === 'admin' && (
        <EnterpriseCard>
          <form onSubmit={handleRegularizeAbsence} className="space-y-4">
            <h2 className="text-lg font-semibold text-[#142D4E]">
              Regularize Uninformed Absence (HR)
            </h2>
            <div className="grid gap-4 sm:grid-cols-4">
              <select
                required
                value={adminEmpId}
                onChange={(e) => setAdminEmpId(e.target.value)}
                className="min-h-[44px] rounded-xl border border-[#E5EAF1] bg-white px-3 text-base"
              >
                <option value="">Select Employee</option>
                {adminEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName} – {emp.employeeCode}
                  </option>
                ))}
              </select>
              <input
                type="date"
                required
                value={absDate}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setAbsDate(nextStart);
                  if (!absEndDate || absEndDate < nextStart) {
                    setAbsEndDate(nextStart);
                  }
                  setAbsSelectedDates({});
                }}
                className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
              />
              {absDecision === 'MARK_LOP' && (
                <input
                  type="date"
                  min={absDate || undefined}
                  value={absEndDate || absDate}
                  onChange={(e) => {
                    setAbsEndDate(e.target.value);
                    setAbsSelectedDates({});
                  }}
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
                />
              )}
              <select
                value={absDecision}
                onChange={(e) =>
                  setAbsDecision(
                    e.target.value as 'REGULARIZE_CL' | 'MARK_LOP',
                  )
                }
                className="min-h-[44px] rounded-xl border border-[#E5EAF1] bg-white px-3 text-base"
              >
                <option value="MARK_LOP">Mark as Unpaid (LOP)</option>
                <option value="REGULARIZE_CL">Regularize as CL</option>
              </select>
              <input
                type="text"
                required
                placeholder="Investigation Reason"
                value={absReason}
                onChange={(e) => setAbsReason(e.target.value)}
                className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
              />
            </div>

            {absDecision === 'MARK_LOP' &&
              absDate &&
              (absEndDate || absDate) >= absDate &&
              (() => {
                const endStr = absEndDate || absDate;
                const dates: string[] = [];
                const cur = new Date(`${absDate}T00:00:00.000Z`);
                const end = new Date(`${endStr}T00:00:00.000Z`);
                while (
                  !Number.isNaN(cur.getTime()) &&
                  cur <= end &&
                  dates.length < 62
                ) {
                  dates.push(cur.toISOString().slice(0, 10));
                  cur.setUTCDate(cur.getUTCDate() + 1);
                }
                const selectedCount = Object.values(absSelectedDates).filter(
                  (v) => v === 0.5 || v === 1,
                ).length;
                const totalLop = Object.values(absSelectedDates).reduce(
                  (sum, v) => sum + (v === 0.5 || v === 1 ? v : 0),
                  0,
                );
                return (
                  <div className="space-y-2 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#142D4E]">
                      <span className="font-medium">
                        Select LOP Dates ({dates.length} day
                        {dates.length === 1 ? '' : 's'} in range)
                      </span>
                      <span className="font-semibold">
                        Selected: {selectedCount} date
                        {selectedCount === 1 ? '' : 's'} | Total LOP: {totalLop}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {dates.map((d) => {
                        const val = absSelectedDates[d];
                        const checked = val === 0.5 || val === 1;
                        return (
                          <label
                            key={d}
                            className="flex items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const isChecked = e.target.checked;
                                setAbsSelectedDates((prev) => {
                                  const next = { ...prev };
                                  if (isChecked) {
                                    next[d] = 1;
                                  } else {
                                    delete next[d];
                                  }
                                  return next;
                                });
                              }}
                            />
                            <span>{d}</span>
                            {checked && (
                              <select
                                value={String(val)}
                                onChange={(e) => {
                                  const amt = Number(e.target.value);
                                  setAbsSelectedDates((prev) => ({
                                    ...prev,
                                    [d]: amt,
                                  }));
                                }}
                                className="ml-1 rounded border border-[#E5EAF1] px-1 py-0.5 text-xs"
                              >
                                <option value="1">1</option>
                                <option value="0.5">0.5</option>
                              </select>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

            <button
              type="submit"
              disabled={isRegularizing}
              className="min-h-[44px] rounded-xl bg-[#356DF3] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#2858D6] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isRegularizing ? 'Recording…' : 'Record Decision'}
            </button>
          </form>
        </EnterpriseCard>
      )}

      {cancelModalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-[#142D4E]">
              Request Leave Cancellation
            </h3>
            <form onSubmit={submitCancellation} className="mt-4 space-y-4">
              <textarea
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation"
                className="w-full rounded-xl border border-[#E5EAF1] p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelModalReq(null)}
                  className="min-h-[40px] rounded-xl border border-[#E5EAF1] px-4 text-sm font-medium"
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
                className="w-full rounded-xl border border-[#E5EAF1] p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewModal(null)}
                  className="min-h-[40px] rounded-xl border border-[#E5EAF1] px-4 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    hrSubmitting ||
                    (reviewModal.decision === 'REJECTED' &&
                      !reviewRemarks.trim())
                  }
                  className={`min-h-[40px] rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50 ${
                    reviewModal.decision === 'APPROVED'
                      ? 'bg-[#27996B]'
                      : 'bg-[#DC2626]'
                  }`}
                >
                  Confirm{' '}
                  {reviewModal.decision === 'APPROVED'
                    ? 'Approval'
                    : 'Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {tab === 'uninformed' && <UninformedAbsencesQueue />}
      <LeaveWorkflowHistoryModal
        leaveRequestId={workflowRequestId}
        onClose={() => setWorkflowRequestId(null)}
      />
    </div>
  );
}

function UninformedAbsencesQueue() {
  const [items, setItems] = useState<
    Array<{
      id: string;
      employeeId: string;
      startDate: string;
      endDate: string;
      status?: string;
      investigationReason: string;
      routingStatus?: string | null;
      routingError?: string | null;
      employee?: {
        employeeCode?: string;
        firstName?: string;
        lastName?: string;
        department?: { name?: string } | null;
      } | null;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [clInput, setClInput] = useState<Record<string, string>>({});
  const [lopInput, setLopInput] = useState<Record<string, string>>({});
  const [remarksInput, setRemarksInput] = useState<Record<string, string>>({});

  const loadQueue = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await leavesApi.listUnauthorizedAbsences();
      const rows = Array.isArray(res.data) ? res.data : [];
      setItems(rows as typeof items);
    } catch {
      setError('Failed to load uninformed absence cases');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadQueue();
  }, []);

  const pendingItems = items.filter((i) => i.status === 'PENDING');

  const handleResolve = async (id: string) => {
    const clDays = Number(clInput[id] ?? 0);
    const lopDays = Number(lopInput[id] ?? 1);
    const remarks = (remarksInput[id] ?? '').trim();
    if (!remarks) {
      setError('Remarks are required to resolve an uninformed absence');
      return;
    }
    if (clDays < 0 || lopDays < 0 || clDays + lopDays <= 0) {
      setError('CL and LOP days must be non-negative and sum to > 0');
      return;
    }
    setResolvingId(id);
    setError(null);
    setSuccess(null);
    try {
      await leavesApi.resolveUninformedAbsence(id, { clDays, lopDays, remarks });
      setSuccess('Uninformed absence resolved.');
      await loadQueue();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to resolve uninformed absence',
      );
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-[#E5EAF1] bg-white p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-[#172B45]">
            Uninformed Absences Queue
          </h2>
          <p className="text-xs text-[#64748B]">
            Pending cases: {pendingItems.length}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadQueue()}
          className="rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-[#172B45] hover:bg-[#F5F7FA]"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
          {success}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#64748B]">Loading uninformed absences...</p>
      ) : pendingItems.length === 0 ? (
        <p className="text-sm text-[#64748B]">
          No pending uninformed absence cases.
        </p>
      ) : (
        <div className="space-y-3">
          {pendingItems.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[#E5EAF1] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-[#172B45]">
                  {item.employee
                    ? `${item.employee.firstName ?? ''} ${item.employee.lastName ?? ''} (${item.employee.employeeCode ?? item.employeeId})`
                    : item.employeeId}{' '}
                  • {item.startDate.slice(0, 10)}
                </div>
                {item.routingStatus === 'FAILED' && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                    Routing Failed: {item.routingError ?? 'Missing Assigned HR'}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#64748B]">{item.investigationReason}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  placeholder="CL Days (e.g. 0.5)"
                  value={clInput[item.id] ?? '0'}
                  onChange={(e) =>
                    setClInput((p) => ({ ...p, [item.id]: e.target.value }))
                  }
                  className="rounded-lg border border-[#E5EAF1] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  placeholder="LOP Days (e.g. 0.5)"
                  value={lopInput[item.id] ?? '1'}
                  onChange={(e) =>
                    setLopInput((p) => ({ ...p, [item.id]: e.target.value }))
                  }
                  className="rounded-lg border border-[#E5EAF1] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  placeholder="Mandatory remarks"
                  value={remarksInput[item.id] ?? ''}
                  onChange={(e) =>
                    setRemarksInput((p) => ({ ...p, [item.id]: e.target.value }))
                  }
                  className="rounded-lg border border-[#E5EAF1] px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={resolvingId === item.id}
                  onClick={() => void handleResolve(item.id)}
                  className="rounded-lg bg-[#356DF3] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2557D6] disabled:opacity-50"
                >
                  {resolvingId === item.id ? 'Resolving...' : 'Resolve'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
