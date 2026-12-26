import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Edit3, Eye, Plus, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  type DepartmentRecord,
  createDepartment,
  deleteDepartment,
  fetchDepartmentById,
  fetchDepartmentsList,
  updateDepartment,
} from '../api/departments';
import {
  type DesignationRecord,
  fetchDesignationsList,
} from '../api/designations';
import { fetchEmployees } from '../api/employees';
import { useAuth } from '../context/AuthContext';

function getErrorMsg(err: unknown, fallback: string): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  const msg = (err as { response?: { data?: { message?: string } } })?.response
    ?.data?.message;
  if (status === 401) return 'Authentication required. Please sign in.';
  if (status === 403)
    return 'You do not have permission to perform this action.';
  return msg || fallback;
}

export function DepartmentsPage() {
  const { hasPermission } = useAuth();
  const { token } = useAuth();
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [empCountByDept, setEmpCountByDept] = useState<Record<string, number>>(
    {},
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<DepartmentRecord | null>(null);
  const [details, setDetails] = useState<{
    dept: DepartmentRecord;
    designations: DesignationRecord[];
  } | null>(null);

  const loadDepartments = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [data, empRes] = await Promise.all([
        fetchDepartmentsList(),
        hasPermission('employee:read')
          ? fetchEmployees({ page: 1, limit: 100 })
          : Promise.resolve(null),
      ]);
      setDepartments(data);
      if (empRes) {
        const counts: Record<string, number> = {};
        for (const emp of empRes.data) {
          if (emp.departmentId) {
            counts[emp.departmentId] = (counts[emp.departmentId] ?? 0) + 1;
          }
        }
        setEmpCountByDept(counts);
      }
    } catch (err) {
      setError(getErrorMsg(err, 'Failed to load departments'));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  const handleViewDetails = async (id: string) => {
    setError(null);
    try {
      const [dept, designations] = await Promise.all([
        fetchDepartmentById(id),
        fetchDesignationsList(id),
      ]);
      setDetails({ dept, designations });
    } catch (err) {
      setError(getErrorMsg(err, 'Failed to load department details'));
    }
  };

  const handleDelete = async (dept: DepartmentRecord) => {
    if (
      !window.confirm(
        `Delete department "${dept.name}" (${dept.code})? This cannot be undone.`,
      )
    ) {
      return;
    }
    setError(null);
    setSuccessMsg(null);
    try {
      await deleteDepartment(dept.id);
      setSuccessMsg(`Department "${dept.name}" deleted.`);
      if (details?.dept.id === dept.id) setDetails(null);
      await loadDepartments();
    } catch (err) {
      setError(getErrorMsg(err, 'Failed to delete department'));
    }
  };

  if (!token) {
    return (
      <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center">
        <h2 className="text-base font-semibold text-zinc-900">
          Authentication Required
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Sign in to view and manage departments.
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
      <div className="flex items-center justify-between">
        <p className="text-sm text-zinc-600">
          Total Departments: <strong>{departments.length}</strong>
        </p>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setSuccessMsg(null);
            setShowCreate(true);
          }}
          className="inline-flex items-center gap-2 rounded-md bg-zinc-950 px-4 py-2 text-sm font-semibold text-yellow-400 hover:bg-zinc-800"
        >
          <Plus className="h-4 w-4" />
          Add Department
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

      <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Employees</th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {loading ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-zinc-500">
                  Loading departments...
                </td>
              </tr>
            ) : departments.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-zinc-500">
                  No departments found.
                </td>
              </tr>
            ) : (
              departments.map((dept) => (
                <tr key={dept.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-zinc-900">
                    {dept.code}
                  </td>
                  <td className="px-4 py-3 font-medium text-zinc-900">
                    {dept.name}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-800">
                      {empCountByDept[dept.id] ?? 0}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-600">
                    {dept.description ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleViewDetails(dept.id)}
                        className="rounded p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                        title="View details"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(dept)}
                        className="rounded p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                        title="Edit department"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(dept)}
                        className="rounded p-1.5 text-red-600 hover:bg-red-50"
                        title="Delete department"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <DepartmentModal
          mode="create"
          onClose={() => setShowCreate(false)}
          onSaved={() => {
            setShowCreate(false);
            setSuccessMsg('Department created.');
            loadDepartments();
          }}
        />
      )}

      {editing && (
        <DepartmentModal
          mode="edit"
          department={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setSuccessMsg('Department updated.');
            loadDepartments();
          }}
        />
      )}

      {details && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  {details.dept.name}
                </h2>
                <p className="font-mono text-xs text-zinc-500">
                  {details.dept.code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetails(null)}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Description
                </div>
                <p className="mt-1 text-zinc-700">
                  {details.dept.description ?? 'No description provided.'}
                </p>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Designations ({details.designations.length})
                </div>
                {details.designations.length === 0 ? (
                  <p className="mt-1 text-zinc-500">
                    No designations assigned to this department.
                  </p>
                ) : (
                  <ul className="mt-2 divide-y divide-zinc-100 rounded-md border border-zinc-200">
                    {details.designations.map((d) => (
                      <li key={d.id} className="px-3 py-2 font-medium">
                        {d.name}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DepartmentModal({
  mode,
  department,
  onClose,
  onSaved,
}: {
  mode: 'create' | 'edit';
  department?: DepartmentRecord;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(department?.name ?? '');
  const [code, setCode] = useState(department?.code ?? '');
  const [description, setDescription] = useState(department?.description ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      if (mode === 'create') {
        await createDepartment({
          name: name.trim(),
          code: code.trim() || undefined,
          description: description.trim() || undefined,
        });
      } else if (department) {
        await updateDepartment(department.id, {
          name: name.trim(),
          code: code.trim() || undefined,
          description: description.trim() || null,
        });
      }
      onSaved();
    } catch (err) {
      setFormError(getErrorMsg(err, 'Failed to save department'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h2 className="text-base font-semibold text-zinc-900">
            {mode === 'create' ? 'Add Department' : `Edit ${department?.name}`}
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
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Department Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Code (optional)
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Auto-generated if empty"
              className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-zinc-300 px-3 py-2 focus:border-zinc-900 focus:outline-none"
            />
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
              {submitting ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
