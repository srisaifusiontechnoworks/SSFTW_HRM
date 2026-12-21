import { useCallback, useEffect, useState } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import {
  leavesApi,
  type AssignedPendingApprovalItem,
} from '../../../api/leaves';
import { SelfServiceLeaveSection } from '../../../components/leaves/SelfServiceLeaveSection';
import { AssignedLeaveApprovalQueue } from '../../../components/workflow/AssignedLeaveApprovalQueue';
import { LeaveWorkflowHistoryModal } from '../../../components/workflow/LeaveWorkflowHistoryModal';
import { useLeaveMyData } from '../../../hooks/useLeaveMyData';

export function PPCLeavePage() {
  const {
    user,
    authLoading,
    balance,
    selectedMonthLabel,
    selectedMonthValue,
    balanceLoading,
    balanceError,
    myRequests,
    myHistory,
    loading: myLoading,
    submitting: mySubmitting,
    message: myMessage,
    error: myError,
    handleMonthStep,
    handleMonthInputChange,
    applyLeave,
    requestCancellation,
  } = useLeaveMyData();

  const [tab, setTab] = useState<'approvals' | 'my'>('approvals');
  const [pendingItems, setPendingItems] = useState<
    AssignedPendingApprovalItem[]
  >([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [workflowRequestId, setWorkflowRequestId] = useState<string | null>(
    null,
  );

  const loadPendingApprovals = useCallback(async () => {
    setPendingLoading(true);
    setPendingError(null);
    try {
      const res = await leavesApi.getMyPendingApprovals();
      setPendingItems(res.data);
    } catch (err) {
      setPendingError(
        extractApiErrorMessage(err, 'Failed to load assigned PPC approvals'),
      );
    } finally {
      setPendingLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    if (tab === 'approvals') {
      void loadPendingApprovals();
    }
  }, [authLoading, user, tab, loadPendingApprovals]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#172B45]">
            PPC Leave &amp; Workflow
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Review assigned Production PPC leave approvals and manage your own
            leave balance.
          </p>
        </div>

        <div className="flex gap-2 rounded-xl border border-[#E5EAF1] bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('approvals')}
            className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold transition ${
              tab === 'approvals'
                ? 'bg-[#172B45] text-white'
                : 'text-[#64748B] hover:text-[#172B45]'
            }`}
          >
            Pending Approvals
          </button>
          <button
            type="button"
            onClick={() => setTab('my')}
            className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold transition ${
              tab === 'my'
                ? 'bg-[#172B45] text-white'
                : 'text-[#64748B] hover:text-[#172B45]'
            }`}
          >
            My Leave
          </button>
        </div>
      </div>

      {actionMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {actionMessage}
        </div>
      )}

      {tab === 'approvals' ? (
        <AssignedLeaveApprovalQueue
          title="Assigned PPC Leave Approvals"
          emptyMessage="No Production leave requests are currently awaiting your PPC approval."
          expectedStage="PPC"
          items={pendingItems}
          loading={pendingLoading}
          error={pendingError}
          onRetry={() => void loadPendingApprovals()}
          onViewTimeline={(id) => setWorkflowRequestId(id)}
          onActionSuccess={(msg) => {
            setActionMessage(msg);
            void loadPendingApprovals();
          }}
        />
      ) : (
        <SelfServiceLeaveSection
          balance={balance}
          selectedMonthLabel={selectedMonthLabel}
          selectedMonthValue={selectedMonthValue}
          balanceLoading={balanceLoading}
          balanceError={balanceError}
          myRequests={myRequests}
          myHistory={myHistory}
          loading={myLoading}
          submitting={mySubmitting}
          message={myMessage}
          error={myError}
          onMonthStep={handleMonthStep}
          onMonthInputChange={handleMonthInputChange}
          onApplyLeave={applyLeave}
          onRequestCancellation={requestCancellation}
          onViewTimeline={(id) => setWorkflowRequestId(id)}
        />
      )}

      <LeaveWorkflowHistoryModal
        leaveRequestId={workflowRequestId}
        onClose={() => setWorkflowRequestId(null)}
      />
    </div>
  );
}
