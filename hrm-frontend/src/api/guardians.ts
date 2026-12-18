import { apiClient } from './client';

export interface GuardianRecord {
  id: string;
  employeeId: string;
  priority: 1 | 2;
  fullName: string;
  relationship: string;
  phone: string;
  address: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateGuardianPayload {
  priority: 1 | 2;
  fullName: string;
  relationship: string;
  phone: string;
  address?: string | null;
}

export interface UpdateGuardianPayload {
  priority?: 1 | 2;
  fullName?: string;
  relationship?: string;
  phone?: string;
  address?: string | null;
}

export const guardiansApi = {
  listByEmployee: async (employeeId: string): Promise<GuardianRecord[]> => {
    const { data } = await apiClient.get<GuardianRecord[]>(
      `/employees/${employeeId}/guardians`,
    );
    return data;
  },

  listMine: async (): Promise<GuardianRecord[]> => {
    const { data } = await apiClient.get<GuardianRecord[]>(
      '/employees/me/guardians',
    );
    return data;
  },

  create: async (
    employeeId: string,
    payload: CreateGuardianPayload,
  ): Promise<GuardianRecord> => {
    const { data } = await apiClient.post<GuardianRecord>(
      `/employees/${employeeId}/guardians`,
      payload,
    );
    return data;
  },

  update: async (
    employeeId: string,
    guardianId: string,
    payload: UpdateGuardianPayload,
  ): Promise<GuardianRecord> => {
    const { data } = await apiClient.patch<GuardianRecord>(
      `/employees/${employeeId}/guardians/${guardianId}`,
      payload,
    );
    return data;
  },

  remove: async (
    employeeId: string,
    guardianId: string,
  ): Promise<{ deleted: boolean; id: string }> => {
    const { data } = await apiClient.delete<{ deleted: boolean; id: string }>(
      `/employees/${employeeId}/guardians/${guardianId}`,
    );
    return data;
  },
};
