import { apiClient } from './client';

export interface DepartmentRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateDepartmentPayload {
  name: string;
  code?: string;
  description?: string;
}

export interface UpdateDepartmentPayload {
  name?: string;
  code?: string;
  description?: string | null;
}

export async function fetchDepartmentsList() {
  const res = await apiClient.get<DepartmentRecord[]>('/departments');
  return res.data;
}

export async function fetchDepartmentById(id: string) {
  const res = await apiClient.get<DepartmentRecord>(`/departments/${id}`);
  return res.data;
}

export async function createDepartment(payload: CreateDepartmentPayload) {
  const res = await apiClient.post<DepartmentRecord>('/departments', payload);
  return res.data;
}

export async function updateDepartment(
  id: string,
  payload: UpdateDepartmentPayload,
) {
  const res = await apiClient.patch<DepartmentRecord>(
    `/departments/${id}`,
    payload,
  );
  return res.data;
}

export async function deleteDepartment(id: string) {
  const res = await apiClient.delete<DepartmentRecord>(`/departments/${id}`);
  return res.data;
}
