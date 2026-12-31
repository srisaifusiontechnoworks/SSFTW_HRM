import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { X } from 'lucide-react';
import { leavesApi } from '../../api/leaves';
import type { WorkflowInstanceResponse } from '../../types/workflow';
import {
  WorkflowHistoryTimeline,
  type WorkflowTimelineErrorKind,
} from './WorkflowHistoryTimeline';

export interface LeaveWorkflowHistoryModalProps {
  leaveRequestId: string | null;
  onClose: () => void;
}

export const LeaveWorkflowHistoryModal: React.FC<
  LeaveWorkflowHistoryModalProps
> = ({ leaveRequestId, onClose }) => {
  const [workflow, setWorkflow] = useState<WorkflowInstanceResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<WorkflowTimelineErrorKind | null>(null);

  const loadWorkflow = useCallback(async (requestId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await leavesApi.getRequestWorkflow(requestId);
      setWorkflow(res.data);
    } catch (err: unknown) {
      setWorkflow(null);
      if (axios.isAxiosError(err)) {
        const status = err.response?.status;
        if (status === 403 || status === 401) {
          setError('unauthorized');
        } else if (status === 404) {
          setError('not_found');
        } else {
          setError('network');
        }
      } else {
        setError('network');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!leaveRequestId) {
      setWorkflow(null);
      setError(null);
      return;
    }
    void loadWorkflow(leaveRequestId);
  }, [leaveRequestId, loadWorkflow]);

  if (!leaveRequestId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workflow-history-modal-title"
    >
      <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
          <h2
            id="workflow-history-modal-title"
            className="text-base font-semibold text-slate-900"
          >
            Approval Workflow Timeline
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close workflow timeline"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <WorkflowHistoryTimeline
          workflow={workflow}
          loading={loading}
          error={error}
          onRetry={() => {
            if (leaveRequestId) {
              void loadWorkflow(leaveRequestId);
            }
          }}
        />
      </div>
    </div>
  );
};
