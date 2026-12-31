import { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { payrollApi, type PayslipRecord } from '../../../api/payroll';

function isValidPayslip(p: PayslipRecord): boolean {
  return (
    Number.isFinite(Number(p.grossEarned)) &&
    Number.isFinite(Number(p.netSalary))
  );
}

function downloadPayslipPdf(p: PayslipRecord, onError: (msg: string) => void) {
  if (!isValidPayslip(p)) {
    onError('Payslip financial data is incomplete or invalid. Cannot generate PDF.');
    return;
  }
  const doc = new jsPDF();
  const period =
    p.payrollRun?.month && p.payrollRun?.year
      ? `${p.payrollRun.month}/${p.payrollRun.year}`
      : p.payrollRunId;

  doc.setFontSize(16);
  doc.text('SSFTW HRM — Monthly Payslip', 14, 18);
  doc.setFontSize(10);
  doc.text(`Payslip ID: ${p.id}`, 14, 26);
  doc.text(`Payroll Period: ${period}`, 14, 32);
  doc.text(`Payment Status: ${p.paymentStatus} (Paid: INR ${Number(p.paidAmount).toLocaleString('en-IN')})`, 14, 38);

  autoTable(doc, {
    startY: 45,
    head: [['Component', 'Amount (INR)']],
    body: [
      ['Basic Earned', Number(p.basicEarned).toFixed(2)],
      ['HRA Earned', Number(p.hraEarned).toFixed(2)],
      ['DA Earned', Number(p.daEarned).toFixed(2)],
      ['Conveyance Earned', Number(p.conveyanceEarned).toFixed(2)],
      ['Overtime Pay', Number(p.otPay).toFixed(2)],
      ['Gross Earned', Number(p.grossEarned).toFixed(2)],
      ['Employee PF', `-${Number(p.empPf).toFixed(2)}`],
      ['Employee ESI', `-${Number(p.empEsi).toFixed(2)}`],
      ['Loan Recovery', `-${Number(p.loanRecovery).toFixed(2)}`],
      ['Salary Advance Recovery', `-${Number(p.salaryAdvanceRecovery).toFixed(2)}`],
      ['Net Payable Salary', Number(p.netSalary).toFixed(2)],
      ['Employer EPS (8.33%)', Number(p.emprEps).toFixed(2)],
      ['Employer EPF (3.67%)', Number(p.emprEpf).toFixed(2)],
      ['Employer ESI (3.25%)', Number(p.emprEsi).toFixed(2)],
    ],
  });

  doc.save(`payslip_${period.replace('/', '-')}_${p.id.slice(-6)}.pdf`);
}

export function EmployeePayrollPage() {
  const [payslips, setPayslips] = useState<PayslipRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    payrollApi
      .listMyPayslips()
      .then(setPayslips)
      .catch((err: any) =>
        setError(err?.response?.data?.message || 'Failed to load payslips'),
      )
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-zinc-900">My Payslips</h1>
        <p className="text-sm text-zinc-600">
          View your released monthly payslips and payment status.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-zinc-200 bg-white shadow-xs">
        {loading ? (
          <div className="p-4 text-sm text-zinc-500">Loading payslips...</div>
        ) : payslips.length === 0 ? (
          <div className="p-4 text-sm text-zinc-500">No released payslips found.</div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {payslips.map((p) => (
              <div key={p.id} className="space-y-1 px-4 py-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-zinc-900">
                    {p.payrollRun ? `${p.payrollRun.month}/${p.payrollRun.year}` : p.payrollRunId}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold text-emerald-700">
                      Net: ₹{Number(p.netSalary).toLocaleString('en-IN')}
                    </span>
                    <button
                      type="button"
                      onClick={() => downloadPayslipPdf(p, setError)}
                      className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                      Download PDF
                    </button>
                  </div>
                </div>
                <div className="text-xs text-zinc-500">
                  Gross: ₹{Number(p.grossEarned)} • PF: ₹{Number(p.empPf)} • ESI: ₹{Number(p.empEsi)} • Loan: ₹{Number(p.loanRecovery)} • Advance: ₹{Number(p.salaryAdvanceRecovery)} • Status: {p.paymentStatus}
                </div>
                {p.otLopConversionSnapshot &&
                  p.otLopConversionSnapshot.convertedOtHours > 0 && (
                    <div className="text-xs text-indigo-700">
                      OT-to-LOP: Original LOP {p.otLopConversionSnapshot.originalLopDays}d → Converted {p.otLopConversionSnapshot.convertedOtHours}h ({p.otLopConversionSnapshot.restoredDays}d restored) → Adjusted LOP {p.otLopConversionSnapshot.adjustedLopDays}d • Remaining OT {p.otLopConversionSnapshot.remainingPayableOtHours}h
                    </div>
                  )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
export default EmployeePayrollPage;
