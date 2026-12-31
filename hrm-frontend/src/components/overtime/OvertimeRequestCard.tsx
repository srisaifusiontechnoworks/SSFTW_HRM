import { useState } from 'react';
import {
  Check,
  Clock,
  Eye,
  History,
  RotateCcw,
  X,
} from 'lucide-react';
import { extractApiErrorMessage } from '../../api/client';
import { overtimeApi, type OvertimeRequestRecord } from '../../api/overtime';
import { StatusBadge } from '../ui/StatusBadge';

export interface OvertimeRequestCardProps {
  request: OvertimeRequestRecord;
  userCategory: string;
  canApproveReject?: boolean;
  canReturn?: boolean;
  canEdit?: boolean;
  onView: (req: OvertimeRequestRecord) => void;
  onEdit?: (req: OvertimeRequestRecord) => void;
  onTimeline: (req: OvertimeRequestRecord) => void;
  onUpdated: () => void;
  extraActions?: React.ReactNode;
}

export function OvertimeRequestCard({
  request,
  userCategory,
  canApproveReject = false,
  canReturn = false,
  onView,
  onTimeline,
  onUpdated,
  extraActions,
}: OvertimeRequestCardProps) {
  const [confirmAction, setConfirmAction] = useState<
    'APPROVED' | 'REJECTED' | 'RETURNED' | null
  >(null);
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isPending = request.status === 'PENDING_APPROVAL';
  const showApproveReject =
    canApproveReject &&
    isPending &&
    ['PPC', 'MANAGER', 'HR', 'CEO', 'CIO'].includes(userCategory);
  const showReturn =
    canReturn &&
    isPending &&
    request.type === 'PLANNED' &&
    ['PPC', 'MANAGER'].includes(userCategory);

  const handleConfirm = async () => {
    if (!confirmAction) return;
    if (
      (confirmAction === 'REJECTED' || confirmAction === 'RETURNED') &&
      !remarks.trim()
    ) {
      setActionError('Remarks are required for Reject or Return.');
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      await overtimeApi.review(
        request.id,
        confirmAction,
        remarks.trim() || undefined,
      );
      setConfirmAction(null);
      setRemarks('');
      onUpdated();
    } catch (err) {
      setActionError(extractApiErrorMessage(err, 'Failed to process OT action'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#E5EAF0] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base font-semibold text-[#182230]">
              {request.jobName}
            </p>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {request.type}
            </span>
            <StatusBadge status={request.status} />
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#64748B]">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {request.otDate.slice(0, 10)} • {request.startTime} →{' '}
              {request.endTime}
            </span>
            <span>•</span>
            <span>
              Assigned: {request.assignments?.length ?? 0} /{' '}
              {request.requiredEmployees}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onView(request)}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5EAF0] bg-white px-3 py-1 text-xs font-semibold text-[#182230] hover:bg-slate-50"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            View
          </button>



          <button
            type="button"
            onClick={() => onTimeline(request)}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5EAF0] bg-white px-3 py-1 text-xs font-semibold text-[#182230] hover:bg-slate-50"
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Timeline
          </button>

          {showApproveReject && (
            <>
              <button
                type="button"
                onClick={() => {
                  setActionError(null);
                  setConfirmAction('APPROVED');
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Approve
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionError(null);
                  setConfirmAction('REJECTED');
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reject
              </button>
            </>
          )}

          {showReturn && (
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setConfirmAction('RETURNED');
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Return to Supervisor
            </button>
          )}

          {extraActions}
        </div>
      </div>

      {confirmAction && (
        <div className="mt-3 space-y-2 rounded-lg border border-[#E5EAF0] bg-slate-50 p-3">
          <p className="text-xs font-semibold text-[#182230]">
            Confirm{' '}
            {confirmAction === 'APPROVED'
              ? 'Approval'
              : confirmAction === 'REJECTED'
                ? 'Rejection'
                : 'Return to Supervisor'}
          </p>
          {actionError && (
            <p className="text-xs text-[#D84B50]">{actionError}</p>
          )}
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder={
              confirmAction === 'APPROVED'
                ? 'Remarks (optional)'
                : 'Remarks (required)'
            }
            className="w-full rounded-lg border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setConfirmAction(null);
                setRemarks('');
                setActionError(null);
              }}
              className="rounded-lg border border-[#E5EAF0] bg-white px-3 py-1 text-xs font-semibold text-[#182230]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleConfirm()}
              className="rounded-lg bg-[#2563EB] px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
            >
              {submitting ? 'Submitting…' : 'Confirm'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
