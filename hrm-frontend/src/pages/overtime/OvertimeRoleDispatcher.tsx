import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { CEOOvertimePage } from '../ceo/overtime/CEOOvertimePage';
import { CIOOvertimePage } from '../cio/overtime/CIOOvertimePage';
import { EmployeeOvertimePage } from '../employee/overtime/EmployeeOvertimePage';
import { HROvertimePage } from '../hr/overtime/HROvertimePage';
import { ManagerOvertimePage } from '../manager/overtime/ManagerOvertimePage';
import { PPCOvertimePage } from '../ppc/overtime/PPCOvertimePage';
import { SupervisorOvertimePage } from '../supervisor/overtime/SupervisorOvertimePage';

export function OvertimeRoleDispatcher() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="py-8 text-center text-sm text-[#64748B]">Loading…</div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;

  switch (user.category) {
    case 'CEO':
      return <CEOOvertimePage />;
    case 'CIO':
      return <CIOOvertimePage />;
    case 'HR':
      return <HROvertimePage />;
    case 'MANAGER':
      return <ManagerOvertimePage />;
    case 'PPC':
      return <PPCOvertimePage />;
    case 'SUPERVISOR':
      return <SupervisorOvertimePage />;
    case 'EMPLOYEE':
      return <EmployeeOvertimePage />;
    default:
      return (
        <div className="rounded-xl border border-[#D84B50]/30 bg-[#D84B50]/10 p-6 text-center text-sm font-medium text-[#D84B50]">
          Access denied. Unsupported user category.
        </div>
      );
  }
}
