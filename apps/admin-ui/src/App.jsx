import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import DashboardLayout from './components/DashboardLayout';
import LeadList from './components/LeadList';
import TrackingDetail from './components/TrackingDetail';
import LoginPage from './pages/LoginPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import AdminUsersPage from './pages/AdminUsersPage';
import AdminNotificationsPage from './pages/AdminNotificationsPage';
import { useCurrentUser } from './hooks/useCurrentUser';
import CustomerPortalPage from './pages/CustomerPortalPage';
import RevenuePage from './pages/RevenuePage';

function ProtectedRoutes() {
  const { isLoggedIn, requirePasswordChange } = useAuth();
  const currentUser = useCurrentUser();

  if (!isLoggedIn) {
    return <Navigate to="/login" replace />;
  }

  if (requirePasswordChange) {
    return (
      <Routes>
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route path="*" element={<Navigate to="/change-password" replace />} />
      </Routes>
    );
  }

  const defaultPath = currentUser?.role === 'ADMIN' ? '/admin/users' : '/';

  return (
    <Routes>
      <Route path="/" element={<DashboardLayout />}>
        <Route index element={<LeadList />} />
        <Route path="tracking/:id" element={<TrackingDetail />} />
        <Route path="admin/users" element={<AdminUsersPage />} />
        <Route path="admin/notifications" element={<AdminNotificationsPage />} />
        <Route path="admin/revenue" element={<RevenuePage />} />
        <Route path="*" element={<Navigate to={defaultPath} replace />} />
      </Route>
      <Route path="*" element={<Navigate to={defaultPath} replace />} />
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/track/:token" element={<CustomerPortalPage />} />
        <Route
          path="/*"
          element={
            <AuthProvider>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="*" element={<ProtectedRoutes />} />
              </Routes>
            </AuthProvider>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
