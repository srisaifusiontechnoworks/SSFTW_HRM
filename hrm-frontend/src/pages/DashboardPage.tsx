import { useEffect, useState } from 'react';
import {
  CalendarX2,
  CheckCircle2,
  Clock,
  DollarSign,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { SelfAttendanceCard } from '../components/SelfAttendanceCard';

interface DepartmentItem {
  id: string;
  code: string;
  name: string;
}

interface EmployeeItem {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  designation: string;
  department?: { id: string; name: string } | null;
  user?: { status: string } | null;
}

interface DepartmentStat {
  name: string;
  count: number;
}

const DEMO_DEPARTMENTS: DepartmentStat[] = [
  { name: 'Production', count: 3 },
  { name: 'HR', count: 2 },
  { name: 'Quality', count: 2 },
  { name: 'Accounts', count: 1 },
];

const DEMO_ATTENDANCE_WEEK = [
  { day: 'Mon', present: 92, absent: 5, leave: 3 },
  { day: 'Tue', present: 94, absent: 3, leave: 3 },
  { day: 'Wed', present: 89, absent: 6, leave: 5 },
  { day: 'Thu', present: 95, absent: 2, leave: 3 },
  { day: 'Fri', present: 91, absent: 4, leave: 5 },
  { day: 'Sat', present: 86, absent: 8, leave: 6 },
];

const DEMO_RECENT_EMPLOYEES: EmployeeItem[] = [
  {
    id: 'demo-1',
    employeeCode: 'DEV001',
    firstName: 'Arun',
    lastName: 'Kumar',
    designation: 'Operator',
    department: { id: 'd1', name: 'Production' },
    user: { status: 'ACTIVE' },
  },
  {
    id: 'demo-2',
    employeeCode: 'DEV002',
    firstName: 'Ravi',
    lastName: 'Kumar',
    designation: 'Supervisor',
    department: { id: 'd1', name: 'Production' },
    user: { status: 'ACTIVE' },
  },
  {
    id: 'demo-3',
    employeeCode: 'DEV003',
    firstName: 'Priya',
    lastName: 'Sharma',
    designation: 'HR Executive',
    department: { id: 'd2', name: 'HR' },
    user: { status: 'ACTIVE' },
  },
  {
    id: 'demo-4',
    employeeCode: 'DEV004',
    firstName: 'Karthik',
    lastName: 'Raj',
    designation: 'Inspector',
    department: { id: 'd3', name: 'Quality' },
    user: { status: 'INACTIVE' },
  },
  {
    id: 'demo-5',
    employeeCode: 'DEV005',
    firstName: 'Suresh',
    lastName: 'Kumar',
    designation: 'Accountant',
    department: { id: 'd4', name: 'Accounts' },
    user: { status: 'ACTIVE' },
  },
];

const DEMO_PENDING_APPROVALS = [
  { id: 'apr-1', type: 'Leave Request', employee: 'Arun Kumar (DEV001)', detail: '2 days Casual Leave', status: 'Pending' },
  { id: 'apr-2', type: 'Overtime', employee: 'Ravi Kumar (DEV002)', detail: '4.5 hrs Shift A', status: 'Pending' },
  { id: 'apr-3', type: 'Salary Advance', employee: 'Naveen Raj (DEV006)', detail: '₹5,000 Advance', status: 'Pending' },
];

function DataBadge({ live }: { live: boolean }) {
  return live ? (
    <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
      LIVE API
    </span>
  ) : (
    <span className="rounded bg-yellow-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-yellow-900">
      DEMO DATA
    </span>
  );
}

export function DashboardPage() {
  const { token } = useAuth();
  const [isLive, setIsLive] = useState(false);
  const [totalEmployees, setTotalEmployees] = useState<number>(8);
  const [deptStats, setDeptStats] = useState<DepartmentStat[]>(DEMO_DEPARTMENTS);
  const [recentEmployees, setRecentEmployees] = useState<EmployeeItem[]>(
    DEMO_RECENT_EMPLOYEES,
  );

  useEffect(() => {
    if (!token) {
      setIsLive(false);
      setTotalEmployees(8);
      setDeptStats(DEMO_DEPARTMENTS);
      setRecentEmployees(DEMO_RECENT_EMPLOYEES);
      return;
    }

    let cancelled = false;
    Promise.all([
      apiClient.get<{ data: EmployeeItem[]; meta: { total: number } }>(
        '/employees?limit=100',
      ),
      apiClient.get<DepartmentItem[]>('/departments'),
    ])
      .then(([empRes, deptRes]) => {
        if (cancelled) return;
        const employees = empRes.data.data ?? [];
        const departments = deptRes.data ?? [];

        const counts = new Map<string, number>();
        for (const dept of departments) {
          counts.set(dept.name, 0);
        }
        for (const emp of employees) {
          const deptName = emp.department?.name || 'Unassigned';
          counts.set(deptName, (counts.get(deptName) ?? 0) + 1);
        }

        setTotalEmployees(empRes.data.meta?.total ?? employees.length);
        setDeptStats(
          Array.from(counts.entries()).map(([name, count]) => ({
            name,
            count,
          })),
        );
        setRecentEmployees(employees.slice(0, 5));
        setIsLive(true);
      })
      .catch(() => {
        if (!cancelled) {
          setIsLive(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const maxDeptCount = Math.max(...deptStats.map((d) => d.count), 1);

  return (
    <div className="space-y-6">
      <SelfAttendanceCard />
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Total Employees
            </span>
            <DataBadge live={isLive} />
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-3xl font-bold text-zinc-900">
              {totalEmployees}
            </span>
            <div className="rounded-md bg-zinc-900 p-2 text-yellow-400">
              <Users className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Present Today
            </span>
            <DataBadge live={false} />
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-3xl font-bold text-zinc-900">6</span>
            <div className="rounded-md bg-zinc-900 p-2 text-yellow-400">
              <UserCheck className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Absent Today
            </span>
            <DataBadge live={false} />
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-3xl font-bold text-zinc-900">1</span>
            <div className="rounded-md bg-zinc-900 p-2 text-yellow-400">
              <CalendarX2 className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Employees on Leave
            </span>
            <DataBadge live={false} />
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-3xl font-bold text-zinc-900">1</span>
            <div className="rounded-md bg-zinc-900 p-2 text-yellow-400">
              <Clock className="h-5 w-5" />
            </div>
          </div>
        </div>
      </div>

      {/* Middle Row: Department Distribution + Attendance Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">
              Department-wise Employee Distribution
            </h2>
            <DataBadge live={isLive} />
          </div>
          <div className="space-y-3">
            {deptStats.map((dept) => (
              <div key={dept.name}>
                <div className="mb-1 flex justify-between text-xs font-medium text-zinc-700">
                  <span>{dept.name}</span>
                  <span>{dept.count}</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-zinc-100">
                  <div
                    className="h-2.5 rounded-full bg-zinc-900"
                    style={{
                      width: `${Math.round((dept.count / maxDeptCount) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">
              Attendance Overview (Weekly %)
            </h2>
            <DataBadge live={false} />
          </div>
          <div className="flex h-44 items-end justify-between gap-3 pt-4">
            {DEMO_ATTENDANCE_WEEK.map((item) => (
              <div
                key={item.day}
                className="flex flex-1 flex-col items-center gap-2"
              >
                <span className="text-[11px] font-semibold text-zinc-700">
                  {item.present}%
                </span>
                <div className="flex h-32 w-full items-end rounded bg-zinc-100 p-1">
                  <div
                    className="w-full rounded bg-yellow-400"
                    style={{ height: `${item.present}%` }}
                  />
                </div>
                <span className="text-xs font-medium text-zinc-500">
                  {item.day}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Activity, Pending Approvals, Payroll Summary */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">
              Recent Employee Activity
            </h2>
            <DataBadge live={isLive} />
          </div>
          <div className="divide-y divide-zinc-100">
            {recentEmployees.map((emp) => (
              <div
                key={emp.id}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <div>
                  <div className="font-medium text-zinc-900">
                    {emp.firstName} {emp.lastName}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {emp.employeeCode} • {emp.department?.name ?? 'N/A'} (
                    {emp.designation})
                  </div>
                </div>
                <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700">
                  {emp.user?.status ?? 'ACTIVE'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">
              Pending Approvals
            </h2>
            <DataBadge live={false} />
          </div>
          <div className="divide-y divide-zinc-100">
            {DEMO_PENDING_APPROVALS.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <div>
                  <div className="font-medium text-zinc-900">{item.type}</div>
                  <div className="text-xs text-zinc-500">
                    {item.employee} — {item.detail}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded bg-yellow-100 px-2 py-0.5 text-xs font-medium text-yellow-900">
                  <CheckCircle2 className="h-3 w-3" />
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">
              Payroll Summary
            </h2>
            <DataBadge live={false} />
          </div>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-md bg-zinc-950 p-3 text-white">
              <span className="text-xs uppercase tracking-wider text-zinc-400">
                Est. Monthly Payroll
              </span>
              <span className="flex items-center gap-1 text-lg font-bold text-yellow-400">
                <DollarSign className="h-4 w-4" />
                ₹2,60,000
              </span>
            </div>
            <div className="flex justify-between border-b border-zinc-100 py-1.5 text-zinc-600">
              <span>Pay Cycle</span>
              <span className="font-medium text-zinc-900">Dec 2026</span>
            </div>
            <div className="flex justify-between border-b border-zinc-100 py-1.5 text-zinc-600">
              <span>Processed Employees</span>
              <span className="font-medium text-zinc-900">0 / {totalEmployees}</span>
            </div>
            <div className="flex justify-between py-1.5 text-zinc-600">
              <span>Run Status</span>
              <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-800">
                DRAFT
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
