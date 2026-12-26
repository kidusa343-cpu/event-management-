import { describe, expect, it } from 'vitest';
import { csrfCookieOptions, sessionCookieOptions } from '../../src/modules/auth/cookies.js';

const expires = new Date('2027-01-01T00:00:00Z');

describe('SEC-HDR-02 cookie flags', () => {
  it('session cookie is HttpOnly, SameSite=Lax, path /', () => {
    expect(sessionCookieOptions({ cookieSecure: false }, expires)).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
      expires,
    });
  });

  it('csrf cookie is readable by scripts (double-submit source)', () => {
    expect(csrfCookieOptions({ cookieSecure: true }, expires)).toMatchObject({ httpOnly: false, secure: true, sameSite: 'lax' });
  });

  it('secure flag follows config', () => {
    expect(sessionCookieOptions({ cookieSecure: true }, expires).secure).toBe(true);
  });
});
