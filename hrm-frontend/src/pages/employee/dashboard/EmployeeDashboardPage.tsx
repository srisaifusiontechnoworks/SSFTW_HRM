import { useEffect, useState } from 'react';
import { CalendarCheck, FileText, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import { type AttendanceRecord } from '../../../api/attendance';
import { apiClient } from '../../../api/client';
import { type EmployeeRecord, fetchMyProfile } from '../../../api/employees';
import { SelfAttendanceCard } from '../../../components/SelfAttendanceCard';

const COMPLETION_FIELDS: Array<keyof EmployeeRecord> = [
  'firstName',
  'lastName',
  'dateOfBirth',
  'gender',
  'maritalStatus',
  'bloodGroup',
  'phone',
  'address',
  'emergencyContactName',
  'emergencyContactPhone',
];

export function EmployeeDashboardPage() {
  const [profile, setProfile] = useState<EmployeeRecord | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetchMyProfile(),
      apiClient
        .get<{ data: AttendanceRecord[] }>('/attendance/me', {
          params: { limit: 10 },
        })
        .then((r) => r.data.data)
        .catch(() => [] as AttendanceRecord[]),
    ])
      .then(([emp, att]) => {
        setProfile(emp);
        setAttendance(att);
      })
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load employee dashboard.';
        setError(msg);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-zinc-500">
        Loading your dashboard...
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {error ?? 'Unable to load employee profile.'}
      </div>
    );
  }

  const filledCount = COMPLETION_FIELDS.filter((f) =>
    Boolean(profile[f]),
  ).length;
  const completionPct = Math.round(
    (filledCount / COMPLETION_FIELDS.length) * 100,
  );
  const todayRecord = attendance.find((a) => a.date.slice(0, 10) === today);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900">
              Welcome, {profile.firstName} {profile.lastName}
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              {profile.employeeCode} •{' '}
              {profile.department?.name ?? 'No Department'} •{' '}
              {profile.designationRef?.name ?? profile.designation} •{' '}
              <span className="font-medium text-zinc-700">
                {profile.employmentStatus}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/employee/profile"
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <User className="h-3.5 w-3.5" />
              My Profile
            </Link>
            <Link
              to="/employee/attendance"
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              <CalendarCheck className="h-3.5 w-3.5" />
              My Attendance
            </Link>
            <Link
              to="/employee/documents"
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <FileText className="h-3.5 w-3.5" />
              My Documents
            </Link>
          </div>
        </div>
      </div>

      <SelfAttendanceCard />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-zinc-500">
            Today&apos;s Attendance
          </div>
          <div className="mt-2 text-lg font-semibold text-zinc-900">
            {todayRecord ? todayRecord.status : 'Not Punched'}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Check In:{' '}
            {todayRecord?.checkIn ? todayRecord.checkIn.slice(11, 19) : '—'} •
            Check Out:{' '}
            {todayRecord?.checkOut ? todayRecord.checkOut.slice(11, 19) : '—'}
          </div>
          <Link
            to="/employee/attendance"
            className="mt-3 inline-block text-xs font-medium text-blue-600 hover:underline"
          >
            View Attendance History →
          </Link>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-zinc-500">
            Profile Completion
          </div>
          <div className="mt-2 text-lg font-semibold text-zinc-900">
            {completionPct}%
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-200">
            <div
              className="h-full bg-blue-600"
              style={{ width: `${completionPct}%` }}
            />
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            {filledCount} of {COMPLETION_FIELDS.length} profile fields completed
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-zinc-500">
            Leave Summary
          </div>
          <div className="mt-2 text-sm font-medium text-zinc-700">
            Coming Soon
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Leave balances and requests will appear here once Developer 2&apos;s
            Leave module is connected.
          </p>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-zinc-500">
            Shift Information
          </div>
          <div className="mt-2 text-sm font-medium text-zinc-700">
            Coming Soon
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Assigned shift schedules will appear here once the Shifts module is
            connected.
          </p>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-zinc-500">
            Overtime Summary
          </div>
          <div className="mt-2 text-sm font-medium text-zinc-700">
            Coming Soon
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Overtime hours and approvals will appear here once the Overtime
            module is connected.
          </p>
        </div>
      </div>
    </div>
  );
}
