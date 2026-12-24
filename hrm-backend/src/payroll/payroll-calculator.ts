import { BadRequestException } from '@nestjs/common';

export interface PayrollCalculationInput {
  grossSalary: number;
  calendarDays: number;
  paidDays: number;
  otPay: number;
  pfApplicable: boolean;
  esiApplicable: boolean;
  loanRecovery: number;
  salaryAdvanceRecovery: number;
  config?: {
    basicPct: number;
    hraPct: number;
    daPct: number;
    conveyancePct: number;
    pfBasisPct: number;
    empPfPct: number;
    emprEpsPct: number;
    emprEpfPct: number;
    empEsiPct: number;
    emprEsiPct: number;
    esiThreshold: number;
  };
}

export interface PayrollCalculationResult {
  basicEarned: number;
  hraEarned: number;
  daEarned: number;
  conveyanceEarned: number;
  otPay: number;
  grossEarned: number;
  empPf: number;
  empEsi: number;
  loanRecovery: number;
  salaryAdvanceRecovery: number;
  netSalary: number;
  emprEps: number;
  emprEpf: number;
  emprEsi: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function calculatePayroll(
  input: PayrollCalculationInput,
): PayrollCalculationResult {
  if (input.grossSalary <= 0 || input.calendarDays <= 0 || input.paidDays < 0) {
    throw new BadRequestException('Invalid salary or attendance days');
  }

  const cfg = input.config ?? {
    basicPct: 30,
    hraPct: 30,
    daPct: 30,
    conveyancePct: 10,
    pfBasisPct: 70,
    empPfPct: 12,
    emprEpsPct: 8.33,
    emprEpfPct: 3.67,
    empEsiPct: 0.75,
    emprEsiPct: 3.25,
    esiThreshold: 21000,
  };

  const ratio = Math.min(1, input.paidDays / input.calendarDays);
  const proratedGross = r2(input.grossSalary * ratio);

  const basicEarned = r2(proratedGross * (cfg.basicPct / 100));
  const hraEarned = r2(proratedGross * (cfg.hraPct / 100));
  const daEarned = r2(proratedGross * (cfg.daPct / 100));
  const conveyanceEarned = r2(
    proratedGross - basicEarned - hraEarned - daEarned,
  );
  const otPay = r2(Math.max(0, input.otPay));
  const grossEarned = r2(proratedGross + otPay);

  const pfEsiBasis = r2(proratedGross * (cfg.pfBasisPct / 100));
  const empPf = input.pfApplicable ? r2(pfEsiBasis * (cfg.empPfPct / 100)) : 0;
  const emprEps = input.pfApplicable
    ? r2(pfEsiBasis * (cfg.emprEpsPct / 100))
    : 0;
  const emprEpf = input.pfApplicable
    ? r2(pfEsiBasis * (cfg.emprEpfPct / 100))
    : 0;

  const esiEligible =
    input.esiApplicable && input.grossSalary < cfg.esiThreshold;
  const empEsi = esiEligible ? r2(pfEsiBasis * (cfg.empEsiPct / 100)) : 0;
  const emprEsi = esiEligible ? r2(pfEsiBasis * (cfg.emprEsiPct / 100)) : 0;

  const loanRecovery = r2(Math.max(0, input.loanRecovery));
  const salaryAdvanceRecovery = r2(Math.max(0, input.salaryAdvanceRecovery));

  const totalDeductions = r2(
    empPf + empEsi + loanRecovery + salaryAdvanceRecovery,
  );
  const netSalary = r2(Math.max(0, grossEarned - totalDeductions));

  return {
    basicEarned,
    hraEarned,
    daEarned,
    conveyanceEarned,
    otPay,
    grossEarned,
    empPf,
    empEsi,
    loanRecovery,
    salaryAdvanceRecovery,
    netSalary,
    emprEps,
    emprEpf,
    emprEsi,
  };
}
