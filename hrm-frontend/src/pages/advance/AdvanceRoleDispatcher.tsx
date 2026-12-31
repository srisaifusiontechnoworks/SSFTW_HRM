import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { CEOAdvancePage } from '../ceo/advance/CEOAdvancePage';
import { CIOAdvancePage } from '../cio/advance/CIOAdvancePage';
import { EmployeeAdvancePage } from '../employee/advance/EmployeeAdvancePage';
import { HRAdvancePage } from '../hr/advance/HRAdvancePage';
import { ManagerAdvancePage } from '../manager/advance/ManagerAdvancePage';
import { PPCAdvancePage } from '../ppc/advance/PPCAdvancePage';
import { SupervisorAdvancePage } from '../supervisor/advance/SupervisorAdvancePage';

export function AdvanceRoleDispatcher() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;

  switch (user.category) {
    case 'CEO':
      return <CEOAdvancePage />;
    case 'CIO':
      return <CIOAdvancePage />;
    case 'HR':
      return <HRAdvancePage />;
    case 'MANAGER':
      return <ManagerAdvancePage />;
    case 'PPC':
      return <PPCAdvancePage />;
    case 'SUPERVISOR':
      return <SupervisorAdvancePage />;
    case 'EMPLOYEE':
      return <EmployeeAdvancePage />;
    default:
      return (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-6 text-center text-sm font-medium text-[#D84B50]">
          Access denied. Unsupported user category.
        </div>
      );
  }
}
