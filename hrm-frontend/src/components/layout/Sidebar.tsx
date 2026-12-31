import {
  Banknote,
  BarChart3,
  Briefcase,
  Building2,
  CalendarClock,
  CheckSquare,
  Clock,
  DollarSign,
  FileSpreadsheet,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  User,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export interface NavItem {
  label: string;
  path: string;
  icon: typeof LayoutDashboard;
  owner: 'Dev 1' | 'Dev 2' | 'Shared';
}

export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', path: '/', icon: LayoutDashboard, owner: 'Shared' },
  { label: 'My Profile', path: '/my-profile', icon: User, owner: 'Shared' },
  { label: 'Employees', path: '/employees', icon: Users, owner: 'Dev 1' },
  { label: 'Departments', path: '/departments', icon: Building2, owner: 'Dev 1' },
  { label: 'Designations', path: '/designations', icon: Briefcase, owner: 'Dev 1' },
  { label: 'Shifts', path: '/shifts', icon: CalendarClock, owner: 'Dev 1' },
  { label: 'Attendance', path: '/attendance', icon: CheckSquare, owner: 'Dev 1' },
  { label: 'Leave', path: '/leave', icon: Clock, owner: 'Dev 2' },
  { label: 'Overtime', path: '/overtime', icon: Clock, owner: 'Dev 2' },
  { label: 'Advance', path: '/advance', icon: Banknote, owner: 'Dev 2' },
  { label: 'Advances', path: '/advances', icon: Wallet, owner: 'Dev 2' },
  { label: 'Payroll', path: '/payroll', icon: DollarSign, owner: 'Dev 2' },
  { label: 'Statutory', path: '/statutory', icon: ShieldCheck, owner: 'Dev 2' },
  { label: 'Food Management', path: '/food-management', icon: Utensils, owner: 'Dev 2' },
  { label: 'Reports', path: '/reports', icon: FileSpreadsheet, owner: 'Shared' },
  { label: 'Settings', path: '/settings', icon: Settings, owner: 'Dev 1' },
];

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  items?: ReadonlyArray<{
    label: string;
    path: string;
    icon: typeof LayoutDashboard;
  }>;
  subtitle?: string;
}

export function Sidebar({
  open,
  onClose,
  items = NAV_ITEMS,
  subtitle = 'Manufacturing Ops',
}: SidebarProps) {
  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-zinc-950 text-zinc-100 border-r border-zinc-800 transition-transform duration-200 lg:static lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Company Logo Placeholder */}
        <div className="flex h-16 items-center justify-between border-b border-zinc-800 px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-yellow-400 font-bold text-zinc-950">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide text-white">
                SSFTW HRM
              </div>
              <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                {subtitle}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {(() => {
            const { user } = useAuth();
            return items.map((item) => {
              const Icon = item.icon;
              const targetPath =
                user?.category === 'CEO' && item.path === '/employees'
                  ? '/ceo/employees'
                  : item.path;
              return (
              <NavLink
                key={targetPath}
                to={targetPath}
                end={targetPath === '/'}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-yellow-400 text-zinc-950'
                      : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
              );
            });
          })()}
        </nav>

        <div className="border-t border-zinc-800 px-4 py-3 text-xs text-zinc-500">
          SSFTW Hardware Mfg. • v1.0 Demo
        </div>
      </aside>
    </>
  );
}
