import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { EmployeeLayout } from './components/layout/EmployeeLayout';
import { ManagerLayout } from './components/layout/ManagerLayout';
import { ProductionOpsLayout } from './components/layout/ProductionOpsLayout';
import { NAV_ITEMS } from './components/layout/Sidebar';
import { AuthProvider, useAuth } from './context/AuthContext';
import { I18nProvider } from './i18n/I18nContext';
import { AttendancePage } from './pages/AttendancePage';
import { CEOAttendancePage } from './pages/ceo/attendance/CEOAttendancePage';
import { ShiftManagementPage } from './pages/ShiftManagementPage';
import { CEOShiftManagementPage } from './pages/ceo/shifts/CEOShiftManagementPage';
import { EmployeeShiftsPage } from './pages/employee/shifts/EmployeeShiftsPage';
import { CreateEmployeePage } from './pages/CreateEmployeePage';
import { DashboardPage } from './pages/DashboardPage';
import { CEODashboardPage } from './pages/ceo/dashboard/CEODashboardPage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { DesignationsPage } from './pages/DesignationsPage';
import { EmployeeAttendancePage } from './pages/employee/attendance/EmployeeAttendancePage';
import { EmployeeDashboardPage } from './pages/employee/dashboard/EmployeeDashboardPage';
import { EmployeeDocumentsPage } from './pages/employee/documents/EmployeeDocumentsPage';
import { EmployeeLeavePage } from './pages/employee/leave/EmployeeLeavePage';
import { EmployeeOvertimePage } from './pages/employee/overtime/EmployeeOvertimePage';
import { EmployeeAdvancePage } from './pages/employee/advance/EmployeeAdvancePage';
import { EmployeePayrollPage } from './pages/employee/payroll/EmployeePayrollPage';
import { HRPayrollPage } from './pages/hr/payroll/HRPayrollPage';
import { CEOPayrollPage } from './pages/ceo/payroll/CEOPayrollPage';
import { HierarchyPage } from './pages/hierarchy/HierarchyPage';
import { ManagerPayrollPage } from './pages/manager/payroll/ManagerPayrollPage';
import { SupervisorPayrollPage } from './pages/supervisor/payroll/SupervisorPayrollPage';
import { PPCPayrollPage } from './pages/ppc/payroll/PPCPayrollPage';

function PayrollRoleDispatcher() {
  const { user } = useAuth();
  if (user?.category === 'HR') return <HRPayrollPage />;
  if (user?.category === 'CEO' || user?.category === 'CIO') return <CEOPayrollPage />;
  if (user?.category === 'MANAGER') return <ManagerPayrollPage />;
  if (user?.category === 'SUPERVISOR') return <SupervisorPayrollPage />;
  if (user?.category === 'PPC') return <PPCPayrollPage />;
  if (user?.category === 'EMPLOYEE') return <EmployeePayrollPage />;
  return <Navigate to="/dashboard" replace />;
}
import { ManagerAdvancePage } from './pages/manager/advance/ManagerAdvancePage';
import { ManagerOvertimePage } from './pages/manager/overtime/ManagerOvertimePage';
import { EmployeeProfilePage } from './pages/EmployeeProfilePage';
import { UnifiedMyProfilePage } from './pages/UnifiedMyProfilePage';
import { EmployeeSettingsPage } from './pages/employee/settings/EmployeeSettingsPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { CEOEmployeePage } from './pages/ceo/employees/CEOEmployeePage';
import { RoleRoute } from './components/auth/RoleRoute';
import { LeaveRoleDispatcher } from './pages/leave/LeaveRoleDispatcher';
import { OvertimeRoleDispatcher } from './pages/overtime/OvertimeRoleDispatcher';
import { AdvanceRoleDispatcher } from './pages/advance/AdvanceRoleDispatcher';
import { LoginPage } from './pages/auth/LoginPage';
import { ModulePlaceholderPage } from './pages/ModulePlaceholderPage';
import { SupervisorAllocationPage } from './pages/supervisor/requests/SupervisorAllocationPage';
import { SupervisorAttendancePage } from './pages/supervisor/attendance/SupervisorAttendancePage';
import { SupervisorDashboardPage } from './pages/supervisor/dashboard/SupervisorDashboardPage';
import { SupervisorIssuesPage } from './pages/supervisor/requests/SupervisorIssuesPage';
import { SupervisorLeavePage } from './pages/supervisor/leave/SupervisorLeavePage';
import { SupervisorMachinesPage } from './pages/supervisor/requests/SupervisorMachinesPage';
import { SupervisorProductionPage } from './pages/supervisor/requests/SupervisorProductionPage';
import { SupervisorTeamPage } from './pages/supervisor/team/SupervisorTeamPage';

