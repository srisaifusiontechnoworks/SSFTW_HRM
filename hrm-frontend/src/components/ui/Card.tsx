import type { ReactNode } from 'react';

interface StatCardProps {
  label: string;
  value: string | number;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'primary';
  onClick?: () => void;
  active?: boolean;
}

export function StatCard({
  label,
  value,
  tone = 'default',
  onClick,
  active = false,
}: StatCardProps) {
  const toneColor =
    tone === 'success'
      ? 'text-[#159B69]'
      : tone === 'warning'
        ? 'text-[#D99527]'
        : tone === 'danger'
          ? 'text-[#D84B50]'
          : tone === 'primary'
            ? 'text-[#356DF3]'
            : 'text-[#172B45]';

  const base = `rounded-xl border bg-white p-4 text-left transition ${
    active
      ? 'border-[#356DF3] ring-2 ring-[#356DF3]/20'
      : 'border-[#E5EAF1] hover:border-[#356DF3]/40'
  }`;

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${base} w-full`}>
        <p className="text-xs font-medium uppercase tracking-wide text-[#64748B]">
          {label}
        </p>
        <p className={`mt-1 text-2xl font-bold ${toneColor}`}>{value}</p>
      </button>
    );
  }

  return (
    <div className={base}>
      <p className="text-xs font-medium uppercase tracking-wide text-[#64748B]">
        {label}
      </p>
      <p className={`mt-1 text-2xl font-bold ${toneColor}`}>{value}</p>
    </div>
  );
}

export function EnterpriseCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-[#E5EAF1] bg-white p-6 shadow-xs ${className}`}
    >
      {children}
    </div>
  );
}
