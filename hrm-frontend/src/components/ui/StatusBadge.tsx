interface StatusBadgeProps {
  status: string;
  label?: string;
}

export function StatusBadge({ status, label }: StatusBadgeProps) {
  const s = status.toUpperCase();
  let cls = 'border-[#E5EAF1] bg-[#F5F7FA] text-[#64748B]';
  if (s === 'APPROVED') {
    cls = 'border-[#159B69]/30 bg-[#159B69]/10 text-[#159B69]';
  } else if (s === 'REJECTED' || s === 'CANCELLED') {
    cls = 'border-[#D84B50]/30 bg-[#D84B50]/10 text-[#D84B50]';
  } else if (s === 'PENDING' || s === 'EXCEPTION_REQUIRED') {
    cls = 'border-[#D99527]/30 bg-[#D99527]/10 text-[#D99527]';
  }

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}
    >
      {label ?? status}
    </span>
  );
}
