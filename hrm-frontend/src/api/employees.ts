import { apiClient } from './client';

export type AccountStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';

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

export interface EmployeeRecord {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  designation: string;
  designationId: string | null;
  departmentId: string | null;
  employmentStatus: string;
  hireDate: string;
  baseSalary: string | number;
  department: { id: string; code: string; name: string } | null;
  designationRef: { id: string; name: string } | null;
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

export interface CreateEmployeePayload {
  employeeCode: string;
  firstName: string;
  lastName: string;
  departmentId: string;
  designationId: string;
  hireDate: string;
  baseSalary: number;
  phone?: string;
  email?: string;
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
}

export async function fetchEmployees(params: {
  page?: number;
  limit?: number;
  search?: string;
  departmentId?: string;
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
