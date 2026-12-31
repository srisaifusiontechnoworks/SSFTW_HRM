import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ChevronLeft,
  ChevronRight,
  Eye,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  archiveEmployee,
  type Department,
  type Designation,
  type EmployeeRecord,
  type EmploymentStatus,
  fetchDepartments,
  fetchDesignations,
  fetchEmployees,
} from '../../../api/employees';
import { useAuth } from '../../../context/AuthContext';

type CeoTab =
  | 'overview'
  | 'all'
  | 'organisation'
  | 'lifecycle'
  | 'audit'
  | 'deleted';

function getApiErrorMessage(err: unknown, fallback: string): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  const msg = (err as { response?: { data?: { message?: string } } })?.response
    ?.data?.message;
  if (status === 401) return 'Authentication required. Please sign in.';
  if (status === 403)
    return 'You do not have permission to view the employee directory.';
  return msg || fallback;
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'ACTIVE':
      return 'bg-[#16A34A]/10 text-[#16A34A] border border-[#16A34A]/20';
    case 'PROBATION':
      return 'bg-[#D97706]/10 text-[#D97706] border border-[#D97706]/20';
    case 'TERMINATED':
    case 'RESIGNED':
      return 'bg-[#DC2626]/10 text-[#DC2626] border border-[#DC2626]/20';
    default:
      return 'bg-[#64748B]/10 text-[#64748B] border border-[#64748B]/20';
  }
}

