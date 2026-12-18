import { useEffect, useState, type FormEvent } from 'react';
import {
  type MachineRecord,
  type MachineStatus,
  productionApi,
  type WorkCentreRecord,
} from '../../../api/production';

export function SupervisorMachinesPage() {
  const [machines, setMachines] = useState<MachineRecord[]>([]);
  const [workCentres, setWorkCentres] = useState<WorkCentreRecord[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [workCentreId, setWorkCentreId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    Promise.all([productionApi.listMachines(), productionApi.listWorkCentres()])
      .then(([m, wcs]) => {
        setMachines(m);
        setWorkCentres(wcs);
        if (wcs[0] && !workCentreId) setWorkCentreId(wcs[0].id);
      })
      .catch(() => setError('Failed to load machines.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await productionApi.createMachine({ code, name, category, workCentreId });
      setCode('');
      setName('');
      setCategory('');
      load();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to register machine.';
      setError(msg);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="text-base font-semibold text-zinc-900">
          Machine Status & Registration
        </h2>
        <form onSubmit={handleCreate} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-5">
          <input
            type="text"
            placeholder="Code (MCH-01)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Machine Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Category (e.g. CNC)"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-xs"
          />
          <select
            value={workCentreId}
            onChange={(e) => setWorkCentreId(e.target.value)}
            required
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs"
          >
            {workCentres.map((wc) => (
              <option key={wc.id} value={wc.id}>
                {wc.code} — {wc.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            Register Machine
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
          <div className="text-xs text-zinc-500">Loading machines...</div>
        ) : machines.length === 0 ? (
          <div className="text-xs text-zinc-500">No machines registered.</div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {machines.map((m) => (
              <div key={m.id} className="rounded-md border border-zinc-200 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-zinc-500">
                    {m.code}
                  </span>
                  <select
                    value={m.status}
                    onChange={async (e) => {
                      await productionApi.updateMachineStatus(
                        m.id,
                        e.target.value as MachineStatus,
                      );
                      load();
                    }}
                    className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="RUNNING">RUNNING</option>
                    <option value="IDLE">IDLE</option>
                    <option value="MAINTENANCE">MAINTENANCE</option>
                    <option value="BREAKDOWN">BREAKDOWN</option>
                  </select>
                </div>
                <div className="mt-1 font-semibold text-zinc-900">{m.name}</div>
                <div className="text-xs text-zinc-500">
                  {m.category} • {m.workCentre?.name ?? '—'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
