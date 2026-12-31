export type WorkflowInstanceStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | string;

export type WorkflowStepStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'SKIPPED'
  | 'CANCELLED'
  | string;

export interface WorkflowStepDto {
  id: string;
  stepOrder: number;
  stageType: string;
  assignedUserId: string | null;
  assignedRoleCategory: string | null;
  status: WorkflowStepStatus;
  skipReason: string | null;
  actedByUserId: string | null;
  actedAt: string | null;
  comments: string | null;
}

export interface WorkflowHistoryItemDto {
  id: string;
  stepOrder: number | null;
  action: string;
  actorUserId: string | null;
  actorCategory: string | null;
  comments: string | null;
  createdAt: string;
}

export interface WorkflowInstanceResponse {
  id: string;
  moduleType: string;
  entityId: string;
  status: WorkflowInstanceStatus;
  currentStepOrder: number | null;
  createdAt: string;
  completedAt: string | null;
  steps: WorkflowStepDto[];
  history: WorkflowHistoryItemDto[];
}