export function CEOEmployeePage() {
  const { token, user, isLoading: authLoading, hasPermission } = useAuth();
  const canManage = hasPermission('employee:manage');
  const canRead = hasPermission('employee:read') || canManage;
  const isCeo = user?.category === 'CEO';

  const [ceoTab, setCeoTab] = useState<CeoTab>('all');
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [archivedEmployees, setArchivedEmployees] = useState<EmployeeRecord[]>(
    [],
  );
  const [archivedLoading, setArchivedLoading] = useState(false);
  const [archivedError, setArchivedError] = useState<string | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [designationFilter, setDesignationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<EmploymentStatus | ''>('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [archiveTarget, setArchiveTarget] = useState<EmployeeRecord | null>(
    null,
  );
  const [archiveReason, setArchiveReason] = useState('');
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    if (!token || !canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEmployees({
        page,
        limit: 15,
        search: search || undefined,
        departmentId: departmentFilter || undefined,
        designationId: designationFilter || undefined,
        employmentStatus: statusFilter || undefined,
      });
      setEmployees(res.data);
      setTotal(res.meta.total);
      setTotalPages(Math.max(1, res.meta.totalPages));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load employees.'));
    } finally {
      setLoading(false);
    }
  }, [
    token,
    canRead,
    page,
    search,
    departmentFilter,
    designationFilter,
    statusFilter,
  ]);

  const loadArchived = useCallback(async () => {
    if (!token || !canRead || !isCeo) return;
    setArchivedLoading(true);
    setArchivedError(null);
    try {
      const res = await fetchEmployees({
        page: 1,
        limit: 50,
        includeArchived: true,
      } as Parameters<typeof fetchEmployees>[0]);
      setArchivedEmployees(
        res.data.filter(
          (e) => Boolean((e as EmployeeRecord & { deletedAt?: string | null }).deletedAt),
        ),
      );
    } catch (err) {
      setArchivedError(
        getApiErrorMessage(err, 'Failed to load archived employees.'),
      );
    } finally {
      setArchivedLoading(false);
    }
  }, [token, canRead, isCeo]);

  useEffect(() => {
    if (authLoading) return;
    void loadDirectory();
  }, [authLoading, loadDirectory]);

  useEffect(() => {
    if (ceoTab === 'deleted' && !authLoading) {
      void loadArchived();
    }
  }, [ceoTab, authLoading, loadArchived]);

  useEffect(() => {
    if (!token || !canRead) return;
    void (async () => {
      try {
        const [depts, desigs] = await Promise.all([
          fetchDepartments(),
          fetchDesignations(),
        ]);
        setDepartments(depts);
        setDesignations(desigs);
      } catch {
        // Non-blocking for directory render
      }
    })();
  }, [token, canRead]);

  const statusCounts = useMemo(() => {
    return employees.reduce(
      (acc, emp) => {
        acc[emp.employmentStatus] = (acc[emp.employmentStatus] ?? 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    );
  }, [employees]);

  const deptDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const emp of employees) {
      const name = emp.department?.name ?? 'Unassigned';
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [employees]);

  if (authLoading) {
    return (
      <div className="p-6 text-sm text-[#64748B]">Loading permissions...</div>
    );
  }

  if (!canRead || !isCeo) {
    return (
      <div className="rounded-lg border border-[#DC2626]/20 bg-[#DC2626]/5 p-4 text-sm text-[#DC2626]">
        Access denied. This workspace is restricted to the CEO.
      </div>
    );
  }

  return (
    <div className="min-h-full space-y-5 bg-[#FAFAFA] p-1">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[#182230]">
            CEO Employee Management ({total})
          </h1>
          <p className="text-xs text-[#64748B]">
            Executive workforce directory, organisation, lifecycle, audit, and
            archive controls
          </p>
        </div>

        {canManage && (
          <Link
            to="/employees/new"
            className="inline-flex items-center gap-2 rounded-md bg-[#182230] px-4 py-2 text-sm font-semibold text-white hover:bg-[#182230]/90 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
          >
            <Plus className="h-4 w-4 text-[#EAB308]" />
            Add Employee
          </Link>
        )}
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[#E5EAF0] pb-2">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'all', label: 'All Employees' },
            { id: 'organisation', label: 'Organisation' },
            { id: 'lifecycle', label: 'Employee Lifecycle' },
            { id: 'audit', label: 'Audit History' },
            { id: 'deleted', label: 'Deleted Employees' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setCeoTab(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#2563EB] ${
              ceoTab === tab.id
                ? 'bg-[#182230] text-[#EAB308]'
                : 'text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#182230]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {ceoTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#E5EAF0] bg-white p-4">
              <p className="text-xs font-medium text-[#64748B]">
                Total Employees
              </p>
              <p className="mt-1 text-2xl font-bold text-[#182230]">{total}</p>
            </div>
            <div className="rounded-lg border border-[#E5EAF0] bg-white p-4">
              <p className="text-xs font-medium text-[#64748B]">
                Active (Current Page)
              </p>
              <p className="mt-1 text-2xl font-bold text-[#16A34A]">
                {statusCounts.ACTIVE ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5EAF0] bg-white p-4">
              <p className="text-xs font-medium text-[#64748B]">
                Probation (Current Page)
              </p>
              <p className="mt-1 text-2xl font-bold text-[#D97706]">
                {statusCounts.PROBATION ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5EAF0] bg-white p-4">
              <p className="text-xs font-medium text-[#64748B]">Departments</p>
              <p className="mt-1 text-2xl font-bold text-[#182230]">
                {departments.length}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-[#E5EAF0] bg-white p-4">
            <h2 className="text-sm font-semibold text-[#182230]">
              Department Distribution (Loaded Records)
            </h2>
            {deptDistribution.length === 0 ? (
              <p className="mt-2 text-xs text-[#64748B]">
                No department records available.
              </p>
            ) : (
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {deptDistribution.map(([deptName, count]) => (
                  <div
                    key={deptName}
                    className="flex items-center justify-between rounded border border-[#E5EAF0] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-[#182230]">
                      {deptName}
                    </span>
                    <span className="font-semibold text-[#64748B]">
                      {count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {ceoTab === 'organisation' && (
        <div className="rounded-lg border border-[#E5EAF0] bg-white p-4">
          <h2 className="text-sm font-semibold text-[#182230]">
            Organisation &amp; Department Structure
          </h2>
          <p className="mt-1 text-xs text-[#64748B]">
            Active departments ({departments.length}) and designations (
            {designations.length}). Reporting lines are managed on each
            employee&apos;s profile.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {departments.map((dept) => (
              <div
                key={dept.id}
                className="rounded border border-[#E5EAF0] p-3 text-xs"
              >
                <p className="font-semibold text-[#182230]">{dept.name}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {ceoTab === 'lifecycle' && (
        <div className="rounded-lg border border-[#E5EAF0] bg-white p-4">
          <h2 className="text-sm font-semibold text-[#182230]">
            Employee Lifecycle Breakdown
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-5">
            {(['ACTIVE', 'PROBATION', 'INACTIVE', 'RESIGNED', 'TERMINATED'] as const).map(
              (st) => (
                <div
                  key={st}
                  className="rounded border border-[#E5EAF0] p-3 text-center"
                >
                  <span
                    className={`inline-flex rounded px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                      st,
                    )}`}
                  >
                    {st}
                  </span>
                  <p className="mt-2 text-lg font-bold text-[#182230]">
                    {statusCounts[st] ?? 0}
                  </p>
                </div>
              ),
            )}
          </div>
        </div>
      )}

      {ceoTab === 'audit' && (
        <div className="rounded-lg border border-[#E5EAF0] bg-white p-4">
          <h2 className="text-sm font-semibold text-[#182230]">
            Audit History
          </h2>
          <p className="mt-1 text-xs text-[#64748B]">
            Employee creation, status changes, and archive actions are recorded
            in the immutable AuditLog. Select any employee below to view their
            per-employee activity log.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {employees.slice(0, 8).map((emp) => (
              <Link
                key={emp.id}
                to={`/employees/${emp.id}`}
                className="rounded border border-[#E5EAF0] px-2.5 py-1 text-xs font-medium text-[#182230] hover:bg-[#F1F5F9]"
              >
                {emp.employeeCode} — {emp.firstName} {emp.lastName}
              </Link>
            ))}
          </div>
        </div>
      )}

      {ceoTab === 'deleted' && (
        <div className="rounded-lg border border-[#E5EAF0] bg-white p-4">
          <h2 className="text-sm font-semibold text-[#182230]">
            Deleted Employees (CEO Only)
          </h2>
          <p className="mt-1 text-xs text-[#64748B]">
            Archived employees are permanently retained for historical payroll,
            attendance, and audit compliance. Restore is not permitted.
          </p>
          {archivedError && (
            <div className="mt-3 rounded border border-[#DC2626]/20 bg-[#DC2626]/5 p-2 text-xs text-[#DC2626]">
              {archivedError}
            </div>
          )}
          {archivedLoading ? (
            <p className="mt-3 text-xs text-[#64748B]">
              Loading archived employees...
            </p>
          ) : archivedEmployees.length === 0 ? (
            <p className="mt-3 text-xs text-[#64748B]">
              No archived employees found.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5EAF0] bg-[#FAFAFA] font-semibold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-3 py-2">Employee ID</th>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Archived At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF0]">
                  {archivedEmployees.map((emp) => (
                    <tr key={emp.id}>
                      <td className="px-3 py-2 font-mono font-semibold text-[#182230]">
                        {emp.employeeCode}
                      </td>
                      <td className="px-3 py-2 text-[#182230]">
                        {emp.firstName} {emp.lastName}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                            emp.employmentStatus,
                          )}`}
                        >
                          {emp.employmentStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[#64748B]">
                        {(
                          emp as EmployeeRecord & { deletedAt?: string | null }
                        ).deletedAt?.slice(0, 10) ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {ceoTab === 'all' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                placeholder="Search ID, name..."
                className="w-full rounded-md border border-[#E5EAF0] bg-white py-2 pl-9 pr-3 text-sm text-[#182230] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <select
              value={departmentFilter}
              onChange={(e) => {
                setPage(1);
                setDepartmentFilter(e.target.value);
              }}
              className="rounded-md border border-[#E5EAF0] bg-white px-3 py-2 text-sm text-[#182230] focus:border-[#2563EB] focus:outline-none"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={designationFilter}
              onChange={(e) => {
                setPage(1);
                setDesignationFilter(e.target.value);
              }}
              className="rounded-md border border-[#E5EAF0] bg-white px-3 py-2 text-sm text-[#182230] focus:border-[#2563EB] focus:outline-none"
            >
              <option value="">All Designations</option>
              {designations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value as EmploymentStatus | '');
              }}
              className="rounded-md border border-[#E5EAF0] bg-white px-3 py-2 text-sm text-[#182230] focus:border-[#2563EB] focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="PROBATION">PROBATION</option>
              <option value="INACTIVE">INACTIVE</option>
              <option value="RESIGNED">RESIGNED</option>
              <option value="TERMINATED">TERMINATED</option>
            </select>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-[#DC2626]/20 bg-[#DC2626]/5 p-3 text-sm text-[#DC2626]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="overflow-hidden rounded-lg border border-[#E5EAF0] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E5EAF0] bg-[#FAFAFA] text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Employee ID</th>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Designation</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Hire Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF0]">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-8 text-center text-[#64748B]"
                      >
                        Loading employees...
                      </td>
                    </tr>
                  ) : employees.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-8 text-center text-[#64748B]"
                      >
                        No employees found.
                      </td>
                    </tr>
                  ) : (
                    employees.map((emp) => (
                      <tr key={emp.id} className="hover:bg-[#F1F5F9]">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-[#182230]">
                          {emp.employeeCode}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#182230]">
                          {emp.firstName} {emp.lastName}
                        </td>
                        <td className="px-4 py-3 text-[#64748B]">
                          {emp.department?.name ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-[#64748B]">
                          {typeof emp.designation === 'string'
                            ? emp.designation
                            : (emp.designation as { name?: string } | null)
                                ?.name ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-[#64748B]">
                          {emp.phone ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-[#64748B]">
                          {emp.hireDate.slice(0, 10)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${getStatusBadgeClass(
                              emp.employmentStatus,
                            )}`}
                          >
                            {emp.employmentStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Link
                              to={`/employees/${emp.id}`}
                              className="inline-flex items-center gap-1 rounded border border-[#E5EAF0] px-2.5 py-1 text-xs font-medium text-[#182230] hover:bg-[#F1F5F9]"
                            >
                              <Eye className="h-3.5 w-3.5" /> View
                            </Link>
                            <button
                              type="button"
                              onClick={() => {
                                setArchiveTarget(emp);
                                setArchiveReason('');
                                setArchiveError(null);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-[#DC2626]/20 px-2.5 py-1 text-xs font-medium text-[#DC2626] hover:bg-[#DC2626]/5"
                            >
                              <Archive className="h-3.5 w-3.5" /> Archive
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-[#E5EAF0] px-4 py-3 text-xs text-[#64748B]">
              <span>
                Total: <strong className="text-[#182230]">{total}</strong> •
                Page <strong className="text-[#182230]">{page}</strong> of{' '}
                <strong className="text-[#182230]">{totalPages}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded border border-[#E5EAF0] px-2.5 py-1 text-[#182230] hover:bg-[#F1F5F9] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded border border-[#E5EAF0] px-2.5 py-1 text-[#182230] hover:bg-[#F1F5F9] disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {archiveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E5EAF0] bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#182230]">
                Archive Employee
              </h3>
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                className="rounded p-1 text-[#94A3B8] hover:bg-[#F1F5F9] hover:text-[#182230]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-[#64748B]">
              Archive{' '}
              <strong className="text-[#182230]">
                {archiveTarget.firstName} {archiveTarget.lastName}
              </strong>{' '}
              ({archiveTarget.employeeCode}). Historical payroll, attendance, and
              audit records will be preserved.
            </p>
            <textarea
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              rows={3}
              placeholder="Mandatory reason for archiving..."
              className="mt-3 w-full rounded-md border border-[#E5EAF0] p-2 text-sm text-[#182230] focus:border-[#2563EB] focus:outline-none"
            />
            {archiveError && (
              <p className="mt-2 text-xs text-[#DC2626]">{archiveError}</p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                className="rounded-md border border-[#E5EAF0] px-3 py-1.5 text-xs font-medium text-[#64748B] hover:bg-[#F1F5F9]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={archiving || !archiveReason.trim()}
                onClick={async () => {
                  if (!archiveReason.trim()) {
                    setArchiveError('Reason is required.');
                    return;
                  }
                  setArchiving(true);
                  setArchiveError(null);
                  try {
                    await archiveEmployee(
                      archiveTarget.id,
                      archiveReason.trim(),
                    );
                    setArchiveTarget(null);
                    await loadDirectory();
                  } catch (err) {
                    setArchiveError(
                      getApiErrorMessage(err, 'Failed to archive employee.'),
                    );
                  } finally {
                    setArchiving(false);
                  }
                }}
                className="rounded-md bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#DC2626]/90 disabled:opacity-50"
              >
                {archiving ? 'Archiving...' : 'Confirm Archive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
