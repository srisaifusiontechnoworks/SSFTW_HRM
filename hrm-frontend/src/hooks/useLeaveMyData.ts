import { useCallback, useEffect, useRef, useState } from 'react';
import { extractApiErrorMessage } from '../api/client';
import {
  leavesApi,
  type HalfDaySession,
  type LeaveBalanceDto,
  type LeaveLedgerRecord,
  type LeaveRequestRecord,
} from '../api/leaves';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';

export interface ApplyLeaveInput {
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  halfDaySession: HalfDaySession;
  reason: string;
}

export function useLeaveMyData() {
  const { user, isLoading: authLoading } = useAuth();
  const { t } = useI18n();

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
  const [myHistory, setMyHistory] = useState<LeaveLedgerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const balanceSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadData = useCallback(async () => {
    if (!user) return;
    const seq = ++balanceSeqRef.current;
    setLoading(true);
    setBalanceLoading(true);
    setError(null);
    setBalanceError(null);
    try {
      const [balRes, reqRes, histRes] = await Promise.all([
        leavesApi.getMyBalance(selectedYear, selectedMonth),
        leavesApi.getMyRequests(),
        leavesApi.getMyHistory(),
      ]);
      if (!mountedRef.current) return;
      if (seq === balanceSeqRef.current) {
        setBalance(balRes.data);
      }
      setMyRequests(reqRes.data);
      setMyHistory(histRes.data);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setError(extractApiErrorMessage(err, t('app.error')));
    } finally {
      if (mountedRef.current) {
        setBalanceLoading(false);
        setLoading(false);
      }
    }
  }, [user, selectedYear, selectedMonth, t]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData();
  }, [authLoading, user, loadData]);

  const fetchBalanceForPeriod = useCallback(
    async (nextYear: number, nextMonth: number) => {
      const seq = ++balanceSeqRef.current;
      setSelectedYear(nextYear);
      setSelectedMonth(nextMonth);
      setBalanceLoading(true);
      setBalanceError(null);
      try {
        const balRes = await leavesApi.getMyBalance(nextYear, nextMonth);
        if (!mountedRef.current || seq !== balanceSeqRef.current) return;
        setBalance(balRes.data);
      } catch (err: unknown) {
        if (!mountedRef.current || seq !== balanceSeqRef.current) return;
        setBalanceError(extractApiErrorMessage(err, t('app.error')));
      } finally {
        if (mountedRef.current && seq === balanceSeqRef.current) {
          setBalanceLoading(false);
        }
      }
    },
    [t],
  );

  const handleMonthStep = useCallback(
    async (delta: number) => {
      const d = new Date(Date.UTC(selectedYear, selectedMonth - 1 + delta, 1));
      await fetchBalanceForPeriod(d.getUTCFullYear(), d.getUTCMonth() + 1);
    },
    [selectedYear, selectedMonth, fetchBalanceForPeriod],
  );

  const handleMonthInputChange = useCallback(
    async (value: string) => {
      const [yStr, mStr] = value.split('-');
      const nextYear = Number(yStr);
      const nextMonth = Number(mStr);
      if (!nextYear || !nextMonth) return;
      await fetchBalanceForPeriod(nextYear, nextMonth);
    },
    [fetchBalanceForPeriod],
  );

  const applyLeave = useCallback(
    async (input: ApplyLeaveInput): Promise<boolean> => {
      if (submitting) return false;
      setMessage(null);
      setError(null);
      setSubmitting(true);
      try {
        await leavesApi.applyLeave({
          startDate: input.startDate,
          endDate: input.isHalfDay ? input.startDate : input.endDate,
          isHalfDay: input.isHalfDay,
          halfDaySession: input.isHalfDay ? input.halfDaySession : undefined,
          reason: input.reason.trim() || undefined,
        });
        if (!mountedRef.current) return true;
        setMessage('Leave application submitted.');
        await loadData();
        return true;
      } catch (err: unknown) {
        if (mountedRef.current) {
          setError(extractApiErrorMessage(err, t('app.error')));
        }
        return false;
      } finally {
        if (mountedRef.current) {
          setSubmitting(false);
        }
      }
    },
    [submitting, loadData, t],
  );

  const requestCancellation = useCallback(
    async (requestId: string, cancelReason: string): Promise<boolean> => {
      if (!cancelReason.trim() || submitting) return false;
      setSubmitting(true);
      setError(null);
      setMessage(null);
      try {
        await leavesApi.requestCancellation(requestId, cancelReason.trim());
        if (!mountedRef.current) return true;
        setMessage('Cancellation request submitted.');
        await loadData();
        return true;
      } catch (err: unknown) {
        if (mountedRef.current) {
          setError(extractApiErrorMessage(err, t('app.error')));
        }
        return false;
      } finally {
        if (mountedRef.current) {
          setSubmitting(false);
        }
      }
    },
    [submitting, loadData, t],
  );

  const selectedMonthLabel = new Date(
    Date.UTC(selectedYear, selectedMonth - 1, 1),
  ).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const selectedMonthValue = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

  return {
    user,
    authLoading,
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
    setMessage,
    setError,
    loadData,
    handleMonthStep,
    handleMonthInputChange,
    applyLeave,
    requestCancellation,
  };
}
///im thiru