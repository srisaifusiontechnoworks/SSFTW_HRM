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
  phone?: string | null;
  email?: string | null;
  assignedHrId?: string | null;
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