function DashboardRouteDispatcher() {
  const { user } = useAuth();
  if (user?.category === 'CEO') {
    return <CEODashboardPage />;
  }
  return <DashboardPage />;
}

function AttendanceRouteDispatcher() {
  const { user } = useAuth();
  if (user?.category === 'CEO') {
    return <CEOAttendancePage />;
  }
  return <AttendancePage />;
}

function ShiftsRouteDispatcher() {
  const { user } = useAuth();
  if (user?.category === 'PPC') {
    return <Navigate to="/ppc/shifts" replace />;
  }
  if (user?.category === 'SUPERVISOR') {
    return <Navigate to="/supervisor/shifts" replace />;
  }
  if (user?.category === 'MANAGER') {
    return <Navigate to="/manager/shifts" replace />;
  }
  if (user?.category === 'CEO') {
    return <CEOShiftManagementPage />;
  }
  return <ShiftManagementPage />;
}

export function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/employee" element={<EmployeeLayout />}>
            <Route index element={<Navigate to="/employee/dashboard" replace />} />
            <Route path="dashboard" element={<EmployeeDashboardPage />} />
            <Route path="profile" element={<UnifiedMyProfilePage />} />
            <Route path="attendance" element={<EmployeeAttendancePage />} />
            <Route
              path="leave"
              element={
                <RoleRoute allowedCategories={['EMPLOYEE']}>
                  <EmployeeLeavePage />
                </RoleRoute>
              }
            />
            <Route
              path="shifts"
              element={<EmployeeShiftsPage />}
            />
            <Route
              path="overtime"
              element={
                <RoleRoute allowedCategories={['EMPLOYEE']}>
                  <EmployeeOvertimePage />
                </RoleRoute>
              }
            />
            <Route
              path="advance"
              element={
                <RoleRoute allowedCategories={['EMPLOYEE']}>
                  <EmployeeAdvancePage />
                </RoleRoute>
              }
            />
            <Route
              path="payroll"
              element={
                <RoleRoute allowedCategories={['EMPLOYEE']}>
                  <EmployeePayrollPage />
                </RoleRoute>
              }
            />
            <Route
              path="requests"
              element={<ModulePlaceholderPage title="My Requests" owner="Developer 2" />}
            />
            <Route path="documents" element={<EmployeeDocumentsPage />} />
            <Route path="settings" element={<EmployeeSettingsPage />} />
          </Route>
          <Route path="/manager" element={<ManagerLayout />}>
            <Route index element={<Navigate to="/manager/dashboard" replace />} />
            <Route path="dashboard" element={<SupervisorDashboardPage />} />
            <Route path="team" element={<SupervisorTeamPage />} />
            <Route path="team/:id" element={<EmployeeProfilePage />} />
            <Route path="attendance" element={<SupervisorAttendancePage />} />
            <Route
              path="shifts"
              element={<ShiftManagementPage />}
            />
            <Route
              path="overtime"
              element={
                <RoleRoute allowedCategories={['MANAGER']}>
                  <ManagerOvertimePage />
                </RoleRoute>
              }
            />
            <Route
              path="advance"
              element={
                <RoleRoute allowedCategories={['MANAGER']}>
                  <ManagerAdvancePage />
                </RoleRoute>
              }
            />
            <Route path="settings" element={<EmployeeSettingsPage />} />
          </Route>
          <Route path="/supervisor" element={<ProductionOpsLayout />}>
            <Route index element={<Navigate to="/supervisor/dashboard" replace />} />
            <Route path="leave" element={<LeaveRoleDispatcher />} />
            <Route path="dashboard" element={<SupervisorDashboardPage />} />
            <Route path="team" element={<SupervisorTeamPage />} />
            <Route path="team/:id" element={<EmployeeProfilePage />} />
            <Route path="attendance" element={<SupervisorAttendancePage />} />
            <Route path="leave" element={<SupervisorLeavePage />} />
            <Route
              path="shifts"
              element={<ShiftManagementPage />}
            />
            <Route
              path="overtime"
              element={
                <RoleRoute allowedCategories={['SUPERVISOR', 'PPC']}>
                  <OvertimeRoleDispatcher />
                </RoleRoute>
              }
            />
            <Route
              path="advance"
              element={
                <RoleRoute allowedCategories={['SUPERVISOR', 'PPC']}>
                  <AdvanceRoleDispatcher />
                </RoleRoute>
              }
            />
            <Route path="allocation" element={<SupervisorAllocationPage />} />
            <Route path="production" element={<SupervisorProductionPage />} />
            <Route path="machines" element={<SupervisorMachinesPage />} />
            <Route path="issues" element={<SupervisorIssuesPage />} />
            <Route path="profile" element={<UnifiedMyProfilePage />} />
            <Route path="settings" element={<EmployeeSettingsPage />} />
          </Route>
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardRouteDispatcher />} />
            <Route
              element={
                <RoleRoute allowedCategories={['HR', 'CEO', 'CIO']}>
                  <Outlet />
                </RoleRoute>
              }
            >
              <Route path="/employees" element={<EmployeesPage />} />
              <Route
                path="/ceo/employees"
                element={
                  <RoleRoute allowedCategories={['CEO']}>
                    <CEOEmployeePage />
                  </RoleRoute>
                }
              />
              <Route path="/employees/new" element={<CreateEmployeePage />} />
              <Route path="/employees/:id" element={<EmployeeProfilePage />} />
              <Route path="/departments" element={<DepartmentsPage />} />
              <Route path="/designations" element={<DesignationsPage />} />
              <Route path="/attendance" element={<AttendanceRouteDispatcher />} />
            </Route>
            <Route
              element={
                <RoleRoute
                  allowedCategories={[
                    'PPC',
                    'MANAGER',
                    'SUPERVISOR',
                    'HR',
                    'CEO',
                    'CIO',
                  ]}
                >
                  <Outlet />
                </RoleRoute>
              }
            >
              <Route path="/settings" element={<EmployeeSettingsPage />} />
              <Route path="/my-profile" element={<UnifiedMyProfilePage />} />
              <Route path="/shifts" element={<ShiftsRouteDispatcher />} />
              <Route path="/ppc/shifts" element={<ShiftManagementPage />} />
            </Route>
            <Route
              path="/leave"
              element={
                <RoleRoute
                  allowedCategories={[
                    'EMPLOYEE',
                    'MANAGER',
                    'PPC',
                    'SUPERVISOR',
                    'HR',
                    'CEO',
                    'CIO',
                  ]}
                >
                  <LeaveRoleDispatcher />
                </RoleRoute>
              }
            />
            <Route
              path="/overtime"
              element={
                <RoleRoute
                  allowedCategories={[
                    'EMPLOYEE',
                    'MANAGER',
                    'PPC',
                    'SUPERVISOR',
                    'HR',
                    'CEO',
                    'CIO',
                  ]}
                >
                  <OvertimeRoleDispatcher />
                </RoleRoute>
              }
            />
            <Route
              path="/advance"
              element={
                <RoleRoute
                  allowedCategories={[
                    'EMPLOYEE',
                    'MANAGER',
                    'PPC',
                    'SUPERVISOR',
                    'HR',
                    'CEO',
                    'CIO',
                  ]}
                >
                  <AdvanceRoleDispatcher />
                </RoleRoute>
              }
            />
            {NAV_ITEMS.filter(
              (item) =>
                item.path !== '/' &&
                item.path !== '/employees' &&
                item.path !== '/departments' &&
                item.path !== '/designations' &&
                item.path !== '/attendance' &&
                item.path !== '/shifts' &&
                item.path !== '/leave' &&
                item.path !== '/payroll' &&
                item.path !== '/advances',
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
            <Route
              path="/payroll"
              element={
                <RoleRoute allowedCategories={['HR', 'CEO', 'CIO', 'EMPLOYEE']}>
                  <PayrollRoleDispatcher />
                </RoleRoute>
              }
            />
            <Route
              path="/advances"
              element={
                <RoleRoute
                  allowedCategories={[
                    'HR',
                    'CEO',
                    'CIO',
                    'MANAGER',
                    'PPC',
                    'SUPERVISOR',
                    'EMPLOYEE',
                  ]}
                >
                  <AdvanceRoleDispatcher />
                </RoleRoute>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
          <Route
            path="/hr/payroll"
            element={
              <RoleRoute allowedCategories={['HR']}>
                <HRPayrollPage />
              </RoleRoute>
            }
          />
          <Route
            path="/ceo/payroll"
            element={
              <RoleRoute allowedCategories={['CEO', 'CIO']}>
                <CEOPayrollPage />
              </RoleRoute>
            }
          />
          <Route
            path="/cio/payroll"
            element={
              <RoleRoute allowedCategories={['CEO', 'CIO']}>
                <CEOPayrollPage />
              </RoleRoute>
            }
          />
          <Route
            path="/hierarchy"
            element={
              <RoleRoute allowedCategories={['CEO', 'CIO', 'HR', 'MANAGER', 'PPC', 'SUPERVISOR']}>
                <HierarchyPage />
              </RoleRoute>
            }
          />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </I18nProvider>
  );
}

export default App;
