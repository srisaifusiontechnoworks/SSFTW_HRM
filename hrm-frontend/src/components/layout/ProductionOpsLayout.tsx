import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Banknote,
  CalendarCheck,
  CalendarOff,
  Clock,
  Cpu,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Settings,
  Timer,
  Users,
  X,
} from 'lucide-react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const PPC_NAV = [
  { label: 'Dashboard', path: '/supervisor/dashboard', icon: LayoutDashboard },
  { label: 'Supervisor Teams', path: '/supervisor/team', icon: Users },
  { label: 'Attendance', path: '/supervisor/attendance', icon: CalendarCheck },
  { label: 'Shift Management', path: '/supervisor/shifts', icon: Clock },
  { label: 'Work Allocation', path: '/supervisor/allocation', icon: Layers },
  { label: 'Production Monitoring', path: '/supervisor/production', icon: Activity },
  { label: 'Machine Status', path: '/supervisor/machines', icon: Cpu },
  { label: 'Operational Issues', path: '/supervisor/issues', icon: AlertTriangle },
  { label: 'My Leave', path: '/supervisor/leave', icon: CalendarOff },
  { label: 'Overtime', path: '/supervisor/overtime', icon: Timer },
  { label: 'My Advance', path: '/supervisor/advance', icon: Banknote },
  { label: 'Account Settings', path: '/supervisor/settings', icon: Settings },
] as const;

const SUPERVISOR_OPS_NAV = [
  { label: 'Dashboard', path: '/supervisor/dashboard', icon: LayoutDashboard },
  { label: 'My Assigned Team', path: '/supervisor/team', icon: Users },
  { label: 'Attendance', path: '/supervisor/attendance', icon: CalendarCheck },
  { label: 'Shift Management', path: '/supervisor/shifts', icon: Clock },
  { label: 'Work Allocation', path: '/supervisor/allocation', icon: Layers },
  { label: 'Machine Status', path: '/supervisor/machines', icon: Cpu },
  { label: 'Operational Issues', path: '/supervisor/issues', icon: AlertTriangle },
  { label: 'My Leave', path: '/supervisor/leave', icon: CalendarOff },
  { label: 'Overtime', path: '/supervisor/overtime', icon: Timer },
  { label: 'My Advance', path: '/supervisor/advance', icon: Banknote },
  { label: 'Account Settings', path: '/supervisor/settings', icon: Settings },
] as const;

export function ProductionOpsLayout() {
  const { user, isLoading, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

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

  if (user.category !== 'PPC' && user.category !== 'SUPERVISOR') {
    return <Navigate to="/" replace />;
  }

  const navItems = user.category === 'PPC' ? PPC_NAV : SUPERVISOR_OPS_NAV;

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-zinc-900 text-zinc-100">
      <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
        <div>
          <div className="text-sm font-bold tracking-wide text-white">
            SSFTW HRM
          </div>
          <div className="text-[11px] text-zinc-400">Production Operations</div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 md:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-zinc-800 p-3">
        <div className="mb-2 px-2">
          <div className="truncate text-xs font-medium text-zinc-200">
            {user.username}
          </div>
          <div className="text-[11px] text-zinc-400">{user.category}</div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900">
      <aside className="hidden w-60 shrink-0 md:block">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="w-60 shrink-0">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation"
            className="flex-1 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-zinc-200 bg-white px-4 md:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded p-1.5 text-zinc-600 hover:bg-zinc-100 md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-sm font-semibold text-zinc-800">
              {navItems.find((n) => n.path === location.pathname)?.label ??
                'Production Operations'}
            </h1>
          </div>
          <span className="text-xs text-zinc-500">{user.username}</span>
        </header>

        <main className="flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
