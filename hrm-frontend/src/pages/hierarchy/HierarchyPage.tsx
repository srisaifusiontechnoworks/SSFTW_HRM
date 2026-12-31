import { useEffect, useState } from 'react';
import { extractApiErrorMessage } from '../../api/client';
import {
  type EffectiveResponsibility,
  hierarchyApi,
  type SupervisorReassignmentRequestRecord,
} from '../../api/hierarchy';
import { useAuth } from '../../context/AuthContext';
import {
  type Department,
  type Designation,
  fetchDepartments,
  fetchDesignations,
} from '../../api/employees';

export function HierarchyPage() {
  const { user } = useAuth();
  const [responsibility, setResponsibility] = useState<EffectiveResponsibility | null>(null);
  const [requests, setRequests] = useState<SupervisorReassignmentRequestRecord[]>([]);
  const [rules, setRules] = useState<
    Array<{
      id: string;
      departmentId: string;
      childDesignationId: string;
      parentDesignationId: string | null;
      reportsToHr: boolean;
      isActive: boolean;
    }>
  >([]);
  const [ruleDeptId, setRuleDeptId] = useState('');
  const [ruleChildDesigId, setRuleChildDesigId] = useState('');
  const [ruleParentDesigId, setRuleParentDesigId] = useState('');
  const [ruleReportsToHr, setRuleReportsToHr] = useState(false);
  const [ruleSubmitting, setRuleSubmitting] = useState(false);
  const [rulePreview, setRulePreview] = useState<{
    ruleId: string;
    affectedEmployees: Array<{
      employeeId: string;
      employeeCode: string;
      name: string;
      status: 'VALID' | 'UNRESOLVED';
      reason: string;
    }>;
    hasUnresolved: boolean;
    snapshotHash: string;
  } | null>(null);
  const [ruleReason, setRuleReason] = useState('');
  const [rulePreviewLoading, setRulePreviewLoading] = useState(false);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [allDesignations, setAllDesignations] = useState<Designation[]>([]);
  const [deptDesignations, setDeptDesignations] = useState<Designation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [employeeId, setEmployeeId] = useState('');
  const [toSupervisorUserId, setToSupervisorUserId] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [resp, reqs] = await Promise.all([
        hierarchyApi.getResponsibility().catch(() => null),
        hierarchyApi.listReassignmentRequests().catch(() => []),
      ]);
      setResponsibility(resp);
      setRequests(Array.isArray(reqs) ? reqs : []);
      const ruleList = await hierarchyApi.listDesignationRules().catch(() => []);
      setRules(Array.isArray(ruleList) ? ruleList : []);
      const [depts, desigs] = await Promise.all([
        fetchDepartments().catch(() => []),
        fetchDesignations().catch(() => []),
      ]);
      setDepartments(Array.isArray(depts) ? depts : []);
      setAllDesignations(Array.isArray(desigs) ? desigs : []);
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, 'Failed to load hierarchy data'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    if (!ruleDeptId) {
      setDeptDesignations([]);
      setRuleChildDesigId('');
      setRuleParentDesigId('');
      return;
    }
    void fetchDesignations(ruleDeptId)
      .then((list) => {
        setDeptDesignations(Array.isArray(list) ? list : []);
      })
      .catch(() => setDeptDesignations([]));
  }, [ruleDeptId]);

  const canInitiate = ['PPC', 'MANAGER', 'HR'].includes(user?.category ?? '');

  const handleInitiate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setStatusMessage(null);
    try {
      await hierarchyApi.initiateReassignment({
        employeeId: employeeId.trim(),
        toSupervisorUserId: toSupervisorUserId.trim(),
        reason: reason.trim(),
      });
      setEmployeeId('');
      setToSupervisorUserId('');
      setReason('');
      setStatusMessage('Supervisor reassignment request submitted.');
      await loadData();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, 'Failed to submit reassignment request'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReview = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    let rejectionReason: string | undefined;
    if (decision === 'REJECTED') {
      const input = window.prompt('Enter rejection reason:');
      if (!input?.trim()) return;
      rejectionReason = input.trim();
    }
    setError(null);
    setStatusMessage(null);
    try {
      await hierarchyApi.reviewReassignment(id, { decision, rejectionReason });
      setStatusMessage(`Reassignment request ${decision.toLowerCase()}.`);
      await loadData();
    } catch (err: unknown) {
      setError(extractApiErrorMessage(err, 'Failed to review reassignment request'));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-zinc-900">Organisational Hierarchy</h1>
        <p className="text-sm text-zinc-600">
          View inherited Employee → Supervisor → PPC → Manager responsibility and manage Supervisor reassignments.
        </p>
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {statusMessage}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {responsibility && (
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
          <h2 className="text-sm font-semibold text-zinc-900">Inherited Responsibility</h2>
          <div className="mt-2 text-xs text-zinc-700">
            Role: <span className="font-medium">{responsibility.category}</span> • Supervisors:{' '}
            <span className="font-medium">{responsibility.supervisorUserIds.length}</span> •
            Employees: <span className="font-medium">{responsibility.employeeIds.length}</span>
          </div>
        </div>
      )}

      {canInitiate && (
        <form
          onSubmit={handleInitiate}
          className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-3"
        >
          <h2 className="text-sm font-semibold text-zinc-900">
            Initiate Supervisor Reassignment
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
            <input
              type="text"
              placeholder="Employee ID"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs"
              required
            />
            <input
              type="text"
              placeholder="Target Supervisor User ID"
              value={toSupervisorUserId}
              onChange={(e) => setToSupervisorUserId(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs"
              required
            />
            <input
              type="text"
              placeholder="Reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs"
              required
            />
            <button
              type="submit"
              disabled={submitting}
              className="rounded bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-zinc-200 bg-white shadow-xs">
        <div className="border-b border-zinc-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-900">Reassignment Requests</h2>
        </div>
        {loading ? (
          <div className="p-4 text-sm text-zinc-500">Loading reassignment requests...</div>
        ) : requests.length === 0 ? (
          <div className="p-4 text-sm text-zinc-500">No reassignment requests found.</div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {requests.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div>
                  <span className="font-medium text-zinc-900">
                    Emp {r.employeeId} → Sup {r.toSupervisorUserId}
                  </span>{' '}
                  • <span className="font-semibold">{r.status}</span>
                  <div className="text-zinc-500">
                    Reason: {r.reason}
                    {r.rejectionReason ? ` • Rejected: ${r.rejectionReason}` : ''}
                  </div>
                </div>
                {r.status.startsWith('PENDING_') && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleReview(r.id, 'APPROVED')}
                      className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReview(r.id, 'REJECTED')}
                      className="rounded bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-lg border border-[#E5EAF0] bg-white">
        <div className="border-b border-[#E5EAF0] px-4 py-3">
          <h2 className="text-sm font-semibold text-[#182230]">
            Designation Reporting Rules ({rules.length})
          </h2>
          <p className="text-xs text-[#64748B]">
            Configure formal reporting authorities and direct-HR positions by department
          </p>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!ruleDeptId.trim() || !ruleChildDesigId.trim()) return;
            setRuleSubmitting(true);
            setError(null);
            setStatusMessage(null);
            try {
              await hierarchyApi.createDesignationRule({
                departmentId: ruleDeptId.trim(),
                childDesignationId: ruleChildDesigId.trim(),
                parentDesignationId: ruleReportsToHr
                  ? null
                  : ruleParentDesigId.trim() || null,
                reportsToHr: ruleReportsToHr,
              });
              setRuleParentDesigId('');
              setStatusMessage('Designation reporting rule created.');
              await loadData();
            } catch (err: unknown) {
              setError(extractApiErrorMessage(err, 'Failed to create reporting rule'));
            } finally {
              setRuleSubmitting(false);
            }
          }}
          className="grid gap-3 border-b border-[#E5EAF0] bg-[#FAFAFA] p-4 sm:grid-cols-4"
        >
          <select
            value={ruleDeptId}
            onChange={(e) => {
              setRuleDeptId(e.target.value);
              setRuleChildDesigId('');
              setRuleParentDesigId('');
            }}
            className="rounded border border-[#E5EAF0] bg-white px-2.5 py-1.5 text-xs text-[#182230]"
          >
            <option value="">Select Department</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={ruleChildDesigId}
            disabled={!ruleDeptId}
            onChange={(e) => {
              setRuleChildDesigId(e.target.value);
              if (ruleParentDesigId === e.target.value) {
                setRuleParentDesigId('');
              }
            }}
            className="rounded border border-[#E5EAF0] bg-white px-2.5 py-1.5 text-xs text-[#182230] disabled:opacity-50"
          >
            <option value="">Select Child Designation</option>
            {deptDesignations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            disabled={ruleReportsToHr || !ruleDeptId}
            value={ruleParentDesigId}
            onChange={(e) => setRuleParentDesigId(e.target.value)}
            className="rounded border border-[#E5EAF0] bg-white px-2.5 py-1.5 text-xs text-[#182230] disabled:opacity-50"
          >
            <option value="">Select Parent Designation</option>
            {deptDesignations
              .filter((d) => d.id !== ruleChildDesigId)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-[#182230]">
              <input
                type="checkbox"
                checked={ruleReportsToHr}
                onChange={(e) => setRuleReportsToHr(e.target.checked)}
              />
              Direct HR
            </label>
            <button
              type="submit"
              disabled={ruleSubmitting}
              className="rounded bg-[#182230] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#182230]/90 disabled:opacity-50"
            >
              {ruleSubmitting ? 'Saving...' : 'Add Rule'}
            </button>
          </div>
        </form>

        {rules.length === 0 ? (
          <div className="px-4 py-6 text-xs text-[#64748B]">
            No designation reporting rules configured yet.
          </div>
        ) : (
          <div className="divide-y divide-[#E5EAF0]">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div>
                  <span className="font-medium text-[#182230]">
                    {departments.find((d) => d.id === rule.departmentId)?.name ??
                      rule.departmentId}{' '}
                    •{' '}
                    {allDesignations.find((d) => d.id === rule.childDesignationId)
                      ?.name ?? rule.childDesignationId}
                  </span>{' '}
                  →{' '}
                  <span className="font-semibold text-[#182230]">
                    {rule.reportsToHr
                      ? 'Direct HR'
                      : (allDesignations.find(
                          (d) => d.id === rule.parentDesignationId,
                        )?.name ??
                        rule.parentDesignationId ??
                        '—')}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={rulePreviewLoading}
                  onClick={async () => {
                    if (!rule.isActive) {
                      await hierarchyApi.toggleDesignationRule(rule.id, true);
                      await loadData();
                      return;
                    }
                    setRulePreviewLoading(true);
                    setError(null);
                    try {
                      const preview = await hierarchyApi.previewRuleImpact(
                        rule.id,
                        false,
                      );
                      setRuleReason('');
                      setRulePreview(preview);
                    } catch (err: unknown) {
                      setError(
                        extractApiErrorMessage(
                          err,
                          'Failed to preview rule impact',
                        ),
                      );
                    } finally {
                      setRulePreviewLoading(false);
                    }
                  }}
                  className={`rounded px-2.5 py-1 text-xs font-semibold ${
                    rule.isActive
                      ? 'bg-[#16A34A]/10 text-[#16A34A]'
                      : 'bg-[#64748B]/10 text-[#64748B]'
                  }`}
                >
                  {rule.isActive ? 'Active' : 'Inactive'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {rulePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-lg border border-[#E5EAF0] bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-[#182230]">
              Confirm Rule Deactivation
            </h3>
            <p className="mt-1 text-xs text-[#64748B]">
              Affected employees: {rulePreview.affectedEmployees.length}
            </p>
            {rulePreview.affectedEmployees.length > 0 && (
              <div className="mt-3 max-h-40 overflow-y-auto rounded border border-[#E5EAF0] p-2 text-xs">
                {rulePreview.affectedEmployees.map((emp) => (
                  <div
                    key={emp.employeeId}
                    className="flex items-center justify-between py-1"
                  >
                    <span className="font-medium text-[#182230]">
                      {emp.employeeCode} — {emp.name}
                    </span>
                    <span className="rounded bg-[#DC2626]/10 px-2 py-0.5 font-semibold text-[#DC2626]">
                      {emp.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {rulePreview.hasUnresolved && (
              <p className="mt-2 text-xs text-[#DC2626]">
                Cannot deactivate while unresolved employees depend on this rule.
              </p>
            )}
            <textarea
              value={ruleReason}
              onChange={(e) => setRuleReason(e.target.value)}
              rows={2}
              placeholder="Mandatory reason for deactivating rule..."
              className="mt-3 w-full rounded border border-[#E5EAF0] p-2 text-xs text-[#182230]"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRulePreview(null)}
                className="rounded border border-[#E5EAF0] px-3 py-1.5 text-xs font-medium text-[#64748B]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={rulePreview.hasUnresolved || !ruleReason.trim()}
                onClick={async () => {
                  try {
                    await hierarchyApi.toggleDesignationRule(
                      rulePreview.ruleId,
                      false,
                      ruleReason.trim(),
                      rulePreview.snapshotHash,
                    );
                    setRulePreview(null);
                    setStatusMessage('Designation reporting rule deactivated.');
                    await loadData();
                  } catch (err: unknown) {
                    setError(
                      extractApiErrorMessage(err, 'Failed to deactivate rule'),
                    );
                  }
                }}
                className="rounded bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Confirm Deactivation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default HierarchyPage;
