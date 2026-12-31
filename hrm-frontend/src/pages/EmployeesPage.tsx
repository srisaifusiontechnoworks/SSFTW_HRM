import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Plus,
  Search,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  type Department,
  type Designation,
  type EmployeeRecord,
  type EmploymentStatus,
  fetchDepartments,
  fetchDesignations,
  fetchEmployees,
} from '../api/employees';
import { useAuth } from '../context/AuthContext';

function getApiErrorMessage(err: unknown, fallback: string): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  const msg = (err as { response?: { data?: { message?: string } } })?.response
    ?.data?.message;
  if (status === 401) return 'Authentication required. Please sign in.';
  if (status === 403)
    return 'You do not have permission to view the employee directory.';
  return msg || fallback;
}

export function EmployeesPage() {
  const { token, user, isLoading: authLoading, hasPermission } = useAuth();
  const canManage = hasPermission('employee:manage');
  const canRead = hasPermission('employee:read');

  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [designationFilter, setDesignationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    if (!token || !canRead) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEmployees({
        page,
        limit: 10,
        search: search.trim() || undefined,
        departmentId: departmentFilter || undefined,
        designationId: designationFilter || undefined,
        employmentStatus: statusFilter || undefined,
      });
      setEmployees(res.data);
      setTotal(res.meta.total);
      setTotalPages(Math.max(res.meta.totalPages, 1));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load employees'));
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

  useEffect(() => {
    if (!token || !canRead) return;
    fetchDepartments()
      .then(setDepartments)
      .catch(() => {});
  }, [token, canRead]);

  useEffect(() => {
    if (!token || !canRead) return;
    fetchDesignations(departmentFilter || undefined)
      .then(setDesignations)
      .catch(() => setDesignations([]));
  }, [token, canRead, departmentFilter]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  if (!token) {
    return (
      <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center">
        <h2 className="text-base font-semibold text-zinc-900">
          Authentication Required
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Sign in with an authorized account to view employees.
        </p>
        <Link
          to="/login"
          className="mt-4 inline-block rounded-md bg-yellow-400 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-yellow-300"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="py-8 text-center text-sm text-zinc-500">Loading…</div>
    );
  }

  if (user && !canRead) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        You do not have permission (<code>employee:read</code>) to access the
        employee directory.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">
            Employee Directory ({total})
          </h2>
          <p className="text-xs text-zinc-500">
            {user?.category === 'SUPERVISOR'
              ? 'Showing employees in your assigned department scope'
              : 'Organization-wide employee records'}
          </p>
        </div>

        {canManage && (
          <Link
            to="/employees/new"
            className="inline-flex items-center gap-2 rounded-md bg-zinc-950 px-4 py-2 text-sm font-semibold text-yellow-400 hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4" />
            Add Employee
          </Link>
        )}
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search ID, name..."
            className="w-full rounded-md border border-zinc-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-zinc-900 focus:outline-none"
          />
        </div>

        <select
          value={departmentFilter}
          onChange={(e) => {
            setPage(1);
            setDepartmentFilter(e.target.value);
            setDesignationFilter('');
          }}
          className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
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
          className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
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
            setStatusFilter(e.target.value);
          }}
          className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
        >
          <option value="">All Statuses</option>
          {(
            [
              'ACTIVE',
              'PROBATION',
              'ON_LEAVE',
              'TERMINATED',
              'RESIGNED',
            ] as EmploymentStatus[]
          ).map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Employee Table */}
      <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">Employee ID</th>
                <th className="px-4 py-3">Employee Name</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Designation</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Joining Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-8 text-center text-zinc-500"
                  >
                    Loading employees...
                  </td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-8 text-center text-zinc-500"
                  >
                    No employees found.
                  </td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-zinc-900">
                      {emp.employeeCode}
                    </td>
                    <td className="px-4 py-3 font-medium text-zinc-900">
                      {emp.firstName} {emp.lastName}
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {emp.department?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {emp.designationRef?.name ?? emp.designation}
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {emp.phone ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {emp.hireDate.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-800">
                        {emp.employmentStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/employees/${emp.id}`}
                        className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-zinc-200 px-4 py-3 text-xs text-zinc-600">
          <span>
            Total: <strong>{total}</strong> • Page <strong>{page}</strong> of{' '}
            <strong>{totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2.5 py-1 hover:bg-zinc-100 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2.5 py-1 hover:bg-zinc-100 disabled:opacity-40"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
