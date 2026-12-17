import { useEffect, useState } from 'react';
import { Eye, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { type DepartmentRecord, fetchDepartmentsList } from '../../../api/departments';
import { type EmployeeRecord, fetchEmployees } from '../../../api/employees';
import { useAuth } from '../../../context/AuthContext';

export function SupervisorTeamPage() {
  const { user } = useAuth();
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchDepartmentsList()
      .then((all) => {
        const scopeIds = user?.departmentScopeIds ?? [];
        setDepartments(
          scopeIds.length > 0
            ? all.filter((d) => scopeIds.includes(d.id))
            : [],
        );
      })
      .catch(() => setDepartments([]));
  }, [user?.departmentScopeIds]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchEmployees({
      page,
      limit: 20,
      search: search.trim() || undefined,
      departmentId: departmentId || undefined,
    })
      .then((res) => {
        setEmployees(res.data);
        setTotalPages(Math.max(1, res.meta.totalPages));
      })
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load assigned team.';
        setError(msg);
      })
      .finally(() => setLoading(false));
  }, [page, search, departmentId]);

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">My Team</h2>
            <p className="text-xs text-zinc-500">
              Employees in your assigned department scope.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                placeholder="Search ID or name..."
                className="rounded-md border border-zinc-300 py-1.5 pl-8 pr-3 text-xs text-zinc-900 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <select
              value={departmentId}
              onChange={(e) => {
                setPage(1);
                setDepartmentId(e.target.value);
              }}
              className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 focus:border-blue-500 focus:outline-none"
            >
              <option value="">All Assigned Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="py-8 text-xs text-zinc-500">Loading team...</div>
        ) : error ? (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : employees.length === 0 ? (
          <div className="py-8 text-xs text-zinc-500">
            No employees found in your assigned scope.
          </div>
        ) : (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 text-zinc-500">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Employee ID</th>
                    <th className="py-2 pr-4 font-medium">Name</th>
                    <th className="py-2 pr-4 font-medium">Department</th>
                    <th className="py-2 pr-4 font-medium">Designation</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {employees.map((emp) => (
                    <tr key={emp.id}>
                      <td className="py-2 pr-4 font-mono text-zinc-900">
                        {emp.employeeCode}
                      </td>
                      <td className="py-2 pr-4 text-zinc-900">
                        {emp.firstName} {emp.lastName}
                      </td>
                      <td className="py-2 pr-4 text-zinc-600">
                        {emp.department?.name ?? '—'}
                      </td>
                      <td className="py-2 pr-4 text-zinc-600">
                        {emp.designationRef?.name ?? emp.designation}
                      </td>
                      <td className="py-2 pr-4 font-medium text-zinc-800">
                        {emp.employmentStatus}
                      </td>
                      <td className="py-2">
                        <Link
                          to={`/supervisor/team/${emp.id}`}
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                        >
                          <Eye className="h-3.5 w-3.5" /> View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between text-xs text-zinc-500">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded border border-zinc-300 px-2.5 py-1 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded border border-zinc-300 px-2.5 py-1 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
