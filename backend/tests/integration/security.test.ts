import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createUser, loginAs, withCsrf } from '../helpers/factories.js';
import { TEST_ORIGIN, createTestApp, testDatabaseUrl } from '../helpers/test-app.js';

describe('SEC-HDR-01 API security headers', () => {
  it('sets hardened headers and hides the framework', async () => {
    const { app } = createTestApp();
    const res = await request(app).get('/api/v1/health/live');
    expect(res.headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['strict-transport-security']).toBeUndefined(); // not in non-production
    expect(res.headers['x-request-id']).toEqual(expect.any(String));
  });

  it('adds HSTS and Secure cookies in production', async () => {
    const { app, prisma } = createTestApp({
      env: { NODE_ENV: 'production', WEB_API_KEY: 'test-only-web-key-0123456789abcdef', CORS_ORIGINS: 'https://app.example.com', APP_BASE_URL: 'https://app.example.com', DATABASE_URL: testDatabaseUrl() },
    });
    const res = await request(app).get('/health/live');
    expect(res.headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
    const user = await createUser(prisma);
    const login = await request(app).post('/api/v1/auth/login').send({ email: user.email, password: user.password });
    const cookies = login.headers['set-cookie'] as unknown as string[];
    expect(cookies.every((c) => /; Secure/.test(c))).toBe(true);
  });
});

describe('SEC-HDR-03 CORS', () => {
  it('allows listed origins with credentials', async () => {
    const { app } = createTestApp();
    const res = await request(app).options('/api/v1/auth/login').set('Origin', TEST_ORIGIN).set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-origin']).toBe(TEST_ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('gives unknown origins no CORS grant', async () => {
    const { app } = createTestApp();
    const res = await request(app).get('/api/v1/health/live').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('SEC-CSRF', () => {
  it('SEC-CSRF-03 rejects unsafe requests from disallowed origins (incl. login CSRF)', async () => {
    const { app, prisma } = createTestApp();
    const user = await createUser(prisma);
    const res = await request(app).post('/api/v1/auth/login').set('Origin', 'https://evil.example').send({ email: user.email, password: user.password });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('SEC-CSRF-01/02 requires the session-bound CSRF token', async () => {
    const { app, prisma } = createTestApp();
    const user = await createUser(prisma);
    const a = await loginAs(app, user.email);
    const b = await loginAs(app, user.email);
    const missing = await a.agent.post('/api/v1/auth/logout');
    expect(missing.status).toBe(403);
    expect(missing.body.error.code).toBe('CSRF_FAILED');
    expect((await a.agent.post('/api/v1/auth/logout').set('x-csrf-token', 'wrong')).status).toBe(403);
    // Token from another valid session does not work either
    expect((await a.agent.post('/api/v1/auth/logout').set('x-csrf-token', b.csrfToken)).status).toBe(403);
    expect((await a.agent.post('/api/v1/auth/logout').set(withCsrf(a))).status).toBe(204);
  });

  it('SEC-CSRF-04 rejects non-JSON bodies with 415', async () => {
    const { app } = createTestApp();
    for (const [type, body] of [
      ['application/x-www-form-urlencoded', 'email=a%40b.co&password=x'],
      ['text/plain', '{"email":"a@b.co","password":"x"}'],
      ['multipart/form-data; boundary=x', '--x--'],
    ] as const) {
      const res = await request(app).post('/api/v1/auth/login').set('Content-Type', type).send(body);
      expect(res.status).toBe(415);
      expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    }
  });
});

describe('SEC-INJ / SEC-API input handling', () => {
  it('SEC-INJ-01 SQL meta-characters are validated or treated as data, never executed', async () => {
    const { app, prisma } = createTestApp();
    await createUser(prisma);
    const badEmail = await request(app).post('/api/v1/auth/login').send({ email: "' OR '1'='1' --", password: 'x' });
    expect(badEmail.status).toBe(400);
    const user = await createUser(prisma, { email: 'victim@example.com' });
    const badPw = await request(app).post('/api/v1/auth/login').send({ email: user.email, password: "' OR '1'='1' --" });
    expect(badPw.status).toBe(401);
    expect(await prisma.user.count()).toBe(2);
  });

  it('SEC-INJ-02 rejects prototype-pollution payloads', async () => {
    const { app } = createTestApp();
    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"email":"a@b.co","password":"xxxxxxxxxxxx","displayName":"A","__proto__":{"isAdmin":true}}');
    expect(res.status).toBe(400);
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
  });

  it('SEC-API-01 rejects bodies over the limit with 413', async () => {
    const { app } = createTestApp({ env: { REQUEST_BODY_LIMIT: '1kb' } });
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'a@b.co', password: 'x'.repeat(2000) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('SEC-API-02 malformed JSON is a 400 without parser internals', async () => {
    const { app } = createTestApp();
    const res = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'MALFORMED_JSON', message: 'Malformed JSON body' });
    expect(JSON.stringify(res.body)).not.toMatch(/SyntaxError|Unexpected|at /);
  });

  it('SEC-API-04 / PERF-05 caps pagination at 100', async () => {
    const { app, prisma } = createTestApp();
    const user = await createUser(prisma);
    const s = await loginAs(app, user.email);
    expect((await s.agent.get('/api/v1/organizations?limit=101')).status).toBe(400);
    expect((await s.agent.get('/api/v1/organizations?limit=100')).status).toBe(200);
  });

  it('ignores oversized/garbage session cookies safely', async () => {
    const { app } = createTestApp();
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', `sid=${'a'.repeat(5000)}`);
    expect(res.status).toBe(401);
  });
});
