import { Router, type Request, type RequestHandler } from 'express';
import {
  ROUTES,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
  verifyEmailRequestSchema,
} from '@event-platform/shared';
import type { AppConfig } from '../../config/env.js';
import { parseInput, sendData } from '../../lib/http.js';
import { requireAuth } from '../../middleware/authorize.js';
import type { AuthService, RequestMeta } from './auth.service.js';
import { clearAuthCookies, setAuthCookies } from './cookies.js';
import { toPublicUser } from './user.serializer.js';

const ACCEPTED_MESSAGE =
  'If the details are valid you will receive an email with next steps shortly.';
/** Where no email is sent. Like the other one, it does not tell whether the address already had an account. */
const REGISTERED_MESSAGE = 'If the details are valid you can sign in now.';

export function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.clientAddress, userAgent: req.get('user-agent'), requestId: req.requestId };
}

/** Paths relative to /api/v1/auth */
const path = (full: string) => full.replace(/^\/auth/, '');

export function authRouter(
  auth: AuthService,
  config: Pick<AppConfig, 'cookieSecure' | 'emailDelivery'>,
  authLimiter: RequestHandler,
): Router {
  const router = Router();
  const sendsEmail = config.emailDelivery !== 'off';

  router.post(path(ROUTES.auth.register), authLimiter, async (req, res) => {
    const input = parseInput(registerRequestSchema, req.body);
    await auth.register(input, requestMeta(req));
    sendData(res, 202, { message: sendsEmail ? ACCEPTED_MESSAGE : REGISTERED_MESSAGE });
  });

  router.post(path(ROUTES.auth.login), authLimiter, async (req, res) => {
    const input = parseInput(loginRequestSchema, req.body);
    const { user, session } = await auth.login(input, requestMeta(req));
    setAuthCookies(res, config, session);
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, 200, { user: toPublicUser(user), csrfToken: session.csrfToken });
  });

  router.post(path(ROUTES.auth.logout), requireAuth, async (req, res) => {
    const { sessionId, user } = req.auth!;
    await auth.logout({ sessionId, userId: user.id }, requestMeta(req));
    clearAuthCookies(res, config);
    res.status(204).end();
  });

  router.get(path(ROUTES.auth.me), requireAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, 200, toPublicUser(req.auth!.user));
  });

  router.post(path(ROUTES.auth.verifyEmail), authLimiter, async (req, res) => {
    const { token } = parseInput(verifyEmailRequestSchema, req.body);
    await auth.verifyEmail(token, requestMeta(req));
    sendData(res, 200, { message: 'Email verified' });
  });

  // Both only send a mail: without email there is nothing to ask for.
  if (sendsEmail) {
    router.post(path(ROUTES.auth.resendVerification), authLimiter, requireAuth, async (req, res) => {
      await auth.resendVerification(req.auth!.user);
      sendData(res, 202, { message: ACCEPTED_MESSAGE });
    });

    router.post(path(ROUTES.auth.forgotPassword), authLimiter, async (req, res) => {
      const input = parseInput(forgotPasswordRequestSchema, req.body);
      await auth.forgotPassword(input, requestMeta(req));
      sendData(res, 202, { message: ACCEPTED_MESSAGE });
    });
  }

  router.post(path(ROUTES.auth.resetPassword), authLimiter, async (req, res) => {
    const input = parseInput(resetPasswordRequestSchema, req.body);
    await auth.resetPassword(input, requestMeta(req));
    sendData(res, 200, { message: 'Password updated. Please sign in again.' });
  });

  return router;
}
