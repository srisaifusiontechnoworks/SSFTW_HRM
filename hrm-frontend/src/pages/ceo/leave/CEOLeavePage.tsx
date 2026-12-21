import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, ShieldAlert, XCircle } from 'lucide-react';
import { apiClient, extractApiErrorMessage } from '../../../api/client';
import {
  leavesApi,
  type CancellationRestorationDecision,
  type LeaveCancellationRecord,
  type LeaveRequestRecord,
  type UninformedAbsenceRecord,
} from '../../../api/leaves';
import { PendingCancellationsSection } from '../../../components/leaves/PendingCancellationsSection';
import { EnterpriseCard, StatCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { LeaveWorkflowHistoryModal } from '../../../components/workflow/LeaveWorkflowHistoryModal';
import { useAuth } from '../../../context/AuthContext';
import { useI18n } from '../../../i18n/I18nContext';

interface AdminEmployeeOption {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
}

export function CEOLeavePage() {
  const { user, isLoading: authLoading } = useAuth();
  const { t } = useI18n();

  const [tab, setTab] = useState<'approvals' | 'admin'>('approvals');
  const [teamRequests, setTeamRequests] = useState<LeaveRequestRecord[]>([]);
  const [pendingCancellations, setPendingCancellations] = useState<
    LeaveCancellationRecord[]
  >([]);
  const [ceoAbsences, setCeoAbsences] = useState<UninformedAbsenceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reviewModal, setReviewModal] = useState<{
    req: LeaveRequestRecord;
    decision: 'APPROVED' | 'REJECTED';
    isEarlyDecision: boolean;
  } | null>(null);
  const [workflowRequestId, setWorkflowRequestId] = useState<string | null>(
    null,
  );
  const [reviewRemarks, setReviewRemarks] = useState('');

  const [overrideModal, setOverrideModal] =
    useState<LeaveRequestRecord | null>(null);
  const [overrideDecision, setOverrideDecision] = useState<
    'APPROVED' | 'REJECTED'
  >('APPROVED');
  const [overrideReason, setOverrideReason] = useState('');

  const [reviewCancelModal, setReviewCancelModal] = useState<{
    item: LeaveCancellationRecord;
    decision: 'APPROVED' | 'REJECTED';
  } | null>(null);
  const [reviewCancelRemarks, setReviewCancelRemarks] = useState('');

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

  const [probDate, setProbDate] = useState('');
  const [probEligible, setProbEligible] = useState(true);
  const [probReason, setProbReason] = useState('');

  const [adjYear, setAdjYear] = useState<number>(() =>
    new Date().getFullYear(),
  );
  const [adjMonth, setAdjMonth] = useState<number>(
    () => new Date().getMonth() + 1,
  );
  const [adjQty, setAdjQty] = useState('');
  const [adjReason, setAdjReason] = useState('');

  const loadApprovals = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [reqRes, cancelRes, absRes] = await Promise.all([
        leavesApi.listRequests(),
        leavesApi.listCancellations('PENDING'),
        leavesApi.listUnauthorizedAbsences(),
      ]);
      setTeamRequests(reqRes.data);
      setPendingCancellations(cancelRes.data);
      setCeoAbsences(absRes.data);
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setLoading(false);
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
      setError(extractApiErrorMessage(err, t('app.error')));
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

  const submitFinalReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewModal || submitting) return;
    if (reviewModal.decision === 'REJECTED' && !reviewRemarks.trim()) {
      setError('Rejection remarks are required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      if (reviewModal.isEarlyDecision) {
        await leavesApi.earlyDecision(
          reviewModal.req.id,
          reviewModal.decision,
          reviewRemarks.trim() || undefined,
        );
      } else {
        await leavesApi.finalReview(
          reviewModal.req.id,
          reviewModal.decision,
          reviewRemarks.trim() || undefined,
        );
      }
      setMessage(`Request ${reviewModal.decision.toLowerCase()}.`);
      setReviewModal(null);
      setReviewRemarks('');
      await loadApprovals();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setSubmitting(false);
    }
  };

  const submitCeoOverride = async (e: FormEvent) => {
    e.preventDefault();
    if (!overrideModal || !overrideReason.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      await leavesApi.ceoOverrideSupervisor(
        overrideModal.id,
        overrideDecision,
        overrideReason.trim(),
      );
      setMessage(
        `CEO override recorded (${overrideDecision === 'APPROVED' ? 'Approved' : 'Rejected'}).`,
      );
      setOverrideModal(null);
      setOverrideReason('');
      await loadApprovals();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setSubmitting(false);
    }
  };

  const submitCancelReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewCancelModal || submitting) return;
    if (
      reviewCancelModal.decision === 'REJECTED' &&
      !reviewCancelRemarks.trim()
    ) {
      setError('Rejection remarks are required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const restorationDecision: CancellationRestorationDecision | undefined =
        undefined;
      await leavesApi.reviewCancellation(
        reviewCancelModal.item.id,
        reviewCancelModal.decision,
        restorationDecision,
        reviewCancelRemarks.trim() || undefined,
      );
      setMessage(
        `Cancellation ${reviewCancelModal.decision.toLowerCase()}.`,
      );
      setReviewCancelModal(null);
      setReviewCancelRemarks('');
      await loadApprovals();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegularizeAbsence = async (e: FormEvent) => {
    e.preventDefault();
    if (isRegularizing) return;
    setMessage(null);
    setError(null);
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
      setError('Select at least one LOP date within the absence range.');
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
      setMessage('Uninformed absence regularized.');
      setAbsReason('');
      setAbsSelectedDates({});
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setIsRegularizing(false);
    }
  };

  const handleProbationEligibility = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      await leavesApi.setProbationEligibility({
        employeeId: adminEmpId,
        eligible: probEligible,
        effectiveFrom: probDate,
        reason: probReason,
      });
      setMessage('Probation eligibility updated.');
      setProbReason('');
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustBalance = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const quantity = Number(adjQty);
    if (!adminEmpId || Number.isNaN(quantity) || quantity === 0) {
      setError('Select an employee and enter a non-zero CL adjustment.');
      return;
    }
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      await leavesApi.adjustBalance({
        employeeId: adminEmpId,
        year: adjYear,
        month: adjMonth,
        quantity,
        remarks: adjReason.trim(),
      });
      setMessage('CL balance adjusted.');
      setAdjQty('');
      setAdjReason('');
      await loadAdminEmployees();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="py-8 text-center text-sm text-[#64748B]">
        {t('app.loading')}
      </div>
    );
  }

  const isCaseAOverride = (r: LeaveRequestRecord) =>
    r.employee?.category === 'EMPLOYEE' &&
    r.supervisorStatus === 'REJECTED' &&
    Boolean(r.supervisorRemarks?.trim()) &&
    !r.ceoOverrideStatus;

  const isCaseBOverride = (r: LeaveRequestRecord) =>
    r.employee?.category === 'MANAGER' &&
    r.requiresHrException === true &&
    r.exceptionStatus === 'REJECTED' &&
    Boolean(r.exceptionRemarks?.trim()) &&
    !r.ceoOverrideStatus;

  const isNormalFinal = (r: LeaveRequestRecord) =>
    r.finalStatus === 'PENDING' &&
    (r.ceoOverrideStatus === 'APPROVED' ||
      (r.status === 'PENDING' &&
        !r.ceoOverrideStatus &&
        (r.hrStatus === 'APPROVED' ||
          (r.employee?.category === 'MANAGER' &&
            r.requiresHrException === true &&
            r.exceptionStatus === 'APPROVED') ||
          r.employee?.category === 'HR')));

  const isEarlyDecision = (r: LeaveRequestRecord) =>
    r.status === 'PENDING' &&
    r.finalStatus === 'PENDING' &&
    !r.ceoOverrideStatus &&
    !isNormalFinal(r);

  const normalFinalList = teamRequests.filter(isNormalFinal);
  const earlyDecisionList = teamRequests.filter(
    (r) => !isNormalFinal(r) && isEarlyDecision(r),
  );
  const overrideEligibleList = teamRequests.filter(
    (r) => isCaseAOverride(r) || isCaseBOverride(r),
  );
  const historyList = teamRequests.filter(
    (r) =>
      !isNormalFinal(r) &&
      !isEarlyDecision(r) &&
      !isCaseAOverride(r) &&
      !isCaseBOverride(r),
  );

  const renderCeoCard = (r: LeaveRequestRecord) => (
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
        {r.ceoOverrideStatus && (
          <p className="mt-1 text-xs font-medium text-[#D99527]">
            CEO Override: {r.ceoOverrideStatus}
            {r.ceoOverrideReason ? ` · "${r.ceoOverrideReason}"` : ''}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {(isCaseAOverride(r) || isCaseBOverride(r)) && (
          <button
            type="button"
            onClick={() => {
              setOverrideModal(r);
              setOverrideDecision('APPROVED');
              setOverrideReason('');
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#D99527] px-4 py-2 text-sm font-semibold text-white hover:bg-[#B87D1E]"
          >
            <ShieldAlert className="h-4 w-4" />
            Change Supervisor Decision
          </button>
        )}
        {(isNormalFinal(r) || isEarlyDecision(r)) && (
          <>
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
                  decision: 'APPROVED',
                  isEarlyDecision: isEarlyDecision(r) && !isNormalFinal(r),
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
                  decision: 'REJECTED',
                  isEarlyDecision: isEarlyDecision(r) && !isNormalFinal(r),
                });
                setReviewRemarks('');
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-sm font-semibold text-white"
            >
              <XCircle className="h-4 w-4" />
              Reject
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6 text-[#172B45]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#142D4E]">{t('nav.leave')}</h1>
          <p className="text-sm text-[#64748B]">
            CEO Leave Oversight, Overrides, Cancellations &amp; Administration
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
        </div>
      </div>

      {message && (
        <div className="rounded-xl border border-[#159B69]/30 bg-[#159B69]/10 p-4 text-sm font-medium text-[#159B69]">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-4 text-sm font-medium text-[#D84B50]">
          {error}
        </div>
      )}

      {tab === 'approvals' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <StatCard
              label="Normal Final Review"
              value={normalFinalList.length}
            />
            <StatCard
              label="Early Decision"
              value={earlyDecisionList.length}
              tone="warning"
            />
            <StatCard
              label="CEO Override Eligible"
              value={overrideEligibleList.length}
              tone="warning"
            />
            <StatCard
              label="Pending Cancellations"
              value={pendingCancellations.length}
              tone="danger"
            />
          </div>

          <EnterpriseCard>
            <h2 className="mb-4 text-lg font-semibold text-[#142D4E]">
              Normal Final Review ({normalFinalList.length})
            </h2>
            {loading ? (
              <p className="text-sm text-[#64748B]">{t('app.loading')}</p>
            ) : normalFinalList.length === 0 ? (
              <p className="text-sm text-[#64748B]">
                No requests ready for normal final review.
              </p>
            ) : (
              <div className="space-y-3">
                {normalFinalList.map(renderCeoCard)}
              </div>
            )}
          </EnterpriseCard>

          <EnterpriseCard>
            <h2 className="mb-4 text-lg font-semibold text-[#142D4E]">
              Early Decision Available ({earlyDecisionList.length})
            </h2>
            {earlyDecisionList.length === 0 ? (
              <p className="text-sm text-[#64748B]">
                No early decision requests.
              </p>
            ) : (
              <div className="space-y-3">
                {earlyDecisionList.map(renderCeoCard)}
              </div>
            )}
          </EnterpriseCard>

          <EnterpriseCard>
            <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-[#142D4E]">
              <ShieldAlert className="h-5 w-5 text-[#D99527]" />
              Eligible Rejected Requests – CEO Override (
              {overrideEligibleList.length})
            </h2>
            {overrideEligibleList.length === 0 ? (
              <p className="text-sm text-[#64748B]">
                No rejected requests eligible for CEO override.
              </p>
            ) : (
              <div className="space-y-3">
                {overrideEligibleList.map(renderCeoCard)}
              </div>
            )}
          </EnterpriseCard>

          <PendingCancellationsSection
            pendingCancellations={pendingCancellations}
            onReview={(item, decision) => {
              setReviewCancelModal({ item, decision });
              setReviewCancelRemarks('');
            }}
          />

          <EnterpriseCard>
            <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-[#142D4E]">
              <Clock className="h-5 w-5 text-[#64748B]" />
              Decision History ({historyList.length + ceoAbsences.length})
            </h2>
            {historyList.length === 0 && ceoAbsences.length === 0 ? (
              <p className="text-sm text-[#64748B]">{t('app.noData')}</p>
            ) : (
              <div className="space-y-3">
                {historyList.map((r) => (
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
                {ceoAbsences.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4"
                  >
                    <div>
                      <p className="text-base font-semibold text-[#172B45]">
                        {a.employee?.firstName} {a.employee?.lastName} –{' '}
                        {a.employee?.employeeCode} (Regularization)
                      </p>
                      <p className="text-sm text-[#64748B]">
                        {a.startDate.slice(0, 10)} → {a.endDate.slice(0, 10)} ·{' '}
                        {a.decision}
                      </p>
                    </div>
                    <StatusBadge status={a.decision} />
                  </div>
                ))}
              </div>
            )}
          </EnterpriseCard>
        </div>
      )}

      {tab === 'admin' && (
        <div className="space-y-6">
          <EnterpriseCard>
            <form onSubmit={handleRegularizeAbsence} className="space-y-4">
              <h2 className="text-lg font-semibold text-[#142D4E]">
                Regularize Uninformed Absence (CEO)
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
                          {selectedCount === 1 ? '' : 's'} | Total LOP:{' '}
                          {totalLop}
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

          <EnterpriseCard>
            <form onSubmit={handleProbationEligibility} className="space-y-4">
              <h2 className="text-lg font-semibold text-[#142D4E]">
                Probation CL Eligibility (CEO Only)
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
                  value={probDate}
                  onChange={(e) => setProbDate(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
                />
                <select
                  value={probEligible ? 'true' : 'false'}
                  onChange={(e) => setProbEligible(e.target.value === 'true')}
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] bg-white px-3 text-base"
                >
                  <option value="true">Eligible (1 CL/month)</option>
                  <option value="false">Ineligible (0 CL)</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Reason"
                  value={probReason}
                  onChange={(e) => setProbReason(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] rounded-xl bg-[#356DF3] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#2858D6] disabled:opacity-50"
              >
                Update Eligibility
              </button>
            </form>
          </EnterpriseCard>

          <EnterpriseCard>
            <form onSubmit={handleAdjustBalance} className="space-y-4">
              <h2 className="text-lg font-semibold text-[#142D4E]">
                CL Balance Adjustment (CEO)
              </h2>
              <div className="grid gap-4 sm:grid-cols-5">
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
                  type="number"
                  required
                  min={2020}
                  max={2100}
                  value={adjYear}
                  onChange={(e) => setAdjYear(Number(e.target.value))}
                  placeholder="Year"
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
                />
                <select
                  required
                  value={adjMonth}
                  onChange={(e) => setAdjMonth(Number(e.target.value))}
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] bg-white px-3 text-base"
                >
                  {[
                    'January',
                    'February',
                    'March',
                    'April',
                    'May',
                    'June',
                    'July',
                    'August',
                    'September',
                    'October',
                    'November',
                    'December',
                  ].map((label, idx) => (
                    <option key={label} value={idx + 1}>
                      {label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.5"
                  required
                  value={adjQty}
                  onChange={(e) => setAdjQty(e.target.value)}
                  placeholder="Qty (e.g. 1 or -0.5)"
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
                />
                <input
                  type="text"
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Adjustment Reason"
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] rounded-xl bg-[#356DF3] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#2858D6] disabled:opacity-50"
              >
                {submitting ? 'Adjusting…' : 'Adjust Balance'}
              </button>
            </form>
          </EnterpriseCard>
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
            <form onSubmit={submitFinalReview} className="mt-4 space-y-4">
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
                    submitting ||
                    (reviewModal.decision === 'REJECTED' &&
                      !reviewRemarks.trim())
                  }
                  className={`min-h-[40px] rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50 ${
                    reviewModal.decision === 'APPROVED'
                      ? 'bg-[#27996B]'
                      : 'bg-[#DC2626]'
                  }`}
                >
                  Confirm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {overrideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-[#142D4E]">
              CEO Supervisor Decision Override
            </h3>
            <form onSubmit={submitCeoOverride} className="mt-4 space-y-4">
              <select
                value={overrideDecision}
                onChange={(e) =>
                  setOverrideDecision(e.target.value as 'APPROVED' | 'REJECTED')
                }
                className="min-h-[40px] w-full rounded-xl border border-[#E5EAF1] px-3 text-sm"
              >
                <option value="APPROVED">Approve Override</option>
                <option value="REJECTED">Reject Override</option>
              </select>
              <textarea
                required
                rows={3}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Override reason (required)"
                className="w-full rounded-xl border border-[#E5EAF1] p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOverrideModal(null)}
                  className="min-h-[40px] rounded-xl border border-[#E5EAF1] px-4 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !overrideReason.trim()}
                  className="min-h-[40px] rounded-xl bg-[#D99527] px-4 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Confirm Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reviewCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-[#142D4E]">
              {reviewCancelModal.decision === 'APPROVED'
                ? 'Approve Cancellation'
                : 'Reject Cancellation'}
            </h3>
            <form onSubmit={submitCancelReview} className="mt-4 space-y-4">
              <textarea
                required={reviewCancelModal.decision === 'REJECTED'}
                rows={3}
                value={reviewCancelRemarks}
                onChange={(e) => setReviewCancelRemarks(e.target.value)}
                placeholder={
                  reviewCancelModal.decision === 'REJECTED'
                    ? 'Rejection remarks (required)'
                    : 'Remarks (optional)'
                }
                className="w-full rounded-xl border border-[#E5EAF1] p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewCancelModal(null)}
                  className="min-h-[40px] rounded-xl border border-[#E5EAF1] px-4 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    (reviewCancelModal.decision === 'REJECTED' &&
                      !reviewCancelRemarks.trim())
                  }
                  className={`min-h-[40px] rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50 ${
                    reviewCancelModal.decision === 'APPROVED'
                      ? 'bg-[#159B69]'
                      : 'bg-[#D84B50]'
                  }`}
                >
                  Confirm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <LeaveWorkflowHistoryModal
        leaveRequestId={workflowRequestId}
        onClose={() => setWorkflowRequestId(null)}
      />
    </div>
  );
}
