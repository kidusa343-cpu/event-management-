import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PASSWORD, createUser, loginAs, withCsrf } from '../helpers/factories.js';
import { TEST_ORIGIN, controllableClock, createTestApp } from '../helpers/test-app.js';

type Ctx = ReturnType<typeof createTestApp>;

const tokenFrom = (link: string | undefined) => {
  const token = link?.split('token=')[1];
  if (!token) throw new Error('no token in mail');
  return token;
};

async function registerAndGetToken(ctx: Ctx, email = 'verify@example.com') {
  await request(ctx.app)
    .post('/api/v1/auth/register')
    .send({ email, password: 'long enough password', displayName: 'Verify Me' });
  return tokenFrom(ctx.mailer.last('EMAIL_VERIFICATION', email)?.link);
}

const verify = (ctx: Ctx, token: string) =>
  request(ctx.app).post('/api/v1/auth/email/verify').set('Origin', TEST_ORIGIN).send({ token });

describe('AUTH-05 / SEC-AUTH-09 email verification', () => {
  it('verifies the email exactly once', async () => {
    const ctx = createTestApp();
    const token = await registerAndGetToken(ctx);
    const first = await verify(ctx, token);
    expect(first.status).toBe(200);
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'verify@example.com' } });
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(await ctx.prisma.auditLog.count({ where: { action: 'auth.email.verified' } })).toBe(1);

    const reuse = await verify(ctx, token);
    expect(reuse.status).toBe(400);
    expect(reuse.body.error.code).toBe('INVALID_OR_EXPIRED_TOKEN');
  });

  it('concurrent redemption of the same token succeeds only once', async () => {
    const ctx = createTestApp();
    const token = await registerAndGetToken(ctx);
    const results = await Promise.all(Array.from({ length: 5 }, () => verify(ctx, token)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 400)).toHaveLength(4);
  });

  it('rejects expired tokens (24 h boundary)', async () => {
    const clock = controllableClock(new Date('2027-01-01T00:00:00Z'));
    const ctx = createTestApp({ clock });
    const token = await registerAndGetToken(ctx);
    clock.advance(24 * 3_600_000);
    expect((await verify(ctx, token)).status).toBe(400);
  });

  it('accepts a token just before expiry', async () => {
    const clock = controllableClock(new Date('2027-01-01T00:00:00Z'));
    const ctx = createTestApp({ clock });
    const token = await registerAndGetToken(ctx);
    clock.advance(24 * 3_600_000 - 1);
    expect((await verify(ctx, token)).status).toBe(200);
  });

  it('rejects unknown, malformed and wrong-type tokens', async () => {
    const ctx = createTestApp();
    expect((await verify(ctx, 'A'.repeat(43))).body.error.code).toBe('INVALID_OR_EXPIRED_TOKEN');
    expect((await verify(ctx, 'short')).body.error.code).toBe('VALIDATION_ERROR');
    const user = await createUser(ctx.prisma, { email: 'r@example.com', verified: false });
    await request(ctx.app).post('/api/v1/auth/password/forgot').send({ email: user.email });
    const resetToken = tokenFrom(ctx.mailer.last('PASSWORD_RESET', user.email)?.link);
    expect((await verify(ctx, resetToken)).status).toBe(400);
  });

  it('AUTH-07 resend issues a new token and invalidates the old one', async () => {
    const ctx = createTestApp();
    const oldToken = await registerAndGetToken(ctx);
    const session = await loginAs(ctx.app, 'verify@example.com', 'long enough password');
    const res = await session.agent.post('/api/v1/auth/email/resend').set(withCsrf(session));
    expect(res.status).toBe(202);
    const newToken = tokenFrom(ctx.mailer.last('EMAIL_VERIFICATION', 'verify@example.com')?.link);
    expect(newToken).not.toBe(oldToken);
    expect((await verify(ctx, oldToken)).status).toBe(400);
    expect((await verify(ctx, newToken)).status).toBe(200);
  });

  it('resend is a no-op for verified users and requires auth + CSRF', async () => {
    const ctx = createTestApp();
    const user = await createUser(ctx.prisma);
    const session = await loginAs(ctx.app, user.email);
    expect((await session.agent.post('/api/v1/auth/email/resend').set(withCsrf(session))).status).toBe(202);
    expect(ctx.mailer.messages.filter((m) => m.kind === 'EMAIL_VERIFICATION')).toHaveLength(0);
    expect((await session.agent.post('/api/v1/auth/email/resend')).status).toBe(403);
    expect((await request(ctx.app).post('/api/v1/auth/email/resend')).status).toBe(401);
  });
});

