import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { hashToken } from '../../src/lib/crypto.js';
import {
  DEFAULT_PASSWORD,
  cookieAttributes,
  createUser,
  extractCookie,
  loginAs,
  withCsrf,
} from '../helpers/factories.js';
import { TEST_ORIGIN, controllableClock, createTestApp } from '../helpers/test-app.js';

const register = (app: Parameters<typeof request>[0], body: object) =>
  request(app).post('/api/v1/auth/register').set('Origin', TEST_ORIGIN).send(body);

const validRegistration = {
  email: 'New.User@Example.com',
  password: 'a perfectly long passphrase',
  displayName: 'New User',
};

describe('AUTH-01 register', () => {
  it('creates a user with an argon2id hash and sends a verification email', async () => {
    const { app, prisma, mailer } = createTestApp();
    const res = await register(app, validRegistration);
    expect(res.status).toBe(202);
    expect(res.body.data.message).toMatch(/If the details are valid/);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'new.user@example.com' } });
    expect(user.displayName).toBe('New User');
    expect(user.emailVerifiedAt).toBeNull();
    expect(user.platformRole).toBe('USER');
    expect(user.passwordHash).toMatch(/^\$argon2id\$/); // SEC-AUTH-01
    expect(user.passwordHash).not.toContain(validRegistration.password);

    const mail = mailer.last('EMAIL_VERIFICATION', 'new.user@example.com');
    expect(mail?.link).toMatch(/^http:\/\/localhost:3000\/verify-email#token=[A-Za-z0-9_-]{43}$/);
    const token = mail!.link!.split('token=')[1]!;
    const stored = await prisma.userToken.findFirstOrThrow({ where: { userId: user.id } });
    expect(stored.tokenHash).toBe(hashToken(token));
    expect(stored.tokenHash).not.toBe(token);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'auth.register', targetId: user.id } });
    expect(audit).not.toBeNull();
  });

  it('SEC-AUTH-04 responds identically for an existing email and creates no second account', async () => {
    const { app, prisma, mailer } = createTestApp();
    const first = await register(app, validRegistration);
    const second = await register(app, { ...validRegistration, displayName: 'Impostor', password: 'another long password' });
    expect(second.status).toBe(first.status);
    expect(second.body).toEqual(first.body);
    expect(await prisma.user.count()).toBe(1);
    expect((await prisma.user.findFirstOrThrow()).displayName).toBe('New User');
    expect(mailer.last('REGISTRATION_ATTEMPT', 'new.user@example.com')).toBeDefined();
  });

  it('handles concurrent duplicate registrations: exactly one user, all 202', async () => {
    const { app, prisma } = createTestApp();
    const results = await Promise.all(Array.from({ length: 6 }, () => register(app, validRegistration)));
    expect(results.map((r) => r.status)).toEqual(Array(6).fill(202));
    expect(await prisma.user.count({ where: { email: 'new.user@example.com' } })).toBe(1);
  });

  it.each([
    ['missing email', { password: 'x'.repeat(12), displayName: 'A' }, 'email'],
    ['short password (11)', { ...validRegistration, password: 'x'.repeat(11) }, 'password'],
    ['long password (129)', { ...validRegistration, password: 'x'.repeat(129) }, 'password'],
    ['blank display name', { ...validRegistration, displayName: '  ' }, 'displayName'],
    ['invalid email', { ...validRegistration, email: 'nope' }, 'email'],
  ])('rejects %s with 400 and the field path', async (_label, body, field) => {
    const { app, prisma } = createTestApp();
    const res = await register(app, body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(field);
    expect(JSON.stringify(res.body)).not.toContain('x'.repeat(11)); // values are not echoed
    expect(await prisma.user.count()).toBe(0);
  });

  it('SEC-AUTHZ-05 rejects privilege fields (mass assignment)', async () => {
    const { app, prisma } = createTestApp();
    const res = await register(app, { ...validRegistration, platformRole: 'ADMIN' });
    expect(res.status).toBe(400);
    expect(await prisma.user.count()).toBe(0);
  });
});

