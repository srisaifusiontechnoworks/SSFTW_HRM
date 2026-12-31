import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarCheck,
  CalendarOff,
  Clock,
  Cpu,
  LayoutDashboard,
  Layers,
  Settings,
  Timer,
  User,
  Users,
} from 'lucide-react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

const SUPERVISOR_NAV = [
  { label: 'Dashboard', path: '/supervisor/dashboard', icon: LayoutDashboard },
  { label: 'My Profile', path: '/supervisor/profile', icon: User },
  { label: 'My Team', path: '/supervisor/team', icon: Users },
  { label: 'Attendance', path: '/supervisor/attendance', icon: CalendarCheck },
  { label: 'Leave', path: '/supervisor/leave', icon: CalendarOff },
  { label: 'Shift Management', path: '/supervisor/shifts', icon: Clock },
  { label: 'Overtime', path: '/supervisor/overtime', icon: Timer },
  { label: 'Work Allocation', path: '/supervisor/allocation', icon: Layers },
  { label: 'Production Monitoring', path: '/supervisor/production', icon: Activity },
  { label: 'Machine Status', path: '/supervisor/machines', icon: Cpu },
  { label: 'Operational Issues', path: '/supervisor/issues', icon: AlertTriangle },
  { label: 'Account Settings', path: '/supervisor/settings', icon: Settings },
] as const;

export function SupervisorLayout() {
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

  if (user.category !== 'SUPERVISOR') {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        items={SUPERVISOR_NAV}
        subtitle="Supervisor Portal"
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
