import { useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

export function AppLayout() {
  const { user, isLoading } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (!isLoading && user?.category === 'EMPLOYEE') {
    return <Navigate to="/employee/dashboard" replace />;
  }

  if (!isLoading && user?.category === 'SUPERVISOR') {
    return <Navigate to="/supervisor/dashboard" replace />;
  }

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
