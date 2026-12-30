import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createOrganizationWithMember, createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { TEST_ORIGIN, controllableClock, createTestApp } from '../helpers/test-app.js';
import { createVenue } from '../helpers/venue-factory.js';
import { WS, workspaceWithTeam } from '../helpers/workspace-factory.js';

/**
 * The platform as it runs: no email is sent (EMAIL_DELIVERY=off, the default). Nobody can be asked to open a mailed
 * link, so nothing may wait for one; and an address nobody has confirmed must not count as confirmed either.
 */
const NOW = new Date('2027-02-01T00:00:00Z');
const PASSWORD = 'long enough password';
const off = () => createTestApp({ clock: controllableClock(NOW), env: { EMAIL_DELIVERY: 'off' } });
type Ctx = ReturnType<typeof off>;

const register = ({ app }: Ctx, email: string, password = PASSWORD) =>
  request(app).post('/api/v1/auth/register').set('Origin', TEST_ORIGIN).send({ email, password, displayName: 'New Customer' });
const post = (s: LoggedIn, path: string, body: object, headers: Record<string, string> = {}) => s.agent.post(`/api/v1${path}`).set({ ...withCsrf(s), ...headers }).send(body);

describe('EMAIL-OFF the platform without email', () => {
  it('EMAIL-OFF-01 a new customer signs in and books at once; the address is not taken for confirmed', async () => {
    const ctx = off();
    const owner = await createUser(ctx.prisma);
    const venue = await createVenue(ctx.prisma, (await createOrganizationWithMember(ctx.prisma, owner.id, 'OWNER')).id);
    const answer = await register(ctx, 'new@example.com');
    expect(answer.status).toBe(202);
    expect(answer.body.data.message).not.toMatch(/email/i);
    const customer = await loginAs(ctx.app, 'new@example.com', PASSWORD);
    const day = await request(ctx.app).get(`/api/v1/venues/${venue.id}/periods`).query({ date: '2027-02-06' });
    const total = day.body.data.periods.find((p: { period: string }) => p.period === 'MORNING').quote.totalMinor as number;
    const booked = await post(customer, '/bookings/venue', { venueId: venue.id, date: '2027-02-06', period: 'MORNING', guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: total }, { 'Idempotency-Key': 'email-off-booking-0001' });
    expect(booked.status).toBe(201);
    expect((await customer.agent.get('/api/v1/auth/me')).body.data.emailVerified).toBe(false);
    expect(ctx.mailer.messages).toEqual([]);
    expect(await ctx.prisma.userToken.count({ where: { userId: customer.userId } })).toBe(0);
  });

  it('EMAIL-OFF-02 signing up with a taken address answers the same and changes nothing', async () => {
    const ctx = off();
    await createUser(ctx.prisma, { email: 'taken@example.com', displayName: 'First' });
    const [fresh, taken] = [await register(ctx, 'fresh@example.com'), await register(ctx, 'taken@example.com', 'another long password')];
    expect([taken.status, taken.body]).toEqual([fresh.status, fresh.body]);
    await expect(loginAs(ctx.app, 'taken@example.com', 'another long password')).rejects.toThrow(/401/);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'taken@example.com' } })).displayName).toBe('First');
    expect(ctx.mailer.messages).toEqual([]);
  });

  it('EMAIL-OFF-03 asking for a mail is not possible, whether or not there is an account', async () => {
    const ctx = off();
    const user = await createUser(ctx.prisma, { email: 'someone@example.com', verified: false });
    for (const email of ['someone@example.com', 'nobody@example.com']) {
      const res = await request(ctx.app).post('/api/v1/auth/password/forgot').set('Origin', TEST_ORIGIN).send({ email });
      expect([res.status, res.body.error.code]).toEqual([404, 'NOT_FOUND']);
    }
    expect((await post(await loginAs(ctx.app, user.email), '/auth/email/resend', {})).status).toBe(404);
    expect(await ctx.prisma.userToken.count({ where: { userId: user.id } })).toBe(0);
  });

  it('EMAIL-OFF-04 an invitation to an address works with its link and that account; without the link it stays hidden', async () => {
    const ctx = off();
    const { ws, owner } = await workspaceWithTeam(ctx.app, ctx.prisma, { name: 'Hanna & Dawit', startDate: '2027-03-20' });
    const invited = await loginAs(ctx.app, (await createUser(ctx.prisma, { email: 'invited@example.com', verified: false })).email);
    const stranger = await loginAs(ctx.app, (await createUser(ctx.prisma, { verified: false })).email);
    const inv = (await owner.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(owner)).send({ channel: 'ACCOUNT', email: 'invited@example.com', role: 'EDITOR' })).body.data;
    const token = inv.link.split('/invite/')[1] as string;
    // Anybody can sign up with any address: the account alone proves nothing, and learns nothing.
    expect((await invited.agent.get('/api/v1/me/invitations')).body.data).toEqual([]);
    expect((await post(invited, '/invitations/accept', { invitationId: inv.id })).status).toBe(403);
    expect((await post(stranger, '/invitations/accept', { token })).status).toBe(400);
    // Whoever has the link got it from the organiser.
    expect((await post(invited, '/invitations/accept', { token })).body.data).toEqual({ workspaceId: ws.id });
  });
});

describe('RESET-LINK a reset link made by hand', () => {
  it('RESET-LINK-01 works once, signs every device out and is on record; an old one stops working', async () => {
    const ctx = off();
    const user = await createUser(ctx.prisma, { email: 'locked-out@example.com' });
    const before = await loginAs(ctx.app, user.email);
    const old = await ctx.auth.createResetLink(user.email);
    const link = await ctx.auth.createResetLink(' Locked-Out@Example.com ');
    expect(link).toMatch(/^http:\/\/localhost:3000\/reset-password#token=[A-Za-z0-9_-]{43}$/);
    const reset = (from: string | null, password: string) => request(ctx.app).post('/api/v1/auth/password/reset').set('Origin', TEST_ORIGIN).send({ token: from!.split('token=')[1], password });
    expect((await reset(old, 'should not be accepted')).status).toBe(400);
    expect((await reset(link, 'a brand new passphrase')).status).toBe(200);
    expect((await reset(link, 'a second passphrase 2')).status).toBe(400);
    expect((await before.agent.get('/api/v1/auth/me')).status).toBe(401);
    await loginAs(ctx.app, user.email, 'a brand new passphrase');
    const log = await ctx.prisma.auditLog.findMany({ where: { targetId: user.id, action: 'auth.password.reset_requested' } });
    expect(log.map((l) => l.metadata)).toEqual([{ by: 'operator' }, { by: 'operator' }]);
  });

  it('RESET-LINK-02 lasts a day, and there is none for an unknown or suspended account', async () => {
    const clock = controllableClock(NOW);
    const ctx = createTestApp({ clock, env: { EMAIL_DELIVERY: 'off' } });
    const user = await createUser(ctx.prisma);
    const suspended = await createUser(ctx.prisma, { status: 'SUSPENDED' });
    expect(await ctx.auth.createResetLink('nobody@example.com')).toBeNull();
    expect(await ctx.auth.createResetLink(suspended.email)).toBeNull();
    const link = await ctx.auth.createResetLink(user.email);
    clock.advance(24 * 3_600_000 + 1000);
    expect((await request(ctx.app).post('/api/v1/auth/password/reset').set('Origin', TEST_ORIGIN).send({ token: link!.split('token=')[1], password: 'a brand new passphrase' })).status).toBe(400);
  });
});
