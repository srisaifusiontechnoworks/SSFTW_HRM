import { useCallback, useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import { extractApiErrorMessage } from '../../../api/client';
import {
  leavesApi,
  type AssignedPendingApprovalItem,
  type LeaveRequestRecord,
} from '../../../api/leaves';
import { SelfServiceLeaveSection } from '../../../components/leaves/SelfServiceLeaveSection';
import { EnterpriseCard } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { AssignedLeaveApprovalQueue } from '../../../components/workflow/AssignedLeaveApprovalQueue';
import { LeaveWorkflowHistoryModal } from '../../../components/workflow/LeaveWorkflowHistoryModal';
import { useLeaveMyData } from '../../../hooks/useLeaveMyData';

export function ManagerLeavePage() {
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

  const [tab, setTab] = useState<'approvals' | 'department' | 'my'>('approvals');
  const [pendingItems, setPendingItems] = useState<
    AssignedPendingApprovalItem[]
  >([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [deptRequests, setDeptRequests] = useState<LeaveRequestRecord[]>([]);
  const [deptLoading, setDeptLoading] = useState(false);
  const [deptError, setDeptError] = useState<string | null>(null);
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
        extractApiErrorMessage(err, 'Failed to load assigned leave approvals'),
      );
    } finally {
      setPendingLoading(false);
    }
  }, []);

  const loadDepartmentRequests = useCallback(async () => {
    setDeptLoading(true);
    setDeptError(null);
    try {
      const res = await leavesApi.listRequests();
      setDeptRequests(res.data);
    } catch (err) {
      setDeptError(
        extractApiErrorMessage(err, 'Failed to load department leave requests'),
      );
    } finally {
      setDeptLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    if (tab === 'approvals') {
      void loadPendingApprovals();
    } else if (tab === 'department') {
      void loadDepartmentRequests();
    }
  }, [authLoading, user, tab, loadPendingApprovals, loadDepartmentRequests]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#172B45]">
            Department Leave Management
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Review assigned Department Manager approvals, view department-scoped
            leave requests, and manage your own leave.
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
            onClick={() => setTab('department')}
            className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold transition ${
              tab === 'department'
                ? 'bg-[#172B45] text-white'
                : 'text-[#64748B] hover:text-[#172B45]'
            }`}
          >
            Department Requests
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
          title="Assigned Department Manager Approvals"
          emptyMessage="No leave requests are currently awaiting your Department Manager approval."
          expectedStage="DEPARTMENT_MANAGER"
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
      ) : tab === 'department' ? (
        <EnterpriseCard>
          <h2 className="mb-4 text-lg font-semibold text-[#172B45]">
            Department Leave Requests (Read-Only)
          </h2>

          {deptError && (
            <div className="mb-4 rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
              {deptError}
            </div>
          )}

          {deptLoading ? (
            <p className="py-8 text-center text-sm text-[#64748B]">
              Loading department leave requests...
            </p>
          ) : deptRequests.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#64748B]">
              No leave requests found in your department scope.
            </p>
          ) : (
            <div className="space-y-3">
              {deptRequests.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF1] p-4"
                >
                  <div>
                    <p className="text-base font-semibold text-[#172B45]">
                      {r.employee?.firstName} {r.employee?.lastName}{' '}
                      {r.employee?.employeeCode
                        ? `(${r.employee.employeeCode})`
                        : ''}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-[#64748B]">
                      <Calendar className="h-4 w-4" aria-hidden="true" />
                      {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)}
                    </p>
                    {r.reason && (
                      <p className="mt-1 text-xs text-[#64748B]">{r.reason}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <StatusBadge status={r.status} />
                    <button
                      type="button"
                      onClick={() => setWorkflowRequestId(r.id)}
                      className="min-h-[36px] rounded-lg border border-[#E5EAF1] bg-white px-3 py-1 text-xs font-semibold text-[#172B45] hover:bg-slate-50"
                    >
                      Timeline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </EnterpriseCard>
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
