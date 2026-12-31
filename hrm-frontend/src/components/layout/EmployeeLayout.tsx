import { useState } from 'react';
import {
  Banknote,
  CalendarCheck,
  CalendarOff,
  Clock,
  FileText,
  Inbox,
  LayoutDashboard,
  Settings,
  Timer,
  User,
} from 'lucide-react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

const EMPLOYEE_NAV = [
  { label: 'Dashboard', path: '/employee/dashboard', icon: LayoutDashboard },
  { label: 'My Profile', path: '/employee/profile', icon: User },
  { label: 'My Attendance', path: '/employee/attendance', icon: CalendarCheck },
  { label: 'My Leave', path: '/employee/leave', icon: CalendarOff },
  { label: 'My Shifts', path: '/employee/shifts', icon: Clock },
  { label: 'My Overtime', path: '/employee/overtime', icon: Timer },
  { label: 'My Advance', path: '/employee/advance', icon: Banknote },
  { label: 'My Payslips', path: '/employee/payroll', icon: FileText },
  { label: 'My Requests', path: '/employee/requests', icon: Inbox },
  { label: 'My Documents', path: '/employee/documents', icon: FileText },
  { label: 'Account Settings', path: '/employee/settings', icon: Settings },
] as const;

export function EmployeeLayout() {
  const { user, isLoading } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500">
        Restoring session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.category !== 'EMPLOYEE') {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        items={EMPLOYEE_NAV}
        subtitle="Employee Portal"
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
