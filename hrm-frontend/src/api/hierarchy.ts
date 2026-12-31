import { apiClient } from './client';

export interface EffectiveResponsibility {
  userId: string;
  category: string;
  supervisorUserIds: string[];
  employeeIds: string[];
}

export interface SupervisorReassignmentRequestRecord {
  id: string;
  employeeId: string;
  fromSupervisorUserId: string | null;
  toSupervisorUserId: string;
  initiatedByUserId: string;
  initiatorCategory: string;
  status: string;
  reason: string;
  rejectionReason: string | null;
  createdAt: string;
}

export const hierarchyApi = {
  getResponsibility: async (userId?: string): Promise<EffectiveResponsibility> => {
    const { data } = await apiClient.get('/hierarchy/responsibility', {
      params: userId ? { userId } : undefined,
    });
    return data;
  },
  listReassignmentRequests: async (): Promise<SupervisorReassignmentRequestRecord[]> => {
    const { data } = await apiClient.get('/hierarchy/reassignment-requests');
    return data;
  },
  initiateReassignment: async (payload: {
    employeeId: string;
    toSupervisorUserId: string;
    reason: string;
  }) => {
    const { data } = await apiClient.post('/hierarchy/reassignment-requests', payload);
    return data;
  },
  reviewReassignment: async (
    id: string,
    payload: { decision: 'APPROVED' | 'REJECTED'; rejectionReason?: string },
  ) => {
    const { data } = await apiClient.patch(`/hierarchy/reassignment-requests/${id}/review`, payload);
    return data;
  },
  getEmployeeReporting: async (employeeId: string, supervisorUserId?: string) => {
    const { data } = await apiClient.get(`/hierarchy/employees/${employeeId}/reporting`, {
      params: supervisorUserId ? { supervisorUserId } : undefined,
    });
    return data as {
      employeeId: string;
      supervisorUserId: string | null;
      ppcUserId: string | null;
      managerUserId: string | null;
    };
  },
  listDesignationRules: async (departmentId?: string) => {
    const { data } = await apiClient.get('/hierarchy/designation-rules', {
      params: departmentId ? { departmentId } : undefined,
    });
    return data as Array<{
      id: string;
      departmentId: string;
      childDesignationId: string;
      parentDesignationId: string | null;
      reportsToHr: boolean;
      isActive: boolean;
    }>;
  },
  createDesignationRule: async (payload: {
    departmentId: string;
    childDesignationId: string;
    parentDesignationId?: string | null;
    reportsToHr?: boolean;
  }) => {
    const { data } = await apiClient.post('/hierarchy/designation-rules', payload);
    return data;
  },
  previewRuleImpact: async (id: string, isActive = false) => {
    const { data } = await apiClient.post(
      `/hierarchy/designation-rules/${id}/preview`,
      { isActive },
    );
    return data as {
      ruleId: string;
      targetIsActive: boolean;
      affectedEmployees: Array<{
        employeeId: string;
        employeeCode: string;
        name: string;
        status: 'VALID' | 'UNRESOLVED';
        reason: string;
      }>;
      hasUnresolved: boolean;
      snapshotHash: string;
    };
  },
  toggleDesignationRule: async (
    id: string,
    isActive: boolean,
    reason?: string,
    snapshotHash?: string,
  ) => {
    const { data } = await apiClient.patch(`/hierarchy/designation-rules/${id}`, {
      isActive,
      ...(reason ? { reason } : {}),
      ...(snapshotHash ? { snapshotHash } : {}),
    });
    return data;
  },
  getPermittedAuthorities: async (departmentId: string, designationId: string) => {
    const { data } = await apiClient.get('/hierarchy/permitted-authorities', {
      params: { departmentId, designationId },
    });
    return data as {
      reportsToHr: boolean;
      eligibleManagers: Array<{
        id: string;
        employeeCode: string;
        firstName: string;
        lastName: string;
        designationId: string;
        assignedHrId: string | null;
      }>;
      eligibleHrUsers: Array<{
        id: string;
        email: string;
        username: string;
      }>;
    };
  },
  previewReportingChange: async (
    employeeId: string,
    payload: { managerEmployeeId?: string | null; reportsToHr?: boolean },
  ) => {
    const { data } = await apiClient.post(
      `/hierarchy/employees/${employeeId}/reporting/preview`,
      payload,
    );
    return data as {
      employeeId: string;
      currentManagerEmployeeId: string | null;
      proposedManagerEmployeeId: string | null;
      reportsToHr: boolean;
      affectedDescendantIds: string[];
      snapshotHash: string;
    };
  },
  applyReportingChange: async (
    employeeId: string,
    payload: {
      managerEmployeeId?: string | null;
      reportsToHr?: boolean;
      assignedHrId?: string | null;
      reason: string;
      snapshotHash: string;
    },
  ) => {
    const { data } = await apiClient.post(
      `/hierarchy/employees/${employeeId}/reporting/apply`,
      payload,
    );
    return data;
  },
};
