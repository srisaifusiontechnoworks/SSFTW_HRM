import { useEffect, useState } from 'react';
import { CalendarCheck, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  fetchAttendanceList,
  fetchAttendanceSummary,
} from '../../../api/attendance';
import { type DepartmentRecord, fetchDepartmentsList } from '../../../api/departments';
import { fetchEmployees } from '../../../api/employees';
import { useAuth } from '../../../context/AuthContext';
import { SelfAttendanceCard } from '../../../components/SelfAttendanceCard';

export function SupervisorDashboardPage() {
  const { user } = useAuth();
  const [teamTotal, setTeamTotal] = useState<number>(0);
  const [summary, setSummary] = useState<Awaited<
    ReturnType<typeof fetchAttendanceSummary>
  > | null>(null);
  const [checkedInCount, setCheckedInCount] = useState(0);
  const [checkedOutCount, setCheckedOutCount] = useState(0);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    if (user.category !== 'MANAGER') {
      setLoading(false);
      setError(null);
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    setLoading(true);
    setError(null);
    Promise.all([
      fetchEmployees({ page: 1, limit: 1 }),
      fetchAttendanceSummary(today),
      fetchAttendanceList({ date: today, page: 1, limit: 100 }),
      fetchDepartmentsList(),
    ])
      .then(([empRes, sumRes, attRes, deptList]) => {
        setTeamTotal(empRes.meta.total);
        setSummary(sumRes);
        setCheckedInCount(attRes.data.filter((r) => Boolean(r.checkIn)).length);
        setCheckedOutCount(
          attRes.data.filter((r) => Boolean(r.checkOut)).length,
        );
        const scopeIds = user?.departmentScopeIds ?? [];
        setDepartments(
          scopeIds.length > 0
            ? deptList.filter((d) => scopeIds.includes(d.id))
            : [],
        );
      })
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load supervisor dashboard.';
        setError(msg);
      })
      .finally(() => setLoading(false));
  }, [user?.id]);

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-zinc-500">
        Loading supervisor dashboard...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900">
              Supervisor Dashboard — {user?.username}
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Assigned Department(s):{' '}
              {departments.length > 0
                ? departments.map((d) => d.name).join(', ')
                : 'No department scope assigned'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/supervisor/team"
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <Users className="h-3.5 w-3.5" />
              My Team
            </Link>
            <Link
              to="/supervisor/attendance"
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              <CalendarCheck className="h-3.5 w-3.5" />
              Attendance
            </Link>
          </div>
        </div>
      </div>

      <SelfAttendanceCard />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-zinc-500">
            Team Size
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900">
            {teamTotal}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Employees in assigned scope
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-zinc-500">
            Present Today
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {summary?.totals?.PRESENT ?? 0}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Absent: {summary?.totals?.ABSENT ?? 0}
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-zinc-500">
            Checked In Today
          </div>
          <div className="mt-2 text-2xl font-bold text-blue-700">
            {checkedInCount}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Recorded check-in punches
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-zinc-500">
            Checked Out Today
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-800">
            {checkedOutCount}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Recorded check-out punches
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-zinc-500">
            Shift & Overtime Coordination
          </div>
          <div className="mt-2 text-sm font-medium text-zinc-700">
            Coming Soon
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Shift schedules and overtime approvals will appear here once
            Developer 2&apos;s modules are connected.
          </p>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-zinc-500">
            Production & Machine Monitoring
          </div>
          <div className="mt-2 text-sm font-medium text-zinc-700">
            Coming Soon
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            WorkCentre, machine status, and operational issue tracking will be
            connected in the upcoming manufacturing operations phase.
          </p>
        </div>
      </div>
    </div>
  );
}
