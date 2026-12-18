import { apiClient } from './client';

export type DocumentCategory =
  | 'PHOTO'
  | 'IDENTITY'
  | 'EDUCATION'
  | 'EMPLOYMENT';

export interface EmployeeDocumentRecord {
  id: string;
  employeeId: string;
  category: DocumentCategory;
  title: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  uploadedBy?: {
    id: string;
    username: string;
  } | null;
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

  upload: async (
    employeeId: string,
    file: File,
    category: DocumentCategory,
    title: string,
    onProgress?: (percent: number) => void,
  ): Promise<EmployeeDocumentRecord> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', category);
    formData.append('title', title);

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
    payload: { title?: string; category?: DocumentCategory },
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
