import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Download, Eye, FileText, History, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, Upload, XCircle } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import {
  type AttendanceRecord,
  fetchEmployeeAttendance,
} from '../api/attendance';
import { apiClient } from '../api/client';
import { hierarchyApi } from '../api/hierarchy';
import {
  type EmployeeActivityItem,
  type EmployeeEducationRecord,
  type EmployeeRecord,
  fetchEmployeeActivity,
  fetchEmployeeById,
  fetchEmployees,
  fetchMyProfile,
  updateEmployee,
<<<<<<< HEAD
  upsertEmployeeEducation,
=======
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
} from '../api/employees';
import {
  type DocumentCategory,
  employeeDocumentsApi,
  type EmployeeDocumentRecord,
} from '../api/employeeDocuments';
import {
  employeeIdentityApi,
  type MaskedEmployeeIdentity,
  type UnmaskedEmployeeIdentity,
  type UpsertIdentityPayload,
} from '../api/employeeIdentity';
import {
  type CreateGuardianPayload,
  type GuardianRecord,
  guardiansApi,
} from '../api/guardians';
import { DocumentPreviewModal } from '../components/employees/DocumentPreviewModal';
import { DocumentUploadModal } from '../components/employees/DocumentUploadModal';
import { GuardianFormModal } from '../components/employees/GuardianFormModal';
import { IdentityFormModal } from '../components/employees/IdentityFormModal';
import {
  changeUserRole,
  fetchSystemRoles,
  type SystemRoleOption,
} from '../api/users';
import { useAuth } from '../context/AuthContext';
import { overtimeApi } from '../api/overtime';
import { formatIstTime } from '../utils/time';

const PROFILE_TABS = [
  'Overview',
  'Personal Information',
  'Education',
  'Employment Information',
  'Guardians',
  'Identity & Verification',
  'Documents',
  'Attendance',
  'Leave',
  'Shifts',
  'Overtime',
  'Requests & Approvals',
  'Activity History',
] as const;

type ProfileTab = (typeof PROFILE_TABS)[number];

