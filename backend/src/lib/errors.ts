import type { ErrorCode, ErrorIssue } from '@event-platform/shared';
import type { ZodError } from 'zod';

export class AppError extends Error {
  override readonly name = 'AppError';
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: readonly ErrorIssue[],
  ) {
    super(message);
  }
}

export function zodIssuesToDetails(error: ZodError): ErrorIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.') || '(root)',
    message: issue.message,
  }));
}

export const Errors = {
  validation: (details: readonly ErrorIssue[]) =>
    new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', details),
  unauthenticated: () => new AppError(401, 'UNAUTHENTICATED', 'Authentication required'),
  invalidCredentials: () => new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'),
  invalidToken: () => new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', 'The link is invalid or has expired'),
  emailNotVerified: () =>
    new AppError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email address to perform this action'),
  csrf: () => new AppError(403, 'CSRF_FAILED', 'CSRF validation failed'),
  originNotAllowed: () => new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Origin not allowed'),
  forbidden: () => new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action'),
  notFound: (resource = 'Resource') => new AppError(404, 'NOT_FOUND', `${resource} not found`),
  conflict: (message = 'Resource already exists') => new AppError(409, 'CONFLICT', message),
  unsupportedMediaType: () =>
    new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json'),
  rateLimited: () => new AppError(429, 'RATE_LIMITED', 'Too many requests, try again later'),
  slotUnavailable: () =>
    new AppError(409, 'SLOT_UNAVAILABLE', 'This time slot has just been booked. Please choose another time.'),
  venueUnavailable: (issues: readonly string[]) =>
    new AppError(
      422,
      'VENUE_UNAVAILABLE',
      'The venue is not available for the selected date and time',
      issues.map((message) => ({ path: 'schedule', message })),
    ),
  priceChanged: () =>
    new AppError(409, 'PRICE_CHANGED', 'The price has changed since you reviewed it. Please review the new quote.'),
  idempotencyKeyReused: () =>
    new AppError(422, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used with a different request'),
  invalidTransition: (message = 'This request can no longer be changed') =>
    new AppError(409, 'INVALID_STATE_TRANSITION', message),
  /** Optimistic concurrency: someone else saved a newer version first. */
  versionConflict: (resource = 'This') =>
    new AppError(409, 'VERSION_CONFLICT', `${resource} was changed by someone else. Reload to see the latest version.`),
  fileRejected: (message: string) => new AppError(422, 'FILE_REJECTED', message),
} as const;

/** Prisma known-request errors expose a string `code` (e.g. P2002 unique violation). */
export function prismaErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === 'string' && /^P\d{4}$/.test(code)) return code;
  }
  return undefined;
}

/**
 * Driver adapter failures that mean the database is temporarily unavailable (down, restarting or
 * saturated). Prisma reports them as P1001 for model queries but as P2010 for raw queries, so the
 * adapter's own `kind` is the reliable signal. Configuration faults (bad credentials, missing
 * database) are deliberately not listed: they are bugs, not outages.
 */
const UNAVAILABLE_DB_KINDS = new Set(['DatabaseNotReachable', 'ConnectionClosed', 'SocketTimeout', 'TooManyConnections']);

export function isDatabaseUnavailable(error: unknown): boolean {
  const kind = (error as { meta?: { driverAdapterError?: { cause?: { kind?: unknown } } } } | null)?.meta?.driverAdapterError
    ?.cause?.kind;
  return typeof kind === 'string' && UNAVAILABLE_DB_KINDS.has(kind);
}

/** PostgreSQL exclusion_violation (23P01) surfaced through Prisma's pg driver adapter. */
export function isExclusionViolation(error: unknown, constraint?: string): boolean {
  let text: string;
  try {
    text = `${String((error as Error)?.message ?? '')} ${JSON.stringify(error)}`;
  } catch {
    text = String(error);
  }
  return text.includes('23P01') || (constraint !== undefined && text.includes(constraint));
}
