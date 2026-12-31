import { useCallback, useEffect, useState } from 'react';
import { LogIn, LogOut } from 'lucide-react';
import {
  type AttendanceRecord,
  selfCheckIn,
  selfCheckOut,
} from '../api/attendance';
import { apiClient } from '../api/client';
import { formatIstTime } from '../utils/time';

export function SelfAttendanceCard() {
  const [todayRecord, setTodayRecord] = useState<AttendanceRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [noEmployee, setNoEmployee] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadToday = useCallback(() => {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());
    setLoading(true);
    setError(null);
    apiClient
      .get<{ data: AttendanceRecord[] }>('/attendance/me', {
        params: { from: today, to: today, limit: 10 },
      })
      .then((res) => {
        setNoEmployee(false);
        const match =
          res.data.data.find((r) => r.date.slice(0, 10) === today) ?? null;
        setTodayRecord(match);
      })
      .catch((err: unknown) => {
        const status = (err as { response?: { status?: number } })?.response
          ?.status;
        if (status === 404 || status === 403 || status === 401) {
          setNoEmployee(true);
        } else {
          setError('Unable to load personal attendance.');
        }
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadToday();
  }, [loadToday]);

  if (noEmployee) {
    return null;
  }

  const handlePunch = async (type: 'in' | 'out') => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      if (type === 'in') {
        await selfCheckIn();
      } else {
        await selfCheckOut();
      }
      loadToday();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })
          ?.response?.data?.message ?? 'Failed to record punch.';
      setError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setSubmitting(false);
    }
  };

  const hasCheckedIn = Boolean(todayRecord?.checkIn);
  const hasCheckedOut = Boolean(todayRecord?.checkOut);

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase text-zinc-500">
            My Personal Attendance (Today)
          </div>
          {loading ? (
            <div className="mt-1 text-xs text-zinc-400">Loading...</div>
          ) : (
            <div className="mt-1 text-sm font-medium text-zinc-900">
              {todayRecord ? todayRecord.status : 'Not Punched Yet'}
              <span className="ml-3 text-xs font-normal text-zinc-500">
                In: {formatIstTime(todayRecord?.checkIn)} • Out:{' '}
                {formatIstTime(todayRecord?.checkOut)}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {(!hasCheckedIn || (!import.meta.env.PROD && hasCheckedOut)) && (
            <button
              type="button"
              disabled={loading || submitting}
              onClick={() => handlePunch('in')}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <LogIn className="h-3.5 w-3.5" />
              {submitting ? 'Recording...' : 'Check In'}
            </button>
          )}
          {hasCheckedIn && !hasCheckedOut && (
            <button
              type="button"
              disabled={loading || submitting}
              onClick={() => handlePunch('out')}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              {submitting ? 'Recording...' : 'Check Out'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}
    </div>
  );
}
