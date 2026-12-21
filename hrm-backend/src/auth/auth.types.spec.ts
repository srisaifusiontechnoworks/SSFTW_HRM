import { describe, expect, it } from 'vitest';
import {
  isManager,
  isManagerCategory,
  isPpc,
  isSupervisor,
  isTopExecutive,
} from './auth.types.js';

describe('Auth Category Helpers (M6.2.4.7)', () => {
  it('grants equal top-executive authority to CEO and CIO only', () => {
    expect(isTopExecutive({ category: 'CEO' })).toBe(true);
    expect(isTopExecutive({ category: 'CIO' })).toBe(true);
    expect(isTopExecutive({ category: 'MANAGER' })).toBe(false);
    expect(isTopExecutive({ category: 'HR' })).toBe(false);
    expect(isTopExecutive(null)).toBe(false);
  });

  it('recognizes MANAGER in isManager/isManagerCategory and rejects non-manager categories', () => {
    expect(isManager({ category: 'MANAGER' })).toBe(true);
    expect(isManagerCategory('MANAGER')).toBe(true);
    expect(isManager({ category: 'PPC' })).toBe(false);
    expect(isManager({ category: 'SUPERVISOR' })).toBe(false);
    expect(isManager({ category: 'EMPLOYEE' })).toBe(false);
  });

  it('identifies PPC and SUPERVISOR without granting Manager authority', () => {
    expect(isPpc({ category: 'PPC' })).toBe(true);
    expect(isPpc({ category: 'MANAGER' })).toBe(false);
    expect(isSupervisor({ category: 'SUPERVISOR' })).toBe(true);
    expect(isSupervisor({ category: 'PPC' })).toBe(false);
    expect(isSupervisor({ category: 'MANAGER' })).toBe(false);
  });
});
