import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { holdVenueForBooking } from '../../src/lib/listing-lock.js';
import { createOrganizationWithMember, createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { createVenue } from '../helpers/venue-factory.js';

const clock = controllableClock(new Date('2027-02-01T00:00:00Z'));
let keySeq = 0;
const key = () => `test-key-${Date.now()}-${++keySeq}-abcdef`;

// Saturday 2027-02-06 16:00–20:00 UTC → server total 270_250 (see venues.test.ts)
const slot = { date: '2027-02-06', startTime: '16:00', endTime: '20:00', guestCount: 120, eventType: 'WEDDING', expectedTotalMinor: 270_250 };

async function setup() {
  const ctx = createTestApp({ clock });
  const owner = await createUser(ctx.prisma);
  const org = await createOrganizationWithMember(ctx.prisma, owner.id, 'OWNER');
  const venue = await createVenue(ctx.prisma, org.id, { name: 'Booking Hall' });
  const customer = await createUser(ctx.prisma, { displayName: 'Customer One' });
  const c = await loginAs(ctx.app, customer.email);
  const managerUser = await createUser(ctx.prisma);
  await ctx.prisma.membership.create({ data: { organizationId: org.id, userId: managerUser.id, role: 'MANAGER' } });
  const manager = await loginAs(ctx.app, managerUser.email);
  const staffUser = await createUser(ctx.prisma);
  await ctx.prisma.membership.create({ data: { organizationId: org.id, userId: staffUser.id, role: 'STAFF' } });
  const staff = await loginAs(ctx.app, staffUser.email);
  return { ...ctx, org, venue, c, customer, manager, staff };
}

const submit = (s: LoggedIn, body: object, idempotencyKey = key()) =>
  s.agent.post('/api/v1/booking-requests').set(withCsrf(s)).set('Idempotency-Key', idempotencyKey).send(body);

const accept = (s: LoggedIn, orgId: string, id: string) =>
  s.agent.post(`/api/v1/organizations/${orgId}/booking-requests/${id}/accept`).set(withCsrf(s));

describe('BKG booking requests (customer)', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('BKG-01 creates a PENDING request with a server-computed quote snapshot', async () => {
    const { prisma, venue, c, customer } = await setup();
    const res = await submit(c, { ...slot, venueId: venue.id, notes: 'Evening reception' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      status: 'PENDING',
      venue: { id: venue.id, name: 'Booking Hall' },
      startsAt: '2027-02-06T16:00:00.000Z',
      endsAt: '2027-02-06T20:00:00.000Z',
      guestCount: 120,
      eventType: 'WEDDING',
      notes: 'Evening reception',
      bookingId: null,
      eventId: null,
    });
    expect(res.body.data.quote.totalMinor).toBe(270_250);
    const row = await prisma.bookingRequest.findFirstOrThrow({ where: { customerId: customer.id } });
    expect(row.totalMinor).toBe(270_250);
    expect(row.depositMinor).toBe(81_075);
    expect(await prisma.booking.count()).toBe(0); // BKG-04 a request is not a booking
    expect(await prisma.auditLog.count({ where: { action: 'booking_request.created' } })).toBe(1);
  });

  it('PRC-08 rejects client price fields; detects price drift with PRICE_CHANGED', async () => {
    const { venue, c } = await setup();
    expect((await submit(c, { ...slot, venueId: venue.id, totalMinor: 1 })).status).toBe(400);
    const drift = await submit(c, { ...slot, venueId: venue.id, expectedTotalMinor: 100 });
    expect(drift.status).toBe(409);
    expect(drift.body.error.code).toBe('PRICE_CHANGED');
  });

  it('rejects unavailable slots with the list of issues', async () => {
    const { venue, c } = await setup();
    const res = await submit(c, { ...slot, venueId: venue.id, startTime: '05:00', endTime: '06:00' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VENUE_UNAVAILABLE');
    expect(res.body.error.details.map((d: { message: string }) => d.message)).toEqual(['TOO_SHORT', 'OUTSIDE_OPENING_HOURS']);
  });

  it('requires auth, CSRF, verified email and a well-formed Idempotency-Key', async () => {
    const { app, prisma, venue, c } = await setup();
    expect((await request(app).post('/api/v1/booking-requests').send({ ...slot, venueId: venue.id })).status).toBe(401);
    expect((await c.agent.post('/api/v1/booking-requests').set('Idempotency-Key', key()).send({ ...slot, venueId: venue.id })).status).toBe(403);
    const missingKey = await c.agent.post('/api/v1/booking-requests').set(withCsrf(c)).send({ ...slot, venueId: venue.id });
    expect(missingKey.status).toBe(400);
    expect((await submit(c, { ...slot, venueId: venue.id }, 'short')).status).toBe(400);
    const unverified = await createUser(prisma, { verified: false });
    const u = await loginAs(app, unverified.email);
    const res = await submit(u, { ...slot, venueId: venue.id });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('BKG-02/03 Idempotency-Key replays the original response; a different body is rejected', async () => {
    const { prisma, venue, c } = await setup();
    const k = key();
    const first = await submit(c, { ...slot, venueId: venue.id }, k);
    const replay = await submit(c, { ...slot, venueId: venue.id }, k);
    expect(replay.status).toBe(201);
    expect(replay.body.data.id).toBe(first.body.data.id);
    const changed = await submit(c, { ...slot, venueId: venue.id, guestCount: 50 }, k);
    expect(changed.status).toBe(422);
    expect(changed.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await prisma.bookingRequest.count()).toBe(1);
  });

  it('BKG-02 concurrent duplicate submissions with one key create exactly one request', async () => {
    const { prisma, venue, c } = await setup();
    const k = key();
    const results = await Promise.all(Array.from({ length: 5 }, () => submit(c, { ...slot, venueId: venue.id }, k)));
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(results.map((r) => r.body.data.id)).size).toBe(1);
    expect(await prisma.bookingRequest.count()).toBe(1);
  });

  it('pending requests do not block the slot for other customers', async () => {
    const { app, prisma, venue, c } = await setup();
    await submit(c, { ...slot, venueId: venue.id });
    const other = await loginAs(app, (await createUser(prisma)).email);
    expect((await submit(other, { ...slot, venueId: venue.id })).status).toBe(201);
  });

  it('customers see only their own requests (other → 404)', async () => {
    const { app, prisma, venue, c } = await setup();
    const mine = await submit(c, { ...slot, venueId: venue.id });
    const other = await loginAs(app, (await createUser(prisma)).email);
    expect((await other.agent.get('/api/v1/booking-requests')).body.data).toEqual([]);
    expect((await other.agent.get(`/api/v1/booking-requests/${mine.body.data.id}`)).status).toBe(404);
    const list = await c.agent.get('/api/v1/booking-requests');
    expect(list.body.data.map((r: { id: string }) => r.id)).toEqual([mine.body.data.id]);
    expect((await c.agent.get(`/api/v1/booking-requests/${mine.body.data.id}`)).body.data.status).toBe('PENDING');
  });

  it('BKG-05 customers can withdraw their own PENDING request once', async () => {
    const { app, prisma, venue, c } = await setup();
    const r = await submit(c, { ...slot, venueId: venue.id });
    const other = await loginAs(app, (await createUser(prisma)).email);
    expect((await other.agent.post(`/api/v1/booking-requests/${r.body.data.id}/withdraw`).set(withCsrf(other))).status).toBe(404);
    const w = await c.agent.post(`/api/v1/booking-requests/${r.body.data.id}/withdraw`).set(withCsrf(c));
    expect(w.status).toBe(200);
    expect(w.body.data.status).toBe('WITHDRAWN');
    const again = await c.agent.post(`/api/v1/booking-requests/${r.body.data.id}/withdraw`).set(withCsrf(c));
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('INVALID_STATE_TRANSITION');
  });
});

describe('BKG confirmation by the venue organization', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('BKG-07 STAFF can list but not accept; outsiders get 404', async () => {
    const { app, prisma, org, venue, c, staff } = await setup();
    const r = await submit(c, { ...slot, venueId: venue.id });
    const list = await staff.agent.get(`/api/v1/organizations/${org.id}/booking-requests`);
    expect(list.status).toBe(200);
    expect(list.body.data[0]).toMatchObject({ id: r.body.data.id, customer: { displayName: 'Customer One' } });
    expect((await accept(staff, org.id, r.body.data.id)).status).toBe(403);
    const outsider = await loginAs(app, (await createUser(prisma)).email);
    expect((await outsider.agent.get(`/api/v1/organizations/${org.id}/booking-requests`)).status).toBe(404);
  });

  it('BKG-08/12 accepting confirms the booking and creates the event workspace atomically', async () => {
    const { prisma, org, venue, c, manager, customer } = await setup();
    const r = await submit(c, { ...slot, venueId: venue.id });
    const res = await accept(manager, org.id, r.body.data.id);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ACCEPTED');
    expect(res.body.data.bookingId).toEqual(expect.any(String));
    expect(res.body.data.eventId).toEqual(expect.any(String));

    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: res.body.data.bookingId } });
    expect(booking).toMatchObject({
      status: 'CONFIRMED',
      customerId: customer.id,
      venueId: venue.id,
      totalMinor: 270_250,
      startsAt: new Date('2027-02-06T16:00:00Z'),
      blockStartsAt: new Date('2027-02-06T15:00:00Z'),
      blockEndsAt: new Date('2027-02-06T21:00:00Z'),
    });
    const event = await prisma.event.findUniqueOrThrow({ where: { id: res.body.data.eventId } });
    expect(event).toMatchObject({ bookingId: booking.id, ownerId: customer.id, venueId: venue.id, guestCount: 120, eventType: 'WEDDING', status: 'PLANNING' });
    expect(event.title).toBe('Wedding at Booking Hall');

    const ws = await c.agent.get(`/api/v1/events/${event.id}`);
    expect(ws.status).toBe(200);
    expect(ws.body.data).toMatchObject({ startsAt: '2027-02-06T16:00:00.000Z', endsAt: '2027-02-06T20:00:00.000Z', venue: { id: venue.id } });
    expect(ws.body.data.planningModules.every((m: { status: string }) => m.status === 'NOT_AVAILABLE_YET')).toBe(true);
    expect((await c.agent.get('/api/v1/bookings')).body.data.map((b: { id: string }) => b.id)).toEqual([booking.id]);
    expect(await prisma.auditLog.count({ where: { action: 'booking_request.accepted' } })).toBe(1);
  });

  it('BKG-08 accepting twice is rejected', async () => {
    const { org, venue, c, manager } = await setup();
    const r = await submit(c, { ...slot, venueId: venue.id });
    await accept(manager, org.id, r.body.data.id);
    const again = await accept(manager, org.id, r.body.data.id);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('INVALID_STATE_TRANSITION');
  });

  it('BKG-09 concurrent confirmation of overlapping requests: exactly one wins', async () => {
    const { app, prisma, org, venue, manager } = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const s = await loginAs(app, (await createUser(prisma)).email);
      const startTime = i % 2 === 0 ? '16:00' : '17:00';
      const quote = await request(app).post(`/api/v1/venues/${venue.id}/quote`).send({ date: '2027-02-06', startTime, endTime: '20:00', guestCount: 120 });
      const r = await submit(s, { ...slot, startTime, venueId: venue.id, expectedTotalMinor: quote.body.data.quote.totalMinor });
      expect(r.status).toBe(201);
      ids.push(r.body.data.id);
    }
    const results = await Promise.all(ids.map((id) => accept(manager, org.id, id)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    const losers = results.filter((r) => r.status === 409);
    expect(losers).toHaveLength(5);
    expect(losers.every((r) => r.body.error.code === 'SLOT_UNAVAILABLE')).toBe(true);
    expect(await prisma.booking.count({ where: { status: 'CONFIRMED' } })).toBe(1);
    expect(await prisma.event.count()).toBe(1);
    expect(await prisma.bookingRequest.count({ where: { status: 'PENDING' } })).toBe(5); // BKG-13 losers rolled back
  });

  it('BKG-09 / PERF-06 a 20-way accept race on one slot: one 200, nineteen 409 SLOT_UNAVAILABLE, no 5xx, no deadlock', async () => {
    const { app, prisma, org, venue, manager } = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const s = await loginAs(app, (await createUser(prisma)).email);
      const r = await submit(s, { ...slot, venueId: venue.id });
      expect(r.status).toBe(201);
      ids.push(r.body.data.id);
    }
    const results = await Promise.all(ids.map((id) => accept(manager, org.id, id)));
    expect(results.map((r) => r.status).sort()).toEqual([200, ...Array<number>(19).fill(409)]);
    expect(results.filter((r) => r.status === 409).every((r) => r.body.error.code === 'SLOT_UNAVAILABLE')).toBe(true);
    expect(await prisma.booking.count({ where: { venueId: venue.id, status: 'CONFIRMED' } })).toBe(1);
    expect(await prisma.event.count({ where: { venueId: venue.id } })).toBe(1);
    expect(await prisma.bookingRequest.count({ where: { venueId: venue.id, status: 'ACCEPTED' } })).toBe(1);
  }, 60_000);

  it('BKG-09 / PERF-06 a time that is already booked is refused at once, without queueing behind other confirmations of the venue', async () => {
    const { prisma, app, venue, org, c, manager } = await setup();
    const other = await loginAs(app, (await createUser(prisma)).email);
    const first = await submit(c, { ...slot, venueId: venue.id });
    const late = await submit(other, { ...slot, venueId: venue.id });
    expect((await accept(manager, org.id, first.body.data.id)).status).toBe(200);

    // Another confirmation of the same venue is under way and holds its lock for a while.
    let finish!: () => void;
    const underWay = new Promise<void>((resolve) => { finish = resolve; });
    let locked!: () => void;
    const isLocked = new Promise<void>((resolve) => { locked = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await holdVenueForBooking(tx, venue.id);
      locked();
      await underWay;
    }, { timeout: 15_000 });
    await isLocked;
    const answer = accept(manager, org.id, late.body.data.id).then((res) => res);
    const quick = await Promise.race([answer, new Promise<'still waiting'>((resolve) => setTimeout(() => resolve('still waiting'), 2_000))]);
    finish();
    await holder;
    await answer;

    expect(quick).toMatchObject({ status: 409, body: { error: { code: 'SLOT_UNAVAILABLE' } } });
    // Refused is not answered: the request stays open, so the manager can still decline it with a reason.
    expect(await prisma.bookingRequest.findUniqueOrThrow({ where: { id: late.body.data.id } })).toMatchObject({ status: 'PENDING' });
    expect(await prisma.booking.count()).toBe(1);
  });

  it('BKG-10 back-to-back bookings including buffers both confirm; overlapping buffers conflict', async () => {
    const { app, prisma, org, venue, c, manager } = await setup();
    const first = await submit(c, { ...slot, venueId: venue.id, startTime: '10:00', endTime: '12:00', expectedTotalMinor: undefined });
    expect(first.status).toBe(400); // expectedTotalMinor is required
    const q = async (startTime: string, endTime: string) =>
      (await request(app).post(`/api/v1/venues/${venue.id}/quote`).send({ date: '2027-02-06', startTime, endTime, guestCount: 50 })).body.data;
    const a = await submit(c, { ...slot, guestCount: 50, venueId: venue.id, startTime: '10:00', endTime: '12:00', expectedTotalMinor: (await q('10:00', '12:00')).quote.totalMinor });
    expect((await accept(manager, org.id, a.body.data.id)).status).toBe(200);
    // 13:30 start: its 12:30 block start overlaps the 13:00 block end → quote shows conflict, request refused
    expect((await q('13:30', '16:00')).issues).toContain('CONFLICT');
    const other = await loginAs(app, (await createUser(prisma)).email);
    const conflicting = await submit(other, { ...slot, guestCount: 50, venueId: venue.id, startTime: '13:30', endTime: '16:00', expectedTotalMinor: (await q('13:30', '16:00')).quote.totalMinor });
    expect(conflicting.status).toBe(422);
    const b = await submit(other, { ...slot, guestCount: 50, venueId: venue.id, startTime: '14:00', endTime: '16:00', expectedTotalMinor: (await q('14:00', '16:00')).quote.totalMinor });
    expect((await accept(manager, org.id, b.body.data.id)).status).toBe(200);
    const day = await request(app).get(`/api/v1/venues/${venue.id}/availability?date=2027-02-06`);
    expect(day.body.data.busy.filter((x: { kind: string }) => x.kind === 'BOOKED')).toHaveLength(2);
  });

  it('IDOR: cannot accept another organization’s request through your own org id', async () => {
    const { app, prisma, venue, c } = await setup();
    const r = await submit(c, { ...slot, venueId: venue.id });
    const otherOwner = await createUser(prisma);
    const otherOrg = await createOrganizationWithMember(prisma, otherOwner.id, 'OWNER');
    const o = await loginAs(app, otherOwner.email);
    expect((await accept(o, otherOrg.id, r.body.data.id)).status).toBe(404);
    expect((await prisma.bookingRequest.findUniqueOrThrow({ where: { id: r.body.data.id } })).status).toBe('PENDING');
  });

  it('refuses to confirm requests whose start time has passed', async () => {
    const { app, prisma, org, venue, c } = await setup();
    const r = await submit(c, { ...slot, venueId: venue.id });
    clock.set(new Date('2027-02-07T00:00:00Z'));
    // Fresh session after the clock jump (the earlier sessions have idled out).
    const lateManager = await createUser(prisma);
    await prisma.membership.create({ data: { organizationId: org.id, userId: lateManager.id, role: 'MANAGER' } });
    const res = await accept(await loginAs(app, lateManager.email), org.id, r.body.data.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_STATE_TRANSITION');
  });

  it('declining records the reason; declined requests cannot be accepted', async () => {
    const { org, venue, c, manager } = await setup();
    const r = await submit(c, { ...slot, venueId: venue.id });
    const d = await manager.agent.post(`/api/v1/organizations/${org.id}/booking-requests/${r.body.data.id}/decline`).set(withCsrf(manager)).send({ reason: 'Private event' });
    expect(d.status).toBe(200);
    expect(d.body.data).toMatchObject({ status: 'DECLINED', declineReason: 'Private event' });
    expect((await accept(manager, org.id, r.body.data.id)).status).toBe(409);
    expect((await c.agent.get(`/api/v1/booking-requests/${r.body.data.id}`)).body.data.status).toBe('DECLINED');
  });

  it('events and bookings are private to their owner', async () => {
    const { app, prisma, org, venue, c, manager } = await setup();
    const r = await submit(c, { ...slot, venueId: venue.id });
    const acc = await accept(manager, org.id, r.body.data.id);
    const other = await loginAs(app, (await createUser(prisma)).email);
    expect((await other.agent.get(`/api/v1/events/${acc.body.data.eventId}`)).status).toBe(404);
    expect((await other.agent.get('/api/v1/events')).body.data).toEqual([]);
    expect((await other.agent.get('/api/v1/bookings')).body.data).toEqual([]);
    expect((await c.agent.get('/api/v1/events')).body.data).toHaveLength(1);
  });
});
