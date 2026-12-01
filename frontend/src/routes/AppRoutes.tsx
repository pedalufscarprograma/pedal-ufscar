import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';

import { ProtectedRoute } from '../components/ProtectedRoute';
import { SeoManager } from '../components/SeoManager';

const LoginPage = lazy(() => import('../pages/LoginPage'));
const DashboardPage = lazy(() => import('../pages/DashboardPage'));
const UsersPage = lazy(() => import('../pages/UsersPage'));
const EquipmentsPage = lazy(() => import('../pages/EquipmentsPage'));
const LoansPage = lazy(() => import('../pages/LoansPage'));
const MaintenancePage = lazy(() => import('../pages/MaintenancePage'));
const LoanRequestsPage = lazy(() => import('../pages/LoanRequestsPage'));
const ReportsPage = lazy(() => import('../pages/ReportsPage'));
const AuditLogsPage = lazy(() => import('../pages/AuditLogsPage'));
const SettingsPage = lazy(() => import('../pages/SettingsPage'));
const OperatingHoursPage = lazy(() => import('../pages/OperatingHoursPage'));
const LostReportsPage = lazy(() => import('../pages/LostReportsPage'));
const LoanRenewalsPage = lazy(() => import('../pages/LoanRenewalsPage'));

const PublicRegisterPage = lazy(
  () => import('../pages/public/PublicRegisterPage'),
);
const PublicLoginPage = lazy(() => import('../pages/public/PublicLoginPage'));
const PublicDashboardPage = lazy(
  () => import('../pages/public/PublicDashboardPage'),
);
const PublicEquipmentPage = lazy(
  () => import('../pages/public/PublicEquipmentPage'),
);
const PublicForgotPasswordPage = lazy(
  () => import('../pages/public/PublicForgotPasswordPage'),
);

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="rounded-2xl bg-white px-6 py-4 text-sm font-semibold text-slate-600 shadow">
        Carregando...
      </div>
    </div>
  );
}

export function AppRoutes() {
  return (
    <>
      <SeoManager />
      <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        {/* Públicas */}
        <Route path="/" element={<LoginPage />} />
        <Route
          path="/public/register"
          element={<PublicRegisterPage />}
        />
        <Route
          path="/public/login"
          element={<PublicLoginPage />}
        />
        <Route
          path="/public/forgot-password"
          element={<PublicForgotPasswordPage />}
        />
        <Route
          path="/public/equipment/:id"
          element={<PublicEquipmentPage />}
        />
        <Route
          path="/public/dashboard"
          element={<PublicDashboardPage />}
        />

        {/* Protegidas */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/users"
          element={
            <ProtectedRoute>
              <UsersPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/equipments"
          element={
            <ProtectedRoute>
              <EquipmentsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/loans"
          element={
            <ProtectedRoute>
              <LoansPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/loan-renewals"
          element={
            <ProtectedRoute>
              <LoanRenewalsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/maintenance"
          element={
            <ProtectedRoute>
              <MaintenancePage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/loan-requests"
          element={
            <ProtectedRoute>
              <LoanRequestsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/reports"
          element={
            <ProtectedRoute>
              <ReportsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/audit-logs"
          element={
            <ProtectedRoute>
              <AuditLogsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/operating-hours"
          element={
            <ProtectedRoute>
              <OperatingHoursPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/lost-reports"
          element={
            <ProtectedRoute>
              <LostReportsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <SettingsPage />
            </ProtectedRoute>
          }
        />
      </Routes>
      </Suspense>
    </>
  );
}
