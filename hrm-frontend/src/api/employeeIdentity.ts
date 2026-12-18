import { apiClient } from './client';

export type IdentityVerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export interface MaskedEmployeeIdentity {
  employeeId: string;
  panAvailable: boolean;
  panMasked: string | null;
  aadhaarAvailable: boolean;
  aadhaarMasked: string | null;
  verificationStatus: IdentityVerificationStatus;
  verifiedAt: string | null;
}

export interface UnmaskedEmployeeIdentity {
  employeeId: string;
  pan: string | null;
  aadhaar: string | null;
  verificationStatus: IdentityVerificationStatus;
}

export interface UpsertIdentityPayload {
  pan?: string;
  aadhaar?: string;
}

export interface VerifyIdentityPayload {
  status: IdentityVerificationStatus;
  reason?: string;
}

export const employeeIdentityApi = {
  getMasked: async (employeeId: string): Promise<MaskedEmployeeIdentity> => {
    const { data } = await apiClient.get<MaskedEmployeeIdentity>(
      `/employees/${employeeId}/identity`,
    );
    return data;
  },

  getMine: async (): Promise<MaskedEmployeeIdentity> => {
    const { data } = await apiClient.get<MaskedEmployeeIdentity>(
      '/employees/me/identity',
    );
    return data;
  },

  upsert: async (
    employeeId: string,
    payload: UpsertIdentityPayload,
  ): Promise<MaskedEmployeeIdentity> => {
    const { data } = await apiClient.put<MaskedEmployeeIdentity>(
      `/employees/${employeeId}/identity`,
      payload,
    );
    return data;
  },

  getUnmasked: async (
    employeeId: string,
  ): Promise<UnmaskedEmployeeIdentity> => {
    const { data } = await apiClient.get<UnmaskedEmployeeIdentity>(
      `/employees/${employeeId}/identity/unmasked`,
    );
    return data;
  },

  verify: async (
    employeeId: string,
    payload: VerifyIdentityPayload,
  ): Promise<MaskedEmployeeIdentity> => {
    const { data } = await apiClient.patch<MaskedEmployeeIdentity>(
      `/employees/${employeeId}/identity/verification`,
      payload,
    );
    return data;
  },
};
