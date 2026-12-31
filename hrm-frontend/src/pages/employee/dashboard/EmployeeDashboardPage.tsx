import { useEffect, useState } from 'react';
import {
  Banknote,
  Bell,
  CalendarCheck,
  CalendarOff,
  Clock,
  FileText,
  Inbox,
  Timer,
  User,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  fetchMyAttendanceRequests,
  type AttendanceRecord,
} from '../../../api/attendance';
import { apiClient } from '../../../api/client';
import { employeeDocumentsApi } from '../../../api/employeeDocuments';
import { type EmployeeRecord, fetchMyProfile } from '../../../api/employees';
import { fetchMyShifts, type ShiftAssignmentItem, type ShiftDefinitionRecord } from '../../../api/shifts';
import { formatIstTime } from '../../../utils/time';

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

function formatRef(
  val?: string | { id: string; code: string; name: string } | null,
): string {
  if (!val) return 'N/A';
  return typeof val === 'string' ? val : val.name;
}

export function EmployeeDashboardPage() {
  const [profile, setProfile] = useState<EmployeeRecord | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [todayShift, setTodayShift] = useState<ShiftAssignmentItem | null>(null);
  const [defaultShift, setDefaultShift] = useState<ShiftDefinitionRecord | null>(null);
  const [upcomingShiftCount, setUpcomingShiftCount] = useState(0);
  const [leavePending, setLeavePending] = useState<number | null>(null);
  const [otPending, setOtPending] = useState<number | null>(null);
  const [advPending, setAdvPending] = useState<number | null>(null);
  const [attReqPending, setAttReqPending] = useState<number | null>(null);
  const [docCount, setDocCount] = useState<number | null>(null);
  const [payslipCount, setPayslipCount] = useState<number | null>(null);
  const [payslipForbidden, setPayslipForbidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.allSettled([
      fetchMyProfile(),
      apiClient.get<{ data: AttendanceRecord[] }>('/attendance/me', { params: { limit: 10 } }),
      fetchMyShifts(),
      apiClient.get<any[]>('/leaves/my-requests'),
      fetchMyAttendanceRequests(),
      employeeDocumentsApi.listMine(),
      apiClient.get<any[]>('/payroll/my-payslips'),
      apiClient.get<any[]>('/overtime/requests'),
      apiClient.get<any[]>('/advance/requests'),
    ])
      .then(([profRes, attRes, shiftRes, leaveRes, attReqRes, docRes, payRes, otRes, advRes]) => {
        if (!active) return;
        if (profRes.status === 'fulfilled') {
          setProfile(profRes.value);
        } else {
          setError('Unable to load your employee profile.');
        }

        if (attRes.status === 'fulfilled') {
          setAttendance(attRes.value.data.data ?? []);
        }
        if (shiftRes.status === 'fulfilled') {
          setTodayShift(shiftRes.value.todayShift ?? null);
          setDefaultShift(shiftRes.value.defaultShift ?? null);
          setUpcomingShiftCount(shiftRes.value.upcomingShifts?.length ?? 0);
        }
        if (leaveRes.status === 'fulfilled' && Array.isArray(leaveRes.value.data)) {
          setLeavePending(
            leaveRes.value.data.filter((l: any) => l.status === 'PENDING').length,
          );
        }
        if (attReqRes.status === 'fulfilled' && Array.isArray(attReqRes.value)) {
          setAttReqPending(
            attReqRes.value.filter((r) => r.status === 'PENDING').length,
          );
        }
        if (docRes.status === 'fulfilled' && Array.isArray(docRes.value)) {
          setDocCount(docRes.value.length);
        }
        if (payRes.status === 'fulfilled' && Array.isArray(payRes.value.data)) {
          setPayslipCount(payRes.value.data.length);
        } else if (
          payRes.status === 'rejected' &&
          (payRes.reason as any)?.response?.status === 403
        ) {
          setPayslipForbidden(true);
        }
        if (otRes.status === 'fulfilled' && Array.isArray(otRes.value.data)) {
          setOtPending(
            otRes.value.data.filter((o: any) => String(o.status).startsWith('PENDING')).length,
          );
        }
        if (advRes.status === 'fulfilled' && Array.isArray(advRes.value.data)) {
          setAdvPending(
            advRes.value.data.filter((a: any) => String(a.status).startsWith('PENDING')).length,
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="rounded-xl border border-[#E5EAF0] bg-white p-8 text-center text-sm text-[#64748B]">
        Loading your dashboard...
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-xl border border-[#DC2626]/30 bg-[#FEE2E2] p-4 text-sm text-[#991B1B]">
        {error ?? 'Unable to load employee profile.'}
      </div>
    );
  }

  const filledCount = COMPLETION_FIELDS.filter((f) => Boolean(profile[f])).length;
  const completionPct = Math.round((filledCount / COMPLETION_FIELDS.length) * 100);
  const todayRecord = attendance.find((a) => a.date.slice(0, 10) === today);
  const activeShift = todayShift?.shift ?? defaultShift ?? null;
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="space-y-6">
      {/* SECTION 1 — PERSONALIZED WELCOME */}
      <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium text-[#64748B]">{greeting},</p>
            <h1 className="text-2xl font-bold text-[#182230]">
              {profile.firstName} {profile.lastName}
            </h1>
            <p className="mt-1 text-xs text-[#64748B]">
              {formatRef(profile.designation)} · {formatRef(profile.department)} ·
              ID: <span className="font-mono">{profile.employeeCode}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-lg border border-[#E5EAF0] bg-[#FAFAFA] px-3 py-1.5 text-xs">
              <span className="text-[#64748B]">Profile Completeness: </span>
              <span className="font-semibold text-[#182230]">{completionPct}%</span>
            </div>
            <Link
              to="/employee/profile"
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#182230] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#182230]/90"
            >
              <User className="h-3.5 w-3.5" /> My Profile
            </Link>
          </div>
        </div>
      </div>

      {/* SECTION 2 & 3 — TODAY'S WORK OVERVIEW & MY SHIFT */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-2">
            <div className="flex items-center gap-2">
              <CalendarCheck className="h-4 w-4 text-[#182230]" />
              <h2 className="text-base font-semibold text-[#182230]">
                Today&apos;s Work Overview
              </h2>
            </div>
            <Link
              to="/employee/attendance"
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              My Attendance →
            </Link>
          </div>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[#64748B]">Status</span>
              <span className="font-semibold text-[#182230]">
                {todayRecord?.status ?? 'No biometric punch today'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">First IN / Last OUT</span>
              <span className="font-mono text-[#182230]">
                {todayRecord?.checkIn ? formatIstTime(todayRecord.checkIn) : '—'} /{' '}
                {todayRecord?.checkOut ? formatIstTime(todayRecord.checkOut) : '—'}
              </span>
            </div>
            <div className="text-[11px] text-[#64748B]">
              Biometric-only attendance capture.
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#182230]" />
              <h2 className="text-base font-semibold text-[#182230]">
                My Shift &amp; Schedule
              </h2>
            </div>
            <Link
              to="/employee/shifts"
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              My Shift →
            </Link>
          </div>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[#64748B]">Current Shift</span>
              <span className="font-semibold text-[#182230]">
                {activeShift ? activeShift.name : 'Not Assigned'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Timing</span>
              <span className="font-mono text-[#182230]">
                {activeShift
                  ? `${activeShift.startTime} – ${activeShift.endTime}`
                  : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Upcoming Scheduled Shifts</span>
              <span className="font-medium text-[#182230]">
                {upcomingShiftCount}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 4 & 5 — LEAVE OVERVIEW & MY REQUESTS */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-2">
            <div className="flex items-center gap-2">
              <CalendarOff className="h-4 w-4 text-[#182230]" />
              <h2 className="text-base font-semibold text-[#182230]">
                Leave Overview
              </h2>
            </div>
            <Link
              to="/employee/leave"
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Apply / View Leave →
            </Link>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-[#64748B]">Pending Leave Requests</span>
            <span className="font-semibold text-[#92400E]">
              {leavePending === null ? '—' : leavePending}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-2">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-[#182230]" />
              <h2 className="text-base font-semibold text-[#182230]">
                My Requests &amp; Pending Actions
              </h2>
            </div>
            <Link
              to="/employee/requests"
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              My Requests →
            </Link>
          </div>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[#64748B]">Pending Attendance Requests</span>
              <span className="font-semibold text-[#92400E]">
                {attReqPending === null ? '—' : attReqPending}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Pending Overtime Requests</span>
              <span className="font-semibold text-[#92400E]">
                {otPending === null ? '—' : otPending}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Pending Advance Requests</span>
              <span className="font-semibold text-[#92400E]">
                {advPending === null ? '—' : advPending}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 6, 7 & 8 — FINANCIAL, NOTIFICATIONS & DOCUMENTS */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-2">
            <div className="flex items-center gap-2">
              <Banknote className="h-4 w-4 text-[#182230]" />
              <h2 className="text-base font-semibold text-[#182230]">
                Financial Overview
              </h2>
            </div>
            <Link
              to="/employee/payroll"
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Payslips →
            </Link>
          </div>
          {payslipForbidden ? (
            <p className="text-xs text-[#991B1B]">
              403 Forbidden — `self_payslip:read` permission required.
            </p>
          ) : (
            <div className="flex justify-between text-sm">
              <span className="text-[#64748B]">Available Payslips</span>
              <span className="font-semibold text-[#182230]">
                {payslipCount === null ? '—' : payslipCount}
              </span>
            </div>
          )}
          <div className="flex gap-3 pt-1 text-xs">
            <Link
              to="/employee/overtime"
              className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
            >
              <Timer className="h-3.5 w-3.5" /> Overtime
            </Link>
            <Link
              to="/employee/advance"
              className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
            >
              <Banknote className="h-3.5 w-3.5" /> Advances
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 border-b border-[#E5EAF0] pb-2">
            <Bell className="h-4 w-4 text-[#182230]" />
            <h2 className="text-base font-semibold text-[#182230]">
              Notifications &amp; Updates
            </h2>
          </div>
          <p className="text-xs text-[#64748B]">
            In-app workflow notifications are available in the top navigation
            bell. Company announcements are not yet integrated.
          </p>
        </div>

        <div className="rounded-xl border border-[#E5EAF0] bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#182230]" />
              <h2 className="text-base font-semibold text-[#182230]">
                My Employee Information
              </h2>
            </div>
            <Link
              to="/employee/documents"
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Documents →
            </Link>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-[#64748B]">Uploaded Documents</span>
            <span className="font-semibold text-[#182230]">
              {docCount === null ? '—' : docCount}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
