import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Clock } from 'lucide-react';
import { extractApiErrorMessage } from '../../api/client';
import {
  overtimeApi,
  type OvertimeRateRecord,
  type OvertimeRequestRecord,
} from '../../api/overtime';
import { EnterpriseCard } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { OvertimeRequestDetailModal } from '../../components/overtime/OvertimeRequestDetailModal';
import { useAuth } from '../../context/AuthContext';

export function OvertimePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OvertimeRequestRecord[]>([]);
  const [rates, setRates] = useState<OvertimeRateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReq, setSelectedReq] =
    useState<OvertimeRequestRecord | null>(null);

  const [rateMultiplier, setRateMultiplier] = useState('1.5');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [rateReason, setRateReason] = useState('');

  const [jobName, setJobName] = useState('');
  const [workDescription, setWorkDescription] = useState('');
  const [jobCode, setJobCode] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [otReason, setOtReason] = useState('');
  const [requiredEmployees, setRequiredEmployees] = useState('1');
  const [otDate, setOtDate] = useState('');
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('20:00');
  const [supervisorUserId, setSupervisorUserId] = useState('');
  const [employeeIdsInput, setEmployeeIdsInput] = useState('');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const reqRes = await overtimeApi.listRequests();
      setRequests(reqRes.data);
      if (['HR', 'CEO', 'CIO'].includes(user.category)) {
        const rateRes = await overtimeApi.listRates();
        setRates(rateRes.data);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load overtime requests'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadData();
  }, [authLoading, user, loadData]);

  const handleProposeRate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await overtimeApi.proposeRate({
        rateMultiplier: Number(rateMultiplier),
        effectiveFrom,
        reason: rateReason,
      });
      setRateReason('');
      void loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to propose OT rate'));
    }
  };

  const handleCreatePlanned = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await overtimeApi.createPlanned({
        jobName,
        workDescription,
        jobCode: jobCode || undefined,
        departmentId,
        reason: otReason,
        requiredEmployees: Number(requiredEmployees),
        otDate,
        startTime,
        endTime,
        supervisorUserId,
      });
      setJobName('');
      setWorkDescription('');
      setOtReason('');
      void loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to create Planned OT'));
    }
  };

  const handleCreateEmergency = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const employeeIds = employeeIdsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await overtimeApi.createEmergency({
        jobName,
        workDescription,
        jobCode: jobCode || undefined,
        departmentId,
        reason: otReason,
        otDate,
        startTime,
        endTime,
        employeeIds,
      });
      setJobName('');
      setWorkDescription('');
      setOtReason('');
      setEmployeeIdsInput('');
      void loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to create Emergency OT'));
    }
  };

  if (authLoading) {
    return (
      <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>
    );
  }
  if (!user) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#182230]">
          Overtime Management
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Role-scoped Planned &amp; Emergency OT workflows, attendance
          verification, and rate governance.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-sm text-[#D84B50]">
          {error}
        </div>
      )}

      {(user.category === 'PPC' || user.category === 'SUPERVISOR') && (
        <EnterpriseCard>
          <h2 className="mb-4 text-lg font-semibold text-[#182230]">
            {user.category === 'PPC'
              ? 'Create Planned OT Requirement'
              : 'Create Emergency OT Request'}
          </h2>
          <form
            onSubmit={
              user.category === 'PPC'
                ? handleCreatePlanned
                : handleCreateEmergency
            }
            className="grid gap-3 sm:grid-cols-2"
          >
            <input
              type="text"
              required
              value={jobName}
              onChange={(e) => setJobName(e.target.value)}
              placeholder="Job / Work Name"
              className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={jobCode}
              onChange={(e) => setJobCode(e.target.value)}
              placeholder="Job Code (optional)"
              className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              placeholder="Department ID"
              className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
            <input
              type="date"
              required
              value={otDate}
              onChange={(e) => setOtDate(e.target.value)}
              className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
            <input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
            />
            {user.category === 'PPC' ? (
              <>
                <input
                  type="number"
                  min={1}
                  required
                  value={requiredEmployees}
                  onChange={(e) => setRequiredEmployees(e.target.value)}
                  placeholder="Required Employees"
                  className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  value={supervisorUserId}
                  onChange={(e) => setSupervisorUserId(e.target.value)}
                  placeholder="Assigned Supervisor User ID"
                  className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
                />
              </>
            ) : (
              <input
                type="text"
                required
                value={employeeIdsInput}
                onChange={(e) => setEmployeeIdsInput(e.target.value)}
                placeholder="Employee IDs (comma-separated)"
                className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm sm:col-span-2"
              />
            )}
            <input
              type="text"
              required
              value={workDescription}
              onChange={(e) => setWorkDescription(e.target.value)}
              placeholder="Work Description"
              className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              type="text"
              required
              value={otReason}
              onChange={(e) => setOtReason(e.target.value)}
              placeholder="Reason for OT"
              className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm sm:col-span-2"
            />
            <button
              type="submit"
              className="rounded-[10px] bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white sm:col-span-2 sm:w-fit"
            >
              {user.category === 'PPC'
                ? 'Create Planned OT'
                : 'Submit Emergency OT'}
            </button>
          </form>
        </EnterpriseCard>
      )}

      <EnterpriseCard>
        <h2 className="mb-4 text-lg font-semibold text-[#182230]">
          Overtime Requests ({requests.length})
        </h2>
        {loading ? (
          <p className="py-6 text-center text-sm text-[#64748B]">
            Loading overtime requests...
          </p>
        ) : requests.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#64748B]">
            No overtime requests found for your role scope.
          </p>
        ) : (
          <div className="space-y-3">
            {requests.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5EAF0] p-4"
              >
                <div>
                  <p className="text-base font-semibold text-[#182230]">
                    {r.jobName}{' '}
                    <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {r.type}
                    </span>
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-[#64748B]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {r.otDate.slice(0, 10)} • {r.startTime} → {r.endTime} •
                    Assigned: {r.assignments?.length ?? 0}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.status} />
                  <button
                    type="button"
                    onClick={() => setSelectedReq(r)}
                    className="min-h-[36px] rounded-lg border border-[#E5EAF0] bg-white px-3 py-1 text-xs font-semibold text-[#182230] hover:bg-slate-50"
                  >
                    Details
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </EnterpriseCard>

      {['HR', 'CEO', 'CIO'].includes(user.category) && (
        <EnterpriseCard>
          <h2 className="mb-4 text-lg font-semibold text-[#182230]">
            Overtime Rate Configuration
          </h2>
          {user.category === 'HR' && (
            <form
              onSubmit={handleProposeRate}
              className="mb-4 grid gap-3 sm:grid-cols-3"
            >
              <input
                type="number"
                step="0.1"
                required
                value={rateMultiplier}
                onChange={(e) => setRateMultiplier(e.target.value)}
                placeholder="Multiplier"
                className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
              />
              <input
                type="date"
                required
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={rateReason}
                onChange={(e) => setRateReason(e.target.value)}
                placeholder="Reason for rate proposal"
                className="rounded-[10px] border border-[#E5EAF0] px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-[10px] bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white sm:col-span-3 sm:w-fit"
              >
                Propose Rate Change
              </button>
            </form>
          )}
          <div className="space-y-2">
            {rates.map((rt) => (
              <div
                key={rt.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5EAF0] px-3.5 py-2.5 text-xs"
              >
                <span>
                  Multiplier: <strong>{Number(rt.rateMultiplier)}x</strong> •
                  Effective: {rt.effectiveFrom.slice(0, 10)} • {rt.reason}
                </span>
                <div className="flex items-center gap-2">
                  <StatusBadge status={rt.status} />
                  {['CEO', 'CIO'].includes(user.category) &&
                    rt.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() =>
                          void overtimeApi
                            .reviewRate(rt.id, 'APPROVED')
                            .then(() => loadData())
                        }
                        className="rounded bg-[#0F766E] px-2.5 py-1 text-white"
                      >
                        Approve
                      </button>
                    )}
                </div>
              </div>
            ))}
          </div>
        </EnterpriseCard>
      )}

      <OvertimeRequestDetailModal
        request={selectedReq}
        userCategory={user.category}
        onClose={() => setSelectedReq(null)}
        onUpdated={() => void loadData()}
      />
    </div>
  );
}
