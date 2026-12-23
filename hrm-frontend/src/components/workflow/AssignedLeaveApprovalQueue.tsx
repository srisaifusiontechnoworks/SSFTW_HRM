import React, { useState, type FormEvent } from 'react';
import { Calendar, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { extractApiErrorMessage } from '../../api/client';
import {
  leavesApi,
  type AssignedPendingApprovalItem,
  type ReviewDecision,
} from '../../api/leaves';
import { EnterpriseCard } from '../ui/Card';
import { StatusBadge } from '../ui/StatusBadge';

export interface AssignedLeaveApprovalQueueProps {
  title: string;
  emptyMessage: string;
  expectedStage: 'SUPERVISOR' | 'PPC' | 'DEPARTMENT_MANAGER';
  items: AssignedPendingApprovalItem[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onViewTimeline: (leaveRequestId: string) => void;
  onActionSuccess: (message: string) => void;
}

const STAGE_LABELS: Record<string, string> = {
  SUPERVISOR: 'Supervisor Stage',
  PPC: 'PPC Stage',
  DEPARTMENT_MANAGER: 'Department Manager Stage',
};

export const AssignedLeaveApprovalQueue: React.FC<
  AssignedLeaveApprovalQueueProps
> = ({
  title,
  emptyMessage,
  expectedStage,
  items,
  loading,
  error,
  onRetry,
  onViewTimeline,
  onActionSuccess,
}) => {
  const [modal, setModal] = useState<{
    item: AssignedPendingApprovalItem;
    decision: ReviewDecision;
  } | null>(null);
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    if (modal.decision === 'REJECTED' && !remarks.trim()) {
      setActionError('Rejection remarks are required.');
      return;
    }

    setSubmitting(true);
    setActionError(null);
    try {
      await leavesApi.actOnAssignedWorkflowStep(
        modal.item.leaveRequest.id,
        modal.decision,
        remarks.trim() || undefined,
      );
      const verb = modal.decision === 'APPROVED' ? 'approved' : 'rejected';
      setModal(null);
      setRemarks('');
      onActionSuccess(`Leave request ${verb} successfully.`);
    } catch (err) {
      setActionError(
        extractApiErrorMessage(
          err,
          'Unable to process this workflow action. The request may have already been updated.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <EnterpriseCard>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-[#172B45]">{title}</h2>
        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1 text-xs font-semibold text-[#172B45] hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-[#64748B]">
          Loading assigned approvals...
        </p>
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#64748B]">
          {emptyMessage}
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const r = item.leaveRequest;
            const isExpectedStage = item.stageType === expectedStage;
            const stageLabel =
              STAGE_LABELS[item.stageType] ?? item.stageType.replace(/_/g, ' ');

            return (
              <div
                key={item.stepId}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF1] p-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-base font-semibold text-[#172B45]">
                      {r.employee?.firstName} {r.employee?.lastName}{' '}
                      {r.employee?.employeeCode
                        ? `(${r.employee.employeeCode})`
                        : ''}
                    </p>
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      {stageLabel}
                    </span>
                  </div>

                  {r.employee?.department?.name && (
                    <p className="text-xs text-[#64748B]">
                      Department: {r.employee.department.name}
                    </p>
                  )}

                  <p className="flex items-center gap-1.5 text-sm text-[#64748B]">
                    <Calendar className="h-4 w-4" aria-hidden="true" />
                    {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)} •{' '}
                    {Number(r.totalDays)} day(s) (CL: {Number(r.clDays)}, LOP:{' '}
                    {Number(r.lopDays)})
                  </p>

                  {r.reason && (
                    <p className="text-xs text-[#64748B]">Reason: {r.reason}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={r.status} />
                  <button
                    type="button"
                    onClick={() => onViewTimeline(r.id)}
                    className="min-h-[40px] rounded-xl border border-[#E5EAF1] bg-white px-3.5 py-2 text-xs font-semibold text-[#172B45] hover:bg-slate-50"
                  >
                    Timeline
                  </button>
                  {isExpectedStage && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setRemarks('');
                          setModal({ item, decision: 'APPROVED' });
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#27996B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F7C56]"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setRemarks('');
                          setModal({ item, decision: 'REJECTED' });
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C]"
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-[#172B45]">
              {modal.decision === 'APPROVED'
                ? 'Confirm Stage Approval'
                : 'Confirm Stage Rejection'}
            </h3>
            <p className="mt-1 text-xs text-[#64748B]">
              {modal.item.leaveRequest.employee?.firstName}{' '}
              {modal.item.leaveRequest.employee?.lastName} •{' '}
              {modal.item.leaveRequest.startDate.slice(0, 10)} →{' '}
              {modal.item.leaveRequest.endDate.slice(0, 10)}
            </p>

            {actionError && (
              <div className="mt-3 rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-xs text-[#D84B50]">
                {actionError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#172B45]">
                  Remarks{' '}
                  {modal.decision === 'REJECTED' ? '(required)' : '(optional)'}
                </label>
                <textarea
                  rows={3}
                  required={modal.decision === 'REJECTED'}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder={
                    modal.decision === 'REJECTED'
                      ? 'Enter reason for rejection'
                      : 'Optional approval remarks'
                  }
                  className="w-full rounded-xl border border-[#E5EAF1] p-3 text-sm focus:border-[#356DF3] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setModal(null)}
                  className="min-h-[40px] rounded-xl border border-[#E5EAF1] px-4 text-sm font-semibold text-[#172B45] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    (modal.decision === 'REJECTED' && !remarks.trim())
                  }
                  className={`min-h-[40px] rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50 ${
                    modal.decision === 'APPROVED'
                      ? 'bg-[#27996B] hover:bg-[#1F7C56]'
                      : 'bg-[#DC2626] hover:bg-[#B91C1C]'
                  }`}
                >
                  {submitting
                    ? 'Submitting...'
                    : modal.decision === 'APPROVED'
                      ? 'Confirm Approval'
                      : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </EnterpriseCard>
  );
};
