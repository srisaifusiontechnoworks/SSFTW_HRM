import { describe, expect, it } from 'vitest';
import {
  ACTIVE_PERMISSIONS,
  CATEGORY_DEFAULT_ACTIVE_PERMISSIONS,
  PERMISSION_CATALOGUE,
} from './permissions.constants.js';

describe('RBAC Permission Catalogue (M6.2.5.3.9.4)', () => {
  it('contains 64 unique permission codes with 45 ACTIVE permissions', () => {
    const codes = PERMISSION_CATALOGUE.map((p) => p.code);
    expect(codes).toHaveLength(64);
    expect(new Set(codes).size).toBe(64);
    expect(ACTIVE_PERMISSIONS).toHaveLength(45);
  });

  it('grants identical active permissions to CEO and CIO', () => {
    expect(CATEGORY_DEFAULT_ACTIVE_PERMISSIONS.CEO).toEqual(
      CATEGORY_DEFAULT_ACTIVE_PERMISSIONS.CIO,
    );
  });

  it('keeps MANAGER least-privilege (no HR-wide manage permissions)', () => {
    const mgr = CATEGORY_DEFAULT_ACTIVE_PERMISSIONS.MANAGER;
    expect(mgr).toContain('employee:read');
    expect(mgr).toContain('attendance:read');
    expect(mgr).not.toContain('employee:manage');
    expect(mgr).not.toContain('attendance:manage');
    expect(mgr).not.toContain('department:manage');
    expect(mgr).not.toContain('designation:manage');
  });

  it('keeps PPC and SUPERVISOR restricted to self-service plus assigned workflow permissions, and EMPLOYEE restricted to self-service', () => {
    for (const cat of ['PPC', 'SUPERVISOR'] as const) {
      expect(CATEGORY_DEFAULT_ACTIVE_PERMISSIONS[cat]).toEqual([
        'self_leave:create',
        'self_leave:read',
        'self_attendance:read',
        'workflow:read_assigned',
        'workflow:act_assigned',
      ]);
    }
    expect(CATEGORY_DEFAULT_ACTIVE_PERMISSIONS.EMPLOYEE).toEqual([
      'self_leave:create',
      'self_leave:read',
      'self_attendance:read',
    ]);
  });
});
