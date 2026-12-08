import { ApiClientError } from '../services/apiClient';

/**
 * Error codes that mean the current staff session can no longer be used and
 * the user must sign in again.
 */
export const SESSION_ENDED_CODES = ['ACCOUNT_INACTIVE', 'TOKEN_EXPIRED'] as const;

/**
 * True when an API error means the session is over: the account was
 * deactivated, the token expired, or the server rejected the token (any 401).
 * Callers should log out and redirect to `/staff/login`.
 */
export function isSessionEndedError(err: unknown): boolean {
  if (!(err instanceof ApiClientError)) return false;
  if ((SESSION_ENDED_CODES as readonly string[]).includes(err.code)) return true;
  return err.statusCode === 401;
}
