import type { UserCategory } from '../generated/prisma/client.js';

export type PermissionStatus =
  | 'ACTIVE'
  | 'INTEGRATION_CONTRACT'
  | 'NEEDS_DESIGN';

export interface PermissionDefinition {
  code: PermissionCode;
  resource: string;
  action: string;
  description: string;
  status: PermissionStatus;
}

export const PERMISSION_CATALOGUE = [
  // Self-service
  { code: 'self_leave:create', resource: 'self_leave', action: 'create', description: 'Apply for own leave and request cancellation', status: 'ACTIVE' },
  { code: 'self_leave:read', resource: 'self_leave', action: 'read', description: 'View own leave requests, balance, and history', status: 'ACTIVE' },
  { code: 'self_attendance:read', resource: 'self_attendance', action: 'read', description: 'View own attendance records', status: 'ACTIVE' },
  { code: 'self_attendance:punch', resource: 'self_attendance', action: 'punch', description: 'Submit own attendance punch', status: 'INTEGRATION_CONTRACT' },
  { code: 'self_profile:read', resource: 'self_profile', action: 'read', description: 'View own employee profile', status: 'INTEGRATION_CONTRACT' },
  { code: 'self_payslip:read', resource: 'self_payslip', action: 'read', description: 'View own payslips', status: 'INTEGRATION_CONTRACT' },

  // Leave and attendance administration
  { code: 'leave:read', resource: 'leave', action: 'read', description: 'View leave requests and balances within authorized scope', status: 'ACTIVE' },
  { code: 'leave:approve', resource: 'leave', action: 'approve', description: 'Approve or reject leave requests within authorized stage/scope', status: 'ACTIVE' },
  { code: 'attendance:read', resource: 'attendance', action: 'read', description: 'View attendance records within authorized scope', status: 'ACTIVE' },
  { code: 'attendance:manage', resource: 'attendance', action: 'manage', description: 'Record, import, or correct attendance records', status: 'ACTIVE' },

  // Employee administration
  { code: 'employee:read', resource: 'employee', action: 'read', description: 'View employee directory and profiles within authorized scope', status: 'ACTIVE' },
  { code: 'employee:manage', resource: 'employee', action: 'manage', description: 'Create and update employee master records', status: 'ACTIVE' },
  { code: 'employee_identity:read', resource: 'employee_identity', action: 'read', description: 'View masked employee identity information', status: 'INTEGRATION_CONTRACT' },
  { code: 'employee_identity:manage', resource: 'employee_identity', action: 'manage', description: 'Create or update employee identity information', status: 'INTEGRATION_CONTRACT' },
  { code: 'employee_identity:read_unmasked', resource: 'employee_identity', action: 'read_unmasked', description: 'View unmasked PAN/Aadhaar identity fields', status: 'INTEGRATION_CONTRACT' },
  { code: 'employee_identity:verify', resource: 'employee_identity', action: 'verify', description: 'Verify or reject employee identity records', status: 'INTEGRATION_CONTRACT' },
  { code: 'employee_document:read', resource: 'employee_document', action: 'read', description: 'View employee document metadata', status: 'INTEGRATION_CONTRACT' },
  { code: 'employee_document:upload', resource: 'employee_document', action: 'upload', description: 'Upload employee documents', status: 'INTEGRATION_CONTRACT' },
  { code: 'employee_document:download', resource: 'employee_document', action: 'download', description: 'Download employee documents', status: 'INTEGRATION_CONTRACT' },
  { code: 'employee_document:manage', resource: 'employee_document', action: 'manage', description: 'Update or delete employee documents', status: 'INTEGRATION_CONTRACT' },

  // Organization administration
  { code: 'department:read', resource: 'department', action: 'read', description: 'View departments', status: 'ACTIVE' },
  { code: 'department:manage', resource: 'department', action: 'manage', description: 'Create, update, or delete departments', status: 'ACTIVE' },
  { code: 'designation:read', resource: 'designation', action: 'read', description: 'View designations', status: 'ACTIVE' },
  { code: 'designation:manage', resource: 'designation', action: 'manage', description: 'Create, update, or delete designations', status: 'ACTIVE' },
  { code: 'users:manage', resource: 'users', action: 'manage', description: 'Manage user accounts', status: 'INTEGRATION_CONTRACT' },
  { code: 'roles:manage', resource: 'roles', action: 'manage', description: 'Manage roles and permission assignments', status: 'INTEGRATION_CONTRACT' },
  { code: 'system_settings:manage', resource: 'system_settings', action: 'manage', description: 'Manage system settings', status: 'INTEGRATION_CONTRACT' },

  // Production
  { code: 'production:read', resource: 'production', action: 'read', description: 'View production operations data', status: 'INTEGRATION_CONTRACT' },
  { code: 'production:manage', resource: 'production', action: 'manage', description: 'Manage production operations data', status: 'INTEGRATION_CONTRACT' },

  // Workflow
  { code: 'workflow:read_assigned', resource: 'workflow', action: 'read_assigned', description: 'View assigned workflow history and pending approval queue', status: 'ACTIVE' },
  { code: 'workflow:act_assigned', resource: 'workflow', action: 'act_assigned', description: 'Approve or reject explicitly assigned workflow steps', status: 'ACTIVE' },

  // Financial and reporting
  { code: 'company_reports:read', resource: 'company_reports', action: 'read', description: 'View company-wide reports', status: 'NEEDS_DESIGN' },
  { code: 'payroll:read', resource: 'payroll', action: 'read', description: 'View payroll runs and payslips', status: 'ACTIVE' },
  { code: 'payroll:process', resource: 'payroll', action: 'process', description: 'Process payroll runs', status: 'ACTIVE' },
  { code: 'payroll:structure_manage', resource: 'payroll', action: 'structure_manage', description: 'Manage employee salary structures', status: 'ACTIVE' },
  { code: 'payroll:approve_executive', resource: 'payroll', action: 'approve_executive', description: 'Executive approval of payroll runs', status: 'ACTIVE' },
  { code: 'payroll:pay', resource: 'payroll', action: 'pay', description: 'Execute payroll payments', status: 'ACTIVE' },
  { code: 'accounts:read', resource: 'accounts', action: 'read', description: 'View accounts data', status: 'NEEDS_DESIGN' },
  { code: 'accounts:manage', resource: 'accounts', action: 'manage', description: 'Manage accounts data', status: 'NEEDS_DESIGN' },

  // Overtime
  { code: 'overtime:lookup', resource: 'overtime', action: 'lookup', description: 'Lookup eligible supervisors, departments, and employees for OT', status: 'ACTIVE' },
  { code: 'overtime:read', resource: 'overtime', action: 'read', description: 'View overtime requests and workflow history within scope', status: 'ACTIVE' },
  { code: 'overtime:create_planned', resource: 'overtime', action: 'create_planned', description: 'Create planned overtime requests', status: 'ACTIVE' },
  { code: 'overtime:create_emergency', resource: 'overtime', action: 'create_emergency', description: 'Create emergency overtime requests', status: 'ACTIVE' },
  { code: 'overtime:assign_employees', resource: 'overtime', action: 'assign_employees', description: 'Assign or update employees on overtime requests', status: 'ACTIVE' },
  { code: 'overtime:approve', resource: 'overtime', action: 'approve', description: 'Review and approve/reject/return overtime requests', status: 'ACTIVE' },
  { code: 'overtime:verify_attendance', resource: 'overtime', action: 'verify_attendance', description: 'Verify attendance for approved overtime', status: 'ACTIVE' },
  { code: 'overtime:cancel', resource: 'overtime', action: 'cancel', description: 'Cancel overtime requests', status: 'ACTIVE' },
  { code: 'overtime:eligibility_read', resource: 'overtime', action: 'eligibility_read', description: 'View employee overtime eligibility', status: 'ACTIVE' },
  { code: 'overtime:eligibility_manage', resource: 'overtime', action: 'eligibility_manage', description: 'Manage employee overtime eligibility', status: 'ACTIVE' },
  { code: 'overtime:rate_read', resource: 'overtime', action: 'rate_read', description: 'View overtime rate configurations', status: 'ACTIVE' },
  { code: 'overtime:rate_manage', resource: 'overtime', action: 'rate_manage', description: 'Create or propose overtime rate configurations', status: 'ACTIVE' },
  { code: 'overtime:rate_approve', resource: 'overtime', action: 'rate_approve', description: 'Executive approval of overtime rate configurations', status: 'ACTIVE' },

  // Advance
  { code: 'advance:salary_component_read', resource: 'advance', action: 'salary_component_read', description: 'View trusted salary components for advance policy', status: 'ACTIVE' },
  { code: 'advance:read', resource: 'advance', action: 'read', description: 'View advance policies and requests', status: 'ACTIVE' },
  { code: 'advance:policy_manage', resource: 'advance', action: 'policy_manage', description: 'Create or propose advance policies', status: 'ACTIVE' },
  { code: 'advance:approve_executive', resource: 'advance', action: 'approve_executive', description: 'Executive approval of advance policies and requests', status: 'ACTIVE' },
  { code: 'advance:self_read', resource: 'advance', action: 'self_read', description: 'View own advance requests', status: 'ACTIVE' },
  { code: 'advance:self_apply', resource: 'advance', action: 'self_apply', description: 'Apply for own salary advance or loan', status: 'ACTIVE' },
  { code: 'advance:review_hr', resource: 'advance', action: 'review_hr', description: 'HR review of advance requests', status: 'ACTIVE' },
  { code: 'advance:disburse', resource: 'advance', action: 'disburse', description: 'Disburse approved advance requests', status: 'ACTIVE' },
  { code: 'advance:repayment_manage', resource: 'advance', action: 'repayment_manage', description: 'Record advance repayments', status: 'ACTIVE' },
  { code: 'advance:financial_read', resource: 'advance', action: 'financial_read', description: 'View advance request financial context', status: 'ACTIVE' },
  { code: 'advance:executive_read', resource: 'advance', action: 'executive_read', description: 'View executive advance summary', status: 'ACTIVE' },
  { code: 'advance:repayment_reverse', resource: 'advance', action: 'repayment_reverse', description: 'Reverse advance repayments', status: 'ACTIVE' },
] as const;

