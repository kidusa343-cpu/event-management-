import type { RequestHandler } from 'express';
import { COOKIES } from '@event-platform/shared';
import type { SessionService } from '../modules/auth/session.service.js';

/** Resolves the session cookie (if any) into req.auth. Never rejects — see requireAuth. */
export function authenticate(sessions: SessionService): RequestHandler {
  return async (req, _res, next) => {
    const token: unknown = req.cookies?.[COOKIES.session];
    if (typeof token === 'string' && token.length > 0 && token.length <= 128) {
      const auth = await sessions.resolve(token);
      if (auth) req.auth = auth;
    }
    next();
  };
}
