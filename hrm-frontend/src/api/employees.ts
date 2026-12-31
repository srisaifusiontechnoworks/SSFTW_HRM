import { apiClient } from './client';

export type AccountStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
export type Gender = 'MALE' | 'FEMALE' | 'OTHER';
export type MaritalStatus = 'SINGLE' | 'MARRIED' | 'DIVORCED' | 'WIDOWED';
export type EmploymentType = 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERN';
export type EmploymentStatus =
  | 'ACTIVE'
  | 'PROBATION'
  | 'ON_LEAVE'
  | 'TERMINATED'
  | 'RESIGNED';

export interface Department {
  id: string;
  code: string;
  name: string;
}

export interface Designation {
  id: string;
  departmentId: string;
  name: string;
}

export interface EmployeeGuardianRecord {
  id: string;
  priority: number;
  fullName: string;
  relationship: string;
  phone: string;
  address: string | null;
}

export interface EducationFieldConfigItem {
  key: string;
  label: string;
  required: boolean;
  type?: string;
}

export interface EducationConfigRecord {
  id: string | null;
  departmentId: string | null;
  designationId: string | null;
  isEnabled: boolean;
  fieldsConfig: EducationFieldConfigItem[];
}

export interface EmployeeEducationRecord {
  id?: string;
  qualification?: string | null;
  institution?: string | null;
  boardOrUniversity?: string | null;
  passingYear?: number | null;
  gradeOrPercentage?: string | null;
  specialization?: string | null;
  customFields?: Record<string, unknown> | null;
}

export interface EmployeeRecord {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  dateOfBirth?: string | null;
  gender?: Gender | null;
  maritalStatus?: MaritalStatus | null;
  bloodGroup?: string | null;
  phone: string | null;
  address?: string | null;
  permanentAddressLine1?: string | null;
  permanentAddressLine2?: string | null;
  permanentLandmark?: string | null;
  permanentCountry?: string | null;
  permanentState?: string | null;
  permanentDistrict?: string | null;
  permanentCity?: string | null;
  permanentPinCode?: string | null;
  sameAsPermanentAddress?: boolean;
  temporaryAddressLine1?: string | null;
  temporaryAddressLine2?: string | null;
  temporaryLandmark?: string | null;
  temporaryCountry?: string | null;
  temporaryState?: string | null;
  temporaryDistrict?: string | null;
  temporaryCity?: string | null;
  temporaryPinCode?: string | null;
  educationEnabled?: boolean;
  educationRecords?: EmployeeEducationRecord[];
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  designation: string;
  designationId: string | null;
  departmentId: string | null;
  assignedHrId?: string | null;
  employmentType?: EmploymentType;
  employmentStatus: EmploymentStatus;
  hireDate: string;
  baseSalary: string | number;
  department: { id: string; code: string; name: string } | null;
  designationRef: { id: string; name: string } | null;
  assignedHr?: {
    id: string;
    username: string;
    email: string | null;
    category: string;
    status: AccountStatus;
    employee?: {
      firstName: string;
      lastName: string;
      employeeCode: string;
    } | null;
  } | null;
  guardians?: EmployeeGuardianRecord[];
  user: {
    id: string;
    username: string;
    email: string | null;
    category: string;
    status: AccountStatus;
    mustChangePassword: boolean;
  };
}

