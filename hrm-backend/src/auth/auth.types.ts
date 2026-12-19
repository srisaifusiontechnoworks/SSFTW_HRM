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
