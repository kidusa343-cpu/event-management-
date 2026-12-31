import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ErrorCode, ErrorIssue } from '@event-platform/shared';
import { ZodError } from 'zod';
import { AppError, Errors, isDatabaseUnavailable, prismaErrorCode, zodIssuesToDetails } from '../lib/errors.js';
import type { Logger } from '../lib/logger.js';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(Errors.notFound('Route'));
};

interface Mapped {
  status: number;
  code: ErrorCode;
  message: string;
  details?: readonly ErrorIssue[] | undefined;
  expected: boolean;
}

/** body-parser / raw-body errors carry a `type` and `status`. */
function bodyParserError(err: unknown): Mapped | undefined {
  if (typeof err !== 'object' || err === null || !('type' in err)) return undefined;
  switch ((err as { type: unknown }).type) {
    case 'entity.parse.failed':
      return { status: 400, code: 'MALFORMED_JSON', message: 'Malformed JSON body', expected: true };
    case 'entity.too.large':
      return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large', expected: true };
    case 'encoding.unsupported':
    case 'charset.unsupported':
      return { status: 415, code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Unsupported encoding', expected: true };
    default:
      return undefined;
  }
}

export function mapError(err: unknown): Mapped {
  if (err instanceof AppError) {
    return { status: err.status, code: err.code, message: err.message, details: err.details, expected: true };
  }
  if (err instanceof ZodError) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: zodIssuesToDetails(err),
      expected: true,
    };
  }
  const parserError = bodyParserError(err);
  if (parserError) return parserError;
  // Not a bug: no free connection within the pool's timeout, or the database did not answer or went away (pg, pg-pool).
  if (err instanceof Error && /^(timeout exceeded when trying to connect|Connection terminated\b)/.test(err.message)) {
    return { status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable', expected: false };
  }

  if (isDatabaseUnavailable(err)) {
    return { status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable', expected: false };
  }

  switch (prismaErrorCode(err)) {
    case 'P2002':
      return { status: 409, code: 'CONFLICT', message: 'Resource already exists', expected: true };
    case 'P2025':
      return { status: 404, code: 'NOT_FOUND', message: 'Resource not found', expected: true };
    case 'P1001':
    case 'P1002':
    case 'P2024':
    case 'P2028': // could not start a transaction in time (pool saturated)
      return { status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable', expected: false };
    default:
      return { status: 500, code: 'INTERNAL_ERROR', message: 'An unexpected error occurred', expected: false };
  }
}

/** Central error handler: consistent envelope, no stack traces or DB internals in responses. */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err: unknown, req, res, next) => {
    if (res.headersSent) return next(err);
    const mapped = mapError(err);
    if (mapped.expected) {
      logger.debug({ requestId: req.requestId, code: mapped.code }, 'request rejected');
    } else {
      logger.error({ requestId: req.requestId, err }, 'unhandled error');
    }
    res.status(mapped.status).json({
      error: {
        code: mapped.code,
        message: mapped.message,
        requestId: req.requestId,
        ...(mapped.details ? { details: mapped.details } : {}),
      },
    });
  };
}
