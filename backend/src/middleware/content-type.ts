import type { RequestHandler } from 'express';
import { SAFE_HTTP_METHODS } from '@event-platform/shared';
import { Errors } from '../lib/errors.js';

function hasBody(headers: Record<string, string | string[] | undefined>): boolean {
  const length = headers['content-length'];
  return headers['transfer-encoding'] !== undefined || (length !== undefined && length !== '0');
}

/**
 * Unsafe requests carrying a body must be JSON. This blocks HTML-form based CSRF
 * (forms cannot send application/json) and stops unexpected parsers being reached.
 */
export const requireJsonContentType: RequestHandler = (req, _res, next) => {
  if (SAFE_HTTP_METHODS.has(req.method) || !hasBody(req.headers)) return next();
  if (!req.is('application/json')) return next(Errors.unsupportedMediaType());
  next();
};
