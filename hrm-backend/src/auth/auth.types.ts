import type { Request } from 'express';
import type { UserCategory, UserStatus } from '../generated/prisma/client.js';

export interface JwtPayload {
  sub: string;
  username: string;
  category: UserCategory;
}

export interface AuthenticatedUser {
  id: string;
  username: string;
  email: string | null;
  category: UserCategory;
  status: UserStatus;
  mustChangePassword: boolean;
  roles: string[];
  departmentScopeIds?: string[];
}

export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}

export const TOP_EXECUTIVE_CATEGORIES: readonly UserCategory[] = ['CEO', 'CIO'];

export const MANAGER_CATEGORIES: readonly UserCategory[] = ['MANAGER'];

export function isTopExecutive(
  user?: Pick<AuthenticatedUser, 'category'> | null,
): boolean {
  return Boolean(user && TOP_EXECUTIVE_CATEGORIES.includes(user.category));
}

export function isManagerCategory(category?: UserCategory | null): boolean {
  return Boolean(category && MANAGER_CATEGORIES.includes(category));
}

export function isManager(
  user?: Pick<AuthenticatedUser, 'category'> | null,
): boolean {
  return isManagerCategory(user?.category);
}

export function isPpc(
  user?: Pick<AuthenticatedUser, 'category'> | null,
): boolean {
  return user?.category === 'PPC';
}

export function isSupervisor(
  user?: Pick<AuthenticatedUser, 'category'> | null,
): boolean {
  return user?.category === 'SUPERVISOR';
}