export function EmployeeProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { user, hasPermission, refreshUser } = useAuth();
  const [otEligible, setOtEligible] = useState<boolean>(false);
  const [otEligReason, setOtEligReason] = useState('');
  const [otEligSaving, setOtEligSaving] = useState(false);

  const canManageOtEligibility =
    user?.category === 'CEO' ||
    user?.category === 'CIO' ||
    user?.category === 'HR';
  const canManageEmployees = hasPermission('employee:manage');
  const [roles, setRoles] = useState<SystemRoleOption[]>([]);
  const [selectedRoleCode, setSelectedRoleCode] = useState('');
  const [roleReason, setRoleReason] = useState('');
  const [roleSaving, setRoleSaving] = useState(false);
  const [roleMsg, setRoleMsg] = useState<string | null>(null);
  const [roleErr, setRoleErr] = useState<string | null>(null);

  useEffect(() => {
    if (!canManageEmployees) return;
    fetchSystemRoles()
      .then((list) => setRoles(list))
      .catch(() => {});
  }, [canManageEmployees]);
  const [employee, setEmployee] = useState<EmployeeRecord | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileTab>('Overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [guardians, setGuardians] = useState<GuardianRecord[]>([]);
  const [guardianNotice, setGuardianNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [guardianModalOpen, setGuardianModalOpen] = useState(false);
  const [editingGuardian, setEditingGuardian] =
    useState<GuardianRecord | null>(null);
  const [deletingGuardianId, setDeletingGuardianId] = useState<string | null>(
    null,
  );

  const isSupervisor = user?.category === 'SUPERVISOR';
  const canManageGuardians =
    user?.category === 'CEO' || user?.category === 'CIO' || user?.category === 'HR';

  const [identity, setIdentity] = useState<MaskedEmployeeIdentity | null>(null);
  const [identityLoading, setIdentityLoading] = useState(false);
  const [identityNotice, setIdentityNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [identityModalOpen, setIdentityModalOpen] = useState(false);
  const [unmasked, setUnmasked] = useState<UnmaskedEmployeeIdentity | null>(
    null,
  );

  const canManageIdentity =
    user?.category === 'CEO' || user?.category === 'CIO' || user?.category === 'HR';
  const canViewUnmasked = user?.category === 'CEO' || user?.category === 'CIO';
  const canVerifyIdentity = user?.category === 'CEO' || user?.category === 'CIO';

  const [documents, setDocuments] = useState<EmployeeDocumentRecord[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentNotice, setDocumentNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    mimeType: string;
    objectUrl: string;
  } | null>(null);

  const canManageDocuments =
    user?.category === 'CEO' || user?.category === 'CIO' || user?.category === 'HR';
  const [replacingDoc, setReplacingDoc] = useState<EmployeeDocumentRecord | null>(null);
  const [versionHistoryDocs, setVersionHistoryDocs] = useState<EmployeeDocumentRecord[] | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    firstName: string;
    lastName: string;
    phone: string;
    email: string;
    permanentAddressLine1: string;
    permanentAddressLine2: string;
    permanentLandmark: string;
    permanentCountry: string;
    permanentState: string;
    permanentDistrict: string;
    permanentCity: string;
    permanentPinCode: string;
    sameAsPermanentAddress: boolean;
    temporaryAddressLine1: string;
    temporaryAddressLine2: string;
    temporaryLandmark: string;
    temporaryCountry: string;
    temporaryState: string;
    temporaryDistrict: string;
    temporaryCity: string;
    temporaryPinCode: string;
    educationEnabled: boolean;
    educationRecords: EmployeeEducationRecord[];
  } | null>(null);

  const [attendanceRows, setAttendanceRows] = useState<AttendanceRecord[]>([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);

  const [activityRows, setActivityRows] = useState<EmployeeActivityItem[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab !== 'Attendance' || !employee?.id) return;
    setAttendanceLoading(true);
    setAttendanceError(null);
    fetchEmployeeAttendance(employee.id, { limit: 20 })
      .then((res) => setAttendanceRows(res.data))
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load attendance history.';
        setAttendanceError(msg);
      })
      .finally(() => setAttendanceLoading(false));
  }, [activeTab, employee?.id]);

  useEffect(() => {
    if (
      activeTab !== 'Activity History' ||
      !employee?.id ||
      isSupervisor ||
      user?.category === 'EMPLOYEE'
    ) {
      return;
    }
    setActivityLoading(true);
    setActivityError(null);
    fetchEmployeeActivity(employee.id)
      .then(setActivityRows)
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load activity history.';
        setActivityError(msg);
      })
      .finally(() => setActivityLoading(false));
  }, [activeTab, employee?.id, isSupervisor]);

  useEffect(() => {
    if (activeTab !== 'Documents' || !employee?.id || isSupervisor) {
      return;
    }
    setDocumentsLoading(true);
    (user?.category === 'EMPLOYEE'
      ? employeeDocumentsApi.listMine()
      : employeeDocumentsApi.list(employee.id))
      .then(setDocuments)
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load documents.';
        setDocumentNotice({ type: 'error', text: msg });
      })
      .finally(() => setDocumentsLoading(false));
  }, [activeTab, employee?.id, isSupervisor]);

  useEffect(() => {
    if (
      activeTab !== 'Identity & Verification' ||
      !employee?.id ||
      isSupervisor
    ) {
      return;
    }
    setIdentityLoading(true);
    setUnmasked(null);
    (user?.category === 'EMPLOYEE'
      ? employeeIdentityApi.getMine()
      : employeeIdentityApi.getMasked(employee.id))
      .then(setIdentity)
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'Failed to load identity details.';
        setIdentityNotice({ type: 'error', text: msg });
      })
      .finally(() => setIdentityLoading(false));
  }, [activeTab, employee?.id, isSupervisor]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const loader = id ? fetchEmployeeById(id) : fetchMyProfile();
    loader
      .then((data) => {
        setEmployee(data);
        setGuardians(
          (data.guardians ?? []).map((g) => ({
            ...g,
            employeeId: data.id,
            priority: g.priority as 1 | 2,
          })),
        );
      })
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message || 'Failed to load employee profile';
        setError(msg);
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500">
        Loading employee profile...
      </div>
    );
  }

  if (error || !employee) {
    return (
      <div className="space-y-4">
        <Link
          to="/employees"
          className="inline-flex items-center gap-1 text-sm font-medium text-zinc-700 hover:text-zinc-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Directory
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          {error || 'Employee not found'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link
              to="/employees"
              className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Employee Directory
            </Link>
            <h2 className="text-xl font-bold text-zinc-900">
              {employee.firstName} {employee.lastName}
            </h2>
            <p className="text-xs text-zinc-500">
              <span className="font-mono font-semibold text-zinc-800">
                {employee.employeeCode}
              </span>{' '}
              • {employee.department?.name ?? '—'} •{' '}
              {employee.designationRef?.name ?? employee.designation}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canManageEmployees && (
              <button
                type="button"
                onClick={() => {
                  setEditError(null);
                  setEditForm({
                    firstName: employee.firstName,
                    lastName: employee.lastName,
                    phone: employee.phone ?? '',
                    email: employee.user.email ?? '',
                    permanentAddressLine1: employee.permanentAddressLine1 ?? '',
                    permanentAddressLine2: employee.permanentAddressLine2 ?? '',
                    permanentLandmark: employee.permanentLandmark ?? '',
                    permanentCountry: employee.permanentCountry ?? '',
                    permanentState: employee.permanentState ?? '',
                    permanentDistrict: employee.permanentDistrict ?? '',
                    permanentCity: employee.permanentCity ?? '',
                    permanentPinCode: employee.permanentPinCode ?? '',
                    sameAsPermanentAddress: Boolean(employee.sameAsPermanentAddress),
                    temporaryAddressLine1: employee.temporaryAddressLine1 ?? '',
                    temporaryAddressLine2: employee.temporaryAddressLine2 ?? '',
                    temporaryLandmark: employee.temporaryLandmark ?? '',
                    temporaryCountry: employee.temporaryCountry ?? '',
                    temporaryState: employee.temporaryState ?? '',
                    temporaryDistrict: employee.temporaryDistrict ?? '',
                    temporaryCity: employee.temporaryCity ?? '',
                    temporaryPinCode: employee.temporaryPinCode ?? '',
                    educationEnabled: Boolean(employee.educationEnabled),
                    educationRecords: employee.educationRecords ?? [],
                  });
                  setEditModalOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-3 py-1 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Employee
              </button>
            )}
            <span className="rounded bg-zinc-900 px-3 py-1 text-xs font-semibold text-yellow-400">
              {employee.employmentStatus}
            </span>
            <span className="rounded bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-700">
              Account: {employee.user.status}
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="overflow-x-auto border-b border-zinc-200">
        <div className="flex gap-1">
          {PROFILE_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`whitespace-nowrap border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                activeTab === tab
                  ? 'border-zinc-950 text-zinc-950'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div className="rounded-lg border border-zinc-200 bg-white p-6 text-sm">
        {activeTab === 'Overview' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Info label="Employee ID" value={employee.employeeCode} />
            <Info label="Department" value={employee.department?.name ?? '—'} />
            <Info
              label="Designation"
              value={employee.designationRef?.name ?? employee.designation}
            />
            <Info label="Phone" value={employee.phone ?? '—'} />
            <Info label="Email" value={employee.user.email ?? '—'} />
            <Info label="Joining Date" value={employee.hireDate.slice(0, 10)} />
          </div>
        )}

        {activeTab === 'Personal Information' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Info label="First Name" value={employee.firstName} />
              <Info label="Last Name" value={employee.lastName} />
              <Info
                label="Date of Birth"
                value={employee.dateOfBirth?.slice(0, 10) ?? '—'}
              />
              <Info label="Gender" value={employee.gender ?? '—'} />
              <Info label="Marital Status" value={employee.maritalStatus ?? '—'} />
              <Info label="Blood Group" value={employee.bloodGroup ?? '—'} />
              <Info label="Legacy Address" value={employee.address ?? '—'} />
              <Info
                label="Emergency Contact"
                value={employee.emergencyContactName ?? '—'}
              />
              <Info
                label="Emergency Phone"
                value={employee.emergencyContactPhone ?? '—'}
              />
            </div>

            <div className="border-t border-zinc-200 pt-4">
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Permanent Address
              </h4>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <Info label="Address Line 1" value={employee.permanentAddressLine1 ?? '—'} />
                <Info label="Address Line 2" value={employee.permanentAddressLine2 ?? '—'} />
                <Info label="Landmark" value={employee.permanentLandmark ?? '—'} />
                <Info label="City / District" value={[employee.permanentCity, employee.permanentDistrict].filter(Boolean).join(', ') || '—'} />
                <Info label="State / Country" value={[employee.permanentState, employee.permanentCountry].filter(Boolean).join(', ') || '—'} />
                <Info label="PIN Code" value={employee.permanentPinCode ?? '—'} />
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-4">
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Temporary / Current Address {employee.sameAsPermanentAddress ? '(Same as Permanent)' : ''}
              </h4>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <Info label="Address Line 1" value={(employee.sameAsPermanentAddress ? employee.permanentAddressLine1 : employee.temporaryAddressLine1) ?? '—'} />
                <Info label="Address Line 2" value={(employee.sameAsPermanentAddress ? employee.permanentAddressLine2 : employee.temporaryAddressLine2) ?? '—'} />
                <Info label="Landmark" value={(employee.sameAsPermanentAddress ? employee.permanentLandmark : employee.temporaryLandmark) ?? '—'} />
                <Info label="City / District" value={[(employee.sameAsPermanentAddress ? employee.permanentCity : employee.temporaryCity), (employee.sameAsPermanentAddress ? employee.permanentDistrict : employee.temporaryDistrict)].filter(Boolean).join(', ') || '—'} />
                <Info label="State / Country" value={[(employee.sameAsPermanentAddress ? employee.permanentState : employee.temporaryState), (employee.sameAsPermanentAddress ? employee.permanentCountry : employee.temporaryCountry)].filter(Boolean).join(', ') || '—'} />
                <Info label="PIN Code" value={(employee.sameAsPermanentAddress ? employee.permanentPinCode : employee.temporaryPinCode) ?? '—'} />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'Education' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900">
                  Education Information
                </h3>
                <p className="text-xs text-zinc-500">
                  Status: {employee.educationEnabled ? 'Enabled' : 'No formal education details provided'}
                </p>
              </div>
              {canManageEmployees && (
                <button
                  type="button"
                  onClick={async () => {
                    const nextEnabled = !employee.educationEnabled;
                    await upsertEmployeeEducation(employee.id, {
                      educationEnabled: nextEnabled,
                      educationRecords: employee.educationRecords,
                    });
                    const refreshed = await fetchEmployeeById(employee.id);
                    setEmployee(refreshed);
                  }}
                  className="rounded border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  {employee.educationEnabled ? 'Disable Education Section' : 'Enable Education Section'}
                </button>
              )}
            </div>
            {!employee.educationEnabled ? (
              <div className="rounded-md border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-600">
                Education details are currently disabled for this employee.
              </div>
            ) : !employee.educationRecords || employee.educationRecords.length === 0 ? (
              <div className="rounded-md border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-600">
                No qualification records added yet. Use Edit Employee to add qualifications.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {employee.educationRecords.map((ed, idx) => (
                  <div key={ed.id ?? idx} className="rounded-md border border-zinc-200 p-4 space-y-2">
                    <div className="text-xs font-semibold text-zinc-900">
                      {ed.qualification || `Qualification #${idx + 1}`}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs text-zinc-600">
                      <div>Institution: {ed.institution ?? '—'}</div>
                      <div>Board/University: {ed.boardOrUniversity ?? '—'}</div>
                      <div>Passing Year: {ed.passingYear ?? '—'}</div>
                      <div>Grade/Percentage: {ed.gradeOrPercentage ?? '—'}</div>
                      <div className="col-span-2">Specialization: {ed.specialization ?? '—'}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'Employment Information' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Info label="Employee ID" value={employee.employeeCode} />
              <Info label="Department" value={employee.department?.name ?? '—'} />
              <Info
                label="Designation"
                value={employee.designationRef?.name ?? employee.designation}
              />
              <Info
                label="Employment Type"
                value={employee.employmentType ?? 'FULL_TIME'}
              />
              <Info label="Employment Status" value={employee.employmentStatus} />
              <Info label="Joining Date" value={employee.hireDate.slice(0, 10)} />
              <Info label="Username" value={employee.user.username} />
              <Info label="Account Status" value={employee.user.status} />
              <Info
                label="Assigned HR"
                value={
                  employee.assignedHr
                    ? employee.assignedHr.employee
                      ? `${employee.assignedHr.employee.firstName} ${employee.assignedHr.employee.lastName} (${employee.assignedHr.employee.employeeCode})`
                      : employee.assignedHr.username
                    : 'Unassigned'
                }
              />
            </div>

            {(user?.category === 'CEO' || user?.category === 'CIO') && (
              <AssignedHrEditor
                employee={employee}
                onUpdated={(updated) => setEmployee(updated)}
              />
            )}

            {user?.category === 'HR' && (
              <>
                <BiometricIdentificationSection employeeId={employee.id} />
                <ReportingStructureSection employeeId={employee.id} />
              </>
            )}

            {canManageEmployees && employee.user?.id && employee.user.id !== user?.id && (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                <h3 className="text-sm font-semibold text-zinc-900">
                  System Role & Promotion (RBAC)
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <select
                    value={selectedRoleCode}
                    onChange={(e) => setSelectedRoleCode(e.target.value)}
                    className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="">Select New System Role...</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.code}>
                        {r.name} ({r.code})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Reason for role change / promotion"
                    value={roleReason}
                    onChange={(e) => setRoleReason(e.target.value)}
                    className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    disabled={roleSaving || !selectedRoleCode}
                    onClick={async () => {
                      setRoleSaving(true);
                      setRoleMsg(null);
                      setRoleErr(null);
                      try {
                        await changeUserRole(employee.user.id, {
                          roleCode: selectedRoleCode,
                          reason: roleReason.trim() || undefined,
                        });
                        setRoleMsg('System role updated successfully.');
                        setRoleReason('');
                        await refreshUser();
                      } catch {
                        setRoleErr('Failed to update system role.');
                      } finally {
                        setRoleSaving(false);
                      }
                    }}
                    className="rounded bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {roleSaving ? 'Updating...' : 'Update System Role'}
                  </button>
                </div>
                {roleMsg && <div className="text-xs text-emerald-700">{roleMsg}</div>}
                {roleErr && <div className="text-xs text-red-700">{roleErr}</div>}
              </div>
            )}
          {canManageOtEligibility && (
            <div className="rounded-xl border border-[#E5EAF0] bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#182230]">
                    Overtime Eligibility
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Current status: {otEligible ? 'Eligible' : 'Not Eligible'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={otEligReason}
                    onChange={(e) => setOtEligReason(e.target.value)}
                    placeholder="Reason for eligibility change"
                    className="rounded-lg border border-[#E5EAF0] bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={otEligSaving || !otEligReason.trim()}
                    onClick={async () => {
                      setOtEligSaving(true);
                      try {
                        await overtimeApi.setEligibility(
                          employee.id,
                          !otEligible,
                          otEligReason.trim(),
                        );
                        setOtEligible(!otEligible);
                        setOtEligReason('');
                      } finally {
                        setOtEligSaving(false);
                      }
                    }}
                    className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {otEligible ? 'Disable OT' : 'Enable OT'}
                  </button>
                </div>
              </div>
            </div>
          )}
          </div>
        )}

        {activeTab === 'Guardians' && (
          <div>
            {isSupervisor ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                Guardian contact information is restricted and not accessible
                for Supervisor accounts.
              </div>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900">
                      Guardians ({guardians.length}/2)
                    </h3>
                    <p className="text-xs text-zinc-500">
                      Up to two emergency/guardian contacts can be assigned.
                    </p>
                  </div>
                  {canManageGuardians && (
                    <button
                      type="button"
                      disabled={guardians.length >= 2}
                      onClick={() => {
                        setEditingGuardian(null);
                        setGuardianModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Guardian
                    </button>
                  )}
                </div>

                {guardianNotice && (
                  <div
                    className={`mb-4 rounded-md border px-3 py-2 text-xs ${
                      guardianNotice.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    {guardianNotice.text}
                  </div>
                )}

                {guardians.length === 0 ? (
                  <p className="text-zinc-500">No guardian records on file.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {guardians.map((g) => (
                      <div
                        key={g.id}
                        className="rounded-md border border-zinc-200 p-4"
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-xs font-semibold uppercase text-zinc-500">
                            Guardian {g.priority}
                          </span>
                          {canManageGuardians && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingGuardian(g);
                                  setGuardianModalOpen(true);
                                }}
                                className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                                title="Edit Guardian"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingGuardianId === g.id}
                                onClick={async () => {
                                  if (
                                    !window.confirm(
                                      `Remove Guardian ${g.priority} (${g.fullName})?`,
                                    )
                                  ) {
                                    return;
                                  }
                                  setDeletingGuardianId(g.id);
                                  setGuardianNotice(null);
                                  try {
                                    await guardiansApi.remove(employee.id, g.id);
                                    setGuardians((prev) =>
                                      prev.filter((item) => item.id !== g.id),
                                    );
                                    setGuardianNotice({
                                      type: 'success',
                                      text: `Guardian ${g.priority} removed.`,
                                    });
                                  } catch (err: unknown) {
                                    const msg =
                                      (
                                        err as {
                                          response?: {
                                            data?: { message?: string };
                                          };
                                        }
                                      )?.response?.data?.message ??
                                      'Failed to delete guardian.';
                                    setGuardianNotice({
                                      type: 'error',
                                      text: msg,
                                    });
                                  } finally {
                                    setDeletingGuardianId(null);
                                  }
                                }}
                                className="rounded p-1 text-red-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                                title="Delete Guardian"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="font-medium text-zinc-900">
                          {g.fullName}
                        </div>
                        <div className="text-xs text-zinc-600">
                          {g.relationship} • {g.phone}
                        </div>
                        {g.address && (
                          <div className="mt-1 text-xs text-zinc-500">
                            {g.address}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {guardianModalOpen && (
                  <GuardianFormModal
                    initial={editingGuardian}
                    occupiedPriorities={guardians.map((g) => g.priority)}
                    onClose={() => {
                      setGuardianModalOpen(false);
                      setEditingGuardian(null);
                    }}
                    onSubmit={async (payload: CreateGuardianPayload) => {
                      setGuardianNotice(null);
                      if (editingGuardian) {
                        const updated = await guardiansApi.update(
                          employee.id,
                          editingGuardian.id,
                          payload,
                        );
                        setGuardians((prev) =>
                          prev
                            .map((item) =>
                              item.id === updated.id ? updated : item,
                            )
                            .sort((a, b) => a.priority - b.priority),
                        );
                        setGuardianNotice({
                          type: 'success',
                          text: `Guardian ${updated.priority} updated.`,
                        });
                      } else {
                        const created = await guardiansApi.create(
                          employee.id,
                          payload,
                        );
                        setGuardians((prev) =>
                          [...prev, created].sort(
                            (a, b) => a.priority - b.priority,
                          ),
                        );
                        setGuardianNotice({
                          type: 'success',
                          text: `Guardian ${created.priority} added.`,
                        });
                      }
                      setGuardianModalOpen(false);
                      setEditingGuardian(null);
                    }}
                  />
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'Identity & Verification' && (
          <div>
            {isSupervisor ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                Employee identity and verification details are restricted and
                not accessible for Supervisor accounts.
              </div>
            ) : identityLoading ? (
              <div className="py-6 text-xs text-zinc-500">
                Loading identity details...
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-zinc-600" />
                    <h3 className="text-sm font-semibold text-zinc-900">
                      Identity & Verification
                    </h3>
                    {identity && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          identity.verificationStatus === 'VERIFIED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : identity.verificationStatus === 'REJECTED'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {identity.verificationStatus}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canViewUnmasked &&
                      (identity?.panAvailable || identity?.aadhaarAvailable) && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (unmasked) {
                              setUnmasked(null);
                              return;
                            }
                            setIdentityNotice(null);
                            try {
                              const data = await employeeIdentityApi.getUnmasked(
                                employee.id,
                              );
                              setUnmasked(data);
                            } catch (err: unknown) {
                              const msg =
                                (
                                  err as {
                                    response?: { data?: { message?: string } };
                                  }
                                )?.response?.data?.message ??
                                'Failed to retrieve unmasked identity.';
                              setIdentityNotice({ type: 'error', text: msg });
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {unmasked ? 'Hide Unmasked' : 'View Unmasked'}
                        </button>
                      )}
                    {canManageIdentity && (
                      <button
                        type="button"
                        onClick={() => setIdentityModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Add / Update Identity
                      </button>
                    )}
                  </div>
                </div>

                {identityNotice && (
                  <div
                    className={`rounded-md border px-3 py-2 text-xs ${
                      identityNotice.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    {identityNotice.text}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-md border border-zinc-200 p-4">
                    <div className="mb-1 text-xs font-semibold uppercase text-zinc-500">
                      PAN Details
                    </div>
                    <div className="font-mono text-sm font-medium text-zinc-900">
                      {unmasked?.pan
                        ? unmasked.pan
                        : identity?.panAvailable
                          ? identity.panMasked
                          : 'Not Provided'}
                    </div>
                    <div className="mt-1 text-xs text-zinc-500">
                      Status: {identity?.verificationStatus ?? 'PENDING'}
                    </div>
                  </div>

                  <div className="rounded-md border border-zinc-200 p-4">
                    <div className="mb-1 text-xs font-semibold uppercase text-zinc-500">
                      Aadhaar Details
                    </div>
                    <div className="font-mono text-sm font-medium text-zinc-900">
                      {unmasked?.aadhaar
                        ? unmasked.aadhaar
                        : identity?.aadhaarAvailable
                          ? identity.aadhaarMasked
                          : 'Not Provided'}
                    </div>
                    <div className="mt-1 text-xs text-zinc-500">
                      Status: {identity?.verificationStatus ?? 'PENDING'}
                    </div>
                  </div>
                </div>

                {canVerifyIdentity &&
                  (identity?.panAvailable || identity?.aadhaarAvailable) && (
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={async () => {
                          setIdentityNotice(null);
                          try {
                            const updated = await employeeIdentityApi.verify(
                              employee.id,
                              { status: 'VERIFIED' },
                            );
                            setIdentity(updated);
                            setIdentityNotice({
                              type: 'success',
                              text: 'Identity marked as VERIFIED.',
                            });
                          } catch (err: unknown) {
                            const msg =
                              (
                                err as {
                                  response?: { data?: { message?: string } };
                                }
                              )?.response?.data?.message ??
                              'Failed to verify identity.';
                            setIdentityNotice({ type: 'error', text: msg });
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Verify Identity
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const reason = window.prompt(
                            'Enter rejection reason:',
                          );
                          if (!reason || !reason.trim()) return;
                          setIdentityNotice(null);
                          try {
                            const updated = await employeeIdentityApi.verify(
                              employee.id,
                              { status: 'REJECTED', reason: reason.trim() },
                            );
                            setIdentity(updated);
                            setIdentityNotice({
                              type: 'success',
                              text: 'Identity marked as REJECTED.',
                            });
                          } catch (err: unknown) {
                            const msg =
                              (
                                err as {
                                  response?: { data?: { message?: string } };
                                }
                              )?.response?.data?.message ??
                              'Failed to reject identity.';
                            setIdentityNotice({ type: 'error', text: msg });
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject Identity
                      </button>
                    </div>
                  )}

                {identityModalOpen && (
                  <IdentityFormModal
                    onClose={() => setIdentityModalOpen(false)}
                    onSubmit={async (payload: UpsertIdentityPayload) => {
                      setIdentityNotice(null);
                      const updated = await employeeIdentityApi.upsert(
                        employee.id,
                        payload,
                      );
                      setIdentity(updated);
                      setUnmasked(null);
                      setIdentityModalOpen(false);
                      setIdentityNotice({
                        type: 'success',
                        text: 'Identity details saved (masked).',
                      });
                    }}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'Documents' && (
          <div>
            {isSupervisor ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                Private employee documents are restricted and not accessible for
                Supervisor accounts.
              </div>
            ) : documentsLoading ? (
              <div className="py-6 text-xs text-zinc-500">
                Loading documents...
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900">
                      Employee Documents ({documents.length})
                    </h3>
                    <p className="text-xs text-zinc-500">
                      Private storage for photographs, identity, education, and
                      employment records.
                    </p>
                  </div>
                  {canManageDocuments && (
                    <button
                      type="button"
                      onClick={() => setUploadModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload Document
                    </button>
                  )}
                </div>

                {documentNotice && (
                  <div
                    className={`rounded-md border px-3 py-2 text-xs ${
                      documentNotice.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    {documentNotice.text}
                  </div>
                )}

                {(
                  [
                    { key: 'PHOTO', label: 'Photograph' },
                    { key: 'IDENTITY', label: 'Identity Documents' },
                    { key: 'EDUCATION', label: 'Education Certificates' },
                    { key: 'EMPLOYMENT', label: 'Employment Documents' },
                  ] as Array<{ key: DocumentCategory; label: string }>
                ).map((section) => {
                  const items = documents.filter(
                    (d) => d.category === section.key,
                  );
                  return (
                    <div key={section.key} className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                        {section.label} ({items.length})
                      </h4>
                      {items.length === 0 ? (
                        <div className="rounded-md border border-dashed border-zinc-200 p-3 text-xs text-zinc-400">
                          No documents in this category.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {items.map((doc) => (
                            <div
                              key={doc.id}
                              className="flex items-start justify-between gap-3 rounded-md border border-zinc-200 p-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 font-medium text-zinc-900">
                                  <FileText className="h-4 w-4 shrink-0 text-zinc-400" />
                                  <span className="truncate">{doc.title}</span>
                                </div>
                                <div className="mt-1 text-xs text-zinc-500">
                                  {doc.mimeType} •{' '}
                                  {(doc.fileSize / 1024).toFixed(1)} KB •{' '}
                                  v{doc.version ?? 1} •{' '}
                                  {doc.createdAt.slice(0, 10)}
                                  {doc.subType ? ` • ${doc.subType.replace(/_/g, ' ')}` : ''}
                                  {doc.addressType ? ` (${doc.addressType})` : ''}
                                </div>
                                <div className="mt-1 flex items-center gap-1.5">
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      doc.reviewStatus === 'VERIFIED'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : doc.reviewStatus === 'REJECTED'
                                          ? 'bg-rose-100 text-rose-800'
                                          : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {doc.reviewStatus ?? 'PENDING'}
                                  </span>
                                  {doc.reviewReason && (
                                    <span className="text-[11px] text-rose-700">
                                      ({doc.reviewReason})
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  title="Preview"
                                  onClick={async () => {
                                    setDocumentNotice(null);
                                    try {
                                      const blob =
                                        user?.category === 'EMPLOYEE'
                                          ? await employeeDocumentsApi.fetchMyBlob(
                                              doc.id,
                                              'preview',
                                            )
                                          : await employeeDocumentsApi.fetchBlob(
                                              employee.id,
                                              doc.id,
                                              'preview',
                                            );
                                      const url = URL.createObjectURL(blob);
                                      setPreviewDoc({
                                        title: doc.title,
                                        mimeType: doc.mimeType,
                                        objectUrl: url,
                                      });
                                    } catch {
                                      setDocumentNotice({
                                        type: 'error',
                                        text: 'Failed to preview document.',
                                      });
                                    }
                                  }}
                                  className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Download"
                                  onClick={async () => {
                                    setDocumentNotice(null);
                                    try {
                                      const blob =
                                        user?.category === 'EMPLOYEE'
                                          ? await employeeDocumentsApi.fetchMyBlob(
                                              doc.id,
                                              'download',
                                            )
                                          : await employeeDocumentsApi.fetchBlob(
                                              employee.id,
                                              doc.id,
                                              'download',
                                            );
                                      const url = URL.createObjectURL(blob);
                                      const a = document.createElement('a');
                                      a.href = url;
                                      a.download = doc.title;
                                      a.click();
                                      URL.revokeObjectURL(url);
                                    } catch {
                                      setDocumentNotice({
                                        type: 'error',
                                        text: 'Failed to download document.',
                                      });
                                    }
                                  }}
                                  className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </button>
                                {canManageDocuments && (
                                  <>
                                    <button
                                      type="button"
                                      title="Verify Document"
                                      onClick={async () => {
                                        const updated = await employeeDocumentsApi.review(
                                          employee.id,
                                          doc.id,
                                          { status: 'VERIFIED' },
                                        );
                                        setDocuments((prev) =>
                                          prev.map((d) => (d.id === updated.id ? updated : d)),
                                        );
                                        setDocumentNotice({ type: 'success', text: 'Document verified.' });
                                      }}
                                      className="rounded p-1 text-emerald-600 hover:bg-emerald-50"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Reject Document"
                                      onClick={async () => {
                                        const reason = window.prompt('Enter rejection reason:');
                                        if (!reason || !reason.trim()) return;
                                        const updated = await employeeDocumentsApi.review(
                                          employee.id,
                                          doc.id,
                                          { status: 'REJECTED', reason: reason.trim() },
                                        );
                                        setDocuments((prev) =>
                                          prev.map((d) => (d.id === updated.id ? updated : d)),
                                        );
                                        setDocumentNotice({ type: 'success', text: 'Document rejected.' });
                                      }}
                                      className="rounded p-1 text-rose-600 hover:bg-rose-50"
                                    >
                                      <XCircle className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Replace (New Version)"
                                      onClick={() => setReplacingDoc(doc)}
                                      className="rounded p-1 text-indigo-600 hover:bg-indigo-50"
                                    >
                                      <RefreshCw className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Version History"
                                      onClick={async () => {
                                        const hist = await employeeDocumentsApi.versions(
                                          employee.id,
                                          doc.id,
                                        );
                                        setVersionHistoryDocs(hist);
                                      }}
                                      className="rounded p-1 text-zinc-600 hover:bg-zinc-100"
                                    >
                                      <History className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Edit Title"
                                      onClick={async () => {
                                        const nextTitle = window.prompt(
                                          'Enter new document title:',
                                          doc.title,
                                        );
                                        if (
                                          !nextTitle ||
                                          !nextTitle.trim() ||
                                          nextTitle.trim() === doc.title
                                        ) {
                                          return;
                                        }
                                        setDocumentNotice(null);
                                        try {
                                          const updated =
                                            await employeeDocumentsApi.updateMetadata(
                                              employee.id,
                                              doc.id,
                                              { title: nextTitle.trim() },
                                            );
                                          setDocuments((prev) =>
                                            prev.map((d) =>
                                              d.id === updated.id ? updated : d,
                                            ),
                                          );
                                          setDocumentNotice({
                                            type: 'success',
                                            text: 'Document title updated.',
                                          });
                                        } catch {
                                          setDocumentNotice({
                                            type: 'error',
                                            text: 'Failed to update document title.',
                                          });
                                        }
                                      }}
                                      className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Delete"
                                      onClick={async () => {
                                        if (
                                          !window.confirm(
                                            `Delete document "${doc.title}"?`,
                                          )
                                        ) {
                                          return;
                                        }
                                        setDocumentNotice(null);
                                        try {
                                          await employeeDocumentsApi.remove(
                                            employee.id,
                                            doc.id,
                                          );
                                          setDocuments((prev) =>
                                            prev.filter((d) => d.id !== doc.id),
                                          );
                                          setDocumentNotice({
                                            type: 'success',
                                            text: 'Document deleted.',
                                          });
                                        } catch {
                                          setDocumentNotice({
                                            type: 'error',
                                            text: 'Failed to delete document.',
                                          });
                                        }
                                      }}
                                      className="rounded p-1 text-red-500 hover:bg-red-50 hover:text-red-700"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {uploadModalOpen && (
                  <DocumentUploadModal
                    onClose={() => setUploadModalOpen(false)}
                    onUpload={async (file, category, title, onProgress, options) => {
                      setDocumentNotice(null);
                      const created = await employeeDocumentsApi.upload(
                        employee.id,
                        file,
                        category,
                        title,
                        onProgress,
                        options,
                      );
                      setDocuments((prev) => [created, ...prev]);
                      setUploadModalOpen(false);
                      setDocumentNotice({
                        type: 'success',
                        text: `Uploaded "${created.title}".`,
                      });
                    }}
                  />
                )}

                {replacingDoc && (
                  <DocumentUploadModal
                    initialCategory={replacingDoc.category}
                    initialSubType={replacingDoc.subType ?? undefined}
                    modalTitle={`Replace "${replacingDoc.title}" (Creates v${(replacingDoc.version ?? 1) + 1})`}
                    onClose={() => setReplacingDoc(null)}
                    onUpload={async (file, category, title, onProgress, options) => {
                      setDocumentNotice(null);
                      const replaced = await employeeDocumentsApi.replace(
                        employee.id,
                        replacingDoc.id,
                        file,
                        {
                          category,
                          title,
                          subType: options?.subType,
                          addressType: options?.addressType,
                        },
                        onProgress,
                      );
                      setDocuments((prev) =>
                        prev.map((d) => (d.id === replacingDoc.id ? replaced : d)),
                      );
                      setReplacingDoc(null);
                      setDocumentNotice({
                        type: 'success',
                        text: `Replaced with v${replaced.version ?? 2}; previous version preserved.`,
                      });
                    }}
                  />
                )}

                {versionHistoryDocs && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <div className="w-full max-w-lg rounded-lg border border-zinc-200 bg-white p-5 shadow-xl space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-zinc-900">
                          Document Version History
                        </h3>
                        <button
                          type="button"
                          onClick={() => setVersionHistoryDocs(null)}
                          className="text-xs text-zinc-500 hover:text-zinc-900"
                        >
                          Close
                        </button>
                      </div>
                      <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100">
                        {versionHistoryDocs.map((v) => (
                          <div key={v.id} className="py-2 text-xs flex items-center justify-between">
                            <div>
                              <div className="font-medium text-zinc-900">
                                v{v.version ?? 1} — {v.title} {v.isCurrent ? '(Current)' : '(Archived)'}
                              </div>
                              <div className="text-zinc-500">
                                {v.reviewStatus ?? 'PENDING'} • {v.createdAt.slice(0, 10)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                const blob = await employeeDocumentsApi.fetchBlob(employee.id, v.id, 'preview');
                                setPreviewDoc({
                                  title: `${v.title} (v${v.version ?? 1})`,
                                  mimeType: v.mimeType,
                                  objectUrl: URL.createObjectURL(blob),
                                });
                              }}
                              className="rounded border border-zinc-300 px-2 py-1 text-[11px] text-zinc-700 hover:bg-zinc-50"
                            >
                              Preview
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {previewDoc && (
                  <DocumentPreviewModal
                    title={previewDoc.title}
                    mimeType={previewDoc.mimeType}
                    objectUrl={previewDoc.objectUrl}
                    onClose={() => {
                      URL.revokeObjectURL(previewDoc.objectUrl);
                      setPreviewDoc(null);
                    }}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'Attendance' && (
          <div>
            {attendanceLoading ? (
              <div className="py-6 text-xs text-zinc-500">
                Loading attendance history...
              </div>
            ) : attendanceError ? (
              <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {attendanceError}
              </div>
            ) : attendanceRows.length === 0 ? (
              <p className="text-zinc-500">No attendance records found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-200 text-zinc-500">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Date</th>
                      <th className="py-2 pr-4 font-medium">Check In</th>
                      <th className="py-2 pr-4 font-medium">Check Out</th>
                      <th className="py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {attendanceRows.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2 pr-4 text-zinc-900">
                          {row.date.slice(0, 10)}
                        </td>
                        <td className="py-2 pr-4 text-zinc-600">
                          {formatIstTime(row.checkIn)}
                        </td>
                        <td className="py-2 pr-4 text-zinc-600">
                          {formatIstTime(row.checkOut)}
                        </td>
                        <td className="py-2 font-medium text-zinc-800">
                          {row.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'Activity History' && (
          <div>
            {isSupervisor ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                Employee audit activity history is restricted for Supervisor
                accounts.
              </div>
            ) : activityLoading ? (
              <div className="py-6 text-xs text-zinc-500">
                Loading activity history...
              </div>
            ) : activityError ? (
              <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {activityError}
              </div>
            ) : activityRows.length === 0 ? (
              <p className="text-zinc-500">No activity records found.</p>
            ) : (
              <div className="space-y-2">
                {activityRows.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-zinc-900">
                        {item.action}
                      </span>{' '}
                      <span className="text-zinc-500">
                        by {item.actorUsername}
                      </span>
                    </div>
                    <div className="text-zinc-400">
                      {item.createdAt.slice(0, 19).replace('T', ' ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab !== 'Overview' &&
          activeTab !== 'Personal Information' &&
          activeTab !== 'Education' &&
          activeTab !== 'Employment Information' &&
          activeTab !== 'Guardians' &&
          activeTab !== 'Identity & Verification' &&
          activeTab !== 'Documents' &&
          activeTab !== 'Attendance' &&
          activeTab !== 'Activity History' && (
            <div className="py-8 text-center text-zinc-500">
              <div className="font-semibold text-zinc-700">{activeTab}</div>
              <p className="mt-1 text-xs">
                Coming Soon — This section will be connected in an upcoming
                phase.
              </p>
            </div>
          )}
      </div>
      {editModalOpen && editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-zinc-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <h3 className="text-base font-semibold text-zinc-900">
                Edit Employee — {employee.employeeCode}
              </h3>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="text-xs text-zinc-500 hover:text-zinc-900"
              >
                Close
              </button>
            </div>
            {editError && (
              <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {editError}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-zinc-700">
                First Name *
                <input
                  type="text"
                  value={editForm.firstName}
                  onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
                  className="mt-1 w-full rounded border border-zinc-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs font-medium text-zinc-700">
                Last Name *
                <input
                  type="text"
                  value={editForm.lastName}
                  onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })}
                  className="mt-1 w-full rounded border border-zinc-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs font-medium text-zinc-700">
                Phone
                <input
                  type="text"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="mt-1 w-full rounded border border-zinc-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs font-medium text-zinc-700">
                Email
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="mt-1 w-full rounded border border-zinc-300 px-3 py-1.5 text-sm"
                />
              </label>
            </div>
            <div className="border-t border-zinc-200 pt-3">
              <h4 className="mb-2 text-xs font-semibold uppercase text-zinc-600">
                Permanent Address (Optional)
              </h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <input placeholder="Line 1" value={editForm.permanentAddressLine1} onChange={(e) => setEditForm({ ...editForm, permanentAddressLine1: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs" />
                <input placeholder="Line 2" value={editForm.permanentAddressLine2} onChange={(e) => setEditForm({ ...editForm, permanentAddressLine2: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs" />
                <input placeholder="Landmark" value={editForm.permanentLandmark} onChange={(e) => setEditForm({ ...editForm, permanentLandmark: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs" />
                <input placeholder="Country" value={editForm.permanentCountry} onChange={(e) => setEditForm({ ...editForm, permanentCountry: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs" />
                <input placeholder="State" value={editForm.permanentState} onChange={(e) => setEditForm({ ...editForm, permanentState: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs" />
                <input placeholder="District" value={editForm.permanentDistrict} onChange={(e) => setEditForm({ ...editForm, permanentDistrict: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs" />
                <input placeholder="City" value={editForm.permanentCity} onChange={(e) => setEditForm({ ...editForm, permanentCity: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs" />
                <input placeholder="PIN Code" value={editForm.permanentPinCode} onChange={(e) => setEditForm({ ...editForm, permanentPinCode: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs" />
              </div>
            </div>
            <div className="border-t border-zinc-200 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase text-zinc-600">
                  Temporary / Current Address (Optional)
                </h4>
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700">
                  <input
                    type="checkbox"
                    checked={editForm.sameAsPermanentAddress}
                    onChange={(e) => setEditForm({ ...editForm, sameAsPermanentAddress: e.target.checked })}
                  />
                  Same as Permanent Address
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <input disabled={editForm.sameAsPermanentAddress} placeholder="Line 1" value={editForm.sameAsPermanentAddress ? editForm.permanentAddressLine1 : editForm.temporaryAddressLine1} onChange={(e) => setEditForm({ ...editForm, temporaryAddressLine1: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs disabled:bg-zinc-100" />
                <input disabled={editForm.sameAsPermanentAddress} placeholder="Line 2" value={editForm.sameAsPermanentAddress ? editForm.permanentAddressLine2 : editForm.temporaryAddressLine2} onChange={(e) => setEditForm({ ...editForm, temporaryAddressLine2: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs disabled:bg-zinc-100" />
                <input disabled={editForm.sameAsPermanentAddress} placeholder="Landmark" value={editForm.sameAsPermanentAddress ? editForm.permanentLandmark : editForm.temporaryLandmark} onChange={(e) => setEditForm({ ...editForm, temporaryLandmark: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs disabled:bg-zinc-100" />
                <input disabled={editForm.sameAsPermanentAddress} placeholder="Country" value={editForm.sameAsPermanentAddress ? editForm.permanentCountry : editForm.temporaryCountry} onChange={(e) => setEditForm({ ...editForm, temporaryCountry: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs disabled:bg-zinc-100" />
                <input disabled={editForm.sameAsPermanentAddress} placeholder="State" value={editForm.sameAsPermanentAddress ? editForm.permanentState : editForm.temporaryState} onChange={(e) => setEditForm({ ...editForm, temporaryState: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs disabled:bg-zinc-100" />
                <input disabled={editForm.sameAsPermanentAddress} placeholder="District" value={editForm.sameAsPermanentAddress ? editForm.permanentDistrict : editForm.temporaryDistrict} onChange={(e) => setEditForm({ ...editForm, temporaryDistrict: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs disabled:bg-zinc-100" />
                <input disabled={editForm.sameAsPermanentAddress} placeholder="City" value={editForm.sameAsPermanentAddress ? editForm.permanentCity : editForm.temporaryCity} onChange={(e) => setEditForm({ ...editForm, temporaryCity: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs disabled:bg-zinc-100" />
                <input disabled={editForm.sameAsPermanentAddress} placeholder="PIN Code" value={editForm.sameAsPermanentAddress ? editForm.permanentPinCode : editForm.temporaryPinCode} onChange={(e) => setEditForm({ ...editForm, temporaryPinCode: e.target.value })} className="rounded border border-zinc-300 px-2.5 py-1.5 text-xs disabled:bg-zinc-100" />
              </div>
            </div>
            <div className="border-t border-zinc-200 pt-3 space-y-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800">
                <input
                  type="checkbox"
                  checked={editForm.educationEnabled}
                  onChange={(e) => setEditForm({ ...editForm, educationEnabled: e.target.checked })}
                />
                Does the employee have education details?
              </label>
              {editForm.educationEnabled && (
                <div className="space-y-2">
                  {editForm.educationRecords.map((ed, idx) => (
                    <div key={idx} className="grid grid-cols-1 gap-2 rounded border border-zinc-200 bg-zinc-50 p-2 sm:grid-cols-3">
                      <input placeholder="Qualification" value={ed.qualification ?? ''} onChange={(e) => setEditForm({ ...editForm, educationRecords: editForm.educationRecords.map((r, i) => i === idx ? { ...r, qualification: e.target.value } : r) })} className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs" />
                      <input placeholder="Institution" value={ed.institution ?? ''} onChange={(e) => setEditForm({ ...editForm, educationRecords: editForm.educationRecords.map((r, i) => i === idx ? { ...r, institution: e.target.value } : r) })} className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs" />
                      <input placeholder="Board / University" value={ed.boardOrUniversity ?? ''} onChange={(e) => setEditForm({ ...editForm, educationRecords: editForm.educationRecords.map((r, i) => i === idx ? { ...r, boardOrUniversity: e.target.value } : r) })} className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs" />
                      <input type="number" placeholder="Passing Year" value={ed.passingYear ?? ''} onChange={(e) => setEditForm({ ...editForm, educationRecords: editForm.educationRecords.map((r, i) => i === idx ? { ...r, passingYear: e.target.value ? Number(e.target.value) : null } : r) })} className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs" />
                      <input placeholder="Grade / Percentage" value={ed.gradeOrPercentage ?? ''} onChange={(e) => setEditForm({ ...editForm, educationRecords: editForm.educationRecords.map((r, i) => i === idx ? { ...r, gradeOrPercentage: e.target.value } : r) })} className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs" />
                      <input placeholder="Specialization" value={ed.specialization ?? ''} onChange={(e) => setEditForm({ ...editForm, educationRecords: editForm.educationRecords.map((r, i) => i === idx ? { ...r, specialization: e.target.value } : r) })} className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs" />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setEditForm({ ...editForm, educationRecords: [...editForm.educationRecords, {}] })}
                    className="rounded border border-zinc-300 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-50"
                  >
                    + Add Qualification
                  </button>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-zinc-200 pt-3">
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="rounded border border-zinc-300 px-4 py-1.5 text-xs font-medium text-zinc-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={editSaving}
                onClick={async () => {
                  setEditError(null);
                  setEditSaving(true);
                  try {
                    const updated = await updateEmployee(employee.id, {
                      firstName: editForm.firstName.trim(),
                      lastName: editForm.lastName.trim(),
                      phone: editForm.phone.trim() || null,
                      email: editForm.email.trim() || null,
                      permanentAddressLine1: editForm.permanentAddressLine1.trim() || null,
                      permanentAddressLine2: editForm.permanentAddressLine2.trim() || null,
                      permanentLandmark: editForm.permanentLandmark.trim() || null,
                      permanentCountry: editForm.permanentCountry.trim() || null,
                      permanentState: editForm.permanentState.trim() || null,
                      permanentDistrict: editForm.permanentDistrict.trim() || null,
                      permanentCity: editForm.permanentCity.trim() || null,
                      permanentPinCode: editForm.permanentPinCode.trim() || null,
                      sameAsPermanentAddress: editForm.sameAsPermanentAddress,
                      temporaryAddressLine1: editForm.sameAsPermanentAddress ? undefined : editForm.temporaryAddressLine1.trim() || null,
                      temporaryAddressLine2: editForm.sameAsPermanentAddress ? undefined : editForm.temporaryAddressLine2.trim() || null,
                      temporaryLandmark: editForm.sameAsPermanentAddress ? undefined : editForm.temporaryLandmark.trim() || null,
                      temporaryCountry: editForm.sameAsPermanentAddress ? undefined : editForm.temporaryCountry.trim() || null,
                      temporaryState: editForm.sameAsPermanentAddress ? undefined : editForm.temporaryState.trim() || null,
                      temporaryDistrict: editForm.sameAsPermanentAddress ? undefined : editForm.temporaryDistrict.trim() || null,
                      temporaryCity: editForm.sameAsPermanentAddress ? undefined : editForm.temporaryCity.trim() || null,
                      temporaryPinCode: editForm.sameAsPermanentAddress ? undefined : editForm.temporaryPinCode.trim() || null,
                      educationEnabled: editForm.educationEnabled,
                      educationRecords: editForm.educationEnabled ? editForm.educationRecords : undefined,
                    });
                    setEmployee(updated);
                    setEditModalOpen(false);
                  } catch (err: unknown) {
                    const msg =
                      (err as { response?: { data?: { message?: string } } })
                        ?.response?.data?.message ?? 'Failed to update employee.';
                    setEditError(String(msg));
                  } finally {
                    setEditSaving(false);
                  }
                }}
                className="rounded bg-zinc-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                {editSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="mt-0.5 font-medium text-zinc-900">{value}</div>
    </div>
  );
}

function AssignedHrEditor({
  employee,
  onUpdated,
}: {
  employee: EmployeeRecord;
  onUpdated: (updated: EmployeeRecord) => void;
}) {
  const [hrUsers, setHrUsers] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedHrId, setSelectedHrId] = useState<string>(
    employee.assignedHrId ?? '',
  );
  const [loadingList, setLoadingList] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    setSelectedHrId(employee.assignedHrId ?? '');
  }, [employee.assignedHrId]);

  useEffect(() => {
    let active = true;
    setLoadingList(true);
    fetchEmployees({ limit: 100 })
      .then((res) => {
        if (!active) return;
        const activeHrs = res.data
          .filter(
            (e) => e.user?.category === 'HR' && e.user?.status === 'ACTIVE',
          )
          .map((e) => ({
            id: e.user.id,
            label: `${e.firstName} ${e.lastName} (${e.employeeCode})`,
          }));
        setHrUsers(activeHrs);
      })
      .catch(() => {
        if (active) setError('Failed to load active HR users');
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateEmployee(employee.id, {
        assignedHrId: selectedHrId || null,
      });
      onUpdated(updated);
      setSuccess('Assigned HR updated.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update Assigned HR',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-3">
      <h3 className="text-sm font-semibold text-zinc-900">
        Primary Assigned HR (Uninformed Absence Routing)
      </h3>
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Assigned HR"
          value={selectedHrId}
          disabled={loadingList || saving}
          onChange={(e) => setSelectedHrId(e.target.value)}
          className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
        >
          <option value="">Unassigned</option>
          {hrUsers.map((hr) => (
            <option key={hr.id} value={hr.id}>
              {hr.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={handleSave}
          disabled={loadingList || saving}
          className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save Assigned HR'}
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {success && <p className="text-xs text-emerald-700">{success}</p>}
    </div>
  );
}

interface BiometricMappingItem {
  id: string;
  serialNumber: string;
  deviceUserPin: string;
  isActive: boolean;
}

function BiometricIdentificationSection({ employeeId }: { employeeId: string }) {
  const [biometricId, setBiometricId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadMapping = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await apiClient.get<{
        mappings: BiometricMappingItem[];
        currentPin?: string | null;
      }>(`/biometric/employees/${employeeId}/mappings`);
      const activePin =
        data.currentPin ??
        data.mappings?.find((m) => m.isActive)?.deviceUserPin ??
        '';
      setBiometricId(activePin);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load biometric ID',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMapping();
  }, [employeeId]);

  const handleSave = async () => {
    const trimmed = biometricId.trim();
    if (!trimmed) {
      setError('Biometric ID is required.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const { data } = await apiClient.post<BiometricMappingItem>(
        `/biometric/employees/${employeeId}/mappings`,
        { deviceUserPin: trimmed },
      );
      setBiometricId(data.deviceUserPin ?? trimmed);
      setSuccess('Biometric ID saved.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save biometric ID',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-3">
      <h3 className="text-sm font-semibold text-zinc-900">
        Biometric Identification
      </h3>
      {loading ? (
        <p className="text-xs text-zinc-500">Loading biometric ID...</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="biometric-id-input"
            className="text-xs font-medium text-zinc-700"
          >
            Biometric ID:
          </label>
          <input
            id="biometric-id-input"
            type="text"
            aria-label="Biometric ID"
            placeholder="Enter Biometric ID"
            value={biometricId}
            onChange={(e) => setBiometricId(e.target.value)}
            disabled={saving}
            className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
          />
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Biometric ID'}
          </button>
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      {success && <p className="text-xs text-emerald-700">{success}</p>}
    </div>
  );
}

function ReportingStructureSection({ employeeId }: { employeeId: string }) {
  const [reporting, setReporting] = useState<{
    supervisorUserId: string | null;
    ppcUserId: string | null;
    managerUserId: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    hierarchyApi
      .getEmployeeReporting(employeeId)
      .then((res) => {
        if (active) setReporting(res);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load reporting structure',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [employeeId]);

  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-2">
      <h3 className="text-sm font-semibold text-zinc-900">
        Linked Reporting Hierarchy
      </h3>
      {loading ? (
        <p className="text-xs text-zinc-500">Loading reporting structure...</p>
      ) : error ? (
        <p className="text-xs text-red-600">{error}</p>
      ) : (
        <div className="grid grid-cols-1 gap-2 text-xs text-zinc-700 sm:grid-cols-3">
          <div>
            <span className="text-zinc-500">Supervisor ID: </span>
            <strong>{reporting?.supervisorUserId ?? 'Unassigned'}</strong>
          </div>
          <div>
            <span className="text-zinc-500">Derived PPC ID: </span>
            <strong>{reporting?.ppcUserId ?? 'Unassigned'}</strong>
          </div>
          <div>
            <span className="text-zinc-500">Derived Manager ID: </span>
            <strong>{reporting?.managerUserId ?? 'Unassigned'}</strong>
          </div>
        </div>
      )}
    </div>
  );
}
