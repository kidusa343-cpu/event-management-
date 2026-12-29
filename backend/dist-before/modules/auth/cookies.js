import { COOKIES } from '@event-platform/shared';
export function sessionCookieOptions(config, expiresAt) {
    return { httpOnly: true, secure: config.cookieSecure, sameSite: 'lax', path: '/', expires: expiresAt };
}
/** Readable by JS by design (double-submit source for X-CSRF-Token); worthless without the session. */
export function csrfCookieOptions(config, expiresAt) {
    return { httpOnly: false, secure: config.cookieSecure, sameSite: 'lax', path: '/', expires: expiresAt };
}
export function setAuthCookies(res, config, session) {
    res.cookie(COOKIES.session, session.token, sessionCookieOptions(config, session.expiresAt));
    res.cookie(COOKIES.csrf, session.csrfToken, csrfCookieOptions(config, session.expiresAt));
}
export function clearAuthCookies(res, config) {
    const base = { secure: config.cookieSecure, sameSite: 'lax', path: '/' };
    res.clearCookie(COOKIES.session, { ...base, httpOnly: true });
    res.clearCookie(COOKIES.csrf, base);
}
//# sourceMappingURL=cookies.js.map