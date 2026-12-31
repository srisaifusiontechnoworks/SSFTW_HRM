import { useEffect, useState } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import { payrollApi, type OperationalReadinessItem } from '../../../api/payroll';

export function PPCPayrollPage() {
  const [items, setItems] = useState<OperationalReadinessItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    payrollApi
      .getOperationalReadiness()
      .then((data) => {
        if (active) setItems(data);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(extractApiErrorMessage(err, 'Failed to load workforce readiness'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-zinc-900">Workforce Payroll Readiness</h1>
        <p className="text-sm text-zinc-600">
          Operational workforce readiness indicators for production planning (no financial data).
        </p>
      </div>
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      <div className="rounded-xl border border-zinc-200 bg-white shadow-xs">
        {loading ? (
          <div className="p-4 text-sm text-zinc-500">Loading workforce readiness...</div>
        ) : items.length === 0 ? (
          <div className="p-4 text-sm text-zinc-500">No active workforce records found.</div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {items.map((item) => (
              <div key={item.employeeId} className="flex items-center justify-between px-4 py-3">
                <div>
                  <div className="text-sm font-medium text-zinc-900">
                    {item.name} ({item.employeeCode})
                  </div>
                  <div className="text-xs text-zinc-500">{item.department ?? 'Unassigned'}</div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    item.payrollEligible
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {item.payrollEligible ? 'Payroll Ready' : 'Pending'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default PPCPayrollPage;
