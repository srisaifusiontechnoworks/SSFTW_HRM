import { useEffect, useState } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import { payrollApi, type DepartmentPayrollSummary } from '../../../api/payroll';

export function ManagerPayrollPage() {
  const [summaries, setSummaries] = useState<DepartmentPayrollSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await payrollApi.getDepartmentSummary();
        if (active) setSummaries(data);
      } catch (err: unknown) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Failed to load department payroll summary'));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-zinc-900">Department Payroll Summary</h1>
        <p className="text-sm text-zinc-600">
          Aggregate departmental payroll cost and readiness (no individual compensation disclosed).
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-zinc-200 bg-white shadow-xs">
        {loading ? (
          <div className="p-4 text-sm text-zinc-500">Loading department summary...</div>
        ) : summaries.length === 0 ? (
          <div className="p-4 text-sm text-zinc-500">No departmental payroll data available.</div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {summaries.map((dept) => (
              <div
                key={dept.departmentId}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3"
              >
                <div>
                  <div className="text-sm font-medium text-zinc-900">{dept.departmentName}</div>
                  <div className="text-xs text-zinc-500">
                    Employees: {dept.employeeCount} • Payroll Eligible: {dept.eligibleCount}
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-zinc-700">
                  <span>Gross: ₹{dept.totalGross.toLocaleString('en-IN')}</span>
                  <span>PF: ₹{dept.totalEmpPf.toLocaleString('en-IN')}</span>
                  <span>ESI: ₹{dept.totalEmpEsi.toLocaleString('en-IN')}</span>
                  <span className="font-semibold text-zinc-900">
                    Net: ₹{dept.totalNet.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default ManagerPayrollPage;
