import { useState } from 'react';
import { SelfServiceLeaveSection } from '../../../components/leaves/SelfServiceLeaveSection';
import { LeaveWorkflowHistoryModal } from '../../../components/workflow/LeaveWorkflowHistoryModal';
import { useLeaveMyData } from '../../../hooks/useLeaveMyData';

export function EmployeeLeavePage() {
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

  const [workflowRequestId, setWorkflowRequestId] = useState<string | null>(
    null,
  );

  if (authLoading) {
    return (
      <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>
    );
  }
  if (!user) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#182230]">My Leave</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          View your Casual Leave balance, apply for leave, and track approval
          workflows.
        </p>
      </div>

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

      <LeaveWorkflowHistoryModal
        leaveRequestId={workflowRequestId}
        onClose={() => setWorkflowRequestId(null)}
      />
    </div>
  );
}
