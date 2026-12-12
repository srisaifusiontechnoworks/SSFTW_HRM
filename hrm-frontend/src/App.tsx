import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { NAV_ITEMS } from './components/layout/Sidebar';
import { AuthProvider } from './context/AuthContext';
import { AttendancePage } from './pages/AttendancePage';
import { DashboardPage } from './pages/DashboardPage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { DesignationsPage } from './pages/DesignationsPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { LoginPage } from './pages/LoginPage';
import { ModulePlaceholderPage } from './pages/ModulePlaceholderPage';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/departments" element={<DepartmentsPage />} />
            <Route path="/designations" element={<DesignationsPage />} />
            <Route path="/attendance" element={<AttendancePage />} />
            {NAV_ITEMS.filter(
              (item) =>
                item.path !== '/' &&
                item.path !== '/employees' &&
                item.path !== '/departments' &&
                item.path !== '/designations' &&
                item.path !== '/attendance',
            ).map((item) => (
              <Route
                key={item.path}
                path={item.path}
                element={
                  <ModulePlaceholderPage
                    title={item.label}
                    owner={item.owner}
                  />
                }
              />
            ))}
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
