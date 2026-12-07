import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { AuthUser } from '../services/authService';

interface ProtectedRouteProps {
  roles?: AuthUser['role'][];
  children?: React.ReactNode;
}

/**
 * ProtectedRoute — renders children or nested routes only when user is authenticated
 * (and, when `roles` is provided, holds one of the allowed roles).
 * Redirects to /staff/login if unauthenticated, or /staff/orders if role is unauthorized.
 *
 * NOTE: This route guard is a UX convenience, NOT a security measure.
 * Every protected backend endpoint validates the JWT independently.
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ roles, children }) => {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-muted">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-brand border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-ink-muted font-medium">Memverifikasi sesi...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/staff/login" replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/staff/orders" replace />;
  }

  return children ? <>{children}</> : <Outlet />;
};
