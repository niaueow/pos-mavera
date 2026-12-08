import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './useAuth';
import { isSessionEndedError } from '../utils/session';

/**
 * Returns a handler for API errors raised inside internal pages.
 * When the error means the session is over (ACCOUNT_INACTIVE, TOKEN_EXPIRED,
 * or any 401) it logs out, redirects to /staff/login, and returns true.
 * Otherwise it returns false so the caller can show its own error state.
 */
export function useSessionGuard(): (err: unknown) => boolean {
  const { logout } = useAuth();
  const navigate = useNavigate();

  return useCallback(
    (err: unknown) => {
      if (!isSessionEndedError(err)) return false;
      logout();
      navigate('/staff/login', { replace: true });
      return true;
    },
    [logout, navigate]
  );
}
