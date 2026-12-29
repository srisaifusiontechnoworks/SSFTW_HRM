import { apiClient } from './client';

export type DocumentCategory =
  | 'PHOTO'
  | 'IDENTITY'
  | 'EDUCATION'
  | 'EMPLOYMENT';

export type DocumentReviewStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';
export type AddressType = 'PERMANENT' | 'TEMPORARY';
export type DocumentSubType =
  | 'PHOTOGRAPH'
  | 'PAN_CARD'
  | 'AADHAAR_CARD'
  | 'ADDRESS_PROOF_EB'
  | 'ADDRESS_PROOF_RENTAL'
  | 'ADDRESS_PROOF_GAS'
  | 'ADDRESS_PROOF_TELEPHONE'
  | 'ADDRESS_PROOF_OTHER'
  | 'EDUCATION_CERTIFICATE'
  | 'OFFER_LETTER'
  | 'APPOINTMENT_LETTER'
  | 'OTHER';

export interface DocumentAcknowledgementRecord {
  id: string;
  typedSignature: string;
  consentAccepted: boolean;
  documentChecksum: string;
  documentVersion: number;
  acknowledgedAt: string;
}

export interface EmployeeDocumentRecord {
  id: string;
  employeeId: string;
  category: DocumentCategory;
  subType?: DocumentSubType | null;
  addressType?: AddressType | null;
  title: string;
  mimeType: string;
  fileSize: number;
  checksum?: string | null;
  documentGroupId?: string | null;
  version?: number;
  isCurrent?: boolean;
  previousVersionId?: string | null;
  reviewStatus?: DocumentReviewStatus;
  reviewedById?: string | null;
  reviewedAt?: string | null;
  reviewReason?: string | null;
  createdAt: string;
  uploadedBy?: {
    id: string;
    username: string;
  } | null;
  reviewedBy?: {
    id: string;
    username: string;
  } | null;
  acknowledgements?: DocumentAcknowledgementRecord[];
}

export const employeeDocumentsApi = {
  list: async (employeeId: string): Promise<EmployeeDocumentRecord[]> => {
    const { data } = await apiClient.get<EmployeeDocumentRecord[]>(
      `/employees/${employeeId}/documents`,
    );
    return data;
  },

  listMine: async (): Promise<EmployeeDocumentRecord[]> => {
    const { data } = await apiClient.get<EmployeeDocumentRecord[]>(
      '/employees/me/documents',
    );
    return data;
  },

  fetchMyBlob: async (
    documentId: string,
    mode: 'download' | 'preview',
  ): Promise<Blob> => {
    const { data } = await apiClient.get<Blob>(
      `/employees/me/documents/${documentId}/${mode}`,
      { responseType: 'blob' },
    );
    return data;
  },

  uploadMine: async (
    file: File,
    category: DocumentCategory,
    title: string,
    onProgress?: (percent: number) => void,
    options?: { subType?: DocumentSubType; addressType?: AddressType },
  ): Promise<EmployeeDocumentRecord> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', category);
    formData.append('title', title);
    if (options?.subType) formData.append('subType', options.subType);
    if (options?.addressType) formData.append('addressType', options.addressType);

    const { data } = await apiClient.post<EmployeeDocumentRecord>(
      '/employees/me/documents',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (onProgress && evt.total) {
            onProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      },
    );
    return data;
  },

  upload: async (
    employeeId: string,
    file: File,
    category: DocumentCategory,
    title: string,
    onProgress?: (percent: number) => void,
    options?: { subType?: DocumentSubType; addressType?: AddressType },
  ): Promise<EmployeeDocumentRecord> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', category);
    formData.append('title', title);
    if (options?.subType) formData.append('subType', options.subType);
    if (options?.addressType) formData.append('addressType', options.addressType);

    const { data } = await apiClient.post<EmployeeDocumentRecord>(
      `/employees/${employeeId}/documents`,
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (onProgress && evt.total) {
            onProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      },
    );
    return data;
  },

  replace: async (
    employeeId: string,
    documentId: string,
    file: File,
    options?: {
      category?: DocumentCategory;
      subType?: DocumentSubType;
      addressType?: AddressType;
      title?: string;
    },
    onProgress?: (percent: number) => void,
  ): Promise<EmployeeDocumentRecord> => {
    const formData = new FormData();
    formData.append('file', file);
    if (options?.category) formData.append('category', options.category);
    if (options?.subType) formData.append('subType', options.subType);
    if (options?.addressType) formData.append('addressType', options.addressType);
    if (options?.title) formData.append('title', options.title);

    const { data } = await apiClient.post<EmployeeDocumentRecord>(
      `/employees/${employeeId}/documents/${documentId}/replace`,
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (onProgress && evt.total) {
            onProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      },
    );
    return data;
  },

  review: async (
    employeeId: string,
    documentId: string,
    payload: { status: 'VERIFIED' | 'REJECTED'; reason?: string },
  ): Promise<EmployeeDocumentRecord> => {
    const { data } = await apiClient.patch<EmployeeDocumentRecord>(
      `/employees/${employeeId}/documents/${documentId}/review`,
      payload,
    );
    return data;
  },

  versions: async (
    employeeId: string,
    documentId: string,
  ): Promise<EmployeeDocumentRecord[]> => {
    const { data } = await apiClient.get<EmployeeDocumentRecord[]>(
      `/employees/${employeeId}/documents/${documentId}/versions`,
    );
    return data;
  },

  myVersions: async (
    documentId: string,
  ): Promise<EmployeeDocumentRecord[]> => {
    const { data } = await apiClient.get<EmployeeDocumentRecord[]>(
      `/employees/me/documents/${documentId}/versions`,
    );
    return data;
  },

  acknowledgeMine: async (
    documentId: string,
    payload: { typedSignature: string; consentAccepted: boolean },
  ): Promise<DocumentAcknowledgementRecord> => {
    const { data } = await apiClient.post<DocumentAcknowledgementRecord>(
      `/employees/me/documents/${documentId}/acknowledge`,
      payload,
    );
    return data;
  },

  fetchBlob: async (
    employeeId: string,
    documentId: string,
    mode: 'download' | 'preview',
  ): Promise<Blob> => {
    const { data } = await apiClient.get<Blob>(
      `/employees/${employeeId}/documents/${documentId}/${mode}`,
      { responseType: 'blob' },
    );
    return data;
  },

  updateMetadata: async (
    employeeId: string,
    documentId: string,
    payload: {
      title?: string;
      category?: DocumentCategory;
      subType?: DocumentSubType;
      addressType?: AddressType | null;
      targetEmployeeId?: string;
    },
  ): Promise<EmployeeDocumentRecord> => {
    const { data } = await apiClient.patch<EmployeeDocumentRecord>(
      `/employees/${employeeId}/documents/${documentId}`,
      payload,
    );
    return data;
  },

  remove: async (
    employeeId: string,
    documentId: string,
  ): Promise<{ deleted: boolean; id: string }> => {
    const { data } = await apiClient.delete<{ deleted: boolean; id: string }>(
      `/employees/${employeeId}/documents/${documentId}`,
    );
    return data;
  },
};
