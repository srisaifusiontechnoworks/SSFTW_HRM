import { apiClient } from './client';

export interface BiometricInputLogItem {
  id: string;
  serialNumber: string;
  deviceUserPin: string;
  punchTime: string;
  attState: number | null;
  mappingStatus: 'MAPPED' | 'UNMAPPED';
  processingStatus: string;
  employeeId: string | null;
  employeeCode: string | null;
  employeeName: string | null;
}

export interface BiometricInputLogsResponse {
  items: BiometricInputLogItem[];
  total: number;
  page: number;
  limit: number;
}

export async function fetchBiometricInputLogs(params: {
  page?: number;
  limit?: number;
  date?: string;
  deviceUserPin?: string;
  mappingStatus?: string;
}): Promise<BiometricInputLogsResponse> {
  const { data } = await apiClient.get<BiometricInputLogsResponse>(
    '/biometric/input-logs',
    { params },
  );
  return data;
}
