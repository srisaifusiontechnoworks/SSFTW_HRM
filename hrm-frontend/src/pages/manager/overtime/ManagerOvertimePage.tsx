import { useCallback, useEffect, useState } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import { overtimeApi, type OvertimeRequestRecord } from '../../../api/overtime';
import { EnterpriseCard } from '../../../components/ui/Card';
import { OvertimeRequestCard } from '../../../components/overtime/OvertimeRequestCard';
import { OvertimeRequestDetailModal } from '../../../components/overtime/OvertimeRequestDetailModal';
import { useAuth } from '../../../context/AuthContext';

export function ManagerOvertimePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OvertimeRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReq, setSelectedReq] =
    useState<OvertimeRequestRecord | null>(null);
  const [modalMode, setModalMode] = useState<'details' | 'timeline'>('details');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await overtimeApi.listRequests();
      setRequests(res.data);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load department OT requests'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData();
  }, [authLoading, user, loadData]);

  if (authLoading) return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  if (!user) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#182230]">
          Department Overtime Management
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Review and approve OT requests within your authorized department scope.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Department OT Requests ({requests.length})
        </h2>
        {loading ? (
          <p className="py-6 text-center text-sm text-[#64748B]">Loading…</p>
        ) : requests.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#64748B]">
            No OT requests found in your department scope.
          </p>
        ) : (
          <div className="space-y-3">
            {requests.map((r) => {
              const isManagerStage =
                r.status === 'PENDING_APPROVAL' &&
                r.currentWorkflowStage === 'DEPARTMENT_MANAGER';
              return (
                <OvertimeRequestCard
                  key={r.id}
                  request={r}
                  userCategory={user.category}
                  canApproveReject={isManagerStage}
                  canReturn={isManagerStage}
                  canEdit={isManagerStage}
                  onView={(req) => {
                    setModalMode('details');
                    setSelectedReq(req);
                  }}
                  onTimeline={(req) => {
                    setModalMode('timeline');
                    setSelectedReq(req);
                  }}
                  onUpdated={() => void loadData()}
                />
              );
            })}
          </div>
        )}
      </EnterpriseCard>

      <OvertimeRequestDetailModal
        request={selectedReq}
        userCategory={user.category}
        mode={modalMode}
        onClose={() => setSelectedReq(null)}
        onUpdated={() => void loadData()}
      />
    </div>
  );
}
