import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { COOKIES, HEADERS } from '@event-platform/shared';
import { createUser, loginAs } from '../helpers/factories.js';
import { createTestApp } from '../helpers/test-app.js';

const KEY = 'web-tier-key-for-tests-0123456789abcdef';

describe('SEC-API-03 rate limiting', () => {
  it('limits auth endpoints per IP and returns the 429 envelope with RateLimit headers', async () => {
    const { app } = createTestApp({ env: { AUTH_RATE_LIMIT_MAX: '3' } });
    const attempt = () => request(app).post('/api/v1/auth/login').send({ email: 'x@example.com', password: 'pw' });
    for (let i = 0; i < 3; i += 1) expect((await attempt()).status).toBe(401);
    const limited = await attempt();
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(limited.headers.ratelimit ?? limited.headers['ratelimit-policy']).toBeDefined();
  });

  it('applies a global API limit but never limits health probes', async () => {
    const { app } = createTestApp({ env: { RATE_LIMIT_MAX: '2' } });
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(429);
    for (let i = 0; i < 5; i += 1) {
      expect((await request(app).get('/api/v1/health/live')).status).toBe(200);
      expect((await request(app).get('/health/ready')).status).toBe(200);
    }
  });
});

describe('RATE each visitor has an allowance of their own, although all requests come from the web server', () => {
  const open = (max: string, more: Record<string, string> = {}) => createTestApp({ env: { WEB_API_KEY: KEY, RATE_LIMIT_MAX: max, ...more } });
  const via = (address: string, key = KEY) => ({ [HEADERS.webKey]: key, [HEADERS.clientAddress]: address });

  it('RATE-01 one visitor using up their allowance does not touch another', async () => {
    const { app } = open('2');
    const visit = (address: string) => request(app).get('/api/v1/vendors/categories').set(via(address));
    expect([(await visit('203.0.113.7')).status, (await visit('203.0.113.7')).status, (await visit('203.0.113.7')).status]).toEqual([200, 200, 429]);
    expect((await visit('198.51.100.9')).status).toBe(200);
  });

  it('RATE-02 an address is believed only with the web server’s key, so nobody can hand themselves a new allowance', async () => {
    const { app } = open('2');
    const forged = [via('203.0.113.1', 'wrong-key'), { [HEADERS.clientAddress]: '203.0.113.2' }, { 'X-Forwarded-For': '203.0.113.3' }, via('203.0.113.4', `${KEY}x`)];
    const seen: number[] = [];
    for (const headers of forged) seen.push((await request(app).get('/api/v1/vendors/categories').set(headers)).status);
    expect(seen).toEqual([200, 200, 429, 429]);
    // With no key configured nobody can present the right one.
    const closed = createTestApp({ env: { RATE_LIMIT_MAX: '1' } });
    expect((await request(closed.app).get('/api/v1/vendors/categories').set(via('203.0.113.5'))).status).toBe(200);
    expect((await request(closed.app).get('/api/v1/vendors/categories').set(via('203.0.113.6'))).status).toBe(429);
  });

  it('RATE-03 people who are signed in are counted by account: colleagues behind one address do not share', async () => {
    const { app, prisma } = open('3');
    const office = via('203.0.113.20');
    const session = async () => {
      const user = await createUser(prisma);
      return { Cookie: `${COOKIES.session}=${(await loginAs(createTestApp().app, user.email)).sessionToken}`, ...office };
    };
    const [a, b] = [await session(), await session()];
    const me = (headers: Record<string, string>) => request(app).get('/api/v1/auth/me').set(headers);
    for (let i = 0; i < 3; i += 1) expect((await me(a)).status).toBe(200);
    expect((await me(a)).status).toBe(429);
    expect((await me(b)).status).toBe(200);
    // The same account from another address is still the same account.
    expect((await me({ ...a, ...via('198.51.100.20') })).status).toBe(429);
  });

  it('RATE-04 made-up session cookies are counted by address, not as new people', async () => {
    const { app } = open('2');
    const seen: number[] = [];
    for (let i = 0; i < 3; i += 1) seen.push((await request(app).get('/api/v1/vendors/categories').set({ ...via('203.0.113.30'), Cookie: `${COOKIES.session}=${String(i).repeat(43)}` })).status);
    expect(seen).toEqual([200, 200, 429]);
  });

  it('RATE-05 one address has a ceiling whatever it presents, before any session is looked up', async () => {
    const { app, prisma } = open('100', { ADDRESS_RATE_LIMIT_MAX: '4' });
    const user = await createUser(prisma);
    const cookie = `${COOKIES.session}=${(await loginAs(createTestApp().app, user.email)).sessionToken}`;
    const seen: number[] = [];
    for (let i = 0; i < 5; i += 1) seen.push((await request(app).get('/api/v1/auth/me').set({ ...via('203.0.113.40'), Cookie: cookie })).status);
    expect(seen).toEqual([200, 200, 200, 200, 429]);
    expect((await request(app).get('/api/v1/auth/me').set({ ...via('198.51.100.40'), Cookie: cookie })).status).toBe(200);
  });

  it('RATE-06 sign-in attempts are limited per visitor, not for the whole platform together', async () => {
    const { app } = open('100', { AUTH_RATE_LIMIT_MAX: '2' });
    const attempt = (address: string) => request(app).post('/api/v1/auth/login').set(via(address)).send({ email: 'x@example.com', password: 'pw' });
    expect([(await attempt('203.0.113.50')).status, (await attempt('203.0.113.50')).status, (await attempt('203.0.113.50')).status]).toEqual([401, 401, 429]);
    expect((await attempt('198.51.100.50')).status).toBe(401);
  });

  it('RATE-07 the addresses of one IPv6 network count as one; an IPv4 address written as IPv6 is the same address', async () => {
    const { app } = open('2');
    const visit = (address: string) => request(app).get('/api/v1/vendors/categories').set(via(address));
    expect([(await visit('2001:db8:1:2::1')).status, (await visit('2001:db8:1:2::2')).status, (await visit('2001:db8:1:2:ffff::3')).status]).toEqual([200, 200, 429]);
    expect([(await visit('203.0.113.60')).status, (await visit('::ffff:203.0.113.60')).status, (await visit('203.0.113.60')).status]).toEqual([200, 200, 429]);
    // Something that is no address at all is not a new visitor either: it falls back to the connection's own address.
    expect([(await visit('nonsense-1')).status, (await visit('nonsense-2')).status, (await visit('nonsense-3')).status]).toEqual([200, 200, 429]);
  });

  it('RATE-08 what is recorded about a request is the visitor’s address, not the web server’s', async () => {
    const { app, prisma } = open('100');
    await request(app).post('/api/v1/auth/login').set(via('203.0.113.70')).send({ email: 'nobody@example.com', password: 'pw' });
    expect((await prisma.auditLog.findFirstOrThrow({ where: { action: 'auth.login.failed' } })).ipAddress).toBe('203.0.113.70');
  });

  it('RATE-09 the web server fetching photos to resize them is not held to one visitor’s allowance', async () => {
    const { app } = open('1', { ADDRESS_RATE_LIMIT_MAX: '3' });
    const photo = (headers: Record<string, string>) => request(app).get('/api/v1/photos/00000000-0000-4000-8000-000000000000').set(headers);
    const seen: number[] = [];
    for (let i = 0; i < 4; i += 1) seen.push((await photo({ [HEADERS.webKey]: KEY })).status);
    expect(seen).toEqual([404, 404, 404, 429]);
    expect([(await photo(via('203.0.113.80'))).status, (await photo(via('203.0.113.80'))).status]).toEqual([404, 429]);
  });
});
