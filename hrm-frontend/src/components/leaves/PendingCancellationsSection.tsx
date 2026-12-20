import type { LeaveCancellationRecord } from '../../api/leaves';
import { EnterpriseCard } from '../ui/Card';

interface PendingCancellationsSectionProps {
  pendingCancellations: LeaveCancellationRecord[];
  onReview: (
    item: LeaveCancellationRecord,
    decision: 'APPROVED' | 'REJECTED',
  ) => void;
}

export function PendingCancellationsSection({
  pendingCancellations,
  onReview,
}: PendingCancellationsSectionProps) {
  return (
    <EnterpriseCard>
      <h2 className="mb-4 text-lg font-semibold text-[#142D4E]">
        Pending Cancellations ({pendingCancellations.length})
      </h2>
      {pendingCancellations.length === 0 ? (
        <p className="text-sm text-[#64748B]">
          No pending cancellation requests.
        </p>
      ) : (
        <div className="space-y-3">
          {pendingCancellations.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF1] p-4"
            >
              <div className="space-y-1">
                <p className="text-base font-semibold text-[#172B45]">
                  {c.requestedByEmployee.firstName}{' '}
                  {c.requestedByEmployee.lastName} -{' '}
                  {c.requestedByEmployee.employeeCode}
                </p>
                <p className="text-sm text-[#64748B]">
                  {c.leaveRequest.startDate.slice(0, 10)} →{' '}
                  {c.leaveRequest.endDate.slice(0, 10)} ·{' '}
                  {[
                    Number(c.leaveRequest.clDays) > 0
                      ? `CL – ${Number(c.leaveRequest.clDays)} ${Number(c.leaveRequest.clDays) === 1 ? 'day' : 'days'}`
                      : null,
                    Number(c.leaveRequest.lopDays) > 0
                      ? `LOP – ${Number(c.leaveRequest.lopDays)} ${Number(c.leaveRequest.lopDays) === 1 ? 'day' : 'days'}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' | ')}
                </p>
                <p className="text-sm text-[#64748B]">
                  Reason: &quot;{c.reason}&quot;
                  {c.isPostExpiry && ' · Post-Expiry Review Required'}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onReview(c, 'APPROVED')}
                  className="min-h-[44px] rounded-xl bg-[#159B69] px-4 py-2 text-sm font-semibold text-white hover:bg-[#118056]"
                >
                  Approve Cancellation
                </button>
                <button
                  type="button"
                  onClick={() => onReview(c, 'REJECTED')}
                  className="min-h-[44px] rounded-xl bg-[#D84B50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#B8393E]"
                >
                  Reject Cancellation
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </EnterpriseCard>
  );
}
