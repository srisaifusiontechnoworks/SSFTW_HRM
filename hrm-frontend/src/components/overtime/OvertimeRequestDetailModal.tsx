import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { extractApiErrorMessage } from '../../api/client';
import { overtimeApi, type OvertimeRequestRecord } from '../../api/overtime';
import { WorkflowHistoryTimeline } from '../workflow/WorkflowHistoryTimeline';

export interface OvertimeRequestDetailModalProps {
  request: OvertimeRequestRecord | null;
  userCategory: string;
  mode?: 'details' | 'timeline';
  onClose: () => void;
  onUpdated: () => void;
}

export const OvertimeRequestDetailModal: React.FC<
  OvertimeRequestDetailModalProps
> = ({ request, userCategory, mode = 'details', onClose, onUpdated }) => {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingEmployees, setEditingEmployees] = useState(false);
  const [selectedEditEmpIds, setSelectedEditEmpIds] = useState<string[]>([]);
  const [eligibleEditEmps, setEligibleEditEmps] = useState<
    Array<{
      id: string;
      employeeCode: string;
      firstName: string;
      lastName: string;
    }>
  >([]);
  const [editEmpsLoading, setEditEmpsLoading] = useState(false);
  const [editReason, setEditReason] = useState('');
  const [timeline, setTimeline] = useState<
    Awaited<ReturnType<typeof overtimeApi.getWorkflowTimeline>>['data'] | null
  >(null);
  const [timelineLoading, setTimelineLoading] = useState(false);

  useEffect(() => {
    if (!request) {
      setTimeline(null);
      return;
    }
    let cancelled = false;
    setTimelineLoading(true);
    void overtimeApi
      .getWorkflowTimeline(request.id)
      .then((res) => {
        if (!cancelled) setTimeline(res.data);
      })
      .catch(() => {
        if (!cancelled) setTimeline(null);
      })
      .finally(() => {
        if (!cancelled) setTimelineLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [request]);

  if (!request) return null;

  const stageMatchesCategory =
    !request.currentWorkflowStage ||
    (userCategory === 'PPC' && request.currentWorkflowStage === 'PPC') ||
    (userCategory === 'MANAGER' &&
      request.currentWorkflowStage === 'DEPARTMENT_MANAGER') ||
    (userCategory === 'HR' && request.currentWorkflowStage === 'HR') ||
    ((userCategory === 'CEO' || userCategory === 'CIO') &&
      request.currentWorkflowStage === 'EXECUTIVE');

  const canVerifyAttendance =
    (request.status === 'APPROVED_AWAITING_ATTENDANCE' ||
      request.status === 'ATTENDANCE_MISMATCH') &&
    ['HR', 'CEO', 'CIO'].includes(userCategory);

  const handleVerifyAttendance = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await overtimeApi.verifyAttendance(request.id);
      onUpdated();
      onClose();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to verify OT attendance'));
    } finally {
      setSubmitting(false);
    }
  };

  const canEditEmployees =
    request.status === 'PENDING_APPROVAL' &&
    ['PPC', 'MANAGER'].includes(userCategory) &&
    stageMatchesCategory;

  const handleSaveEmployees = async () => {
    if (selectedEditEmpIds.length === 0 || !editReason.trim()) {
      setError('Please select at least one employee and enter an edit reason.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await overtimeApi.editAssignments(
        request.id,
        selectedEditEmpIds,
        editReason.trim(),
      );
      setEditingEmployees(false);
      setEditReason('');
      onUpdated();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update assigned employees'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-[#E5EAF0] pb-3">
          <div>
            <h2 className="text-lg font-semibold text-[#182230]">
              {request.jobName}
            </h2>
            <p className="text-xs text-[#64748B]">
              {request.type} OT • {request.otDate.slice(0, 10)} ({request.startTime}{' '}
              → {request.endTime})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="Close OT details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-3 text-xs text-[#D84B50]">
            {error}
          </div>
        )}

        <div className="space-y-3 text-sm text-[#182230]">
          <p>
            <span className="font-semibold">Status:</span> {request.status}
          </p>
          <p>
            <span className="font-semibold">Work Description:</span>{' '}
            {request.workDescription}
          </p>
          <p>
            <span className="font-semibold">Reason:</span> {request.reason}
          </p>
          {request.jobCode && (
            <p>
              <span className="font-semibold">Job Code:</span> {request.jobCode}
            </p>
          )}
          {request.type === 'EMERGENCY' && request.actualWorkStart && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Emergency OT started at:{' '}
              {new Date(request.actualWorkStart).toLocaleString()}
            </p>
          )}
          <div>
            <p className="font-semibold">
              Assigned Employees ({request.assignments?.length ?? 0}):
            </p>
            {request.assignments && request.assignments.length > 0 ? (
              <ul className="mt-1 space-y-1 text-xs text-[#64748B]">
                {request.assignments.map((a) => {
                  const emp = (a as { employee?: { firstName: string; lastName: string; employeeCode: string } }).employee;
                  return (
                    <li key={a.id} className="rounded bg-slate-50 px-2.5 py-1.5">
                      {emp
                        ? `Employee ${emp.firstName} ${emp.lastName} (${emp.employeeCode})`
                        : 'Employee name unavailable'}{' '}
                      • Attendance: {a.attendanceStatus}
                      {a.attendanceNotes ? ` (${a.attendanceNotes})` : ''}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-xs text-[#64748B]">No employees assigned yet.</p>
            )}
          </div>

          {mode === 'timeline' && (
            <div className="border-t border-[#E5EAF0] pt-4">
              <p className="mb-2 font-semibold">Workflow Timeline</p>
              {timelineLoading ? (
                <p className="text-xs text-[#64748B]">Loading timeline…</p>
              ) : timeline?.workflow ? (
                <WorkflowHistoryTimeline workflow={timeline.workflow as any} />
              ) : (
                <p className="text-xs text-[#64748B]">
                  No workflow timeline available.
                </p>
              )}
            </div>
          )}
        </div>

        {mode === 'details' && (canEditEmployees || canVerifyAttendance) && (
          <div className="mt-5 space-y-3 border-t border-[#E5EAF0] pt-4">
            {canEditEmployees && (
              <>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    const next = !editingEmployees;
                    setEditingEmployees(next);
                    if (next) {
                      setSelectedEditEmpIds(
                        request.assignments?.map((a) => a.employeeId) ?? [],
                      );
                      setEditEmpsLoading(true);
                      void overtimeApi
                        .getEligibleEmployeesForRequest(request.id)
                        .then((res) =>
                          setEligibleEditEmps(
                            Array.isArray(res.data) ? res.data : [],
                          ),
                        )
                        .catch(() => setEligibleEditEmps([]))
                        .finally(() => setEditEmpsLoading(false));
                    }
                  }}
                  className="rounded-[10px] border border-[#E5EAF0] bg-white px-4 py-2 text-xs font-semibold text-[#182230] hover:bg-slate-50"
                >
                  {editingEmployees ? 'Cancel Edit' : 'Edit Employees'}
                </button>
                {editingEmployees && (
                  <div className="space-y-2 rounded-lg border border-[#E5EAF0] bg-slate-50 p-3">
                    {editEmpsLoading ? (
                      <p className="text-xs text-[#64748B]">
                        Loading eligible employees…
                      </p>
                    ) : eligibleEditEmps.length === 0 ? (
                      <p className="text-xs text-amber-800">
                        No eligible employees found under the assigned
                        Supervisor.
                      </p>
                    ) : (
                      <div className="max-h-40 space-y-1.5 overflow-y-auto rounded border border-[#E5EAF0] bg-white p-2">
                        {eligibleEditEmps.map((emp) => (
                          <label
                            key={emp.id}
                            className="flex cursor-pointer items-center gap-2 text-xs text-[#182230]"
                          >
                            <input
                              type="checkbox"
                              checked={selectedEditEmpIds.includes(emp.id)}
                              onChange={() =>
                                setSelectedEditEmpIds((prev) =>
                                  prev.includes(emp.id)
                                    ? prev.filter((x) => x !== emp.id)
                                    : [...prev, emp.id],
                                )
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300"
                            />
                            <span>
                              {emp.firstName} {emp.lastName} ({emp.employeeCode})
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                    <input
                      type="text"
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      placeholder="Reason for editing employees (required)"
                      className="w-full rounded-lg border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={submitting || selectedEditEmpIds.length === 0}
                      onClick={() => void handleSaveEmployees()}
                      className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Update
                    </button>
                  </div>
                )}
              </>
            )}

            {canVerifyAttendance && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleVerifyAttendance()}
                className="rounded-[10px] bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                Verify Full-Interval Attendance
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