export type PermissionCode = (typeof PERMISSION_CATALOGUE)[number]['code'];

export const ACTIVE_PERMISSIONS = PERMISSION_CATALOGUE.filter(
  (p) => p.status === 'ACTIVE',
);

const EXECUTIVE_ACTIVE_PERMISSIONS: readonly PermissionCode[] = [
  'self_leave:create',
  'self_leave:read',
  'self_attendance:read',
  'leave:read',
  'leave:approve',
  'attendance:read',
  'attendance:manage',
  'employee:read',
  'employee:manage',
  'department:read',
  'department:manage',
  'designation:read',
  'designation:manage',
  'workflow:read_assigned',
  'workflow:act_assigned',
];

const HR_ACTIVE_PERMISSIONS: readonly PermissionCode[] = [
  'self_leave:create',
  'self_leave:read',
  'self_attendance:read',
  'leave:read',
  'leave:approve',
  'attendance:read',
  'attendance:manage',
  'employee:read',
  'employee:manage',
  'department:read',
  'department:manage',
  'designation:read',
  'designation:manage',
  'workflow:read_assigned',
  'workflow:act_assigned',
];

const MANAGER_ACTIVE_PERMISSIONS: readonly PermissionCode[] = [
  'self_leave:create',
  'self_leave:read',
  'self_attendance:read',
  'leave:read',
  'leave:approve',
  'employee:read',
  'attendance:read',
  'workflow:read_assigned',
  'workflow:act_assigned',
];

const SELF_SERVICE_ACTIVE_PERMISSIONS: readonly PermissionCode[] = [
  'self_leave:create',
  'self_leave:read',
  'self_attendance:read',
];

const PRODUCTION_OPS_ACTIVE_PERMISSIONS: readonly PermissionCode[] = [
  ...SELF_SERVICE_ACTIVE_PERMISSIONS,
  'workflow:read_assigned',
  'workflow:act_assigned',
];

export const CATEGORY_DEFAULT_ACTIVE_PERMISSIONS: Record<
  UserCategory,
  readonly PermissionCode[]
> = {
  CEO: EXECUTIVE_ACTIVE_PERMISSIONS,
  CIO: EXECUTIVE_ACTIVE_PERMISSIONS,
  HR: HR_ACTIVE_PERMISSIONS,
  MANAGER: MANAGER_ACTIVE_PERMISSIONS,
  PPC: PRODUCTION_OPS_ACTIVE_PERMISSIONS,
  SUPERVISOR: PRODUCTION_OPS_ACTIVE_PERMISSIONS,
  EMPLOYEE: SELF_SERVICE_ACTIVE_PERMISSIONS,
};
