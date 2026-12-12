import type { AppErrorCode } from './errors';

const GENERIC = 'Something went wrong. Please try again.';

const MESSAGES: Partial<Record<AppErrorCode, string>> = {
  NETWORK_ERROR: "Can't reach the server. Check your connection and try again.",
  BAD_RESPONSE: GENERIC,
  INTERNAL: GENERIC,
  NOT_FOUND: 'This item no longer exists.',
  VALIDATION_ERROR: 'Please check the highlighted fields.',
  RATE_LIMITED: 'Too many requests. Try again in a minute.',
  UNAUTHENTICATED: 'Your session has ended. Please log in again.',
  INVALID_CREDENTIALS: 'Invalid email or password',
  EMAIL_TAKEN: 'An account with this email already exists',
};

export function messageFor(code: AppErrorCode): string {
  return MESSAGES[code] ?? GENERIC;
}
