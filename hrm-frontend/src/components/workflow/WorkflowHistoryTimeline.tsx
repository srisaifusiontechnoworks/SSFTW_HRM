import React from 'react';
import {
  CheckCircle2,
  Clock,
  XCircle,
  SkipForward,
  AlertCircle,
  RefreshCw,
  ShieldAlert,
  FileQuestion,
} from 'lucide-react';
import type {
  WorkflowInstanceResponse,
  WorkflowStepDto,
} from '../../types/workflow';

export type WorkflowTimelineErrorKind =
  | 'unauthorized'
  | 'not_found'
  | 'network';

export interface WorkflowHistoryTimelineProps {
  workflow: WorkflowInstanceResponse | null;
  loading?: boolean;
  error?: WorkflowTimelineErrorKind | null;
  onRetry?: () => void;
  formatTimestamp?: (iso: string) => string;
}

const STAGE_LABELS: Record<string, string> = {
  SUPERVISOR: 'Supervisor Review',
  PPC: 'PPC Review',
  DEPARTMENT_MANAGER: 'Department Manager Review',
  HR: 'HR Review',
  EXECUTIVE: 'Executive Approval (CEO / CIO)',
};

function defaultFormatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStageLabel(stageType: string): string {
  return STAGE_LABELS[stageType] ?? stageType.replace(/_/g, ' ');
}

function getStepBadge(
  step: WorkflowStepDto,
  isCurrent: boolean,
): {
  label: string;
  className: string;
  icon: React.ReactNode;
} {
  switch (step.status) {
    case 'APPROVED':
      return {
        label: 'Approved',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />,
      };
    case 'REJECTED':
      return {
        label: 'Rejected',
        className: 'bg-rose-50 text-rose-700 border-rose-200',
        icon: <XCircle className="h-4 w-4 text-rose-600" aria-hidden="true" />,
      };
    case 'SKIPPED':
      return {
        label: 'Skipped',
        className: 'bg-slate-100 text-slate-600 border-slate-200',
        icon: <SkipForward className="h-4 w-4 text-slate-500" aria-hidden="true" />,
      };
    case 'CANCELLED':
      return {
        label: 'Cancelled',
        className: 'bg-slate-100 text-slate-600 border-slate-200',
        icon: <XCircle className="h-4 w-4 text-slate-500" aria-hidden="true" />,
      };
    case 'PENDING':
    default:
      return {
        label: isCurrent ? 'Current Pending Stage' : 'Pending',
        className: isCurrent
          ? 'bg-amber-50 text-amber-800 border-amber-300'
          : 'bg-slate-50 text-slate-600 border-slate-200',
        icon: (
          <Clock
            className={`h-4 w-4 ${isCurrent ? 'text-amber-600' : 'text-slate-400'}`}
            aria-hidden="true"
          />
        ),
      };
  }
}

function getWorkflowStatusBanner(status: string): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'APPROVED':
      return {
        label: 'Workflow Approved',
        className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'REJECTED':
      return {
        label: 'Workflow Rejected',
        className: 'bg-rose-50 text-rose-800 border-rose-200',
      };
    case 'CANCELLED':
      return {
        label: 'Workflow Cancelled',
        className: 'bg-slate-100 text-slate-700 border-slate-200',
      };
    case 'PENDING':
    default:
      return {
        label: 'In Progress',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
  }
}

export const WorkflowHistoryTimeline: React.FC<WorkflowHistoryTimelineProps> = ({
  workflow,
  loading = false,
  error = null,
  onRetry,
  formatTimestamp = defaultFormatTimestamp,
}) => {
  if (loading) {
    return (
      <div className="space-y-3 py-4" role="status" aria-live="polite">
        <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
        <div className="h-16 w-full animate-pulse rounded-lg bg-slate-100" />
        <div className="h-16 w-full animate-pulse rounded-lg bg-slate-100" />
        <p className="text-xs text-slate-500">Loading approval timeline...</p>
      </div>
    );
  }

  if (error === 'unauthorized') {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
        <div>
          <p className="font-medium">Access restricted</p>
          <p className="mt-0.5 text-xs text-amber-800">
            You are not authorized to view the approval timeline for this request.
          </p>
        </div>
      </div>
    );
  }

  if (error === 'not_found') {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <FileQuestion className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
        <div>
          <p className="font-medium">Workflow not found</p>
          <p className="mt-0.5 text-xs text-slate-600">
            No approval workflow record was found for this request.
          </p>
        </div>
      </div>
    );
  }

  if (error === 'network') {
    return (
      <div className="flex items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
          <div>
            <p className="font-medium">Unable to load approval timeline</p>
            <p className="mt-0.5 text-xs text-rose-800">
              A network or server error occurred. Please try again.
            </p>
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-rose-300 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        )}
      </div>
    );
  }

  if (!workflow || workflow.steps.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center text-sm text-slate-600">
        No approval stages have been recorded yet.
      </div>
    );
  }

  const orderedSteps = [...workflow.steps].sort(
    (a, b) => a.stepOrder - b.stepOrder,
  );
  const banner = getWorkflowStatusBanner(workflow.status);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${banner.className}`}
        >
          {banner.label}
        </span>
        {workflow.completedAt && (
          <span className="text-xs text-slate-500">
            Completed: {formatTimestamp(workflow.completedAt)}
          </span>
        )}
      </div>

      <ol className="space-y-3" aria-label="Approval workflow stages">
        {orderedSteps.map((step) => {
          const isCurrent =
            workflow.status === 'PENDING' &&
            step.status === 'PENDING' &&
            workflow.currentStepOrder === step.stepOrder;
          const badge = getStepBadge(step, isCurrent);
          const stageHistory = workflow.history.filter(
            (h) => h.stepOrder === step.stepOrder,
          );

          return (
            <li
              key={step.id}
              className={`rounded-lg border p-3.5 ${
                isCurrent
                  ? 'border-amber-300 bg-amber-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                    {step.stepOrder}
                  </span>
                  <span className="text-sm font-medium text-slate-900">
                    {getStageLabel(step.stageType)}
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                >
                  {badge.icon}
                  {badge.label}
                </span>
              </div>

              <div className="mt-2 space-y-1 pl-8 text-xs text-slate-600">
                {step.assignedRoleCategory && (
                  <p>
                    <span className="font-medium text-slate-700">Role:</span>{' '}
                    {step.assignedRoleCategory}
                  </p>
                )}
                {step.status === 'SKIPPED' && step.skipReason && (
                  <p>
                    <span className="font-medium text-slate-700">Skip reason:</span>{' '}
                    {step.skipReason.replace(/_/g, ' ')}
                  </p>
                )}
                {step.actedAt && (
                  <p>
                    <span className="font-medium text-slate-700">Action time:</span>{' '}
                    {formatTimestamp(step.actedAt)}
                  </p>
                )}
                {step.comments && (
                  <p className="rounded bg-slate-50 px-2.5 py-1.5 text-slate-700">
                    <span className="font-medium">Remarks:</span> {step.comments}
                  </p>
                )}
                {stageHistory.length > 0 && (
                  <div className="pt-1 text-[11px] text-slate-500">
                    {stageHistory.map((h) => (
                      <p key={h.id}>
                        {h.action}
                        {h.actorCategory ? ` (${h.actorCategory})` : ''} •{' '}
                        {formatTimestamp(h.createdAt)}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
