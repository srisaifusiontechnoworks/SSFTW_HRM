import { useState } from 'react';
import { Bell, ChevronDown, LogIn, LogOut, Menu, User } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { NAV_ITEMS } from './Sidebar';

interface TopbarProps {
  onMenuClick: () => void;
}

export function Topbar({ onMenuClick }: TopbarProps) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.path === '/'
        ? location.pathname === '/'
        : location.pathname.startsWith(item.path),
    ) ?? NAV_ITEMS[0];

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-zinc-200 bg-white px-4 sm:px-6">
      {/* Left: Mobile menu + Title & Breadcrumbs */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="rounded-md p-2 text-zinc-600 hover:bg-zinc-100 lg:hidden"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div>
          <div className="flex items-center gap-1.5 text-xs text-zinc-500">
            <span>SSFTW HRM</span>
            <span>/</span>
            <span className="font-medium text-zinc-700">{currentNav.label}</span>
          </div>
          <h1 className="text-base font-semibold text-zinc-900 sm:text-lg">
            {currentNav.label}
          </h1>
        </div>
      </div>

      {/* Right: Notifications & Profile Menu */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="relative rounded-md p-2 text-zinc-600 hover:bg-zinc-100"
          aria-label="Notifications"
          title="Notifications (DEMO)"
        >
          <Bell className="h-5 w-5" />
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-yellow-400 ring-2 ring-white" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-sm hover:bg-zinc-100"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-900 text-yellow-400">
              <User className="h-4 w-4" />
            </div>
            <div className="hidden text-left sm:block">
              <div className="text-xs font-semibold text-zinc-900">
                {user ? user.username : 'Demo Preview'}
              </div>
              <div className="text-[11px] text-zinc-500">
                {user ? user.category : 'Not signed in'}
              </div>
            </div>
            <ChevronDown className="h-4 w-4 text-zinc-500" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-48 rounded-md border border-zinc-200 bg-white py-1 shadow-lg">
              {user ? (
                <>
                  <div className="border-b border-zinc-100 px-3 py-2 text-xs text-zinc-500">
                    Signed in as{' '}
                    <span className="font-semibold text-zinc-900">
                      {user.username}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-100"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate('/login');
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-100"
                >
                  <LogIn className="h-4 w-4" />
                  Sign in with API
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
