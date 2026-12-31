import { useEffect, useState, type FormEvent } from 'react';
import { type DepartmentRecord, fetchDepartmentsList } from '../../../api/departments';
import { productionApi, type WorkCentreRecord } from '../../../api/production';
import { useAuth } from '../../../context/AuthContext';

export function SupervisorAllocationPage() {
  const { user } = useAuth();
  const [workCentres, setWorkCentres] = useState<WorkCentreRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    Promise.all([productionApi.listWorkCentres(), fetchDepartmentsList()])
      .then(([wcs, depts]) => {
        setWorkCentres(wcs);
        const scopeIds = user?.departmentScopeIds ?? [];
        const scoped =
          scopeIds.length > 0
            ? depts.filter((d) => scopeIds.includes(d.id))
            : depts;
        setDepartments(scoped);
        if (scoped[0] && !departmentId) setDepartmentId(scoped[0].id);
      })
      .catch(() => setError('Failed to load work centres.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await productionApi.createWorkCentre({ code, name, departmentId });
      setCode('');
      setName('');
      load();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to create work centre.';
      setError(msg);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="text-base font-semibold text-zinc-900">
          Work Centres & Allocation
        </h2>
        <form onSubmit={handleCreate} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="text"
            placeholder="Code (e.g. WC-01)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Work Centre Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-xs"
          />
          <select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            required
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs"
          >
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            Create Work Centre
          </button>
        </form>
        {error && (
          <div className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>

      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        {loading ? (
          <div className="text-xs text-zinc-500">Loading work centres...</div>
        ) : workCentres.length === 0 ? (
          <div className="text-xs text-zinc-500">No work centres found.</div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {workCentres.map((wc) => (
              <div key={wc.id} className="rounded-md border border-zinc-200 p-4">
                <div className="font-mono text-xs text-zinc-500">{wc.code}</div>
                <div className="font-semibold text-zinc-900">{wc.name}</div>
                <div className="mt-2 text-xs text-zinc-600">
                  Machines: {wc._count?.machines ?? 0} • Tasks:{' '}
                  {wc._count?.tasks ?? 0} • Issues: {wc._count?.issues ?? 0}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
