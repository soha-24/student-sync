export const DEFAULT_TENANT_ID = 'schoolsync';
export const SESSION_COOKIE_NAME = 'school_sync_session';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
export const PASSWORD_RESET_TTL_MS = 1000 * 60 * 15; // 15 minutes
export const DEFAULT_MAX_ATTENDANCE_DATE = '2026-12-03';
export const OUTBOX_MAX_ATTEMPTS = 3;

export const ROLES = ['admin', 'teacher', 'parent'] as const;
export const ATTENDANCE_STATUSES = ['Present', 'Late', 'Absent'] as const;

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
