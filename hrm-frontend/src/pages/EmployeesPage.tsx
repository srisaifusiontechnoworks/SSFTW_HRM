import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Eye,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  type AccountStatus,
  type Department,
  type Designation,
  type EmployeeRecord,
  createEmployee,
  fetchDepartments,
  fetchDesignations,
  fetchEmployeeById,
  fetchEmployees,
  updateEmployee,
  updateEmployeeStatus,
} from '../api/employees';
import { useAuth } from '../context/AuthContext';

function getApiErrorMessage(err: unknown, fallback: string): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  const msg = (err as { response?: { data?: { message?: string } } })?.response
    ?.data?.message;
  if (status === 401) return 'Authentication required. Please sign in.';
  if (status === 403)
    return 'You do not have permission to perform this action.';
  return msg || fallback;
}

function StatusBadge({ status }: { status: AccountStatus }) {
  const styles: Record<AccountStatus, string> = {
    ACTIVE: 'bg-emerald-100 text-emerald-800',
    INACTIVE: 'bg-zinc-200 text-zinc-800',
    SUSPENDED: 'bg-red-100 text-red-800',
  };
  return (
    <span
      className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function EmployeesPage() {
  const { token } = useAuth();
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // One-time temporary password modal state (never persisted)
  const [provisionedCreds, setProvisionedCreds] = useState<{
    username: string;
    temporaryPassword: string;
  } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  // Add / Edit / Details state
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedEmployee, setSelectedEmployee] =
    useState<EmployeeRecord | null>(null);
  const [editingEmployee, setEditingEmployee] =
    useState<EmployeeRecord | null>(null);

  const loadDirectory = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEmployees({
        page,
        limit: 10,
        search: search.trim() || undefined,
        departmentId: departmentFilter || undefined,
      });
      setEmployees(res.data);
      setTotal(res.meta.total);
      setTotalPages(Math.max(res.meta.totalPages, 1));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load employees'));
    } finally {
      setLoading(false);
    }
  }, [token, page, search, departmentFilter]);

  useEffect(() => {
    if (!token) return;
    fetchDepartments()
      .then(setDepartments)
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const handleOpenDetails = async (id: string) => {
    setError(null);
    try {
      const detail = await fetchEmployeeById(id);
      setSelectedEmployee(detail);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load employee details'));
    }
  };

  const handleStatusChange = async (
    emp: EmployeeRecord,
    newStatus: AccountStatus,
  ) => {
    if (emp.user.status === newStatus) return;
    const confirmed = window.confirm(
      `Change account status for ${emp.firstName} ${emp.lastName} (${emp.employeeCode}) from ${emp.user.status} to ${newStatus}?`,
    );
    if (!confirmed) return;

    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await updateEmployeeStatus(emp.id, newStatus);
      setSelectedEmployee(updated);
      setSuccessMsg(
        `Status updated to ${newStatus} for ${updated.employeeCode}.`,
      );
      await loadDirectory();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update employee status'));
    }
  };

  if (!token) {
    return (
      <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center">
        <h2 className="text-base font-semibold text-zinc-900">
          Authentication Required
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Sign in with an authorized account (e.g. CEO or HR) to view and manage
          employees.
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

  return (
    <div className="space-y-4">
      {/* Header & Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search code or name..."
              className="w-full rounded-md border border-zinc-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-zinc-900 focus:outline-none"
            />
          </div>

          <select
            value={departmentFilter}
            onChange={(e) => {
              setPage(1);
              setDepartmentFilter(e.target.value);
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
        </div>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setSuccessMsg(null);
            setShowAddModal(true);
          }}
          className="inline-flex items-center gap-2 rounded-md bg-zinc-950 px-4 py-2 text-sm font-semibold text-yellow-400 hover:bg-zinc-800"
        >
          <Plus className="h-4 w-4" />
          Add Employee
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <span>{successMsg}</span>
          <button type="button" onClick={() => setSuccessMsg(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* One-Time Temporary Password Banner */}
      {provisionedCreds && (
        <div className="rounded-lg border border-yellow-400 bg-yellow-50 p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900">
                Employee Account Provisioned
              </h3>
              <p className="mt-1 text-xs text-zinc-700">
                Share this one-time temporary password with the employee. It will
                not be shown again.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
                <span>
                  Username:{' '}
                  <strong className="font-mono">
                    {provisionedCreds.username}
                  </strong>
                </span>
                <span>
                  Temporary Password:{' '}
                  <strong className="font-mono">
                    {provisionedCreds.temporaryPassword}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(
                      provisionedCreds.temporaryPassword,
                    );
                    setCopiedPwd(true);
                    setTimeout(() => setCopiedPwd(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded bg-zinc-900 px-2.5 py-1 text-xs font-medium text-yellow-400"
                >
                  {copiedPwd ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy Password
                    </>
                  )}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setProvisionedCreds(null)}
              className="text-zinc-500 hover:text-zinc-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Employee Directory Table */}
      <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Designation</th>
                <th className="px-4 py-3">Account Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-zinc-500"
                  >
                    Loading employees...
                  </td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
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
                    <td className="px-4 py-3">
                      <StatusBadge status={emp.user.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenDetails(emp.id)}
                          className="rounded p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                          title="View details"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingEmployee(emp)}
                          className="rounded p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                          title="Edit employee"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                      </div>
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
            Total: <strong>{total}</strong> employees • Page{' '}
            <strong>{page}</strong> of <strong>{totalPages}</strong>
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

      {/* Add Employee Modal */}
      {showAddModal && (
        <EmployeeFormModal
          mode="create"
          departments={departments}
          onClose={() => setShowAddModal(false)}
          onSuccess={(result) => {
            setShowAddModal(false);
            if ('temporaryPassword' in result) {
              setProvisionedCreds({
                username: result.account.username,
                temporaryPassword: result.temporaryPassword,
              });
            }
            setSuccessMsg('Employee created successfully.');
            loadDirectory();
          }}
        />
      )}

      {/* Edit Employee Modal */}
      {editingEmployee && (
        <EmployeeFormModal
          mode="edit"
          employee={editingEmployee}
          departments={departments}
          onClose={() => setEditingEmployee(null)}
          onSuccess={(updated) => {
            setEditingEmployee(null);
            if ('id' in updated) {
              setSelectedEmployee(updated);
            }
            setSuccessMsg('Employee updated successfully.');
            loadDirectory();
          }}
        />
      )}

      {/* Employee Details Drawer */}
      {selectedEmployee && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  {selectedEmployee.firstName} {selectedEmployee.lastName}
                </h2>
                <p className="font-mono text-xs text-zinc-500">
                  {selectedEmployee.employeeCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEmployee(null)}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-sm">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Employment Details
                </h3>
                <div className="grid grid-cols-2 gap-3 rounded-md border border-zinc-200 p-3">
                  <div>
                    <div className="text-xs text-zinc-500">Department</div>
                    <div className="font-medium">
                      {selectedEmployee.department?.name ?? '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-500">Designation</div>
                    <div className="font-medium">
                      {selectedEmployee.designationRef?.name ??
                        selectedEmployee.designation}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-500">Hire Date</div>
                    <div className="font-medium">
                      {selectedEmployee.hireDate.slice(0, 10)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-500">Base Salary</div>
                    <div className="font-medium">
                      ₹{Number(selectedEmployee.baseSalary).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-500">Phone</div>
                    <div className="font-medium">
                      {selectedEmployee.phone ?? '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-500">Email</div>
                    <div className="font-medium">
                      {selectedEmployee.user.email ?? '—'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Linked Login Account
                </h3>
                <div className="grid grid-cols-2 gap-3 rounded-md border border-zinc-200 p-3">
                  <div>
                    <div className="text-xs text-zinc-500">Username</div>
                    <div className="font-mono text-xs font-semibold">
                      {selectedEmployee.user.username}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-500">Category</div>
                    <div className="font-medium">
                      {selectedEmployee.user.category}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-500">Status</div>
                    <StatusBadge status={selectedEmployee.user.status} />
                  </div>
                  <div>
                    <div className="text-xs text-zinc-500">
                      Must Change Password
                    </div>
                    <div className="font-medium">
                      {selectedEmployee.user.mustChangePassword ? 'Yes' : 'No'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Account Status Management
                </h3>
                <div className="flex flex-wrap gap-2">
                  {(['ACTIVE', 'INACTIVE', 'SUSPENDED'] as AccountStatus[]).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={selectedEmployee.user.status === st}
                        onClick={() => handleStatusChange(selectedEmployee, st)}
                        className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          selectedEmployee.user.status === st
                            ? 'border-zinc-900 bg-zinc-900 text-yellow-400'
                            : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        Set {st}
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>

            <div className="border-t border-zinc-200 px-5 py-3 text-right">
              <button
                type="button"
                onClick={() => {
                  const emp = selectedEmployee;
                  setSelectedEmployee(null);
                  setEditingEmployee(emp);
                }}
                className="rounded-md bg-yellow-400 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-yellow-300"
              >
                Edit Profile
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface EmployeeFormModalProps {
  mode: 'create' | 'edit';
  employee?: EmployeeRecord;
  departments: Department[];
  onClose: () => void;
  onSuccess: (
    result:
      | EmployeeRecord
      | {
          employee: EmployeeRecord;
          account: EmployeeRecord['user'];
          temporaryPassword: string;
        },
  ) => void;
}

function EmployeeFormModal({
  mode,
  employee,
  departments,
  onClose,
  onSuccess,
}: EmployeeFormModalProps) {
  const [employeeCode, setEmployeeCode] = useState(
    employee?.employeeCode ?? '',
  );
  const [firstName, setFirstName] = useState(employee?.firstName ?? '');
  const [lastName, setLastName] = useState(employee?.lastName ?? '');
  const [departmentId, setDepartmentId] = useState(
    employee?.departmentId ?? departments[0]?.id ?? '',
  );
  const [designationId, setDesignationId] = useState(
    employee?.designationId ?? '',
  );
  const [hireDate, setHireDate] = useState(
    employee?.hireDate ? employee.hireDate.slice(0, 10) : '',
  );
  const [baseSalary, setBaseSalary] = useState(
    employee ? String(employee.baseSalary) : '',
  );
  const [phone, setPhone] = useState(employee?.phone ?? '');
  const [email, setEmail] = useState(employee?.user.email ?? '');

  const [designations, setDesignations] = useState<Designation[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!departmentId) {
      setDesignations([]);
      return;
    }
    let cancelled = false;
    fetchDesignations(departmentId)
      .then((list) => {
        if (cancelled) return;
        setDesignations(list);
        if (!list.some((d) => d.id === designationId)) {
          setDesignationId(list[0]?.id ?? '');
        }
      })
      .catch(() => {
        if (!cancelled) setDesignations([]);
      });
    return () => {
      cancelled = true;
    };
  }, [departmentId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      if (mode === 'create') {
        const res = await createEmployee({
          employeeCode: employeeCode.trim(),
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          departmentId,
          designationId,
          hireDate,
          baseSalary: Number(baseSalary),
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
        });
        onSuccess(res);
      } else if (employee) {
        const res = await updateEmployee(employee.id, {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          departmentId,
          designationId,
          hireDate,
          baseSalary: Number(baseSalary),
          phone: phone.trim() || null,
          email: email.trim() || null,
        });
        onSuccess(res);
      }
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Failed to save employee'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-lg bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h2 className="text-base font-semibold text-zinc-900">
            {mode === 'create'
              ? 'Add Employee & Provision Account'
              : `Edit ${employee?.employeeCode}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-500 hover:bg-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-sm">
          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </div>
          )}

          {mode === 'create' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Employee Code (also login username) *
              </label>
              <input
                type="text"
                required
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
                placeholder="e.g. EMP009"
                className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                First Name *
              </label>
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Last Name *
              </label>
              <input
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Department *
              </label>
              <select
                required
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
              >
                <option value="">Select department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Designation *
              </label>
              <select
                required
                value={designationId}
                onChange={(e) => setDesignationId(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
              >
                <option value="">Select designation</option>
                {designations.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Hire Date *
              </label>
              <input
                type="date"
                required
                value={hireDate}
                onChange={(e) => setHireDate(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Base Salary *
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Phone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-zinc-950 px-4 py-2 text-sm font-semibold text-yellow-400 hover:bg-zinc-800 disabled:opacity-60"
            >
              {submitting
                ? 'Saving...'
                : mode === 'create'
                  ? 'Create Employee'
                  : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
