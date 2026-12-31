import { useEffect, useState } from 'react';
import { overtimeApi } from '../../api/overtime';

interface Props {
  canConfigureGrace?: boolean;
}

export function OvertimeDashboardPanel({ canConfigureGrace = false }: Props) {
  const [summary, setSummary] = useState<Awaited<
    ReturnType<typeof overtimeApi.getDashboardSummary>
  >['data'] | null>(null);
  const [recon, setRecon] = useState<Awaited<
    ReturnType<typeof overtimeApi.getReconciliation>
  >['data'] | null>(null);
  const [report, setReport] = useState<{
    totalRecords: number;
    totalScheduledMinutes: number;
    totalPayableMinutes: number;
    records: any[];
  } | null>(null);
  const [graceMinutes, setGraceMinutes] = useState('15');
  const [effectiveFrom, setEffectiveFrom] = useState(
    () => new Date().toISOString().slice(0, 10),
  );
  const [graceReason, setGraceReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      overtimeApi.getDashboardSummary(),
      overtimeApi.getReconciliation(),
      overtimeApi.getReports(),
    ])
      .then(([dashRes, reconRes, reportRes]) => {
        if (!active) return;
        setSummary(dashRes.data);
        setRecon(reconRes.data);
        setReport(reportRes.data);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.response?.data?.message || 'Failed to load OT dashboard');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveGrace = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await overtimeApi.setGraceConfig({
        graceMinutes: Number(graceMinutes),
        effectiveFrom,
        reason: graceReason.trim(),
      });
      setMessage('Grace-period configuration saved.');
      setGraceReason('');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to save grace config');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
      <h2 className="text-base font-semibold text-zinc-900">
        OT Exception Centre & Payroll Reconciliation
      </h2>
      {error && (
        <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
          {message}
        </div>
      )}
      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-zinc-100 bg-zinc-50 p-3">
            <div className="text-xs text-zinc-500">Awaiting Approval</div>
            <div className="text-lg font-semibold text-zinc-900">{summary.awaitingApproval}</div>
          </div>
          <div className="rounded-lg border border-zinc-100 bg-zinc-50 p-3">
            <div className="text-xs text-zinc-500">Awaiting Verification</div>
            <div className="text-lg font-semibold text-zinc-900">{summary.awaitingVerification}</div>
          </div>
          <div className="rounded-lg border border-zinc-100 bg-zinc-50 p-3">
            <div className="text-xs text-zinc-500">Missing IN/OUT</div>
            <div className="text-lg font-semibold text-amber-700">{summary.missingInOut}</div>
          </div>
          <div className="rounded-lg border border-zinc-100 bg-zinc-50 p-3">
            <div className="text-xs text-zinc-500">Payroll-Ready Unconsumed</div>
            <div className="text-lg font-semibold text-emerald-700">{summary.payrollReadyUnconsumed}</div>
          </div>
        </div>
      )}
      {recon && (
        <div className="text-xs text-zinc-600">
          Reconciliation: {recon.totalPayrollReady} payroll-ready ({recon.totalPayableMinutes} min) •{' '}
          {recon.consumedCount} consumed ({recon.consumedMinutes} min) •{' '}
          {recon.unconsumedCount} unconsumed ({recon.unconsumedMinutes} min)
        </div>
      )}
      {report && (
        <div className="flex items-center justify-between border-t border-zinc-100 pt-2 text-xs text-zinc-600">
          <span>
            Report: {report.totalRecords} assignments • Scheduled: {report.totalScheduledMinutes} min • Payable: {report.totalPayableMinutes} min
          </span>
          <button
            type="button"
            onClick={() => {
              const csv = [
                'AssignmentId,EmployeeId,Outcome,ScheduledMin,PayableMin,FinalApproval',
                ...report.records.map(
                  (r) =>
                    `${r.id},${r.employeeId},${r.outcome ?? ''},${r.scheduledMinutes ?? 0},${r.payableMinutes ?? 0},${r.finalApprovalStatus ?? ''}`,
                ),
              ].join('\n');
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'overtime-report.csv';
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="rounded border border-zinc-300 px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Export CSV
          </button>
        </div>
      )}
      {canConfigureGrace && (
        <form onSubmit={handleSaveGrace} className="flex flex-wrap items-end gap-2 border-t border-zinc-100 pt-3">
          <div>
            <label className="block text-xs text-zinc-600">Grace (min)</label>
            <input
              type="number"
              min={0}
              max={180}
              value={graceMinutes}
              onChange={(e) => setGraceMinutes(e.target.value)}
              className="w-24 rounded border border-zinc-300 px-2 py-1 text-xs"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-600">Effective From</label>
            <input
              type="date"
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              className="rounded border border-zinc-300 px-2 py-1 text-xs"
              required
            />
          </div>
          <div className="flex-1">
            <label className="block text-xs text-zinc-600">Reason</label>
            <input
              type="text"
              value={graceReason}
              onChange={(e) => setGraceReason(e.target.value)}
              placeholder="Policy reason"
              className="w-full rounded border border-zinc-300 px-2 py-1 text-xs"
              required
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Grace Config'}
          </button>
        </form>
      )}
    </div>
  );
}
