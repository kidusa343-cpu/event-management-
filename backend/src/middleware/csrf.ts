import type { RequestHandler } from 'express';
import { HEADERS, SAFE_HTTP_METHODS } from '@event-platform/shared';
import type { AppConfig } from '../config/env.js';
import { tokenMatchesHash } from '../lib/crypto.js';
import { Errors } from '../lib/errors.js';

/**
 * CSRF defense for unsafe methods:
 *  1. Origin header, when present, must be in the allow-list (also defends login CSRF).
 *  2. Cookie-authenticated requests must present the per-session synchronizer token
 *     in X-CSRF-Token; compared in constant time against the stored hash.
 */
export function csrfProtection(config: Pick<AppConfig, 'corsOrigins'>): RequestHandler {
  const allowed = new Set(config.corsOrigins);
  return (req, _res, next) => {
    if (SAFE_HTTP_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    if (origin !== undefined && !allowed.has(origin)) return next(Errors.originNotAllowed());
    if (req.auth) {
      const header = req.get(HEADERS.csrf);
      if (!header || header.length > 128 || !tokenMatchesHash(header, req.auth.csrfTokenHash)) {
        return next(Errors.csrf());
      }
    }
    next();
  };
}
