import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { CEOLeavePage } from '../ceo/leave/CEOLeavePage';
import { EmployeeLeavePage } from '../employee/leave/EmployeeLeavePage';
import { HrLeavePage } from '../hr/leave/HrLeavePage';
import { ManagerLeavePage } from '../manager/leave/ManagerLeavePage';
import { PPCLeavePage } from '../ppc/leave/PPCLeavePage';
import { SupervisorLeavePage } from '../supervisor/leave/SupervisorLeavePage';

export function LeaveRoleDispatcher() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  switch (user.category) {
    case 'EMPLOYEE':
      return <EmployeeLeavePage />;
    case 'SUPERVISOR':
      return <SupervisorLeavePage />;
    case 'PPC':
      return <PPCLeavePage />;
    case 'MANAGER':
      return <ManagerLeavePage />;
    case 'HR':
      return <HrLeavePage />;
    case 'CEO':
    case 'CIO':
      return <CEOLeavePage />;
    default:
      return (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-6 text-center text-sm font-medium text-[#D84B50]">
          Access denied. Unsupported user category.
        </div>
      );
  }
}
