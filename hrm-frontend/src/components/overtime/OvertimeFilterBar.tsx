interface Props {
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  statuses?: string[];
  totalCount: number;
  filteredCount: number;
}

const DEFAULT_STATUSES = [
  'ALL',
  'PENDING_APPROVAL',
  'APPROVED_AWAITING_ATTENDANCE',
  'ATTENDANCE_MISMATCH',
  'PAYROLL_READY',
  'REJECTED',
  'CANCELLED',
];

export function OvertimeFilterBar({
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  statuses = DEFAULT_STATUSES,
  totalCount,
  filteredCount,
}: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5EAF0] bg-[#F8FAFC] px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search job, employee, or code…"
          className="w-56 rounded-lg border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs text-[#182230] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none"
        />
        <select
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value)}
          className="rounded-lg border border-[#E5EAF0] bg-white px-2.5 py-1.5 text-xs text-[#182230] focus:border-[#2563EB] focus:outline-none"
        >
          {statuses.map((s) => (
            <option key={s} value={s}>
              {s === 'ALL' ? 'All Statuses' : s.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </div>
      <span className="text-xs text-[#64748B]">
        Showing {filteredCount} of {totalCount}
      </span>
    </div>
  );
}
