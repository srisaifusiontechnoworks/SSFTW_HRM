import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarCheck,
  Clock,
  DollarSign,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  fetchAttendanceSummary,
  fetchDailyLedger,
} from '../../../api/attendance';
import { apiClient } from '../../../api/client';
import { fetchDepartmentsList, type DepartmentRecord } from '../../../api/departments';
import { fetchEmployees } from '../../../api/employees';
import {
  fetchMissingShiftAlerts,
  fetchShiftAssignments,
  fetchShiftChangeRequests,
  fetchShifts,
} from '../../../api/shifts';
import { useAuth } from '../../../context/AuthContext';

export function CEODashboardPage() {
  const { user } = useAuth();
  const [selectedDate, setSelectedDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [deptFilter, setDeptFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const [empTotal, setEmpTotal] = useState<number | null>(null);
  const [empList, setEmpList] = useState<any[]>([]);
  const [attSummary, setAttSummary] = useState<any>(null);
  const [dailyRows, setDailyRows] = useState<any[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [shiftsCount, setShiftsCount] = useState<number | null>(null);
  const [assignmentsCount, setAssignmentsCount] = useState<number | null>(null);
  const [pendingShiftReqs, setPendingShiftReqs] = useState<number>(0);
  const [missingAlerts, setMissingAlerts] = useState<any[]>([]);
  const [pendingLeaves, setPendingLeaves] = useState<number>(0);
  const [payrollRuns, setPayrollRuns] = useState<any[]>([]);
  const [advances, setAdvances] = useState<any[]>([]);
  const [syncLogs, setSyncLogs] = useState<any[]>([]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    const fetchAllEmployees = async () => {
      const first = await fetchEmployees({ page: 1, limit: 100 });
      const all = [...(first.data ?? [])];
      const totalPages = first.meta?.totalPages ?? 1;
      for (let p = 2; p <= totalPages; p += 1) {
        const next = await fetchEmployees({ page: p, limit: 100 });
        if (Array.isArray(next.data)) all.push(...next.data);
      }
      return { total: first.meta?.total ?? all.length, data: all };
    };

    const results = await Promise.allSettled([
      fetchAllEmployees(),
      fetchAttendanceSummary(selectedDate),
      fetchDailyLedger({ date: selectedDate }),
      fetchDepartmentsList(),
      fetchShifts(true),
      fetchShiftAssignments(),
      fetchShiftChangeRequests(),
      fetchMissingShiftAlerts(),
      apiClient.get('/leaves', { params: { status: 'PENDING', limit: 50 } }),
      apiClient.get('/payroll/runs', { params: { limit: 10 } }),
      apiClient.get('/advance/requests', { params: { limit: 50 } }),
      apiClient.get('/biometric/sync-logs'),
    ]);

    if (results[0].status === 'fulfilled') {
      setEmpTotal(results[0].value.total);
      setEmpList(results[0].value.data);
    }
    if (results[1].status === 'fulfilled') {
      setAttSummary(results[1].value);
    }
    if (results[2].status === 'fulfilled') {
      const val = results[2].value as any;
      setDailyRows(Array.isArray(val?.rows) ? val.rows : Array.isArray(val) ? val : []);
    }
    if (results[3].status === 'fulfilled') {
      setDepartments(Array.isArray(results[3].value) ? results[3].value : []);
    }
    if (results[4].status === 'fulfilled') {
      const s = Array.isArray(results[4].value) ? results[4].value : [];
      setShiftsCount(s.filter((x: any) => x.isActive !== false).length);
    }
    if (results[5].status === 'fulfilled') {
      const a = Array.isArray(results[5].value) ? results[5].value : [];
      setAssignmentsCount(a.length);
    }
    if (results[6].status === 'fulfilled') {
      const r = Array.isArray(results[6].value) ? results[6].value : [];
      setPendingShiftReqs(
        r.filter((x: any) => String(x.status || '').startsWith('PENDING')).length,
      );
    }
    if (results[7].status === 'fulfilled') {
      const al = Array.isArray(results[7].value) ? results[7].value : [];
      setMissingAlerts(al.filter((x: any) => !x.acknowledgedAt));
    }
    if (results[8].status === 'fulfilled') {
      const d = results[8].value.data;
      const list = Array.isArray(d?.data) ? d.data : Array.isArray(d) ? d : [];
      setPendingLeaves(list.length);
    }
    if (results[9].status === 'fulfilled') {
      const d = results[9].value.data;
      setPayrollRuns(Array.isArray(d?.data) ? d.data : Array.isArray(d) ? d : []);
    }
    if (results[10].status === 'fulfilled') {
      const d = results[10].value.data;
      setAdvances(Array.isArray(d?.data) ? d.data : Array.isArray(d) ? d : []);
    }
    if (results[11].status === 'fulfilled') {
      const d = results[11].value.data;
      setSyncLogs(Array.isArray(d?.data) ? d.data : Array.isArray(d) ? d : []);
    }

    setLastUpdated(new Date().toLocaleTimeString());
    setLoading(false);
  }, [selectedDate]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const filteredDaily = useMemo(() => {
    if (!deptFilter) return dailyRows;
    return dailyRows.filter((r: any) => r.departmentId === deptFilter);
  }, [dailyRows, deptFilter]);

  const presentToday =
    attSummary?.present ??
    filteredDaily.filter((r: any) => r.status === 'PRESENT').length;
  const onLeaveToday =
    attSummary?.onLeave ??
    filteredDaily.filter((r: any) => r.status === 'ON_LEAVE').length;
  const exceptionsCount =
    filteredDaily.filter(
      (r: any) => r.isLate || r.isEarlyDeparture || r.status === 'ABSENT',
    ).length + missingAlerts.length;

  const deptHealth = useMemo(() => {
    const map = new Map<
      string,
      { name: string; present: number; total: number }
    >();
    for (const r of filteredDaily) {
      const name = r.departmentName ?? 'Unassigned';
      const cur = map.get(name) ?? { name, present: 0, total: 0 };
      cur.total += 1;
      if (r.status === 'PRESENT') cur.present += 1;
      map.set(name, cur);
    }
    return Array.from(map.values());
  }, [filteredDaily]);

  const salaryAdvanceTotal = useMemo(
    () =>
      advances
        .filter((a: any) => a.type === 'SALARY_ADVANCE')
        .reduce((s: number, a: any) => s + Number(a.amount ?? 0), 0),
    [advances],
  );
  const loanTotal = useMemo(
    () =>
      advances
        .filter((a: any) => a.type === 'LOAN')
        .reduce((s: number, a: any) => s + Number(a.amount ?? 0), 0),
    [advances],
  );

  const selectedMonthPrefix = selectedDate.slice(0, 7);
  const joinersThisMonth = useMemo(
    () =>
      empList.filter((e: any) =>
        String(e.hireDate || '').startsWith(selectedMonthPrefix),
      ).length,
    [empList, selectedMonthPrefix],
  );
  const exitsCount = useMemo(
    () =>
      empList.filter(
        (e: any) =>
          (e.employmentStatus === 'RESIGNED' ||
            e.employmentStatus === 'TERMINATED') &&
          String(e.updatedAt || e.exitDate || '').startsWith(
            selectedMonthPrefix,
          ),
      ).length,
    [empList, selectedMonthPrefix],
  );
  const payrollByStatus = useMemo(() => {
    return payrollRuns.reduce(
      (acc: Record<string, number>, r: any) => {
        const st = String(r.status || 'DRAFT').toUpperCase();
        acc[st] = (acc[st] ?? 0) + Number(r.totalNetPay ?? r.netTotal ?? 0);
        return acc;
      },
      {} as Record<string, number>,
    );
  }, [payrollRuns]);

  if (user?.category !== 'CEO') {
    return (
      <div className="rounded-lg border border-[#DC2626]/20 bg-[#DC2626]/5 p-4 text-sm text-[#DC2626]">
        Access denied. This executive dashboard is restricted to the CEO.
      </div>
    );
  }

  return (
    <div className="min-h-full space-y-6 bg-[#FAFAFA] p-1">
      {/* Header & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#182230]">
            CEO HRM Executive Dashboard
          </h1>
          <p className="text-xs text-[#64748B]">
            Organisation-wide workforce, attendance, payroll, and governance
            pulse {lastUpdated ? `• Updated ${lastUpdated}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded border border-[#E5EAF0] bg-white px-2.5 py-1.5 text-xs text-[#182230]"
          />
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded border border-[#E5EAF0] bg-white px-2.5 py-1.5 text-xs text-[#182230]"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded bg-[#182230] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#182230]/90 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#EAB308] ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* A. Executive Pulse */}
      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
          Executive Pulse
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Link
            to="/ceo/employees"
            className="rounded-lg border border-[#E5EAF0] bg-white p-4 hover:bg-[#F1F5F9]"
          >
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Active Workforce</span>
              <Users className="h-4 w-4 text-[#182230]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#182230]">
              {empTotal ?? '—'}
            </p>
          </Link>
          <Link
            to="/attendance"
            className="rounded-lg border border-[#E5EAF0] bg-white p-4 hover:bg-[#F1F5F9]"
          >
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Present Today</span>
              <CalendarCheck className="h-4 w-4 text-[#16A34A]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#16A34A]">
              {presentToday}
            </p>
          </Link>
          <Link
            to="/leave"
            className="rounded-lg border border-[#E5EAF0] bg-white p-4 hover:bg-[#F1F5F9]"
          >
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>On Leave Today</span>
              <Clock className="h-4 w-4 text-[#2563EB]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#2563EB]">
              {onLeaveToday}
            </p>
          </Link>
          <Link
            to="/attendance"
            className="rounded-lg border border-[#E5EAF0] bg-white p-4 hover:bg-[#F1F5F9]"
          >
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Open Exceptions</span>
              <ShieldAlert className="h-4 w-4 text-[#D97706]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#D97706]">
              {exceptionsCount}
            </p>
          </Link>
          <Link
            to="/shifts"
            className="rounded-lg border border-[#E5EAF0] bg-white p-4 hover:bg-[#F1F5F9]"
          >
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Pending Approvals</span>
              <AlertTriangle className="h-4 w-4 text-[#DC2626]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#DC2626]">
              {pendingShiftReqs + pendingLeaves}
            </p>
          </Link>
        </div>
      </section>

      {/* B. Department Health */}
      <section className="rounded-lg border border-[#E5EAF0] bg-white p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#182230]" />
            <h2 className="text-sm font-semibold text-[#182230]">
              Department Health ({departments.length} Departments)
            </h2>
          </div>
          <Link
            to="/attendance"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
          >
            View Attendance <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        {deptHealth.length === 0 ? (
          <p className="mt-3 text-xs text-[#64748B]">
            No department attendance records available for {selectedDate}.
          </p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {deptHealth.map((d) => {
              const pct =
                d.total > 0 ? Math.round((d.present / d.total) * 100) : 0;
              return (
                <div
                  key={d.name}
                  className="rounded border border-[#E5EAF0] p-3 text-xs"
                >
                  <div className="flex justify-between font-medium text-[#182230]">
                    <span>{d.name}</span>
                    <span>
                      {d.present}/{d.total} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-[#F1F5F9]">
                    <div
                      className="h-full bg-[#16A34A]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* C & D. Workforce Operations + Payroll & Financial Intelligence */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-xs">
          <h2 className="text-sm font-semibold text-[#182230]">
            Attendance &amp; Shift Operations
          </h2>
          <div className="mt-3 space-y-2 text-[#64748B]">
            <div className="flex justify-between">
              <span>Active Shift Definitions</span>
              <strong className="text-[#182230]">{shiftsCount ?? '—'}</strong>
            </div>
            <div className="flex justify-between">
              <span>Active Shift Assignments</span>
              <strong className="text-[#182230]">
                {assignmentsCount ?? '—'}
              </strong>
            </div>
            <div className="flex justify-between">
              <span>Missing Shift Assignment Alerts</span>
              <strong className="text-[#D97706]">{missingAlerts.length}</strong>
            </div>
          </div>
        </section>

        <section className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-[#182230]" />
              <h2 className="text-sm font-semibold text-[#182230]">
                Payroll &amp; Financial Intelligence
              </h2>
            </div>
            <Link
              to="/payroll"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
            >
              Payroll <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="mt-3 space-y-2 text-[#64748B]">
            <div className="flex justify-between">
              <span>Recent Payroll Runs (Draft / Approved / Paid)</span>
              <strong className="text-[#182230]">
                {payrollRuns.length} (₹
                {(payrollByStatus.DRAFT ?? 0).toLocaleString()} / ₹
                {(payrollByStatus.APPROVED ?? 0).toLocaleString()} / ₹
                {(payrollByStatus.PAID ?? 0).toLocaleString()})
              </strong>
            </div>
            <div className="flex justify-between">
              <span>Salary Advance Exposure</span>
              <strong className="text-[#182230]">
                ₹{salaryAdvanceTotal.toLocaleString()}
              </strong>
            </div>
            <div className="flex justify-between">
              <span>Loan Exposure</span>
              <strong className="text-[#182230]">
                ₹{loanTotal.toLocaleString()}
              </strong>
            </div>
          </div>
        </section>
      </div>

      {/* Workforce Movement & Production Alignment */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-xs">
          <h2 className="text-sm font-semibold text-[#182230]">
            Workforce Movement ({selectedMonthPrefix})
          </h2>
          <div className="mt-3 grid grid-cols-3 gap-3 text-center">
            <div className="rounded border border-[#E5EAF0] p-2.5">
              <p className="text-[#64748B]">Joiners</p>
              <p className="mt-1 text-lg font-bold text-[#16A34A]">
                +{joinersThisMonth}
              </p>
            </div>
            <div className="rounded border border-[#E5EAF0] p-2.5">
              <p className="text-[#64748B]">Exits</p>
              <p className="mt-1 text-lg font-bold text-[#DC2626]">
                {exitsCount}
              </p>
            </div>
            <div className="rounded border border-[#E5EAF0] p-2.5">
              <p className="text-[#64748B]">Net Change</p>
              <p className="mt-1 text-lg font-bold text-[#182230]">
                {joinersThisMonth - exitsCount >= 0 ? '+' : ''}
                {joinersThisMonth - exitsCount}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-xs">
          <h2 className="text-sm font-semibold text-[#182230]">
            Production Workforce Alignment &amp; Planning
          </h2>
          <div className="mt-3 space-y-2 text-[#64748B]">
            <div className="flex justify-between">
              <span>Shift Coverage (Assigned)</span>
              <strong className="text-[#182230]">
                {assignmentsCount ?? '—'}
              </strong>
            </div>
            <div className="flex justify-between">
              <span>Uncovered Shift Alerts</span>
              <strong className="text-[#D97706]">{missingAlerts.length}</strong>
            </div>
            <p className="pt-1 text-[11px] text-[#94A3B8]">
              Vacancy targets &amp; performance/training metrics are not yet
              configured in the backend.
            </p>
          </div>
        </section>
      </div>

      {/* E. Risk, Compliance & Executive Action Centre */}
      <section className="rounded-lg border border-[#E5EAF0] bg-white p-4 text-xs">
        <h2 className="text-sm font-semibold text-[#182230]">
          Risk, Compliance &amp; Executive Action Centre
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Link
            to="/shifts"
            className="rounded border border-[#E5EAF0] p-3 hover:bg-[#F1F5F9]"
          >
            <p className="text-[#64748B]">Pending Shift Change Requests</p>
            <p className="mt-1 text-lg font-bold text-[#182230]">
              {pendingShiftReqs}
            </p>
          </Link>
          <Link
            to="/leave"
            className="rounded border border-[#E5EAF0] p-3 hover:bg-[#F1F5F9]"
          >
            <p className="text-[#64748B]">Pending Leave Requests</p>
            <p className="mt-1 text-lg font-bold text-[#182230]">
              {pendingLeaves}
            </p>
          </Link>
          <Link
            to="/attendance"
            className="rounded border border-[#E5EAF0] p-3 hover:bg-[#F1F5F9]"
          >
            <p className="text-[#64748B]">Biometric Sync Logs</p>
            <p className="mt-1 text-lg font-bold text-[#182230]">
              {syncLogs.length}
            </p>
          </Link>
        </div>
      </section>
    </div>
  );
}
