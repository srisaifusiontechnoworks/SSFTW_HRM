import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { apiClient, extractApiErrorMessage } from '../api/client';
import {
  leavesApi,
  type CancellationRestorationDecision,
  type HalfDaySession,
  type LeaveBalanceDto,
  type LeaveCancellationRecord,
  type LeaveRequestRecord,
  type UninformedAbsenceRecord,
} from '../api/leaves';
import { EnterpriseCard, StatCard } from '../components/ui/Card';
import { LeaveStatsSection } from '../components/leaves/LeaveStatsSection';
import { PendingCancellationsSection } from '../components/leaves/PendingCancellationsSection';
import { ModalDialog } from '../components/ui/ModalDialog';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LeaveWorkflowHistoryModal } from '../components/workflow/LeaveWorkflowHistoryModal';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';

type TabKey = 'my' | 'approvals' | 'admin';
type FilterKey =
  | 'ALL'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUPERVISOR_REJECTED';

export function LeavesPage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const isManagerOrHr =
    user?.category === 'MANAGER' ||
    user?.category === 'HR' ||
    user?.category === 'CEO';
  const isHrOrCeo = user?.category === 'HR' || user?.category === 'CEO';
  const isCeo = user?.category === 'CEO';

  const [tab, setTab] = useState<TabKey>(
    user?.category === 'EMPLOYEE' ? 'my' : 'approvals',
  );
  const [balance, setBalance] = useState<LeaveBalanceDto | null>(null);
  const [selectedYear, setSelectedYear] = useState<number>(() =>
    new Date().getFullYear(),
  );
  const [selectedMonth, setSelectedMonth] = useState<number>(
    () => new Date().getMonth() + 1,
  );
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [myRequests, setMyRequests] = useState<LeaveRequestRecord[]>([]);
  const [myHistory, setMyHistory] = useState<
    Array<{
      id: string;
      year: number;
      month: number;
      transactionType: string;
      quantity: string | number;
      remarks: string | null;
    }>
  >([]);
  const [teamRequests, setTeamRequests] = useState<LeaveRequestRecord[]>([]);
  const [pendingCancellations, setPendingCancellations] = useState<
    LeaveCancellationRecord[]
  >([]);
  const [ceoAbsences, setCeoAbsences] = useState<UninformedAbsenceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('ALL');

  // Apply form
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDaySession, setHalfDaySession] =
    useState<HalfDaySession>('FIRST_HALF');
  const [reason, setReason] = useState('');

  // Admin forms
  const [adminEmpId, setAdminEmpId] = useState('');
  const [adminEmployees, setAdminEmployees] = useState<
    Array<{
      id: string;
      employeeCode: string;
      firstName: string;
      lastName: string;
    }>
  >([]);
  const [supUserId, setSupUserId] = useState('');
  const [adjQty, setAdjQty] = useState('0.5');
  const [adjRemarks, setAdjRemarks] = useState('');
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
  const [probEligible, setProbEligible] = useState(true);
  const [probDate, setProbDate] = useState('');
  const [probReason, setProbReason] = useState('');

  // Branded Dialogs (no window.alert/confirm/prompt)
  const [reviewModal, setReviewModal] = useState<{
    req: LeaveRequestRecord;
    decision: 'APPROVED' | 'REJECTED';
  } | null>(null);
  const [reviewRemarks, setReviewRemarks] = useState('');

  const [overrideModal, setOverrideModal] =
    useState<LeaveRequestRecord | null>(null);
  const [overrideDecision, setOverrideDecision] = useState<
    'APPROVED' | 'REJECTED'
  >('APPROVED');
  const [overrideReason, setOverrideReason] = useState('');

  const [cancelModal, setCancelModal] = useState<LeaveRequestRecord | null>(
    null,
  );
  const [cancelReason, setCancelReason] = useState('');
  const [workflowRequestId, setWorkflowRequestId] = useState<string | null>(
    null,
  );

  const [reviewCancelModal, setReviewCancelModal] = useState<{
    item: LeaveCancellationRecord;
    decision: 'APPROVED' | 'REJECTED';
  } | null>(null);
  const [restorationDecision, setRestorationDecision] =
    useState<CancellationRestorationDecision>('RESTORE_ORIGINAL_PERIOD');
  const [reviewCancelRemarks, setReviewCancelRemarks] = useState('');

  const loadData = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      if (tab === 'my') {
        setBalanceLoading(true);
        setBalanceError(null);
        const [balRes, reqRes, histRes] = await Promise.all([
          leavesApi.getMyBalance(selectedYear, selectedMonth),
          leavesApi.getMyRequests(),
          leavesApi.getMyHistory(),
        ]);
        setBalance(balRes.data);
        setMyRequests(reqRes.data);
        setMyHistory(histRes.data);
        setBalanceLoading(false);
      } else if (tab === 'approvals' && isManagerOrHr) {
        const res = await leavesApi.listRequests();
        setTeamRequests(res.data);
        if (isHrOrCeo) {
          const canRes = await leavesApi.listCancellations('PENDING');
          setPendingCancellations(canRes.data);
        }
        if (isCeo) {
          const absRes = await leavesApi.listUnauthorizedAbsences();
          setCeoAbsences(absRes.data);
        }
      } else if (tab === 'admin' && isHrOrCeo) {
        const empRes = await apiClient.get<{
          data?: Array<{
            id: string;
            employeeCode: string;
            firstName: string;
            lastName: string;
          }>;
          items?: Array<{
            id: string;
            employeeCode: string;
            firstName: string;
            lastName: string;
          }>;
        }>('/employees', { params: { limit: 100 } });
        const list = Array.isArray(empRes.data)
          ? empRes.data
          : (empRes.data.data ?? empRes.data.items ?? []);
        setAdminEmployees(list);
      }
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setBalanceLoading(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    if (user.category === 'EMPLOYEE' && tab !== 'my') {
      setTab('my');
      return;
    }
    void loadData();
  }, [tab, user?.id, user?.category]);

  const counts = useMemo(() => {
    const list = teamRequests;
    return {
      total: list.length,
      pending: list.filter((r) => r.status === 'PENDING').length,
      approved: list.filter((r) => r.status === 'APPROVED').length,
      rejected: list.filter((r) => r.status === 'REJECTED').length,
      supervisorRejected: list.filter(
        (r) =>
          r.supervisorStatus === 'REJECTED' &&
          r.finalStatus === 'PENDING' &&
          r.ceoOverrideStatus !== 'APPROVED',
      ).length,
    };
  }, [teamRequests]);

  const filteredRequests = useMemo(() => {
    return teamRequests.filter((r) => {
      if (filter === 'PENDING' && r.status !== 'PENDING') return false;
      if (filter === 'APPROVED' && r.status !== 'APPROVED') return false;
      if (filter === 'REJECTED' && r.status !== 'REJECTED') return false;
      if (
        filter === 'SUPERVISOR_REJECTED' &&
        !(
          r.supervisorStatus === 'REJECTED' &&
          r.finalStatus === 'PENDING' &&
          r.ceoOverrideStatus !== 'APPROVED'
        )
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const empName = r.employee
          ? `${r.employee.firstName} ${r.employee.lastName} ${r.employee.employeeCode}`.toLowerCase()
          : '';
        const supName = (r.supervisor?.username ?? '').toLowerCase();
        return (
          empName.includes(q) ||
          supName.includes(q) ||
          r.startDate.includes(q) ||
          r.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [teamRequests, filter, search]);

  const handleApply = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      await leavesApi.applyLeave({
        startDate,
        endDate: isHalfDay ? startDate : endDate,
        isHalfDay,
        halfDaySession: isHalfDay ? halfDaySession : undefined,
        reason: reason || undefined,
      });
      setMessage('Leave request submitted successfully.');
      setStartDate('');
      setEndDate('');
      setReason('');
      await loadData();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setSubmitting(false);
    }
  };

  const submitReviewCancellation = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewCancelModal) return;
    setSubmitting(true);
    setError(null);
    try {
      await leavesApi.reviewCancellation(
        reviewCancelModal.item.id,
        reviewCancelModal.decision,
        reviewCancelModal.decision === 'APPROVED' &&
          reviewCancelModal.item.isPostExpiry
          ? restorationDecision
          : undefined,
        reviewCancelRemarks || undefined,
      );
      setMessage(
        `Cancellation ${reviewCancelModal.decision.toLowerCase()}.`,
      );
      setReviewCancelModal(null);
      setReviewCancelRemarks('');
      await loadData();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setSubmitting(false);
    }
  };

  const submitCancel = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelModal || !cancelReason.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await leavesApi.requestCancellation(cancelModal.id, cancelReason.trim());
      setMessage('Cancellation request submitted.');
      setCancelModal(null);
      setCancelReason('');
      await loadData();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setSubmitting(false);
    }
  };

  const submitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewModal) return;
    const { req, decision } = reviewModal;
    setSubmitting(true);
    setError(null);
    try {
      if (user?.category === 'MANAGER') {
        await leavesApi.supervisorReview(
          req.id,
          decision,
          reviewRemarks || undefined,
        );
      } else if (
        user?.category === 'CEO' &&
        ((!req.requiresHrException &&
          (req.supervisorStatus === 'PENDING' || req.hrStatus === 'PENDING')) ||
          (req.requiresHrException && req.exceptionStatus === 'PENDING'))
      ) {
        await leavesApi.earlyDecision(
          req.id,
          decision,
          reviewRemarks || undefined,
        );
      } else if (req.requiresHrException && req.exceptionStatus === 'PENDING') {
        await leavesApi.exceptionReview(
          req.id,
          decision,
          reviewRemarks || undefined,
        );
      } else if (user?.category === 'HR' && req.hrStatus === 'PENDING') {
        await leavesApi.hrReview(
          req.id,
          decision,
          reviewRemarks || undefined,
        );
      } else {
        await leavesApi.finalReview(
          req.id,
          decision,
          reviewRemarks || undefined,
        );
      }
      setMessage(`Request ${decision.toLowerCase()}.`);
      setReviewModal(null);
      setReviewRemarks('');
      await loadData();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setSubmitting(false);
    }
  };

  const submitCeoOverride = async (e: FormEvent) => {
    e.preventDefault();
    if (!overrideModal || !overrideReason.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await leavesApi.ceoOverrideSupervisor(
        overrideModal.id,
        overrideDecision,
        overrideReason.trim(),
      );
      setMessage(
        overrideDecision === 'APPROVED'
          ? 'Supervisor decision overridden to APPROVED. You can now complete final approval.'
          : 'Supervisor rejection kept.',
      );
      setOverrideModal(null);
      setOverrideReason('');
      await loadData();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignSupervisor = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await leavesApi.assignSupervisor({
        employeeId: adminEmpId,
        supervisorUserId: supUserId,
        reason: 'Assigned via HR Portal',
      });
      setMessage('Supervisor assigned.');
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
    }
  };

  const handleAdjustBalance = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const now = new Date();
    try {
      await leavesApi.adjustBalance({
        employeeId: adminEmpId,
        year: now.getUTCFullYear(),
        month: now.getUTCMonth() + 1,
        quantity: Number(adjQty),
        remarks: adjRemarks,
      });
      setMessage('Leave balance adjusted.');
      setAdjRemarks('');
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, t('app.error')));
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
    setError(null);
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
    }
  };

  const handleMonthStep = async (delta: number) => {
    const d = new Date(Date.UTC(selectedYear, selectedMonth - 1 + delta, 1));
    const nextYear = d.getUTCFullYear();
    const nextMonth = d.getUTCMonth() + 1;
    setSelectedYear(nextYear);
    setSelectedMonth(nextMonth);
    setBalanceLoading(true);
    setBalanceError(null);
    try {
      const balRes = await leavesApi.getMyBalance(nextYear, nextMonth);
      setBalance(balRes.data);
    } catch (err: unknown) {
      setBalanceError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setBalanceLoading(false);
    }
  };

  const handleMonthInputChange = async (value: string) => {
    const [yStr, mStr] = value.split('-');
    const nextYear = Number(yStr);
    const nextMonth = Number(mStr);
    if (!nextYear || !nextMonth) return;
    setSelectedYear(nextYear);
    setSelectedMonth(nextMonth);
    setBalanceLoading(true);
    setBalanceError(null);
    try {
      const balRes = await leavesApi.getMyBalance(nextYear, nextMonth);
      setBalance(balRes.data);
    } catch (err: unknown) {
      setBalanceError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      setBalanceLoading(false);
    }
  };

  const selectedMonthLabel = new Date(
    Date.UTC(selectedYear, selectedMonth - 1, 1),
  ).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const selectedMonthValue = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

  return (
    <div className="space-y-6 text-[#172B45]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#142D4E]">
            {t('nav.leave')}
          </h1>
          <p className="text-sm text-[#64748B]">
            Casual Leave (CL), Approvals, and Leave Administration
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCeo && (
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
          )}
          {isManagerOrHr && (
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
          )}
          {isHrOrCeo && (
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
          )}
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
                disabled={submitting}
                className="min-h-[44px] rounded-xl bg-[#356DF3] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#2858D6] disabled:opacity-50"
              >
                {submitting ? t('app.loading') : t('app.submit')}
              </button>
            </form>
          </EnterpriseCard>

          <EnterpriseCard>
            <h3 className="mb-4 text-lg font-semibold text-[#142D4E]">
              {t('dashboard.myRequests')}
            </h3>
            {loading ? (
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
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={r.status} />
                      <button
                        type="button"
                        onClick={() => setWorkflowRequestId(r.id)}
                        className="min-h-[44px] rounded-xl border border-[#E5EAF1] bg-white px-3.5 py-2 text-sm font-semibold text-[#172B45] hover:bg-slate-50"
                      >
                        Timeline
                      </button>
                      {r.status === 'APPROVED' &&
                        (r.cancellations?.some((c) => c.status === 'PENDING') ? (
                          <span className="inline-flex min-h-[44px] items-center rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800">
                            Cancellation Requested
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelModal(r);
                              setCancelReason('');
                            }}
                            className="min-h-[44px] rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 px-4 py-2 text-sm font-semibold text-[#D84B50] hover:bg-[#D84B50]/20"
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

          {(user?.category === 'HR' || user?.category === 'CEO') && myHistory.length > 0 && (
            <EnterpriseCard>
              <h3 className="mb-3 text-lg font-semibold text-[#142D4E]">
                Leave Ledger History
              </h3>
              <div className="space-y-2">
                {myHistory.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between rounded-xl border border-[#E5EAF1] p-3 text-sm"
                  >
                    <span className="text-[#172B45]">
                      {h.year}-{String(h.month).padStart(2, '0')} ·{' '}
                      {h.transactionType}
                      {h.remarks ? ` (${h.remarks})` : ''}
                    </span>
                    <span className="font-semibold text-[#142D4E]">
                      {Number(h.quantity) > 0
                        ? `+${String(h.quantity)}`
                        : String(h.quantity)}
                    </span>
                  </div>
                ))}
              </div>
            </EnterpriseCard>
          )}
        </div>
      )}

      {tab === 'approvals' && isManagerOrHr && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <StatCard
              label="Total"
              value={counts.total}
              active={filter === 'ALL'}
              onClick={() => setFilter('ALL')}
            />
            <StatCard
              label="Awaiting Action"
              value={counts.pending}
              tone="warning"
              active={filter === 'PENDING'}
              onClick={() => setFilter('PENDING')}
            />
            <StatCard
              label="Supervisor Rejected"
              value={counts.supervisorRejected}
              tone="danger"
              active={filter === 'SUPERVISOR_REJECTED'}
              onClick={() => setFilter('SUPERVISOR_REJECTED')}
            />
            <StatCard
              label="Approved"
              value={counts.approved}
              tone="success"
              active={filter === 'APPROVED'}
              onClick={() => setFilter('APPROVED')}
            />
            <StatCard
              label="Rejected"
              value={counts.rejected}
              tone="danger"
              active={filter === 'REJECTED'}
              onClick={() => setFilter('REJECTED')}
            />
          </div>

          {isCeo ? (
            (() => {
              const q = search.trim().toLowerCase();
              const matchesSearch = (r: LeaveRequestRecord) => {
                if (!q) return true;
                const name = r.employee
                  ? `${r.employee.firstName} ${r.employee.lastName} ${r.employee.employeeCode}`.toLowerCase()
                  : '';
                return (
                  name.includes(q) ||
                  r.startDate.slice(0, 10).includes(q) ||
                  (r.reason ?? '').toLowerCase().includes(q)
                );
              };

              const isCaseAOverride = (r: LeaveRequestRecord) =>
                r.employee?.category === 'EMPLOYEE' &&
                r.status === 'REJECTED' &&
                r.supervisorStatus === 'REJECTED' &&
                r.finalStatus === 'PENDING' &&
                Boolean(r.supervisorId) &&
                r.supervisorReviewedById === r.supervisorId &&
                Boolean(r.supervisorReviewedAt) &&
                Boolean(r.supervisorRemarks?.trim()) &&
                !r.ceoOverrideStatus;

              const isCaseBOverride = (r: LeaveRequestRecord) =>
                r.employee?.category === 'MANAGER' &&
                r.status === 'REJECTED' &&
                r.requiresHrException === true &&
                r.exceptionStatus === 'REJECTED' &&
                r.finalStatus === 'PENDING' &&
                Boolean(r.exceptionReviewedById) &&
                Boolean(r.exceptionReviewedAt) &&
                Boolean(r.exceptionRemarks?.trim()) &&
                !r.ceoOverrideStatus;

              const isNormalFinal = (r: LeaveRequestRecord) =>
                r.finalStatus === 'PENDING' &&
                (r.ceoOverrideStatus === 'APPROVED' ||
                  (r.status === 'PENDING' &&
                    !r.ceoOverrideStatus &&
                    ((r.employee?.category === 'EMPLOYEE' &&
                      r.supervisorStatus === 'APPROVED' &&
                      r.hrStatus === 'APPROVED') ||
                      (r.employee?.category === 'MANAGER' &&
                        r.requiresHrException === true &&
                        r.exceptionStatus === 'APPROVED') ||
                      r.employee?.category === 'HR')));

              const isEarlyDecision = (r: LeaveRequestRecord) =>
                r.status === 'PENDING' &&
                r.finalStatus === 'PENDING' &&
                !r.ceoOverrideStatus &&
                ((r.employee?.category === 'EMPLOYEE' &&
                  (r.supervisorStatus === 'PENDING' || r.hrStatus === 'PENDING')) ||
                  (r.employee?.category === 'MANAGER' &&
                    r.requiresHrException === true &&
                    r.exceptionStatus === 'PENDING'));

              const ceoBase = teamRequests.filter(matchesSearch);
              const normalFinalList = ceoBase.filter(isNormalFinal);
              const earlyDecisionList = ceoBase.filter(
                (r) => !isNormalFinal(r) && isEarlyDecision(r),
              );
              const overrideEligibleList = ceoBase.filter(
                (r) => isCaseAOverride(r) || isCaseBOverride(r),
              );
              const historyList = ceoBase.filter(
                (r) =>
                  !isNormalFinal(r) &&
                  !isEarlyDecision(r) &&
                  !isCaseAOverride(r) &&
                  !isCaseBOverride(r),
              );

              const renderCeoCard = (r: LeaveRequestRecord) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF1] p-4 hover:border-[#356DF3]/30"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-[#172B45]">
                        {r.employee
                          ? `${r.employee.firstName} ${r.employee.lastName} - ${r.employee.employeeCode}`
                          : 'Employee'}
                      </span>
                      <StatusBadge status={r.status} />
                      {r.ceoOverrideStatus && (
                        <span className="rounded-full bg-[#FEF6E8] px-2.5 py-0.5 text-xs font-semibold text-[#B87D1E]">
                          CEO Override: {r.ceoOverrideStatus}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[#64748B]">
                      {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)} •{' '}
                      {Number(r.durationDays)} day(s)
                      {r.isHalfDay ? ` (${r.halfDaySession})` : ''}
                    </p>
                    {r.reason && (
                      <p className="text-sm text-[#172B45]">
                        <span className="font-medium text-[#64748B]">Reason:</span>{' '}
                        {r.reason}
                      </p>
                    )}
                    {r.supervisorRemarks && (
                      <p className="text-xs text-[#64748B]">
                        Supervisor ({r.supervisorStatus}): {r.supervisorRemarks}
                      </p>
                    )}
                    {r.exceptionRemarks && (
                      <p className="text-xs text-[#64748B]">
                        HR Exception ({r.exceptionStatus}): {r.exceptionRemarks}
                      </p>
                    )}
                    {r.ceoOverrideReason && (
                      <p className="text-xs text-[#B87D1E]">
                        CEO Override Reason: {r.ceoOverrideReason}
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
                    {isNormalFinal(r) && (
                      <>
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
                      </>
                    )}
                    {isEarlyDecision(r) && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setReviewModal({ req: r, decision: 'APPROVED' });
                            setReviewRemarks('');
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#27996B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1F7C56]"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Early Approve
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
                          Early Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );

              return (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative w-full sm:w-72">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search employee or date..."
                        className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] bg-white pl-9 pr-3 text-sm focus:border-[#356DF3] focus:outline-none"
                      />
                    </div>
                  </div>

                  <EnterpriseCard>
                    <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-[#142D4E]">
                      <CheckCircle2 className="h-5 w-5 text-[#27996B]" />
                      Normal Final Review ({normalFinalList.length})
                    </h2>
                    {normalFinalList.length === 0 ? (
                      <p className="py-4 text-center text-sm text-[#64748B]">
                        No requests ready for normal final review.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {normalFinalList.map(renderCeoCard)}
                      </div>
                    )}
                  </EnterpriseCard>

                  <EnterpriseCard>
                    <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-[#142D4E]">
                      <Clock className="h-5 w-5 text-[#356DF3]" />
                      Early Decision Available ({earlyDecisionList.length})
                    </h2>
                    {earlyDecisionList.length === 0 ? (
                      <p className="py-4 text-center text-sm text-[#64748B]">
                        No requests awaiting earlier review stages.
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
                      Eligible Rejected Requests – CEO Override ({overrideEligibleList.length})
                    </h2>
                    {overrideEligibleList.length === 0 ? (
                      <p className="py-4 text-center text-sm text-[#64748B]">
                        No rejected requests eligible for CEO override.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {overrideEligibleList.map(renderCeoCard)}
                      </div>
                    )}
                  </EnterpriseCard>

                  {isHrOrCeo && (
                    <PendingCancellationsSection
                      pendingCancellations={pendingCancellations}
                      onReview={(item, decision) => {
                        setReviewCancelModal({ item, decision });
                        setReviewCancelRemarks('');
                      }}
                    />
                  )}

                  <EnterpriseCard>
                    <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-[#142D4E]">
                      <Clock className="h-5 w-5 text-[#64748B]" />
                      Decision History ({historyList.length + ceoAbsences.length})
                    </h2>
                    {historyList.length === 0 && ceoAbsences.length === 0 ? (
                      <p className="py-4 text-center text-sm text-[#64748B]">
                        No completed leave decisions yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {historyList.map(renderCeoCard)}
                        {ceoAbsences.map((a) => (
                          <div
                            key={a.id}
                            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF1] p-4"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-base font-semibold text-[#172B45]">
                                  {a.employee
                                    ? `${a.employee.firstName} ${a.employee.lastName} - ${a.employee.employeeCode}`
                                    : 'Employee'}
                                </span>
                                <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-semibold text-[#356DF3]">
                                  Regularization ({a.decision})
                                </span>
                              </div>
                              <p className="text-sm text-[#64748B]">
                                {a.startDate.slice(0, 10)} →{' '}
                                {a.endDate.slice(0, 10)} • CL:{' '}
                                {Number(a.clDays)} • LOP: {Number(a.lopDays)}
                              </p>
                              <p className="text-sm text-[#172B45]">
                                <span className="font-medium text-[#64748B]">
                                  Reason:
                                </span>{' '}
                                {a.investigationReason}
                              </p>
                              <p className="text-xs text-[#64748B]">
                                Decided by {a.decidedBy?.username ?? 'HR/CEO'}{' '}
                                on {a.decidedAt.slice(0, 10)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </EnterpriseCard>
                </div>
              );
            })()
          ) : user?.category === 'HR' ? (
            (() => {
              const q = search.trim().toLowerCase();
              const matchesSearch = (r: LeaveRequestRecord) => {
                if (!q) return true;
                const name = r.employee
                  ? `${r.employee.firstName} ${r.employee.lastName} ${r.employee.employeeCode}`.toLowerCase()
                  : '';
                return (
                  name.includes(q) ||
                  r.startDate.slice(0, 10).includes(q) ||
                  (r.reason ?? '').toLowerCase().includes(q)
                );
              };

              const hrBase = teamRequests.filter(matchesSearch);

              const hrExceptionList = hrBase.filter(
                (r) =>
                  r.status === 'PENDING' &&
                  r.employee?.category === 'MANAGER' &&
                  r.requiresHrException === true &&
                  r.exceptionStatus === 'PENDING',
              );

              const hrEmployeeReviewList = hrBase.filter(
                (r) =>
                  r.status === 'PENDING' &&
                  r.employee?.category === 'EMPLOYEE' &&
                  r.supervisorStatus === 'APPROVED' &&
                  r.hrStatus === 'PENDING',
              );

              const hrHistoryList = hrBase.filter(
                (r) =>
                  r.status === 'APPROVED' ||
                  r.status === 'REJECTED' ||
                  r.status === 'CANCELLED' ||
                  (r.requiresHrException === true &&
                    r.exceptionStatus !== 'PENDING' &&
                    r.exceptionStatus !== 'NONE') ||
                  (r.employee?.category === 'EMPLOYEE' &&
                    (r.hrStatus === 'APPROVED' || r.hrStatus === 'REJECTED')),
              );

              const renderHrCard = (
                r: LeaveRequestRecord,
                showActions: boolean,
              ) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF1] p-4 hover:border-[#356DF3]/30"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-[#172B45]">
                        {r.employee
                          ? `${r.employee.firstName} ${r.employee.lastName} - ${r.employee.employeeCode}`
                          : 'Employee'}
                      </span>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="text-sm text-[#64748B]">
                      {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)} •{' '}
                      {Number(r.durationDays)} day(s)
                      {r.isHalfDay ? ` (${r.halfDaySession})` : ''}
                    </p>
                    {r.reason && (
                      <p className="text-sm text-[#172B45]">
                        <span className="font-medium text-[#64748B]">
                          Reason:
                        </span>{' '}
                        {r.reason}
                      </p>
                    )}
                    {r.supervisorRemarks && (
                      <p className="text-xs text-[#64748B]">
                        Supervisor ({r.supervisorStatus}): {r.supervisorRemarks}
                      </p>
                    )}
                    {r.exceptionRemarks && (
                      <p className="text-xs text-[#64748B]">
                        HR Exception ({r.exceptionStatus}): {r.exceptionRemarks}
                      </p>
                    )}
                  </div>

                  {showActions && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setReviewModal({ req: r, decision: 'APPROVED' });
                          setReviewRemarks('');
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#159B69] px-4 py-2 text-sm font-semibold text-white hover:bg-[#118056]"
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
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#D84B50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#B8393E]"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );

              return (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative w-full sm:w-72">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search employee or date..."
                        className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] bg-white pl-9 pr-3 text-sm focus:border-[#356DF3] focus:outline-none"
                      />
                    </div>
                  </div>

                  <EnterpriseCard>
                    <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-[#142D4E]">
                      <ShieldAlert className="h-5 w-5 text-[#D99527]" />
                      Supervisor / Production Manager Exception Reviews (
                      {hrExceptionList.length})
                    </h2>
                    {hrExceptionList.length === 0 ? (
                      <p className="py-4 text-center text-sm text-[#64748B]">
                        No Production Manager exception requests awaiting HR review.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {hrExceptionList.map((r) => renderHrCard(r, true))}
                      </div>
                    )}
                  </EnterpriseCard>

                  <EnterpriseCard>
                    <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-[#142D4E]">
                      <CheckCircle2 className="h-5 w-5 text-[#356DF3]" />
                      Employee HR Reviews ({hrEmployeeReviewList.length})
                    </h2>
                    {hrEmployeeReviewList.length === 0 ? (
                      <p className="py-4 text-center text-sm text-[#64748B]">
                        No supervisor-approved employee requests awaiting HR review.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {hrEmployeeReviewList.map((r) => renderHrCard(r, true))}
                      </div>
                    )}
                  </EnterpriseCard>

                  <EnterpriseCard>
                    <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-[#142D4E]">
                      <Clock className="h-5 w-5 text-[#64748B]" />
                      HR Own Leave – View Only ({myRequests.length})
                    </h2>
                    {myRequests.length === 0 ? (
                      <p className="py-4 text-center text-sm text-[#64748B]">
                        You have no leave requests.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {myRequests.map((r) => renderHrCard(r, false))}
                      </div>
                    )}
                  </EnterpriseCard>

                  <EnterpriseCard>
                    <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-[#142D4E]">
                      <Clock className="h-5 w-5 text-[#64748B]" />
                      Decision History ({hrHistoryList.length})
                    </h2>
                    {hrHistoryList.length === 0 ? (
                      <p className="py-4 text-center text-sm text-[#64748B]">
                        No completed leave decisions yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {hrHistoryList.map((r) => renderHrCard(r, false))}
                      </div>
                    )}
                  </EnterpriseCard>
                </div>
              );
            })()
          ) : (
          <EnterpriseCard>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-[#142D4E]">
                <Clock className="h-5 w-5 text-[#356DF3]" />
                {filter === 'PENDING'
                  ? 'Awaiting Approval'
                  : filter === 'ALL'
                    ? 'All Leave Requests'
                    : filter === 'APPROVED'
                      ? 'Approved Requests'
                      : filter === 'REJECTED'
                        ? 'Rejected Requests'
                        : 'Supervisor Rejected Requests'}
              </h2>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search employee or date..."
                  className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] pl-9 pr-3 text-sm focus:border-[#356DF3] focus:outline-none"
                />
              </div>
            </div>

            {filteredRequests.length === 0 ? (
              <p className="py-6 text-center text-base text-[#64748B]">
                {t('app.noData')}
              </p>
            ) : (
              <div className="space-y-3">
                {filteredRequests.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF1] p-4 hover:border-[#356DF3]/30"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold text-[#172B45]">
                          {r.employee
                            ? `${r.employee.firstName} ${r.employee.lastName} - ${r.employee.employeeCode}`
                            : r.employeeId}
                        </span>
                        <StatusBadge status={r.status} />
                        {r.ceoOverrideStatus === 'APPROVED' && (
                          <StatusBadge
                            status="APPROVED"
                            label="CEO Overridden"
                          />
                        )}
                      </div>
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
                      </p>
                      <p className="text-sm text-[#64748B]">
                        Supervisor:{' '}
                        <span className="font-medium text-[#172B45]">
                          {r.supervisor?.username ?? 'Unassigned'}
                        </span>{' '}
                        ·{' '}
                        <StatusBadge status={r.supervisorStatus} />
                        {r.supervisorRemarks && ` · "${r.supervisorRemarks}"`}
                        {r.ceoOverrideReason &&
                          ` · CEO Reason: "${r.ceoOverrideReason}"`}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {isCeo &&
                        r.status === 'REJECTED' &&
                        r.finalStatus === 'PENDING' &&
                        !r.ceoOverrideStatus &&
                        ((r.employee?.category === 'EMPLOYEE' &&
                          r.supervisorStatus === 'REJECTED' &&
                          Boolean(r.supervisorId) &&
                          r.supervisorReviewedById === r.supervisorId &&
                          Boolean(r.supervisorReviewedAt) &&
                          Boolean(r.supervisorRemarks?.trim())) ||
                          (r.employee?.category === 'MANAGER' &&
                            r.requiresHrException === true &&
                            r.exceptionStatus === 'REJECTED' &&
                            Boolean(r.exceptionReviewedById) &&
                            Boolean(r.exceptionReviewedAt) &&
                            Boolean(r.exceptionRemarks?.trim()))) && (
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
                      {r.status === 'PENDING' &&
                        (user?.category === 'MANAGER'
                          ? r.supervisorStatus === 'PENDING'
                          : user?.category === 'CEO' ||
                            (r.requiresHrException &&
                              r.exceptionStatus === 'PENDING') ||
                            r.hrStatus === 'PENDING') && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setReviewModal({ req: r, decision: 'APPROVED' });
                              setReviewRemarks('');
                            }}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#159B69] px-4 py-2 text-sm font-semibold text-white hover:bg-[#118056]"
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
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#D84B50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#B8393E]"
                          >
                            <XCircle className="h-4 w-4" />
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </EnterpriseCard>
          )}
        </div>
      )}

      {tab === 'admin' && isHrOrCeo && (
        <div className="space-y-6">
          <EnterpriseCard>
            <form onSubmit={handleAssignSupervisor} className="space-y-4">
              <h2 className="text-lg font-semibold text-[#142D4E]">
                Assign Employee Supervisor (HR/CEO)
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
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
                  type="text"
                  required
                  placeholder="Supervisor User ID"
                  value={supUserId}
                  onChange={(e) => setSupUserId(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[#356DF3] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#2858D6]"
              >
                Assign Supervisor
              </button>
            </form>
          </EnterpriseCard>

          <EnterpriseCard>
            <form onSubmit={handleAdjustBalance} className="space-y-4">
              <h2 className="text-lg font-semibold text-[#142D4E]">
                Adjust CL Balance (HR/CEO)
              </h2>
              <div className="grid gap-4 sm:grid-cols-3">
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
                  step="0.5"
                  required
                  value={adjQty}
                  onChange={(e) => setAdjQty(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
                />
                <input
                  type="text"
                  required
                  placeholder="Adjustment Remarks"
                  value={adjRemarks}
                  onChange={(e) => setAdjRemarks(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[#356DF3] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#2858D6]"
              >
                Adjust Balance
              </button>
            </form>
          </EnterpriseCard>

          <EnterpriseCard>
            <form onSubmit={handleRegularizeAbsence} className="space-y-4">
              <h2 className="text-lg font-semibold text-[#142D4E]">
                Regularize Uninformed Absence (HR/CEO)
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
                  className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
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
                (absEndDate || absDate) >= absDate && (() => {
                  const endStr = absEndDate || absDate;
                  const dates: string[] = [];
                  const cur = new Date(`${absDate}T00:00:00.000Z`);
                  const end = new Date(`${endStr}T00:00:00.000Z`);
                  while (!Number.isNaN(cur.getTime()) && cur <= end && dates.length < 62) {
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
                    <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#142D4E]">
                        <span className="font-medium">
                          Select LOP Dates ({dates.length} day{dates.length === 1 ? '' : 's'} in range)
                        </span>
                        <span className="font-semibold">
                          Selected: {selectedCount} date{selectedCount === 1 ? '' : 's'} | Total LOP: {totalLop}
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

          {isCeo && (
            <EnterpriseCard>
              <form onSubmit={handleProbationEligibility} className="space-y-4">
                <h2 className="text-lg font-semibold text-[#142D4E]">
                  Probation CL Eligibility (CEO Only)
                </h2>
                <div className="grid gap-4 sm:grid-cols-4">
                  <input
                    type="text"
                    required
                    placeholder="Employee ID"
                    value={adminEmpId}
                    onChange={(e) => setAdminEmpId(e.target.value)}
                    className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
                  />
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
                    className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-3 text-base"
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
                  className="min-h-[44px] rounded-xl bg-[#356DF3] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#2858D6]"
                >
                  Update Eligibility
                </button>
              </form>
            </EnterpriseCard>
          )}
        </div>
      )}

      {/* Branded Review Confirmation Dialog */}
      <ModalDialog
        open={Boolean(reviewModal)}
        title={
          user?.category === 'CEO' &&
          reviewModal &&
          ((!reviewModal.req.requiresHrException &&
            (reviewModal.req.supervisorStatus === 'PENDING' ||
              reviewModal.req.hrStatus === 'PENDING')) ||
            (reviewModal.req.requiresHrException &&
              reviewModal.req.exceptionStatus === 'PENDING'))
            ? 'Early CEO Decision – Pending Review'
            : reviewModal?.decision === 'APPROVED'
              ? 'Confirm Leave Approval'
              : 'Confirm Leave Rejection'
        }
        onClose={() => setReviewModal(null)}
      >
        <form onSubmit={submitReview} className="space-y-4">
          {user?.category === 'CEO' &&
            reviewModal &&
            ((!reviewModal.req.requiresHrException &&
              (reviewModal.req.supervisorStatus === 'PENDING' ||
                reviewModal.req.hrStatus === 'PENDING')) ||
              (reviewModal.req.requiresHrException &&
                reviewModal.req.exceptionStatus === 'PENDING')) && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                This leave request has not completed all required approval
                stages. The Supervisor and/or HR has not yet completed their
                review. If you continue, your decision will be recorded as an
                early CEO decision. The pending review will not be falsely
                marked as approved or rejected.
              </div>
            )}
          <p className="text-sm text-[#64748B]">
            {reviewModal?.req.startDate.slice(0, 10)} →{' '}
            {reviewModal?.req.endDate.slice(0, 10)} ·{' '}
            {[
              Number(reviewModal?.req.clDays ?? 0) > 0
                ? `CL – ${Number(reviewModal?.req.clDays ?? 0)} ${Number(reviewModal?.req.clDays ?? 0) === 1 ? 'day' : 'days'}`
                : null,
              Number(reviewModal?.req.lopDays ?? 0) > 0
                ? `LOP – ${Number(reviewModal?.req.lopDays ?? 0)} ${Number(reviewModal?.req.lopDays ?? 0) === 1 ? 'day' : 'days'}`
                : null,
            ]
              .filter(Boolean)
              .join(' | ')}
          </p>
          {reviewModal?.decision === 'REJECTED' && (
            <textarea
              rows={3}
              required
              value={reviewRemarks}
              onChange={(e) => setReviewRemarks(e.target.value)}
              placeholder="Rejection reason (required)"
              className="w-full rounded-xl border border-[#E5EAF1] p-3 text-sm focus:border-[#356DF3] focus:outline-none"
            />
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReviewModal(null)}
              className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-4 py-2 text-sm font-semibold text-[#172B45]"
            >
              {t('app.cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`min-h-[44px] rounded-xl px-5 py-2 text-sm font-semibold text-white ${
                reviewModal?.decision === 'APPROVED'
                  ? 'bg-[#159B69] hover:bg-[#118056]'
                  : 'bg-[#D84B50] hover:bg-[#B8393E]'
              }`}
            >
              Confirm
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Branded CEO Supervisor Decision Override Dialog */}
      <ModalDialog
        open={Boolean(overrideModal)}
        title="Change Supervisor Decision"
        subtitle="Original supervisor decision will be preserved permanently in audit history."
        onClose={() => setOverrideModal(null)}
      >
        <form onSubmit={submitCeoOverride} className="space-y-4">
          <div className="rounded-xl border border-[#E5EAF1] bg-[#F5F7FA] p-3 text-sm">
            <p className="font-semibold text-[#172B45]">
              Original Supervisor Decision:{' '}
              <StatusBadge status={overrideModal?.supervisorStatus ?? 'PENDING'} />
            </p>
            <p className="mt-1 text-[#64748B]">
              Supervisor: {overrideModal?.supervisor?.username ?? 'Unassigned'}
              {overrideModal?.supervisorRemarks
                ? ` · "${overrideModal.supervisorRemarks}"`
                : ''}
            </p>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-[#172B45]">
              New Effective Decision
            </label>
            <select
              value={overrideDecision}
              onChange={(e) =>
                setOverrideDecision(e.target.value as 'APPROVED' | 'REJECTED')
              }
              className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] px-3 text-sm"
            >
              <option value="APPROVED">Change to APPROVED</option>
              <option value="REJECTED">Keep REJECTED</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-[#172B45]">
              Mandatory Reason
            </label>
            <textarea
              required
              rows={3}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Enter reason for overriding supervisor decision..."
              className="w-full rounded-xl border border-[#E5EAF1] p-3 text-sm focus:border-[#356DF3] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOverrideModal(null)}
              className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-4 py-2 text-sm font-semibold text-[#172B45]"
            >
              {t('app.cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || !overrideReason.trim()}
              className="min-h-[44px] rounded-xl bg-[#D99527] px-5 py-2 text-sm font-semibold text-white hover:bg-[#B87D1E] disabled:opacity-50"
            >
              Confirm Decision
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Branded Cancellation Request Dialog */}
      <ModalDialog
        open={Boolean(cancelModal)}
        title="Request Leave Cancellation"
        onClose={() => setCancelModal(null)}
      >
        <form onSubmit={submitCancel} className="space-y-4">
          <textarea
            required
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Reason for cancellation..."
            className="w-full rounded-xl border border-[#E5EAF1] p-3 text-sm focus:border-[#356DF3] focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancelModal(null)}
              className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-4 py-2 text-sm font-semibold text-[#172B45]"
            >
              {t('app.cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || !cancelReason.trim()}
              className="min-h-[44px] rounded-xl bg-[#D84B50] px-5 py-2 text-sm font-semibold text-white hover:bg-[#B8393E] disabled:opacity-50"
            >
              Submit Cancellation
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Branded HR/CEO Cancellation Review Dialog */}
      <ModalDialog
        open={Boolean(reviewCancelModal)}
        title={
          reviewCancelModal?.decision === 'APPROVED'
            ? 'Approve Leave Cancellation'
            : 'Reject Leave Cancellation'
        }
        onClose={() => setReviewCancelModal(null)}
      >
        <form onSubmit={submitReviewCancellation} className="space-y-4">
          {reviewCancelModal?.decision === 'APPROVED' &&
            reviewCancelModal.item.isPostExpiry && (
              <div>
                <label className="mb-1 block text-sm font-medium text-[#172B45]">
                  Post-Expiry CL Restoration Decision
                </label>
                <select
                  value={restorationDecision}
                  onChange={(e) =>
                    setRestorationDecision(
                      e.target.value as CancellationRestorationDecision,
                    )
                  }
                  className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] px-3 text-sm"
                >
                  <option value="RESTORE_ORIGINAL_PERIOD">
                    Restore to Original Entitlement Period
                  </option>
                  <option value="APPROVE_WITHOUT_RESTORATION">
                    Approve Without CL Restoration
                  </option>
                </select>
              </div>
            )}
          <textarea
            rows={3}
            value={reviewCancelRemarks}
            onChange={(e) => setReviewCancelRemarks(e.target.value)}
            placeholder="Remarks (optional)"
            className="w-full rounded-xl border border-[#E5EAF1] p-3 text-sm focus:border-[#356DF3] focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReviewCancelModal(null)}
              className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-4 py-2 text-sm font-semibold text-[#172B45]"
            >
              {t('app.cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`min-h-[44px] rounded-xl px-5 py-2 text-sm font-semibold text-white ${
                reviewCancelModal?.decision === 'APPROVED'
                  ? 'bg-[#159B69] hover:bg-[#118056]'
                  : 'bg-[#D84B50] hover:bg-[#B8393E]'
              }`}
            >
              Confirm
            </button>
          </div>
        </form>
      </ModalDialog>
      <LeaveWorkflowHistoryModal
        leaveRequestId={workflowRequestId}
        onClose={() => setWorkflowRequestId(null)}
      />
    </div>
  );
}
