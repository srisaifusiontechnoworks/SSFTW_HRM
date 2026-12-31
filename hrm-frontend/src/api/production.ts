import { apiClient } from './client';

export type MachineStatus = 'RUNNING' | 'IDLE' | 'MAINTENANCE' | 'BREAKDOWN';
export type ProductionTaskStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'ON_HOLD';
export type IssuePriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type IssueStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export interface WorkCentreRecord {
  id: string;
  code: string;
  name: string;
  departmentId: string;
  supervisorId: string | null;
  status: string;
  _count?: { machines: number; tasks: number; issues: number };
}

export interface MachineRecord {
  id: string;
  code: string;
  name: string;
  category: string;
  location: string | null;
  workCentreId: string;
  status: MachineStatus;
  workCentre?: { id: string; code: string; name: string };
}

export interface ProductionTaskRecord {
  id: string;
  taskCode: string;
  title: string;
  workCentreId: string;
  machineId: string | null;
  assignedEmployeeId: string | null;
  plannedQty: number;
  completedQty: number;
  status: ProductionTaskStatus;
  workCentre?: { id: string; code: string; name: string };
  machine?: { id: string; code: string; name: string } | null;
}

export interface OperationalIssueRecord {
  id: string;
  title: string;
  description: string | null;
  workCentreId: string;
  machineId: string | null;
  priority: IssuePriority;
  status: IssueStatus;
  resolutionNotes: string | null;
  createdAt: string;
  workCentre?: { id: string; code: string; name: string };
  machine?: { id: string; code: string; name: string } | null;
}

export const productionApi = {
  listWorkCentres: async () =>
    (await apiClient.get<WorkCentreRecord[]>('/production/work-centres')).data,
  createWorkCentre: async (payload: {
    code: string;
    name: string;
    departmentId: string;
  }) =>
    (await apiClient.post<WorkCentreRecord>('/production/work-centres', payload))
      .data,

  listMachines: async () =>
    (await apiClient.get<MachineRecord[]>('/production/machines')).data,
  createMachine: async (payload: {
    code: string;
    name: string;
    category: string;
    location?: string;
    workCentreId: string;
  }) =>
    (await apiClient.post<MachineRecord>('/production/machines', payload)).data,
  updateMachineStatus: async (id: string, status: MachineStatus) =>
    (
      await apiClient.patch<MachineRecord>(`/production/machines/${id}/status`, {
        status,
      })
    ).data,

  listTasks: async () =>
    (await apiClient.get<ProductionTaskRecord[]>('/production/tasks')).data,
  createTask: async (payload: {
    taskCode: string;
    title: string;
    workCentreId: string;
    machineId?: string;
    assignedEmployeeId?: string;
    plannedQty: number;
  }) =>
    (await apiClient.post<ProductionTaskRecord>('/production/tasks', payload))
      .data,
  updateTask: async (
    id: string,
    payload: { completedQty?: number; status?: ProductionTaskStatus },
  ) =>
    (
      await apiClient.patch<ProductionTaskRecord>(
        `/production/tasks/${id}`,
        payload,
      )
    ).data,

  listIssues: async () =>
    (await apiClient.get<OperationalIssueRecord[]>('/production/issues')).data,
  createIssue: async (payload: {
    title: string;
    description?: string;
    workCentreId: string;
    machineId?: string;
    priority: IssuePriority;
  }) =>
    (await apiClient.post<OperationalIssueRecord>('/production/issues', payload))
      .data,
  updateIssue: async (
    id: string,
    payload: { status: IssueStatus; resolutionNotes?: string },
  ) =>
    (
      await apiClient.patch<OperationalIssueRecord>(
        `/production/issues/${id}`,
        payload,
      )
    ).data,
};