export interface PaginatedEmployeesResponse {
  data: EmployeeRecord[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface GuardianInputPayload {
  priority: 1 | 2;
  fullName: string;
  relationship: string;
  phone: string;
  address?: string;
}

export interface CreateEmployeePayload {
  firstName: string;
  lastName: string;
  departmentId: string;
  designationId: string;
  hireDate: string;
  baseSalary: number;
  dateOfBirth?: string;
  gender?: Gender;
  maritalStatus?: MaritalStatus;
  bloodGroup?: string;
  phone?: string;
  email?: string;
  address?: string;
  permanentAddressLine1?: string;
  permanentAddressLine2?: string;
  permanentLandmark?: string;
  permanentCountry?: string;
  permanentState?: string;
  permanentDistrict?: string;
  permanentCity?: string;
  permanentPinCode?: string;
  sameAsPermanentAddress?: boolean;
  temporaryAddressLine1?: string;
  temporaryAddressLine2?: string;
  temporaryLandmark?: string;
  temporaryCountry?: string;
  temporaryState?: string;
  temporaryDistrict?: string;
  temporaryCity?: string;
  temporaryPinCode?: string;
  educationEnabled?: boolean;
  educationRecords?: EmployeeEducationRecord[];
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  employmentType?: EmploymentType;
  employmentStatus?: EmploymentStatus;
  roleCode?: string;
  guardians?: GuardianInputPayload[];
}

export interface UpdateEmployeePayload {
  firstName?: string;
  lastName?: string;
  departmentId?: string;
  designationId?: string;
  hireDate?: string;
  baseSalary?: number;
  dateOfBirth?: string | null;
  gender?: Gender | null;
  maritalStatus?: MaritalStatus | null;
  bloodGroup?: string | null;
  phone?: string | null;
  email?: string | null;
<<<<<<< HEAD
  address?: string | null;
  permanentAddressLine1?: string | null;
  permanentAddressLine2?: string | null;
  permanentLandmark?: string | null;
  permanentCountry?: string | null;
  permanentState?: string | null;
  permanentDistrict?: string | null;
  permanentCity?: string | null;
  permanentPinCode?: string | null;
  sameAsPermanentAddress?: boolean;
  temporaryAddressLine1?: string | null;
  temporaryAddressLine2?: string | null;
  temporaryLandmark?: string | null;
  temporaryCountry?: string | null;
  temporaryState?: string | null;
  temporaryDistrict?: string | null;
  temporaryCity?: string | null;
  temporaryPinCode?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  employmentType?: EmploymentType;
  employmentStatus?: EmploymentStatus;
  educationEnabled?: boolean;
  educationRecords?: EmployeeEducationRecord[];
=======
  assignedHrId?: string | null;
>>>>>>> 9ef4ef764051911ae00a1f7da035f67bc53f6f55
}

export async function fetchEmployees(params: {
  page?: number;
  limit?: number;
  search?: string;
  departmentId?: string;
  designationId?: string;
  employmentStatus?: string;
}) {
  const res = await apiClient.get<PaginatedEmployeesResponse>('/employees', {
    params,
  });
  return res.data;
}

export async function fetchEmployeeById(id: string) {
  const res = await apiClient.get<EmployeeRecord>(`/employees/${id}`);
  return res.data;
}

export async function createEmployee(payload: CreateEmployeePayload) {
  const res = await apiClient.post<{
    employee: EmployeeRecord;
    account: EmployeeRecord['user'];
    temporaryPassword: string;
  }>('/employees', payload);
  return res.data;
}

export async function updateEmployee(
  id: string,
  payload: UpdateEmployeePayload,
) {
  const res = await apiClient.patch<EmployeeRecord>(
    `/employees/${id}`,
    payload,
  );
  return res.data;
}

export async function archiveEmployee(id: string, reason: string) {
  const { data } = await apiClient.delete(`/employees/${id}`, {
    data: { reason },
  });
  return data;
}

export async function updateEmployeeStatus(id: string, status: AccountStatus) {
  const res = await apiClient.patch<EmployeeRecord>(
    `/employees/${id}/status`,
    { status },
  );
  return res.data;
}

export async function fetchDepartments() {
  const res = await apiClient.get<Department[]>('/departments');
  return res.data;
}

export async function fetchDesignations(departmentId?: string) {
  const res = await apiClient.get<Designation[]>('/designations', {
    params: departmentId ? { departmentId } : undefined,
  });
  return res.data;
}

export interface EmployeeActivityItem {
  id: string;
  action: string;
  resource: string;
  createdAt: string;
  actorUsername: string;
  details: Record<string, unknown>;
}

export async function fetchEmployeeActivity(
  employeeId: string,
): Promise<EmployeeActivityItem[]> {
  const { data } = await apiClient.get<EmployeeActivityItem[]>(
    `/employees/${employeeId}/activity`,
  );
  return data;
}

export async function fetchMyProfile(): Promise<EmployeeRecord> {
  const { data } = await apiClient.get<EmployeeRecord>('/employees/me');
  return data;
}

export async function fetchEducationConfig(params?: {
  departmentId?: string;
  designationId?: string;
}): Promise<EducationConfigRecord> {
  const { data } = await apiClient.get<EducationConfigRecord>(
    '/employees/education-config',
    { params },
  );
  return data;
}

export async function upsertEducationConfig(payload: {
  departmentId?: string | null;
  designationId?: string | null;
  isEnabled?: boolean;
  fieldsConfig: EducationFieldConfigItem[];
}): Promise<EducationConfigRecord> {
  const { data } = await apiClient.put<EducationConfigRecord>(
    '/employees/education-config',
    payload,
  );
  return data;
}

export async function fetchEmployeeEducation(employeeId: string) {
  const { data } = await apiClient.get<{
    employeeId: string;
    educationEnabled: boolean;
    educationRecords: EmployeeEducationRecord[];
    config: EducationConfigRecord;
  }>(`/employees/${employeeId}/education`);
  return data;
}

export async function upsertEmployeeEducation(
  employeeId: string,
  payload: { educationEnabled: boolean; educationRecords?: EmployeeEducationRecord[] },
) {
  const { data } = await apiClient.put(`/employees/${employeeId}/education`, payload);
  return data;
}

export async function fetchMyEducation() {
  const { data } = await apiClient.get<{
    employeeId: string;
    educationEnabled: boolean;
    educationRecords: EmployeeEducationRecord[];
    config: EducationConfigRecord;
  }>('/employees/me/education');
  return data;
}

export async function upsertMyEducation(payload: {
  educationEnabled: boolean;
  educationRecords?: EmployeeEducationRecord[];
}) {
  const { data } = await apiClient.put('/employees/me/education', payload);
  return data;
}
