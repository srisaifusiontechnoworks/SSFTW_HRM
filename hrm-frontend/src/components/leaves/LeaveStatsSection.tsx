import type { LeaveBalanceDto } from '../../api/leaves';
import { StatCard } from '../ui/Card';

interface LeaveStatsSectionProps {
  balance: LeaveBalanceDto | null;
  selectedMonthLabel: string;
  selectedMonthValue: string;
  balanceLoading: boolean;
  balanceError: string | null;
  onMonthStep: (delta: number) => void;
  onMonthInputChange: (value: string) => void;
}

export function LeaveStatsSection({
  balance,
  selectedMonthLabel,
  selectedMonthValue,
  balanceLoading,
  balanceError,
  onMonthStep,
  onMonthInputChange,
}: LeaveStatsSectionProps) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5EAF1] bg-white px-4 py-3">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            Statistics Period
          </span>
          <p className="text-base font-semibold text-[#142D4E]">
            {selectedMonthLabel}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onMonthStep(-1)}
            className="min-h-[38px] rounded-lg border border-[#E5EAF1] bg-white px-3 text-sm font-medium text-[#142D4E] hover:bg-[#F8FAFC]"
          >
            Prev
          </button>
          <input
            type="month"
            aria-label="Select month and year"
            value={selectedMonthValue}
            onChange={(e) => onMonthInputChange(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[#E5EAF1] bg-white px-3 text-sm text-[#142D4E]"
          />
          <button
            type="button"
            onClick={() => onMonthStep(1)}
            className="min-h-[38px] rounded-lg border border-[#E5EAF1] bg-white px-3 text-sm font-medium text-[#142D4E] hover:bg-[#F8FAFC]"
          >
            Next
          </button>
        </div>
      </div>

      {balanceLoading && (
        <p className="text-sm text-[#64748B]">Loading monthly statistics…</p>
      )}
      {balanceError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {balanceError}
        </div>
      )}

      {balance && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            label="Available CL"
            value={balance.effectiveAvailableCl}
            tone="success"
          />
          <StatCard label="CL Consumed" value={balance.consumedCl} />
          <StatCard
            label="Normal LOP"
            value={balance.normalLeaveLop ?? 0}
            tone="danger"
          />
          <StatCard
            label="Bridged LOP"
            value={balance.bridgedLop ?? 0}
            tone="danger"
          />
          <StatCard
            label="Regularized LOP"
            value={balance.regularizedLop ?? 0}
            tone="danger"
          />
          <StatCard
            label="Overall LOP"
            value={balance.overallLop ?? 0}
            tone="danger"
          />
          <StatCard
            label="Pending / Reserved CL"
            value={balance.reservedCl}
            tone="warning"
          />
          {(balance.unallocatedLegacyLop ?? 0) > 0 && (
            <StatCard
              label={`Unallocated Legacy LOP (${balance.unallocatedLegacyCount ?? 0} record${(balance.unallocatedLegacyCount ?? 0) === 1 ? '' : 's'})`}
              value={balance.unallocatedLegacyLop ?? 0}
              tone="warning"
            />
          )}
        </div>
      )}
    </>
  );
}
