import { apiClient } from './client';

export interface SystemRoleOption {
  id: string;
  code: string;
  name: string;
  description?: string | null;
}

export async function fetchSystemRoles() {
  const res = await apiClient.get<SystemRoleOption[]>('/roles');
  return res.data;
}

export async function changeUserRole(
  userId: string,
  payload: {
    roleId?: string;
    roleCode?: string;
    designationId?: string;
    reason?: string;
  },
) {
  const res = await apiClient.patch(`/users/${userId}/role`, payload);
  return res.data;
}
