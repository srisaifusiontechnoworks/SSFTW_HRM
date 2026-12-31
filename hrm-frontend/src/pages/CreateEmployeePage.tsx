import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Plus,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { hierarchyApi } from '../api/hierarchy';
import {
  type Department,
  type Designation,
  type EmploymentStatus,
  type EmploymentType,
  type Gender,
  type GuardianInputPayload,
  type MaritalStatus,
  createEmployee,
  fetchDepartments,
  fetchDesignations,
} from '../api/employees';
import { fetchSystemRoles, type SystemRoleOption } from '../api/users';
import { useAuth } from '../context/AuthContext';

export function CreateEmployeePage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const canManage = hasPermission('employee:manage');

  // Personal
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus | ''>('');
  const [bloodGroup, setBloodGroup] = useState('');

  // Contact
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');

  // Employment
  const [hireDate, setHireDate] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [designationId, setDesignationId] = useState('');
  const [employmentType, setEmploymentType] =
    useState<EmploymentType>('FULL_TIME');
  const [employmentStatus, setEmploymentStatus] =
    useState<EmploymentStatus>('ACTIVE');
  const [baseSalary, setBaseSalary] = useState('');

  // Guardians (max 2)
  const [guardians, setGuardians] = useState<GuardianInputPayload[]>([]);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [roles, setRoles] = useState<SystemRoleOption[]>([]);
  const [roleCode, setRoleCode] = useState('EMPLOYEE_SELF_SERVICE');
  const [managerEmployeeId, setManagerEmployeeId] = useState('');
  const [assignedHrId, setAssignedHrId] = useState('');
  const [reportsToHr, setReportsToHr] = useState(false);
  const [eligibleManagers, setEligibleManagers] = useState<
    Array<{
      id: string;
      employeeCode: string;
      firstName: string;
      lastName: string;
      assignedHrId: string | null;
    }>
  >([]);
  const [eligibleHrUsers, setEligibleHrUsers] = useState<
    Array<{ id: string; email: string; username: string }>
  >([]);
  const [biometricPin, setBiometricPin] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [username, setUsername] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!departmentId || !designationId) {
      setReportsToHr(false);
      setEligibleManagers([]);
      setEligibleHrUsers([]);
      setManagerEmployeeId('');
      setAssignedHrId('');
      return;
    }
    void hierarchyApi
      .getPermittedAuthorities(departmentId, designationId)
      .then((res) => {
        setReportsToHr(res.reportsToHr);
        setEligibleManagers(res.eligibleManagers);
        setEligibleHrUsers(res.eligibleHrUsers);
        setManagerEmployeeId(res.eligibleManagers[0]?.id ?? '');
        setAssignedHrId(res.eligibleHrUsers[0]?.id ?? '');
      })
      .catch(() => {
        setReportsToHr(false);
        setEligibleManagers([]);
        setEligibleHrUsers([]);
      });
  }, [departmentId, designationId]);

  useEffect(() => {
    fetchSystemRoles()
      .then((list) => setRoles(list))
      .catch(() => {});
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  const [createdResult, setCreatedResult] = useState<{
    employeeId: string;
    employeeCode: string;
    username: string;
    temporaryPassword: string;
  } | null>(null);

  const isDirty =
    !createdResult &&
    Boolean(
      firstName ||
        lastName ||
        phone ||
        email ||
        hireDate ||
        baseSalary ||
        guardians.length > 0,
    );

  useEffect(() => {
    fetchDepartments()
      .then((list) => {
        setDepartments(list);
        if (list[0]) setDepartmentId(list[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!departmentId) {
      setDesignations([]);
      setDesignationId('');
      return;
    }
    fetchDesignations(departmentId)
      .then((list) => {
        setDesignations(list);
        setDesignationId(list[0]?.id ?? '');
      })
      .catch(() => {
        setDesignations([]);
        setDesignationId('');
      });
  }, [departmentId]);

  const handleBack = () => {
    if (
      isDirty &&
      !window.confirm('You have unsaved changes. Leave this page?')
    ) {
      return;
    }
    navigate('/employees');
  };

  const addGuardian = () => {
    if (guardians.length >= 2) return;
    const nextPriority = guardians.some((g) => g.priority === 1) ? 2 : 1;
    setGuardians([
      ...guardians,
      {
        priority: nextPriority as 1 | 2,
        fullName: '',
        relationship: '',
        phone: '',
        address: '',
      },
    ]);
  };

  const removeGuardian = (priority: 1 | 2) => {
    setGuardians(guardians.filter((g) => g.priority !== priority));
  };

  const updateGuardian = (
    priority: 1 | 2,
    field: keyof GuardianInputPayload,
    value: string,
  ) => {
    setGuardians(
      guardians.map((g) =>
        g.priority === priority ? { ...g, [field]: value } : g,
      ),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const res = await createEmployee({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        departmentId,
        designationId,
        hireDate,
        baseSalary: Number(baseSalary),
        dateOfBirth: dateOfBirth || undefined,
        gender: gender || undefined,
        maritalStatus: maritalStatus || undefined,
        bloodGroup: bloodGroup.trim() || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        address: address.trim() || undefined,
        emergencyContactName: emergencyContactName.trim() || undefined,
        emergencyContactPhone: emergencyContactPhone.trim() || undefined,
        employmentType,
        employmentStatus,
        roleCode,
        ...(employeeCode.trim() ? { employeeCode: employeeCode.trim() } : {}),
        ...(username.trim() ? { username: username.trim() } : {}),
        guardians: guardians.length > 0 ? guardians : undefined,
        ...(managerEmployeeId ? { managerEmployeeId } : {}),
        ...(reportsToHr ? { reportsToHr: true, assignedHrId: assignedHrId || undefined } : {}),
        ...(biometricPin.trim() ? { biometricPin: biometricPin.trim() } : {}),
      } as Parameters<typeof createEmployee>[0]);

      setCreatedResult({
        employeeId: res.employee.id,
        employeeCode: res.employee.employeeCode,
        username: res.account.username,
        temporaryPassword: res.temporaryPassword,
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || 'Failed to create employee';
      setError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!canManage) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        You do not have permission (<code>employee:manage</code>) to create
        employees.
      </div>
    );
  }

  if (createdResult) {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border border-yellow-400 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-zinc-900">
          Employee Created & Account Provisioned
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Share the one-time temporary password securely with the employee. It
          will not be shown again.
        </p>

        <div className="mt-4 space-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-4 text-sm">
          <div>
            Employee ID:{' '}
            <strong className="font-mono">{createdResult.employeeCode}</strong>
          </div>
          <div>
            Login Username:{' '}
            <strong className="font-mono">{createdResult.username}</strong>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Temporary Password:{' '}
              <strong className="font-mono">
                {createdResult.temporaryPassword}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(createdResult.temporaryPassword);
                setCopiedPwd(true);
                setTimeout(() => setCopiedPwd(false), 2000);
              }}
              className="inline-flex items-center gap-1 rounded bg-zinc-900 px-2.5 py-1 text-xs font-medium text-yellow-400"
            >
              {copiedPwd ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy
                </>
              )}
            </button>
          </div>
        </div>

        <div className="mt-6 flex gap-3">
          <Link
            to={`/employees/${createdResult.employeeId}`}
            className="rounded-md bg-zinc-950 px-4 py-2 text-sm font-semibold text-yellow-400 hover:bg-zinc-800"
          >
            View Employee Profile
          </Link>
          <Link
            to="/employees"
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
          >
            Back to Directory
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <h2 className="text-lg font-bold text-zinc-900">
          Register New Employee
        </h2>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Personal Information */}
        <section className="rounded-lg border border-zinc-200 bg-white p-5">
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-zinc-700">
            1. Personal Information
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="First Name *">
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Last Name *">
              <input
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Date of Birth">
              <input
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Gender">
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender | '')}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              >
                <option value="">Select</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </Field>
            <Field label="Marital Status">
              <select
                value={maritalStatus}
                onChange={(e) =>
                  setMaritalStatus(e.target.value as MaritalStatus | '')
                }
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              >
                <option value="">Select</option>
                <option value="SINGLE">Single</option>
                <option value="MARRIED">Married</option>
                <option value="DIVORCED">Divorced</option>
                <option value="WIDOWED">Widowed</option>
              </select>
            </Field>
            <Field label="Blood Group">
              <input
                type="text"
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                placeholder="e.g. O+"
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
          </div>
        </section>

        {/* Section 2: Contact Information */}
        <section className="rounded-lg border border-zinc-200 bg-white p-5">
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-zinc-700">
            2. Contact Information
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Phone">
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Email">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Residential Address">
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
                />
              </Field>
            </div>
            <Field label="Emergency Contact Name">
              <input
                type="text"
                value={emergencyContactName}
                onChange={(e) => setEmergencyContactName(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Emergency Contact Phone">
              <input
                type="text"
                value={emergencyContactPhone}
                onChange={(e) => setEmergencyContactPhone(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
          </div>
        </section>

        {/* Section 3: Employment Information */}
        <section className="rounded-lg border border-zinc-200 bg-white p-5">
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-zinc-700">
            3. Employment Information
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Joining Date *">
              <input
                type="date"
                required
                value={hireDate}
                onChange={(e) => setHireDate(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Department *">
              <select
                required
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              >
                <option value="">Select Department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Designation *">
              <select
                required
                value={designationId}
                onChange={(e) => setDesignationId(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              >
                <option value="">Select Designation</option>
                {designations.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Field>
            {reportsToHr ? (
              <Field label="Direct HR Representative *">
                <select
                  value={assignedHrId}
                  onChange={(e) => setAssignedHrId(e.target.value)}
                  className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
                >
                  <option value="">Select HR Representative</option>
                  {eligibleHrUsers.map((hr) => (
                    <option key={hr.id} value={hr.id}>
                      {hr.username} ({hr.email})
                    </option>
                  ))}
                </select>
              </Field>
            ) : eligibleManagers.length > 0 ? (
              <Field label="Formal Reporting Authority *">
                <select
                  value={managerEmployeeId}
                  onChange={(e) => setManagerEmployeeId(e.target.value)}
                  className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
                >
                  <option value="">Select Reporting Authority</option>
                  {eligibleManagers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.employeeCode} — {m.firstName} {m.lastName}
                    </option>
                  ))}
                </select>
              </Field>
            ) : departmentId && designationId ? (
              <Field label="Formal Reporting Authority">
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  No reporting rules or eligible authorities configured for this designation.{' '}
                  <Link to="/hierarchy" className="font-semibold underline">
                    Configure in Hierarchy
                  </Link>
                </div>
              </Field>
            ) : null}
            <Field label="Employee ID *">
              <input
                type="text"
                required
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
                placeholder="e.g. EMP-1001"
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Username (Optional)">
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Optional — defaults to Employee ID if blank"
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Biometric Device PIN">
              <input
                type="text"
                value={biometricPin}
                onChange={(e) => setBiometricPin(e.target.value)}
                placeholder="Optional device PIN (not Employee Code)"
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Employment Type">
              <select
                value={employmentType}
                onChange={(e) =>
                  setEmploymentType(e.target.value as EmploymentType)
                }
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              >
                <option value="FULL_TIME">Full Time</option>
                <option value="PART_TIME">Part Time</option>
                <option value="CONTRACT">Contract</option>
                <option value="INTERN">Intern</option>
              </select>
            </Field>
            <Field label="Employment Status">
              <select
                value={employmentStatus}
                onChange={(e) =>
                  setEmploymentStatus(e.target.value as EmploymentStatus)
                }
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="PROBATION">PROBATION</option>
                <option value="ON_LEAVE">ON_LEAVE</option>
              </select>
            </Field>
            <Field label="Base Salary *">
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </Field>
          </div>
        </section>

        {/* Section 4: Guardian Information */}
        <section className="rounded-lg border border-zinc-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-700">
              4. Guardian Information (Max 2)
            </h3>
            {guardians.length < 2 && (
              <button
                type="button"
                onClick={addGuardian}
                className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
              >
                <Plus className="h-3.5 w-3.5" /> Add Guardian
              </button>
            )}
          </div>
          {guardians.length === 0 ? (
            <p className="text-xs text-zinc-500">
              No guardians added (optional).
            </p>
          ) : (
            <div className="space-y-4">
              {guardians.map((g) => (
                <div
                  key={g.priority}
                  className="rounded-md border border-zinc-200 bg-zinc-50 p-4"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-800">
                      Guardian {g.priority}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeGuardian(g.priority)}
                      className="text-red-600 hover:text-red-800"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Full Name *">
                      <input
                        type="text"
                        required
                        value={g.fullName}
                        onChange={(e) =>
                          updateGuardian(g.priority, 'fullName', e.target.value)
                        }
                        className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Relationship *">
                      <input
                        type="text"
                        required
                        value={g.relationship}
                        onChange={(e) =>
                          updateGuardian(
                            g.priority,
                            'relationship',
                            e.target.value,
                          )
                        }
                        className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Phone *">
                      <input
                        type="text"
                        required
                        value={g.phone}
                        onChange={(e) =>
                          updateGuardian(g.priority, 'phone', e.target.value)
                        }
                        className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Address">
                      <input
                        type="text"
                        value={g.address ?? ''}
                        onChange={(e) =>
                          updateGuardian(g.priority, 'address', e.target.value)
                        }
                        className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 5: Account Information & System Role */}
        <section className="rounded-lg border border-zinc-200 bg-zinc-50 p-5 text-xs text-zinc-700 space-y-3">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-800">
            5. Account Information & System Role
          </h3>
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">
              System Role (determines RBAC permissions)
            </label>
            <select
              value={roleCode}
              onChange={(e) => setRoleCode(e.target.value)}
              className="w-full max-w-md rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
            >
              {roles.length === 0 ? (
                <option value="EMPLOYEE_SELF_SERVICE">Employee Self-Service</option>
              ) : (
                roles.map((r) => (
                  <option key={r.id} value={r.code}>
                    {r.name} ({r.code})
                  </option>
                ))
              )}
            </select>
          </div>
          <ul className="list-disc space-y-1 pl-5">
            <li>Employee ID is generated automatically (`EMP-1001+`).</li>
            <li>Login username is set to the generated Employee ID.</li>
            <li>
              A secure temporary password is generated once and must be changed
              at first login.
            </li>
          </ul>
        </section>

        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !designationId}
            className="rounded-md bg-zinc-950 px-5 py-2 text-sm font-semibold text-yellow-400 hover:bg-zinc-800 disabled:opacity-60"
          >
            {submitting ? 'Creating Employee...' : 'Create Employee'}
          </button>
        </div>
      </form>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-zinc-700">
        {label}
      </label>
      {children}
    </div>
  );
}