describe('AUTH-06 / SEC-AUTH-08 password reset', () => {
  const forgot = (ctx: Ctx, email: string) => request(ctx.app).post('/api/v1/auth/password/forgot').send({ email });
  const reset = (ctx: Ctx, token: string, password: string) =>
    request(ctx.app).post('/api/v1/auth/password/reset').send({ token, password });

  it('responds identically for unknown and known emails; only known emails get mail', async () => {
    const ctx = createTestApp();
    await createUser(ctx.prisma, { email: 'known@example.com' });
    const unknown = await forgot(ctx, 'unknown@example.com');
    const known = await forgot(ctx, 'known@example.com');
    expect(unknown.status).toBe(202);
    expect(known.status).toBe(202);
    expect(unknown.body).toEqual(known.body);
    expect(ctx.mailer.messages.map((m) => m.to)).toEqual(['known@example.com']);
  });

  it('does not send reset mail to suspended accounts', async () => {
    const ctx = createTestApp();
    await createUser(ctx.prisma, { email: 'sus@example.com', status: 'SUSPENDED' });
    expect((await forgot(ctx, 'sus@example.com')).status).toBe(202);
    expect(ctx.mailer.messages).toHaveLength(0);
  });

  it('resets the password, revokes every session, and is single-use', async () => {
    const ctx = createTestApp();
    const user = await createUser(ctx.prisma, { email: 'reset@example.com' });
    const s1 = await loginAs(ctx.app, user.email);
    const s2 = await loginAs(ctx.app, user.email);
    await forgot(ctx, user.email);
    const token = tokenFrom(ctx.mailer.last('PASSWORD_RESET', user.email)?.link);

    const res = await reset(ctx, token, 'brand new passphrase');
    expect(res.status).toBe(200);
    for (const s of [s1, s2]) expect((await s.agent.get('/api/v1/auth/me')).status).toBe(401);

    const oldLogin = await request(ctx.app).post('/api/v1/auth/login').send({ email: user.email, password: DEFAULT_PASSWORD });
    expect(oldLogin.status).toBe(401);
    await loginAs(ctx.app, user.email, 'brand new passphrase');

    expect((await reset(ctx, token, 'another new passphrase')).status).toBe(400);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'auth.password.reset' } })).toBe(1);
  });

  it('expires after 30 minutes', async () => {
    const clock = controllableClock(new Date('2027-01-01T00:00:00Z'));
    const ctx = createTestApp({ clock });
    const user = await createUser(ctx.prisma);
    await forgot(ctx, user.email);
    const token = tokenFrom(ctx.mailer.last('PASSWORD_RESET', user.email)?.link);
    clock.advance(30 * 60_000);
    expect((await reset(ctx, token, 'brand new passphrase')).status).toBe(400);
  });

  it('requesting a new link invalidates the previous one', async () => {
    const ctx = createTestApp();
    const user = await createUser(ctx.prisma);
    await forgot(ctx, user.email);
    const first = tokenFrom(ctx.mailer.last('PASSWORD_RESET', user.email)?.link);
    await forgot(ctx, user.email);
    const second = tokenFrom(ctx.mailer.last('PASSWORD_RESET', user.email)?.link);
    expect((await reset(ctx, first, 'brand new passphrase')).status).toBe(400);
    expect((await reset(ctx, second, 'brand new passphrase')).status).toBe(200);
  });

  it('applies the password policy to the new password', async () => {
    const ctx = createTestApp();
    const user = await createUser(ctx.prisma);
    await forgot(ctx, user.email);
    const token = tokenFrom(ctx.mailer.last('PASSWORD_RESET', user.email)?.link);
    const res = await reset(ctx, token, 'short');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    // token was not consumed by the rejected request
    expect((await reset(ctx, token, 'brand new passphrase')).status).toBe(200);
  });
});
