import { useCallback, useEffect, useMemo, useState } from 'react';
import { extractApiErrorMessage } from '../../../api/client';
import { overtimeApi, type OvertimeRequestRecord } from '../../../api/overtime';
import { EnterpriseCard } from '../../../components/ui/Card';
import { OvertimeRequestCard } from '../../../components/overtime/OvertimeRequestCard';
import { OvertimeRequestDetailModal } from '../../../components/overtime/OvertimeRequestDetailModal';
import { useAuth } from '../../../context/AuthContext';

export function EmployeeOvertimePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OvertimeRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReq, setSelectedReq] =
    useState<OvertimeRequestRecord | null>(null);
  const [modalMode, setModalMode] = useState<'details' | 'timeline'>('details');
  const [nowMs] = useState(() => Date.now());

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await overtimeApi.listRequests();
      setRequests(res.data);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load your OT assignments'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData();
  }, [authLoading, user, loadData]);

  const { totalCount, awaitingCount, verifiedCount, payrollReadyCount, upcomingApproved, otherRequests } =
    useMemo(() => {
      const total = requests.length;
      const awaiting = requests.filter(
        (r) =>
          r.status === 'PENDING_APPROVAL' ||
          r.status === 'RETURNED_TO_SUPERVISOR',
      ).length;
      const verified = requests.filter(
        (r) =>
          r.status === 'ATTENDANCE_VERIFIED' || r.status === 'PAYROLL_READY',
      ).length;
      const payrollReady = requests.filter(
        (r) => r.status === 'PAYROLL_READY',
      ).length;

      const upcoming = requests
        .filter((r) => {
          if (r.status !== 'APPROVED_AWAITING_ATTENDANCE') return false;
          const datePart = r.otDate.slice(0, 10);
          const startMs = Date.parse(`${datePart}T${r.startTime}:00`);
          let endMs = Date.parse(`${datePart}T${r.endTime}:00`);
          if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
            return datePart >= new Date(nowMs).toISOString().slice(0, 10);
          }
          if (endMs <= startMs) {
            endMs += 24 * 60 * 60 * 1000;
          }
          return endMs >= nowMs;
        })
        .sort((a, b) => a.otDate.localeCompare(b.otDate));

      const upcomingIds = new Set(upcoming.map((r) => r.id));
      const others = requests.filter((r) => !upcomingIds.has(r.id));

      return {
        totalCount: total,
        awaitingCount: awaiting,
        verifiedCount: verified,
        payrollReadyCount: payrollReady,
        upcomingApproved: upcoming,
        otherRequests: others,
      };
    }, [requests, nowMs]);

  if (authLoading) return <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>;
  if (!user) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#182230]">My Overtime</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          View your assigned Planned and Emergency OT shifts, attendance
          verification, and payroll readiness.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Total OT Requests
          </p>
          <p className="mt-1 text-2xl font-bold text-[#182230]">
            {loading ? '—' : totalCount}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Awaiting Approval
          </p>
          <p className="mt-1 text-2xl font-bold text-[#2563EB]">
            {loading ? '—' : awaitingCount}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">
            Attendance Verified
          </p>
          <p className="mt-1 text-2xl font-bold text-[#0F766E]">
            {loading ? '—' : verifiedCount}
          </p>
        </EnterpriseCard>
        <EnterpriseCard>
          <p className="text-xs font-semibold text-[#64748B]">Payroll Ready</p>
          <p className="mt-1 text-2xl font-bold text-[#0F766E]">
            {loading ? '—' : payrollReadyCount}
          </p>
        </EnterpriseCard>
      </div>

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Upcoming Approved OT ({upcomingApproved.length})
        </h2>
        {loading ? (
          <p className="py-6 text-center text-sm text-[#64748B]">Loading…</p>
        ) : upcomingApproved.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#64748B]">
            No upcoming executive-approved OT assignments.
          </p>
        ) : (
          <div className="space-y-3">
            {upcomingApproved.map((r) => (
              <OvertimeRequestCard
                key={r.id}
                request={r}
                userCategory={user.category}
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
            ))}
          </div>
        )}
      </EnterpriseCard>

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          My OT Requests ({otherRequests.length})
        </h2>
        {loading ? (
          <p className="py-6 text-center text-sm text-[#64748B]">Loading…</p>
        ) : otherRequests.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#64748B]">
            No other overtime requests found.
          </p>
        ) : (
          <div className="space-y-3">
            {otherRequests.map((r) => (
              <OvertimeRequestCard
                key={r.id}
                request={r}
                userCategory={user.category}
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
            ))}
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