describe('AUTH-02 login', () => {
  it('sets hardened session + CSRF cookies and returns the public user', async () => {
    const { app, prisma } = createTestApp();
    const user = await createUser(prisma, { email: 'alice@example.com' });
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ email: 'ALICE@example.com', password: DEFAULT_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data.user).toEqual({
      id: user.id,
      email: 'alice@example.com',
      displayName: user.displayName,
      emailVerified: true,
      platformRole: 'USER',
      createdAt: user.createdAt.toISOString(),
    });
    expect(res.body.data.user).not.toHaveProperty('passwordHash');

    const sid = cookieAttributes(res.headers['set-cookie'], 'sid')!;
    expect(sid).toMatch(/HttpOnly/);
    expect(sid).toMatch(/SameSite=Lax/);
    expect(sid).toMatch(/Path=\//);
    const csrfCookie = cookieAttributes(res.headers['set-cookie'], 'csrf_token')!;
    expect(csrfCookie).not.toMatch(/HttpOnly/);
    expect(extractCookie(res.headers['set-cookie'], 'csrf_token')).toBe(res.body.data.csrfToken);

    // SEC-AUTH-05 only the hash is stored
    const token = extractCookie(res.headers['set-cookie'], 'sid')!;
    const session = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
    expect(session.tokenHash).toBe(hashToken(token));
    expect(session.csrfTokenHash).toBe(hashToken(res.body.data.csrfToken));
    expect(await prisma.auditLog.count({ where: { action: 'auth.login.succeeded' } })).toBe(1);
  });

  it('SEC-AUTH-02 wrong password and unknown email are indistinguishable', async () => {
    const { app, prisma } = createTestApp();
    await createUser(prisma, { email: 'alice@example.com' });
    const wrong = await request(app).post('/api/v1/auth/login').send({ email: 'alice@example.com', password: 'nope nope' });
    const unknown = await request(app).post('/api/v1/auth/login').send({ email: 'ghost@example.com', password: 'nope nope' });
    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    const strip = (b: { error: Record<string, unknown> }) => ({ ...b.error, requestId: undefined });
    expect(strip(wrong.body)).toEqual(strip(unknown.body));
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(await prisma.auditLog.count({ where: { action: 'auth.login.failed' } })).toBe(2);
  });

  describe('SEC-AUTH-03 lockout', () => {
    let clock: ReturnType<typeof controllableClock>;
    beforeEach(() => {
      clock = controllableClock();
    });

    it('locks after N consecutive failures, rejects the correct password while locked, unlocks after the window', async () => {
      const { app, prisma, config } = createTestApp({ clock, env: { LOGIN_MAX_FAILED_ATTEMPTS: '3', LOGIN_LOCKOUT_MINUTES: '15' } });
      const user = await createUser(prisma, { email: 'bob@example.com' });
      const attempt = (password: string) =>
        request(app).post('/api/v1/auth/login').send({ email: 'bob@example.com', password });

      for (let i = 0; i < config.loginMaxFailedAttempts; i += 1) expect((await attempt('bad password')).status).toBe(401);
      const unlocksAt = new Date(clock().getTime() + 15 * 60_000);
      const locked = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(locked.lockedUntil).toEqual(unlocksAt);

      const whileLocked = await attempt(DEFAULT_PASSWORD);
      expect(whileLocked.status).toBe(401);
      expect(whileLocked.body.error.code).toBe('INVALID_CREDENTIALS');

      clock.advance(15 * 60_000 - 1);
      expect((await attempt(DEFAULT_PASSWORD)).status).toBe(401); // boundary: 1 ms before unlock
      clock.advance(1);
      expect((await attempt(DEFAULT_PASSWORD)).status).toBe(200);
      const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(after.failedLoginCount).toBe(0);
      expect(after.lockedUntil).toBeNull();
    });

    it('a successful login resets the failure counter', async () => {
      const { app, prisma } = createTestApp({ clock, env: { LOGIN_MAX_FAILED_ATTEMPTS: '3' } });
      await createUser(prisma, { email: 'carol@example.com' });
      const attempt = (password: string) =>
        request(app).post('/api/v1/auth/login').send({ email: 'carol@example.com', password });
      await attempt('bad password');
      await attempt('bad password');
      expect((await attempt(DEFAULT_PASSWORD)).status).toBe(200);
      await attempt('bad password');
      await attempt('bad password');
      expect((await attempt(DEFAULT_PASSWORD)).status).toBe(200);
    });
  });

  it('SEC-AUTH-10 suspended users cannot log in', async () => {
    const { app, prisma } = createTestApp();
    await createUser(prisma, { email: 'sus@example.com', status: 'SUSPENDED' });
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'sus@example.com', password: DEFAULT_PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('SEC-AUTH-11 every login issues a fresh session token', async () => {
    const { app, prisma } = createTestApp();
    const user = await createUser(prisma);
    const a = await loginAs(app, user.email);
    const b = await loginAs(app, user.email);
    expect(a.sessionToken).not.toBe(b.sessionToken);
    expect(a.csrfToken).not.toBe(b.csrfToken);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(2);
  });

  it('rehashes legacy (weaker-parameter) password hashes on successful login', async () => {
    const argon2 = (await import('argon2')).default;
    const { app, prisma } = createTestApp();
    const user = await createUser(prisma);
    const weak = await argon2.hash(DEFAULT_PASSWORD, { type: argon2.argon2id, timeCost: 1, memoryCost: 8192 });
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: weak } });
    await loginAs(app, user.email);
    const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(updated.passwordHash).not.toBe(weak);
    expect(updated.passwordHash).toContain('m=19456,t=2,p=1');
  });
});

describe('AUTH-03/04 me & logout', () => {
  it('SEC-AUTHZ-01 /me requires a session', async () => {
    const { app } = createTestApp();
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
    const forged = await request(app).get('/api/v1/auth/me').set('Cookie', 'sid=forged-token-value');
    expect(forged.status).toBe(401);
  });

  it('/me returns the current user for a valid session', async () => {
    const { app, prisma } = createTestApp();
    const user = await createUser(prisma, { email: 'dana@example.com' });
    const session = await loginAs(app, user.email);
    const res = await session.agent.get('/api/v1/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: user.id, email: 'dana@example.com' });
  });

  it('SEC-AUTH-06 logout revokes the session and clears cookies', async () => {
    const { app, prisma } = createTestApp();
    const user = await createUser(prisma);
    const session = await loginAs(app, user.email);
    const res = await session.agent.post('/api/v1/auth/logout').set(withCsrf(session));
    expect(res.status).toBe(204);
    expect(cookieAttributes(res.headers['set-cookie'], 'sid')).toMatch(/Expires=Thu, 01 Jan 1970/);
    const stored = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
    expect(stored.revokedAt).not.toBeNull();
    // Replaying the old token is rejected
    const replay = await request(app).get('/api/v1/auth/me').set('Cookie', `sid=${session.sessionToken}`);
    expect(replay.status).toBe(401);
    expect(await prisma.auditLog.count({ where: { action: 'auth.logout' } })).toBe(1);
  });

  it('logout without a session is 401', async () => {
    const { app } = createTestApp();
    expect((await request(app).post('/api/v1/auth/logout')).status).toBe(401);
  });
});
