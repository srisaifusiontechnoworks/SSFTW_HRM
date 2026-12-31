import { useEffect, useState, type FormEvent } from 'react';
import {
  type IssuePriority,
  type IssueStatus,
  type OperationalIssueRecord,
  productionApi,
  type WorkCentreRecord,
} from '../../../api/production';

export function SupervisorIssuesPage() {
  const [issues, setIssues] = useState<OperationalIssueRecord[]>([]);
  const [workCentres, setWorkCentres] = useState<WorkCentreRecord[]>([]);
  const [title, setTitle] = useState('');
  const [workCentreId, setWorkCentreId] = useState('');
  const [priority, setPriority] = useState<IssuePriority>('MEDIUM');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    Promise.all([productionApi.listIssues(), productionApi.listWorkCentres()])
      .then(([iss, wcs]) => {
        setIssues(iss);
        setWorkCentres(wcs);
        if (wcs[0] && !workCentreId) setWorkCentreId(wcs[0].id);
      })
      .catch(() => setError('Failed to load operational issues.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await productionApi.createIssue({ title, workCentreId, priority });
      setTitle('');
      load();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? 'Failed to report issue.';
      setError(msg);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="text-base font-semibold text-zinc-900">
          Operational Issues
        </h2>
        <form onSubmit={handleCreate} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="text"
            placeholder="Issue Title"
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
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as IssuePriority)}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs"
          >
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
          <button
            type="submit"
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            Report Issue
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
          <div className="text-xs text-zinc-500">Loading issues...</div>
        ) : issues.length === 0 ? (
          <div className="text-xs text-zinc-500">No operational issues.</div>
        ) : (
          <div className="space-y-3">
            {issues.map((iss) => (
              <div
                key={iss.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-zinc-200 p-4 text-xs"
              >
                <div>
                  <div className="font-semibold text-zinc-900">{iss.title}</div>
                  <div className="text-zinc-500">
                    {iss.workCentre?.name ?? '—'} • Priority: {iss.priority}
                  </div>
                </div>
                <select
                  value={iss.status}
                  onChange={async (e) => {
                    await productionApi.updateIssue(iss.id, {
                      status: e.target.value as IssueStatus,
                    });
                    load();
                  }}
                  className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="RESOLVED">RESOLVED</option>
                  <option value="CLOSED">CLOSED</option>
                </select>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
