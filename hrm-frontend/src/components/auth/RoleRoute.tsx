import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth, type AuthUser } from '../../context/AuthContext';

export type UserCategory = AuthUser['category'];

interface RoleRouteProps {
  allowedCategories: readonly UserCategory[];
  children: ReactNode;
}

export function RoleRoute({ allowedCategories, children }: RoleRouteProps) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedCategories.includes(user.category)) {
    return (
      <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-6 text-center text-sm font-medium text-[#D84B50]">
        Access denied. You do not have permission to view this page.
      </div>
    );
  }

  return <>{children}</>;
}
