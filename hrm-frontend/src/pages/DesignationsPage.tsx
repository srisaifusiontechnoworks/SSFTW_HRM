import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Edit3, Plus, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  type DepartmentRecord,
  fetchDepartmentsList,
} from '../api/departments';
import {
  type DesignationRecord,
  createDesignation,
  deleteDesignation,
  fetchDesignationsList,
  updateDesignation,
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

export function DesignationsPage() {
  const { hasPermission } = useAuth();
  const { token } = useAuth();
  const [designations, setDesignations] = useState<DesignationRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [empCountByDesig, setEmpCountByDesig] = useState<
    Record<string, number>
  >({});
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<DesignationRecord | null>(null);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [desigList, deptList, empRes] = await Promise.all([
        fetchDesignationsList(departmentFilter || undefined),
        fetchDepartmentsList(),
        hasPermission('employee:read')
          ? fetchEmployees({ page: 1, limit: 100 })
          : Promise.resolve(null),
      ]);
      setDesignations(desigList);
      setDepartments(deptList);
      if (empRes) {
        const counts: Record<string, number> = {};
        for (const emp of empRes.data) {
          if (emp.designationId) {
            counts[emp.designationId] = (counts[emp.designationId] ?? 0) + 1;
          }
        }
        setEmpCountByDesig(counts);
      }
    } catch (err) {
      setError(getErrorMsg(err, 'Failed to load designations'));
    } finally {
      setLoading(false);
    }
  }, [token, departmentFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const deptNameById = new Map(departments.map((d) => [d.id, d.name]));

  const handleDelete = async (desig: DesignationRecord) => {
    const deptName = deptNameById.get(desig.departmentId) ?? 'Unknown';
    if (
      !window.confirm(
        `Delete designation "${desig.name}" in ${deptName}? This cannot be undone.`,
      )
    ) {
      return;
    }
    setError(null);
    setSuccessMsg(null);
    try {
      await deleteDesignation(desig.id);
      setSuccessMsg(`Designation "${desig.name}" deleted.`);
      await loadData();
    } catch (err) {
      setError(getErrorMsg(err, 'Failed to delete designation'));
    }
  };

  if (!token) {
    return (
      <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center">
        <h2 className="text-base font-semibold text-zinc-900">
          Authentication Required
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Sign in to view and manage designations.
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <span className="text-sm text-zinc-600">
            Total: <strong>{designations.length}</strong>
          </span>
        </div>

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
          Add Designation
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
              <th className="px-4 py-3">Designation</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Employees</th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {loading ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-zinc-500">
                  Loading designations...
                </td>
              </tr>
            ) : designations.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-zinc-500">
                  No designations found.
                </td>
              </tr>
            ) : (
              designations.map((desig) => (
                <tr key={desig.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-3 font-medium text-zinc-900">
                    {desig.name}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-800">
                      {deptNameById.get(desig.departmentId) ?? 'Unknown'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-800">
                      {empCountByDesig[desig.id] ?? 0}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-600">
                    {desig.description ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing(desig)}
                        className="rounded p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                        title="Edit designation"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(desig)}
                        className="rounded p-1.5 text-red-600 hover:bg-red-50"
                        title="Delete designation"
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
        <DesignationModal
          mode="create"
          departments={departments}
          defaultDepartmentId={departmentFilter || departments[0]?.id || ''}
          onClose={() => setShowCreate(false)}
          onSaved={() => {
            setShowCreate(false);
            setSuccessMsg('Designation created.');
            loadData();
          }}
        />
      )}

      {editing && (
        <DesignationModal
          mode="edit"
          designation={editing}
          departments={departments}
          defaultDepartmentId={editing.departmentId}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setSuccessMsg('Designation updated.');
            loadData();
          }}
        />
      )}
    </div>
  );
}

function DesignationModal({
  mode,
  designation,
  departments,
  defaultDepartmentId,
  onClose,
  onSaved,
}: {
  mode: 'create' | 'edit';
  designation?: DesignationRecord;
  departments: DepartmentRecord[];
  defaultDepartmentId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [departmentId, setDepartmentId] = useState(
    designation?.departmentId ?? defaultDepartmentId,
  );
  const [name, setName] = useState(designation?.name ?? '');
  const [description, setDescription] = useState(
    designation?.description ?? '',
  );
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      if (mode === 'create') {
        await createDesignation({
          departmentId,
          name: name.trim(),
          description: description.trim() || undefined,
        });
      } else if (designation) {
        await updateDesignation(designation.id, {
          departmentId,
          name: name.trim(),
          description: description.trim() || null,
        });
      }
      onSaved();
    } catch (err) {
      setFormError(getErrorMsg(err, 'Failed to save designation'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h2 className="text-base font-semibold text-zinc-900">
            {mode === 'create'
              ? 'Add Designation'
              : `Edit ${designation?.name}`}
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
              Designation Name *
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
