import { describe, expect, it } from 'vitest';
import { EnvValidationError, loadConfig } from '../../src/config/env.js';

const base = { DATABASE_URL: 'postgresql://u:supersecretpw@localhost:5432/app' };

describe('FND-ENV-01 environment validation', () => {
  it('applies safe defaults', () => {
    const c = loadConfig(base);
    expect(c).toMatchObject({
      nodeEnv: 'development',
      port: 4000,
      cookieSecure: false,
      corsOrigins: ['http://localhost:3000'],
      sessionTtlMs: 168 * 3_600_000,
      sessionIdleTimeoutMs: 1440 * 60_000,
      loginMaxFailedAttempts: 5,
      bodyLimit: '100kb',
      trustProxy: 0,
    });
    expect(Object.isFrozen(c)).toBe(true);
  });

  it('fails fast when DATABASE_URL is missing, naming the variable', () => {
    expect(() => loadConfig({})).toThrow(EnvValidationError);
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it('never includes secret values in error messages', () => {
    try {
      loadConfig({ ...base, API_PORT: 'not-a-port' });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toMatch(/API_PORT/);
      expect((e as Error).message).not.toContain('supersecretpw');
    }
  });

  it.each([
    ['API_PORT', '0'],
    ['API_PORT', '65536'],
    ['DATABASE_URL', 'mysql://x'],
    ['CORS_ORIGINS', 'http://localhost:3000/path'],
    ['CORS_ORIGINS', 'not a url'],
    ['COOKIE_SECURE', 'yes'],
    ['REQUEST_BODY_LIMIT', '10gb'],
    ['NODE_ENV', 'staging'],
    ['LOGIN_MAX_FAILED_ATTEMPTS', '2'],
    ['DATABASE_POOL_MAX', '101'],
  ])('rejects %s=%s', (key, value) => {
    expect(() => loadConfig({ ...base, [key]: value })).toThrow(new RegExp(key));
  });

  it('parses comma-separated CORS origins and strips trailing slash from APP_BASE_URL', () => {
    const c = loadConfig({ ...base, CORS_ORIGINS: 'http://a.test, http://b.test:8080', APP_BASE_URL: 'http://a.test/' });
    expect(c.corsOrigins).toEqual(['http://a.test', 'http://b.test:8080']);
    expect(c.appBaseUrl).toBe('http://a.test');
  });

  describe('production hardening', () => {
    const prod = { ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://app.test', APP_BASE_URL: 'https://app.test' };

    it('forces secure cookies', () => {
      const c = loadConfig(prod);
      expect(c.isProduction).toBe(true);
      expect(c.cookieSecure).toBe(true);
    });

    it('refuses COOKIE_SECURE=false, http origins and http base URL', () => {
      expect(() => loadConfig({ ...prod, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
      expect(() => loadConfig({ ...prod, CORS_ORIGINS: 'http://app.test' })).toThrow(/CORS_ORIGINS/);
      expect(() => loadConfig({ ...prod, APP_BASE_URL: 'http://app.test' })).toThrow(/APP_BASE_URL/);
    });
  });
});
