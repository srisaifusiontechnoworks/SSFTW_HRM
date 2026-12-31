import { useEffect, useMemo, useState } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import {
  type EmployeeBreakupItem,
  payrollApi,
  type PayrollEligibilityItem,
  type PayrollRunRecord,
} from '../../../api/payroll';

type WorkspaceTab =
  | 'runs'
  | 'breakup'
  | 'eligibility'
  | 'versions'
  | 'queries'
  | 'calendar'
  | 'audit';

export function HRPayrollPage() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('runs');
  const [runs, setRuns] = useState<PayrollRunRecord[]>([]);
  const [eligibility, setEligibility] = useState<PayrollEligibilityItem[]>([]);
  const [breakups, setBreakups] = useState<EmployeeBreakupItem[]>([]);
  const [breakupSearch, setBreakupSearch] = useState('');
  const [expandedEmpId, setExpandedEmpId] = useState<string | null>(null);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [periodStart, setPeriodStart] = useState('2026-12-01');
  const [periodEnd, setPeriodEnd] = useState('2026-12-31');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Queries, Calendar & Variance state
  const [queries, setQueries] = useState<any[]>([]);
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [calendars, setCalendars] = useState<any[]>([]);
  const [variance, setVariance] = useState<any>(null);
  const [calMonth, setCalMonth] = useState(12);
  const [calYear, setCalYear] = useState(2026);
  const [calCutoff, setCalCutoff] = useState('2026-12-25');
  const [calProcessing, setCalProcessing] = useState('2026-12-28');
  const [calApproval, setCalApproval] = useState('2026-12-30');
  const [calPayment, setCalPayment] = useState('2027-01-02');

  // Payment reversal & Payslip versioning state
  const [reversalPaymentId, setReversalPaymentId] = useState('');
  const [reversalAmount, setReversalAmount] = useState('');
  const [reversalReason, setReversalReason] = useState('');
  const [reversalRef, setReversalRef] = useState('');
  const [reversingPay, setReversingPay] = useState(false);

  const [selectedPayslipId, setSelectedPayslipId] = useState('');
  const [versions, setVersions] = useState<any[]>([]);
  const [corrReason, setCorrReason] = useState('');
  const [corrRef, setCorrRef] = useState('');
  const [corrNet, setCorrNet] = useState('');

  // Payment recording modal state
  const [paymentTarget, setPaymentTarget] = useState<{
    payslipId: string;
    employeeId: string;
    netSalary: number;
  } | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payReference, setPayReference] = useState('');
  const [recordingPay, setRecordingPay] = useState(false);

  const loadRuns = async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, elig, brk, qList, cList, varData] = await Promise.all([
        payrollApi.listRuns(),
        payrollApi.listEligibility().catch(() => []),
        payrollApi.getEmployeeBreakup(periodStart, periodEnd).catch(() => []),
        payrollApi.listQueries().catch(() => []),
        payrollApi.listCalendars().catch(() => []),
        payrollApi.getVariance().catch(() => null),
      ]);
      setRuns(data);
      setEligibility(elig);
      setBreakups(brk);
      setQueries(Array.isArray(qList) ? qList : []);
      setCalendars(Array.isArray(cList) ? cList : []);
      setVariance(varData);
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, 'Failed to load payroll data'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRuns();
  }, [periodStart, periodEnd]);

  const handleCreateRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setStatusMessage(null);
    try {
      await payrollApi.createRun({ periodStart, periodEnd });
      setStatusMessage('Payroll run prepared as DRAFT.');
      await loadRuns();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, 'Failed to create payroll run'));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleEligibility = async (employeeId: string, enabled: boolean) => {
    setTogglingId(employeeId);
    setError(null);
    setStatusMessage(null);
    try {
      await payrollApi.setEligibility(employeeId, enabled);
      setStatusMessage('Payroll eligibility updated.');
      await loadRuns();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, 'Failed to update payroll eligibility'));
    } finally {
      setTogglingId(null);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget || recordingPay) return;
    const amountNum = Number(payAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0 || !payReference.trim()) {
      setError('Valid payment amount and reference are required.');
      return;
    }
    setRecordingPay(true);
    setError(null);
    setStatusMessage(null);
    try {
      await payrollApi.recordPayment(paymentTarget.payslipId, {
        amount: amountNum,
        reference: payReference.trim(),
        idempotencyKey: `pay_${paymentTarget.payslipId}_${Date.now()}`,
      });
      setPaymentTarget(null);
      setPayAmount('');
      setPayReference('');
      setStatusMessage('Payment recorded successfully.');
      await loadRuns();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, 'Failed to record payment'));
    } finally {
      setRecordingPay(false);
    }
  };

  const kpis = useMemo(() => {
    const eligibleCount = eligibility.filter((e) => e.payrollEligible).length;
    const latestRun = runs[0];
    const latestNet = (latestRun?.payslips ?? []).reduce(
      (sum, p) => sum + Number(p.netSalary ?? 0),
      0,
    );
    const pendingPayments = (latestRun?.payslips ?? []).filter(
      (p) => p.paymentStatus !== 'PAID',
    ).length;
    return {
      totalRuns: runs.length,
      latestStatus: latestRun?.status ?? 'NONE',
      eligibleCount,
      totalActive: eligibility.length,
      latestNet,
      pendingPayments,
    };
  }, [runs, eligibility]);

  const filteredBreakups = useMemo(
    () =>
      breakups.filter(
        (b) =>
          !breakupSearch.trim() ||
          b.name.toLowerCase().includes(breakupSearch.toLowerCase()) ||
          b.employeeCode.toLowerCase().includes(breakupSearch.toLowerCase()),
      ),
    [breakups, breakupSearch],
  );

  return (
    <div className="space-y-6 p-6">
      {/* Header & Period Selector */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">HR Payroll Control Centre</h1>
          <p className="text-sm text-zinc-600">
            Prepare payroll runs, validate employee breakups, manage eligibility, and record payments.
          </p>
        </div>

        <form onSubmit={handleCreateRun} className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="hr-period-start" className="block text-xs font-medium text-zinc-700">
              Period Start
            </label>
            <input
              id="hr-period-start"
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="mt-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
              required
            />
          </div>
          <div>
            <label htmlFor="hr-period-end" className="block text-xs font-medium text-zinc-700">
              Period End
            </label>
            <input
              id="hr-period-end"
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="mt-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
              required
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {creating ? 'Preparing...' : 'Prepare Payroll Run'}
          </button>
        </form>
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {statusMessage}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-zinc-500">Payroll Runs</div>
          <div className="mt-1 text-2xl font-semibold text-zinc-900">{kpis.totalRuns}</div>
          <div className="mt-1 text-xs text-zinc-500">Latest: {kpis.latestStatus}</div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-zinc-500">Eligible Employees</div>
          <div className="mt-1 text-2xl font-semibold text-zinc-900">
            {kpis.eligibleCount} / {kpis.totalActive}
          </div>
          <div className="mt-1 text-xs text-zinc-500">Active workforce</div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-zinc-500">Latest Run Net</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-700">
            ₹{kpis.latestNet.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-xs text-zinc-500">Total net payable</div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-zinc-500">Pending Payments</div>
          <div className="mt-1 text-2xl font-semibold text-zinc-900">{kpis.pendingPayments}</div>
          <div className="mt-1 text-xs text-zinc-500">Latest run payslips</div>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-2">
        {(
          [
            ['runs', 'Payroll Runs & Payments'],
            ['breakup', 'Employee Breakup'],
            ['eligibility', 'Eligibility & Readiness'],
            ['versions', 'Payslip Versioning'],
            ['queries', 'Payroll Queries'],
            ['calendar', 'Calendar & Variance'],
            ['audit', 'Rejection & Audit History'],
          ] as Array<[WorkspaceTab, string]>
        ).map(([tabId, label]) => (
          <button
            key={tabId}
            type="button"
            onClick={() => setActiveTab(tabId)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              activeTab === tabId
                ? 'bg-zinc-900 text-white'
                : 'bg-white text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Payroll Runs & Payments */}
      {activeTab === 'runs' && (
        <div className="rounded-xl border border-zinc-200 bg-white shadow-xs">
          {loading ? (
            <div className="p-4 text-sm text-zinc-500">Loading payroll runs...</div>
          ) : runs.length === 0 ? (
            <div className="p-4 text-sm text-zinc-500">No payroll runs found.</div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {runs.map((run) => {
                const isExpanded = expandedRunId === run.id;
                return (
                  <div key={run.id} className="space-y-2 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium text-zinc-900">
                          Run #{run.id.slice(-6)} ({run.month}/{run.year})
                        </div>
                        <div className="text-xs text-zinc-500">
                          Status: {run.status} • Payslips: {run.payslips?.length ?? 0}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700">
                          {run.status}
                        </span>
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => setExpandedRunId(isExpanded ? null : run.id)}
                          className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                        >
                          {isExpanded ? 'Hide Payslips' : 'View Payslips'}
                        </button>
                      </div>
                    </div>

                    {run.status === 'DRAFT' && run.latestRejection && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        <span className="font-semibold">Previously Rejected:</span>{' '}
                        {run.latestRejection.remarks || 'No remarks provided'} (
                        {new Date(run.latestRejection.rejectedAt).toLocaleString()})
                      </div>
                    )}

                    {isExpanded && run.payslips && run.payslips.length > 0 && (
                      <div className="space-y-1.5 border-t border-zinc-100 pt-2">
                        {run.payslips.map((p) => {
                          const snap = p.otLopConversionSnapshot;
                          return (
                            <div
                              key={p.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-700"
                            >
                              <div>
                                <span className="font-medium text-zinc-900">
                                  Emp #{p.employeeId.slice(-6)}
                                </span>{' '}
                                • Net: ₹{Number(p.netSalary ?? 0).toLocaleString('en-IN')} • OT: ₹
                                {Number(p.otPay ?? 0).toLocaleString('en-IN')} •{' '}
                                <span className="font-medium">{p.paymentStatus ?? 'UNPAID'}</span>
                                {snap && snap.convertedOtHours > 0 && (
                                  <span className="ml-2 text-indigo-700">
                                    (OT-to-LOP: {snap.convertedOtHours}h → {snap.restoredDays}d)
                                  </span>
                                )}
                              </div>
                              {run.status === 'APPROVED' && p.paymentStatus !== 'PAID' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPaymentTarget({
                                      payslipId: p.id,
                                      employeeId: p.employeeId,
                                      netSalary: Number(p.netSalary ?? 0),
                                    });
                                    setPayAmount(String(Number(p.netSalary ?? 0)));
                                  }}
                                  className="rounded bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-800"
                                >
                                  Record Payment
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Employee Breakup */}
      {activeTab === 'breakup' && (
        <div className="rounded-xl border border-zinc-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                Employee-wise Payroll &amp; Salary Breakup
              </h2>
              <p className="text-xs text-zinc-500">
                Period: {periodStart} to {periodEnd}
              </p>
            </div>
            <input
              type="text"
              placeholder="Search employee..."
              value={breakupSearch}
              onChange={(e) => setBreakupSearch(e.target.value)}
              className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs"
            />
          </div>
          {filteredBreakups.length === 0 ? (
            <div className="p-4 text-sm text-zinc-500">No employee breakup records available.</div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {filteredBreakups.map((b) => {
                const isOpen = expandedEmpId === b.employeeId;
                return (
                  <div key={b.employeeId} className="px-4 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-medium text-zinc-900">
                          {b.name} ({b.employeeCode})
                        </span>{' '}
                        <span className="text-zinc-500">
                          • {b.department ?? '—'} • {b.designation}
                        </span>
                        {!b.payrollEligible && (
                          <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600">
                            Ineligible
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span>
                          Gross:{' '}
                          {b.grossSalary !== null
                            ? `₹${b.grossSalary.toLocaleString('en-IN')}`
                            : 'No Salary'}
                        </span>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setExpandedEmpId(isOpen ? null : b.employeeId)}
                          className="rounded border border-zinc-300 px-2 py-0.5 text-zinc-700 hover:bg-zinc-50"
                        >
                          {isOpen ? 'Hide' : 'Details'}
                        </button>
                      </div>
                    </div>
                    {isOpen && (
                      <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg bg-zinc-50 p-3 sm:grid-cols-3">
                        <div>
                          <div className="font-semibold text-zinc-800">Attendance</div>
                          {b.attendance ? (
                            <div className="text-zinc-600">
                              P: {b.attendance.presentDays} • CL: {b.attendance.clDays} • LOP:{' '}
                              {b.attendance.lopDays} • WH: {b.attendance.weeklyOffs} • H:{' '}
                              {b.attendance.holidays}
                            </div>
                          ) : (
                            <div className="text-zinc-400">No attendance</div>
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-zinc-800">Gross &amp; Statutory</div>
                          {b.breakup ? (
                            <div className="text-zinc-600">
                              Basic ₹{b.breakup.basicEarned} • HRA ₹{b.breakup.hraEarned} • DA ₹
                              {b.breakup.daEarned} • Conv ₹{b.breakup.conveyanceEarned} | Emp PF ₹
                              {b.breakup.empPf} • Empr EPS ₹{b.breakup.emprEps} • Empr EPF ₹
                              {b.breakup.emprEpf} • ESI ₹{b.breakup.empEsi}/{b.breakup.emprEsi}
                            </div>
                          ) : (
                            <div className="text-zinc-400">No salary structure</div>
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-zinc-800">Net &amp; History</div>
                          <div className="text-zinc-600">
                            {b.breakup
                              ? `LOP Ded: ₹${b.breakup.lopDeduction} • Net: ₹${b.breakup.netSalary.toLocaleString('en-IN')}`
                              : '—'}
                          </div>
                          {b.salaryHistory.length > 0 && (
                            <div className="text-zinc-500">
                              Latest: v{b.salaryHistory[0].version} (₹
                              {b.salaryHistory[0].grossSalary} from{' '}
                              {String(b.salaryHistory[0].effectiveFrom).slice(0, 10)})
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Eligibility Configuration */}
      {activeTab === 'eligibility' && (
        <div className="rounded-xl border border-zinc-200 bg-white shadow-xs">
          <div className="border-b border-zinc-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-zinc-900">
              Payroll Eligibility Configuration
            </h2>
            <p className="text-xs text-zinc-500">
              Enabled employees with an active salary structure are automatically included in future payroll runs.
            </p>
          </div>
          {eligibility.length === 0 ? (
            <div className="p-4 text-sm text-zinc-500">No active employees found.</div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {eligibility.map((item) => (
                <div
                  key={item.employeeId}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-medium text-zinc-900">
                      {item.name} ({item.employeeCode})
                    </span>{' '}
                    <span className="text-zinc-500">• {item.category}</span>
                    {item.blockingReason && (
                      <span className="ml-2 text-amber-700">({item.blockingReason})</span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={
                      togglingId === item.employeeId ||
                      (!item.payrollEligible && !item.hasValidSalaryStructure)
                    }
                    onClick={() =>
                      void handleToggleEligibility(item.employeeId, !item.payrollEligible)
                    }
                    className={`rounded-md px-2.5 py-1 font-medium disabled:opacity-50 ${
                      item.payrollEligible
                        ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                        : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                    }`}
                  >
                    {togglingId === item.employeeId
                      ? 'Saving...'
                      : item.payrollEligible
                        ? 'Enabled'
                        : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3b: Payslip Versioning */}
      {activeTab === 'versions' && (
        <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
          <h2 className="text-sm font-semibold text-zinc-900">Payslip Management &amp; Versioning</h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="Payslip ID"
              value={selectedPayslipId}
              onChange={(e) => setSelectedPayslipId(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1 text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                if (!selectedPayslipId.trim()) return;
                try {
                  const list = await payrollApi.listPayslipVersions(selectedPayslipId.trim());
                  setVersions(Array.isArray(list) ? list : []);
                } catch (err: unknown) {
                  setError(extractApiErrorMessage(err, 'Failed to load payslip versions'));
                }
              }}
              className="rounded bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:bg-zinc-800"
            >
              Load Versions
            </button>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!selectedPayslipId.trim() || !corrReason.trim() || !corrRef.trim()) {
                setError('Payslip ID, reason, and reference are required.');
                return;
              }
              try {
                await payrollApi.initiatePayslipCorrection(selectedPayslipId.trim(), {
                  snapshotJson: { netSalary: Number(corrNet || 0) },
                  reason: corrReason.trim(),
                  reference: corrRef.trim(),
                });
                setCorrReason('');
                setCorrRef('');
                setCorrNet('');
                setStatusMessage('Payslip correction initiated (PENDING executive review).');
                const list = await payrollApi.listPayslipVersions(selectedPayslipId.trim());
                setVersions(Array.isArray(list) ? list : []);
              } catch (err: unknown) {
                setError(extractApiErrorMessage(err, 'Failed to initiate correction'));
              }
            }}
            className="grid grid-cols-1 gap-2 sm:grid-cols-4"
          >
            <input
              type="number"
              placeholder="Proposed Net Salary"
              value={corrNet}
              onChange={(e) => setCorrNet(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1 text-xs"
              required
            />
            <input
              type="text"
              placeholder="Correction Reason"
              value={corrReason}
              onChange={(e) => setCorrReason(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1 text-xs"
              required
            />
            <input
              type="text"
              placeholder="Supporting Reference"
              value={corrRef}
              onChange={(e) => setCorrRef(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1 text-xs"
              required
            />
            <button
              type="submit"
              className="rounded bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:bg-zinc-800"
            >
              Initiate Correction
            </button>
          </form>
          {versions.length > 0 && (
            <div className="divide-y divide-zinc-100 text-xs">
              {versions.map((v) => (
                <div key={v.id} className="flex justify-between py-2">
                  <span>
                    v{v.version} • {v.status} {v.isCurrent ? '(Current)' : ''} • {v.reason} ({v.reference})
                  </span>
                  <span className="text-zinc-500">{new Date(v.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Payroll Queries */}
      {activeTab === 'queries' && (
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-3">
          <h2 className="text-sm font-semibold text-zinc-900">Employee Payroll Queries</h2>
          {queries.length === 0 ? (
            <div className="text-sm text-zinc-500">No payroll queries found.</div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {queries.map((q) => (
                <div key={q.id} className="py-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-zinc-900">
                      {q.category} • {q.status}
                    </span>
                    <select
                      value={q.status}
                      onChange={async (e) => {
                        try {
                          await payrollApi.updateQueryStatus(q.id, { status: e.target.value });
                          await loadRuns();
                        } catch (err: unknown) {
                          setError(extractApiErrorMessage(err, 'Failed to update status'));
                        }
                      }}
                      className="rounded border border-zinc-300 px-2 py-1 text-xs"
                    >
                      {['OPEN', 'IN_PROGRESS', 'WAITING_FOR_EMPLOYEE', 'RESOLVED', 'CLOSED'].map(
                        (st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                  <p className="text-zinc-700">{q.description}</p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Reply to employee..."
                      value={replyText[q.id] ?? ''}
                      onChange={(e) =>
                        setReplyText((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      className="flex-1 rounded border border-zinc-300 px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const msg = (replyText[q.id] ?? '').trim();
                        if (!msg) return;
                        try {
                          await payrollApi.replyQuery(q.id, { message: msg });
                          setReplyText((prev) => ({ ...prev, [q.id]: '' }));
                          await loadRuns();
                        } catch (err: unknown) {
                          setError(extractApiErrorMessage(err, 'Failed to send reply'));
                        }
                      }}
                      className="rounded bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:bg-zinc-800"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 5: Calendar & Variance */}
      {activeTab === 'calendar' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await payrollApi.upsertCalendar({
                  month: calMonth,
                  year: calYear,
                  attendanceCutoff: calCutoff,
                  processingDate: calProcessing,
                  approvalDeadline: calApproval,
                  expectedPaymentDate: calPayment,
                });
                setStatusMessage('Payroll calendar saved.');
                await loadRuns();
              } catch (err: unknown) {
                setError(extractApiErrorMessage(err, 'Failed to save calendar'));
              }
            }}
            className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-3"
          >
            <h2 className="text-sm font-semibold text-zinc-900">Payroll Calendar Configuration</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <input
                type="number"
                min={1}
                max={12}
                value={calMonth}
                onChange={(e) => setCalMonth(Number(e.target.value))}
                className="rounded border border-zinc-300 px-2 py-1 text-xs"
                placeholder="Month"
              />
              <input
                type="number"
                value={calYear}
                onChange={(e) => setCalYear(Number(e.target.value))}
                className="rounded border border-zinc-300 px-2 py-1 text-xs"
                placeholder="Year"
              />
              <input
                type="date"
                value={calCutoff}
                onChange={(e) => setCalCutoff(e.target.value)}
                className="rounded border border-zinc-300 px-2 py-1 text-xs"
              />
              <input
                type="date"
                value={calProcessing}
                onChange={(e) => setCalProcessing(e.target.value)}
                className="rounded border border-zinc-300 px-2 py-1 text-xs"
              />
              <input
                type="date"
                value={calApproval}
                onChange={(e) => setCalApproval(e.target.value)}
                className="rounded border border-zinc-300 px-2 py-1 text-xs"
              />
              <input
                type="date"
                value={calPayment}
                onChange={(e) => setCalPayment(e.target.value)}
                className="rounded border border-zinc-300 px-2 py-1 text-xs"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
            >
              Save Calendar
            </button>
            {calendars.length > 0 && (
              <div className="text-xs text-zinc-600">
                Configured periods: {calendars.map((c) => `${c.month}/${c.year}`).join(', ')}
              </div>
            )}
          </form>

          <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-2">
            <h2 className="text-sm font-semibold text-zinc-900">Variance Analysis</h2>
            {!variance?.currentPeriod ? (
              <div className="text-xs text-zinc-500">No finalized payroll periods available.</div>
            ) : (
              <div className="space-y-1 text-xs text-zinc-700">
                <div>
                  Current Finalized Net: ₹{Number(variance.currentPeriod.netTotal).toLocaleString('en-IN')} ({variance.currentPeriod.employeeCount} employees)
                </div>
                {variance.previousPeriodComparison && (
                  <div>
                    Vs Previous Period Delta: ₹{Number(variance.previousPeriodComparison.delta).toLocaleString('en-IN')}
                  </div>
                )}
                {variance.sixPeriodAverageComparison?.insufficientHistoricalData ? (
                  <div className="text-amber-700">
                    6-Period Average: Insufficient historical data ({variance.sixPeriodAverageComparison.availablePeriods} / 6 finalized periods available).
                  </div>
                ) : (
                  <div>
                    6-Period Average Net: ₹{Number(variance.sixPeriodAverageComparison?.averageNet ?? 0).toLocaleString('en-IN')}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 6: Rejection & Audit History */}
      {activeTab === 'audit' && (
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
          <h2 className="text-sm font-semibold text-zinc-900">Rejection &amp; Audit History</h2>
          <div className="mt-3 space-y-2">
            {runs.flatMap((r) =>
              (r.rejectionHistory ?? []).map((rej, idx) => (
                <div
                  key={`${r.id}-${idx}`}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700"
                >
                  <span className="font-semibold">Run #{r.id.slice(-6)}:</span>{' '}
                  {rej.remarks || 'No remarks'} • {new Date(rej.rejectedAt).toLocaleString()}
                </div>
              )),
            )}
            {runs.every((r) => (r.rejectionHistory ?? []).length === 0) && (
              <div className="text-sm text-zinc-500">No rejection audit events recorded.</div>
            )}
          </div>
        </div>
      )}

      {/* Payment Reversal Section */}
      {activeTab === 'runs' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (reversingPay) return;
            const amt = Number(reversalAmount);
            if (!reversalPaymentId.trim() || !Number.isFinite(amt) || amt <= 0 || !reversalReason.trim() || !reversalRef.trim()) {
              setError('Payment ID, positive amount, reason, and reference are required for reversal.');
              return;
            }
            setReversingPay(true);
            setError(null);
            try {
              await payrollApi.reversePayment(reversalPaymentId.trim(), {
                amount: amt,
                reason: reversalReason.trim(),
                reference: reversalRef.trim(),
                idempotencyKey: `rev_${reversalPaymentId.trim()}_${Date.now()}`,
              });
              setReversalPaymentId('');
              setReversalAmount('');
              setReversalReason('');
              setReversalRef('');
              setStatusMessage('Payment reversal recorded.');
              await loadRuns();
            } catch (err: unknown) {
              setError(extractApiErrorMessage(err, 'Failed to reverse payment'));
            } finally {
              setReversingPay(false);
            }
          }}
          className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-3"
        >
          <h3 className="text-sm font-semibold text-zinc-900">Reverse Recorded Payment</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
            <input
              type="text"
              placeholder="Payment ID"
              value={reversalPaymentId}
              onChange={(e) => setReversalPaymentId(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1 text-xs"
              required
            />
            <input
              type="number"
              step="0.01"
              placeholder="Reversal Amount"
              value={reversalAmount}
              onChange={(e) => setReversalAmount(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1 text-xs"
              required
            />
            <input
              type="text"
              placeholder="Reversal Reason"
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1 text-xs"
              required
            />
            <input
              type="text"
              placeholder="Reversal Reference"
              value={reversalRef}
              onChange={(e) => setReversalRef(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1 text-xs"
              required
            />
            <button
              type="submit"
              disabled={reversingPay}
              className="rounded bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {reversingPay ? 'Reversing...' : 'Reverse Payment'}
            </button>
          </div>
        </form>
      )}

      {/* Record Payment Modal */}
      {paymentTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleRecordPayment}
            className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-lg"
          >
            <h3 className="text-base font-semibold text-zinc-900">Record Salary Payment</h3>
            <p className="text-xs text-zinc-600">
              Payslip #{paymentTarget.payslipId.slice(-6)} • Net Payable: ₹
              {paymentTarget.netSalary.toLocaleString('en-IN')}
            </p>
            <div>
              <label htmlFor="pay-amount" className="block text-xs font-medium text-zinc-700">
                Amount (INR)
              </label>
              <input
                id="pay-amount"
                type="number"
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor="pay-ref" className="block text-xs font-medium text-zinc-700">
                Transaction Reference
              </label>
              <input
                id="pay-ref"
                type="text"
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                placeholder="UTR / NEFT / Cheque Ref"
                className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={recordingPay}
                className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                {recordingPay ? 'Recording...' : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default HRPayrollPage;
