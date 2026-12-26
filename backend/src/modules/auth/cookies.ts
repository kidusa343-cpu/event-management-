import type { CookieOptions, Response } from 'express';
import { COOKIES } from '@event-platform/shared';

export interface CookieConfig {
  cookieSecure: boolean;
}

export function sessionCookieOptions(config: CookieConfig, expiresAt: Date): CookieOptions {
  return { httpOnly: true, secure: config.cookieSecure, sameSite: 'lax', path: '/', expires: expiresAt };
}

/** Readable by JS by design (double-submit source for X-CSRF-Token); worthless without the session. */
export function csrfCookieOptions(config: CookieConfig, expiresAt: Date): CookieOptions {
  return { httpOnly: false, secure: config.cookieSecure, sameSite: 'lax', path: '/', expires: expiresAt };
}

export function setAuthCookies(
  res: Response,
  config: CookieConfig,
  session: { token: string; csrfToken: string; expiresAt: Date },
): void {
  res.cookie(COOKIES.session, session.token, sessionCookieOptions(config, session.expiresAt));
  res.cookie(COOKIES.csrf, session.csrfToken, csrfCookieOptions(config, session.expiresAt));
}

export function clearAuthCookies(res: Response, config: CookieConfig): void {
  const base = { secure: config.cookieSecure, sameSite: 'lax' as const, path: '/' };
  res.clearCookie(COOKIES.session, { ...base, httpOnly: true });
  res.clearCookie(COOKIES.csrf, base);
}
