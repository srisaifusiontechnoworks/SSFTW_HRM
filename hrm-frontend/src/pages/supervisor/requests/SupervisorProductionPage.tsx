import { useEffect, useState, type FormEvent } from 'react';
import {
  productionApi,
  type ProductionTaskRecord,
  type ProductionTaskStatus,
  type WorkCentreRecord,
} from '../../../api/production';

export function SupervisorProductionPage() {
  const [tasks, setTasks] = useState<ProductionTaskRecord[]>([]);
  const [workCentres, setWorkCentres] = useState<WorkCentreRecord[]>([]);
  const [taskCode, setTaskCode] = useState('');
  const [title, setTitle] = useState('');
  const [workCentreId, setWorkCentreId] = useState('');
  const [plannedQty, setPlannedQty] = useState('100');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    Promise.all([productionApi.listTasks(), productionApi.listWorkCentres()])
      .then(([t, wcs]) => {
        setTasks(t);
        setWorkCentres(wcs);
        if (wcs[0] && !workCentreId) setWorkCentreId(wcs[0].id);
      })
      .catch(() => setError('Failed to load production tasks.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await productionApi.createTask({
        taskCode,
        title,
        workCentreId,
        plannedQty: Number(plannedQty),
      });
      setTaskCode('');
      setTitle('');
      load();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to create task.';
      setError(msg);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="text-base font-semibold text-zinc-900">
          Production Monitoring & Tasks
        </h2>
        <form onSubmit={handleCreate} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-5">
          <input
            type="text"
            placeholder="Task Code (TASK-01)"
            value={taskCode}
            onChange={(e) => setTaskCode(e.target.value)}
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Task Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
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
          <input
            type="number"
            min={1}
            value={plannedQty}
            onChange={(e) => setPlannedQty(e.target.value)}
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            Create Task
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
          <div className="text-xs text-zinc-500">Loading tasks...</div>
        ) : tasks.length === 0 ? (
          <div className="text-xs text-zinc-500">No production tasks found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 text-zinc-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">Code</th>
                  <th className="py-2 pr-4 font-medium">Title</th>
                  <th className="py-2 pr-4 font-medium">Work Centre</th>
                  <th className="py-2 pr-4 font-medium">Progress</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {tasks.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 pr-4 font-mono">{t.taskCode}</td>
                    <td className="py-2 pr-4 font-medium">{t.title}</td>
                    <td className="py-2 pr-4 text-zinc-600">
                      {t.workCentre?.name ?? '—'}
                    </td>
                    <td className="py-2 pr-4">
                      {t.completedQty} / {t.plannedQty}
                    </td>
                    <td className="py-2">
                      <select
                        value={t.status}
                        onChange={async (e) => {
                          await productionApi.updateTask(t.id, {
                            status: e.target.value as ProductionTaskStatus,
                          });
                          load();
                        }}
                        className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="PENDING">PENDING</option>
                        <option value="IN_PROGRESS">IN_PROGRESS</option>
                        <option value="COMPLETED">COMPLETED</option>
                        <option value="ON_HOLD">ON_HOLD</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
