import { apiClient } from './client';

export interface DesignationRecord {
  id: string;
  departmentId: string;
  name: string;
  description: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateDesignationPayload {
  departmentId: string;
  name: string;
  description?: string;
}

export interface UpdateDesignationPayload {
  departmentId?: string;
  name?: string;
  description?: string | null;
}

export async function fetchDesignationsList(departmentId?: string) {
  const res = await apiClient.get<DesignationRecord[]>('/designations', {
    params: departmentId ? { departmentId } : undefined,
  });
  return res.data;
}

export async function fetchDesignationById(id: string) {
  const res = await apiClient.get<DesignationRecord>(`/designations/${id}`);
  return res.data;
}

export async function createDesignation(payload: CreateDesignationPayload) {
  const res = await apiClient.post<DesignationRecord>(
    '/designations',
    payload,
  );
  return res.data;
}

export async function updateDesignation(
  id: string,
  payload: UpdateDesignationPayload,
) {
  const res = await apiClient.patch<DesignationRecord>(
    `/designations/${id}`,
    payload,
  );
  return res.data;
}

export async function deleteDesignation(id: string) {
  const res = await apiClient.delete<DesignationRecord>(`/designations/${id}`);
  return res.data;
}
