import { z } from 'zod';

/** Closed set of machine-readable error codes. Clients must switch on `code`, never on `message`. */
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'MALFORMED_JSON',
  'UNSUPPORTED_MEDIA_TYPE',
  'PAYLOAD_TOO_LARGE',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'EMAIL_NOT_VERIFIED',
  'INVALID_OR_EXPIRED_TOKEN',
  'CSRF_FAILED',
  'ORIGIN_NOT_ALLOWED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'SLOT_UNAVAILABLE',
  'VENUE_UNAVAILABLE',
  'NOT_AVAILABLE',
  'PRICE_CHANGED',
  'IDEMPOTENCY_KEY_REUSED',
  'INVALID_STATE_TRANSITION',
  'VERSION_CONFLICT',
  'FILE_REJECTED',
  'LISTING_INCOMPLETE',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const errorIssueSchema = z.object({
  path: z.string(),
  message: z.string(),
});
export type ErrorIssue = z.infer<typeof errorIssueSchema>;

export const errorResponseSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    requestId: z.string(),
    details: z.array(errorIssueSchema).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

/** `{ data: T }` success envelope. */
export function dataEnvelope<T extends z.ZodType>(schema: T) {
  return z.object({ data: schema });
}

export const pageInfoSchema = z.object({
  nextCursor: z.string().nullable(),
  limit: z.number().int().positive(),
});
export type PageInfo = z.infer<typeof pageInfoSchema>;

/** `{ data: T[], page: { nextCursor, limit } }` list envelope. */
export function pageEnvelope<T extends z.ZodType>(schema: T) {
  return z.object({ data: z.array(schema), page: pageInfoSchema });
}
