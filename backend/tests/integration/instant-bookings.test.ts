import { planItemSchema, venueCalendarSchema, venuePeriodsSchema, venueBookingResultSchema } from '@event-platform/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createOrganizationWithMember, createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { createVenue } from '../helpers/venue-factory.js';
import { WS, addMember, createWorkspace } from '../helpers/workspace-factory.js';

const clock = controllableClock(new Date('2027-02-01T00:00:00Z'));
let seq = 0;
const key = () => `instant-key-${Date.now()}-${++seq}-abcdef`;
const DATE = '2027-02-06'; // a Saturday, past the 48 h lead time

async function setup() {
  const ctx = createTestApp({ clock });
  const owner = await createUser(ctx.prisma);
  const org = await createOrganizationWithMember(ctx.prisma, owner.id, 'OWNER');
  const venue = await createVenue(ctx.prisma, org.id, { name: 'Period Hall' });
  const customer = await createUser(ctx.prisma, { displayName: 'Customer One' });
  const c = await loginAs(ctx.app, customer.email);
  const supplier = await loginAs(ctx.app, owner.email);
  return { ...ctx, org, venue, c, customer, supplier };
}

const periods = async (app: Parameters<typeof request>[0], venueId: string, date = DATE, guests?: number) => {
  const res = await request(app).get(`/api/v1/venues/${venueId}/periods`).query({ date, ...(guests ? { guests } : {}) });
  expect(res.status).toBe(200);
  return venuePeriodsSchema.parse(res.body.data);
};

const priceOf = async (app: Parameters<typeof request>[0], venueId: string, period: string, date = DATE) =>
  (await periods(app, venueId, date)).periods.find((p) => p.period === period)!.quote!.totalMinor;

const book = (s: LoggedIn, body: Record<string, unknown>, idempotencyKey = key()) =>
  s.agent.post('/api/v1/bookings/venue').set(withCsrf(s)).set('Idempotency-Key', idempotencyKey).send(body);

const bookPeriod = async (app: Parameters<typeof request>[0], s: LoggedIn, venueId: string, period: string, extra: Record<string, unknown> = {}) =>
  book(s, { venueId, date: DATE, period, guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: await priceOf(app, venueId, period), ...extra });

describe('VEN-PER venue booking periods (Morning / Lunch / Dinner / Full Day)', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('VEN-PER-01 lists the four periods with exact windows and the venue’s own price — no start/end times to choose', async () => {
    const { app, venue } = await setup();
    const day = await periods(app, venue.id);
    expect(day.timezone).toBe('UTC');
    expect(day.periods.map((p) => [p.period, p.label, p.startsAt, p.endsAt, p.available])).toEqual([
      ['MORNING', 'Morning', '2027-02-06T08:00:00.000Z', '2027-02-06T12:00:00.000Z', true],
      ['LUNCH', 'Lunch', '2027-02-06T12:00:00.000Z', '2027-02-06T16:00:00.000Z', true],
      ['DINNER', 'Dinner', '2027-02-06T18:00:00.000Z', '2027-02-06T23:00:00.000Z', true],
      ['FULL_DAY', 'Full Day', '2027-02-06T08:00:00.000Z', '2027-02-06T23:00:00.000Z', true],
    ]);
    // Each period is priced by the venue's own quote engine for exactly that window.
    for (const [period, startTime, endTime] of [['MORNING', '08:00', '12:00'], ['DINNER', '18:00', '23:00']] as const) {
      const quote = await request(app).post(`/api/v1/venues/${venue.id}/quote`).send({ date: DATE, startTime, endTime, guestCount: 80 });
      expect(day.periods.find((p) => p.period === period)!.quote!.totalMinor).toBe(quote.body.data.quote.totalMinor);
    }
  });

  it('VEN-PER-02 too soon, over capacity and invalid dates are reported per period', async () => {
    const { app, venue } = await setup();
    const soon = await periods(app, venue.id, '2027-02-02');
    expect(soon.periods.every((p) => !p.available && p.issues.includes('TOO_SOON'))).toBe(true);
    const big = await periods(app, venue.id, DATE, 5000);
    expect(big.periods.every((p) => p.issues.includes('OVER_CAPACITY'))).toBe(true);
    expect((await request(app).get(`/api/v1/venues/${venue.id}/periods`).query({ date: '2027-13-01' })).status).toBe(400);
  });

  it('VEN-PER-03 booking confirms immediately: no request waits for the venue; the slot is no longer offered', async () => {
    const { app, prisma, venue, c, customer } = await setup();
    const res = await bookPeriod(app, c, venue.id, 'MORNING');
    expect(res.status).toBe(201);
    const result = venueBookingResultSchema.parse(res.body.data);
    expect(result).toMatchObject({ venue: { id: venue.id, name: 'Period Hall' }, date: DATE, period: 'MORNING', startsAt: '2027-02-06T08:00:00.000Z', endsAt: '2027-02-06T12:00:00.000Z' });

    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: result.bookingId }, include: { bookingRequest: true, event: true } });
    expect(booking).toMatchObject({ status: 'CONFIRMED', period: 'MORNING', customerId: customer.id, totalMinor: result.totalMinor });
    // A period blocks exactly its own window (no buffers), so the next period stays bookable.
    expect([booking.blockStartsAt.toISOString(), booking.blockEndsAt.toISOString()]).toEqual(['2027-02-06T08:00:00.000Z', '2027-02-06T12:00:00.000Z']);
    expect(booking.bookingRequest.status).toBe('ACCEPTED');
    expect(booking.event).not.toBeNull();
    expect(await prisma.bookingRequest.count({ where: { status: 'PENDING' } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: 'booking.confirmed_instantly', targetId: booking.id } })).toBe(1);

    const after = await periods(app, venue.id);
    const state = Object.fromEntries(after.periods.map((p) => [p.period, p.available]));
    expect(state).toEqual({ MORNING: false, LUNCH: true, DINNER: true, FULL_DAY: false });
    expect(after.periods.find((p) => p.period === 'MORNING')!.issues).toContain('CONFLICT');
  });

  it('VEN-PER-04 Full Day conflicts with any part of the day and the reverse; adjacent periods do not conflict', async () => {
    const { app, venue, c } = await setup();
    expect((await bookPeriod(app, c, venue.id, 'MORNING')).status).toBe(201);
    const full = await bookPeriod(app, c, venue.id, 'FULL_DAY');
    expect(full.status).toBe(409);
    expect(full.body.error.code).toBe('SLOT_UNAVAILABLE');
    expect((await bookPeriod(app, c, venue.id, 'LUNCH')).status).toBe(201);

    const other = await setup();
    expect((await bookPeriod(other.app, other.c, other.venue.id, 'FULL_DAY')).status).toBe(201);
    expect((await bookPeriod(other.app, other.c, other.venue.id, 'DINNER')).status).toBe(409);
  });

  it('VEN-PER-05 two customers confirming the same period at the same time: exactly one booking is made', async () => {
    const { app, prisma, venue } = await setup();
    const price = await priceOf(app, venue.id, 'DINNER');
    const customers = await Promise.all(Array.from({ length: 6 }, async () => loginAs(app, (await createUser(prisma)).email)));
    const results = await Promise.all(
      customers.map((s) => book(s, { venueId: venue.id, date: DATE, period: 'DINNER', guestCount: 80, eventType: 'GALA', expectedTotalMinor: price })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
    expect(results.filter((r) => r.status === 409).every((r) => r.body.error.code === 'SLOT_UNAVAILABLE')).toBe(true);
    expect(await prisma.booking.count({ where: { venueId: venue.id, status: 'CONFIRMED' } })).toBe(1);
    expect(await prisma.bookingRequest.count({ where: { venueId: venue.id } })).toBe(1); // losers leave nothing behind
  });

  it('VEN-PER-06 price drift, idempotent replay and key reuse', async () => {
    const { app, prisma, venue, c } = await setup();
    const drift = await book(c, { venueId: venue.id, date: DATE, period: 'LUNCH', guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: 1 });
    expect(drift.status).toBe(409);
    expect(drift.body.error.code).toBe('PRICE_CHANGED');

    const k = key();
    const body = { venueId: venue.id, date: DATE, period: 'LUNCH', guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: await priceOf(app, venue.id, 'LUNCH') };
    const first = await book(c, body, k);
    const again = await book(c, body, k);
    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.body.data.bookingId).toBe(first.body.data.bookingId);
    expect(await prisma.booking.count({ where: { venueId: venue.id } })).toBe(1);
    const reused = await book(c, { ...body, guestCount: 90 }, k);
    expect(reused.status).toBe(422);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('VEN-PER-07 requires sign-in, CSRF, a verified email and an Idempotency-Key; a client price is refused', async () => {
    const { app, prisma, venue, c } = await setup();
    const body = { venueId: venue.id, date: DATE, period: 'LUNCH', guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: 1 };
    expect((await request(app).post('/api/v1/bookings/venue').send(body)).status).toBe(401);
    expect((await c.agent.post('/api/v1/bookings/venue').set('Idempotency-Key', key()).send(body)).status).toBe(403);
    expect((await c.agent.post('/api/v1/bookings/venue').set(withCsrf(c)).send(body)).status).toBe(400);
    expect((await book(c, { ...body, totalMinor: 1 })).status).toBe(400);
    expect((await book(c, { ...body, period: 'FULL_PACKAGE' })).status).toBe(400);
    const unverified = await loginAs(app, (await createUser(prisma, { verified: false })).email);
    expect((await book(unverified, body)).status).toBe(403);
  });

  it('VEN-PER-08 the booked venue lands in the event’s My Choices with its real details; a Maybe item is confirmed in place', async () => {
    const { app, prisma, venue, c } = await setup();
    const ws = await createWorkspace(c);
    const res = await bookPeriod(app, c, venue.id, 'DINNER', { workspaceId: ws.id });
    expect(res.status).toBe(201);
    const plan = (await c.agent.get(`${WS}/${ws.id}/items`)).body.data;
    expect(plan.items).toHaveLength(1);
    const item = planItemSchema.parse(plan.items[0]);
    expect(item).toMatchObject({
      status: 'SELECTED',
      title: 'Period Hall',
      location: '1 Test Street, Addis Ababa',
      price: { status: 'BOOKED', totalMinor: res.body.data.totalMinor },
      booking: { kind: 'VENUE', status: 'CONFIRMED', period: 'DINNER', label: 'Sat 6 Feb 2027 · Dinner' },
      venue: { schedule: { date: DATE, period: 'DINNER', guestCount: 80 } },
    });
    expect(item.details).toContain('Up to 200 guests');
    expect(plan.budget.selected[0]).toMatchObject({ currency: 'USD', bookedMinor: res.body.data.totalMinor, totalMinor: res.body.data.totalMinor });
    expect(res.body.data.planItemId).toBe(item.id);
    // My Planning tells bookings of an event from those made without one.
    expect((await c.agent.get('/api/v1/bookings')).body.data.map((b: { workspaceId: string | null }) => b.workspaceId)).toEqual([ws.id]);

    // A venue saved in Maybe is confirmed in place instead of duplicated.
    const venue2 = await createVenue(prisma, (await prisma.venue.findUniqueOrThrow({ where: { id: venue.id } })).organizationId, { name: 'Garden Two' });
    const maybe = await c.agent.post(`${WS}/${ws.id}/items`).set(withCsrf(c)).send({ source: 'VENUE', venueId: venue2.id, status: 'SAVED' });
    expect(maybe.status).toBe(201);
    const booked = await bookPeriod(app, c, venue2.id, 'LUNCH', { workspaceId: ws.id, planItemId: maybe.body.data.id });
    expect(booked.status).toBe(201);
    const items = (await c.agent.get(`${WS}/${ws.id}/items`)).body.data.items as { id: string; status: string; price: { status: string } }[];
    expect(items).toHaveLength(2);
    expect(items.find((i) => i.id === maybe.body.data.id)).toMatchObject({ status: 'SELECTED', price: { status: 'BOOKED' } });
  });

  it('VEN-PER-09 only the event owner can book into it; nothing is booked when refused', async () => {
    const { app, prisma, venue, c } = await setup();
    const ws = await createWorkspace(c);
    const admin = await addMember(app, prisma, ws.id, 'ADMIN');
    const res = await bookPeriod(app, admin.s, venue.id, 'MORNING', { workspaceId: ws.id });
    expect(res.status).toBe(403);
    const stranger = await loginAs(app, (await createUser(prisma)).email);
    expect((await bookPeriod(app, stranger, venue.id, 'MORNING', { workspaceId: ws.id })).status).toBe(404);
    expect(await prisma.booking.count({ where: { venueId: venue.id } })).toBe(0);
  });

  it('VEN-PER-10 the venue manages its own periods and blocked dates', async () => {
    const { app, prisma, org, venue, c, supplier } = await setup();
    const base = `/api/v1/organizations/${org.id}/venues/${venue.id}`;
    const windows = { MORNING: null, LUNCH: [660, 900], DINNER: [1080, 1380], FULL_DAY: [660, 1380] };
    expect((await supplier.agent.put(`${base}/periods`).set(withCsrf(supplier)).send(windows)).status).toBe(204);
    const day = await periods(app, venue.id);
    expect(day.periods.find((p) => p.period === 'MORNING')).toMatchObject({ available: false, issues: ['OUTSIDE_OPENING_HOURS'], quote: null });
    expect(day.periods.find((p) => p.period === 'LUNCH')).toMatchObject({ startsAt: '2027-02-06T11:00:00.000Z', endsAt: '2027-02-06T15:00:00.000Z' });
    const morning = await book(c, { venueId: venue.id, date: DATE, period: 'MORNING', guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: 0 });
    expect(morning.status).toBe(422);
    expect(morning.body.error.code).toBe('NOT_AVAILABLE');
    expect((await supplier.agent.put(`${base}/periods`).set(withCsrf(supplier)).send({ ...windows, LUNCH: [900, 660] })).status).toBe(400);

    expect((await supplier.agent.post(`${base}/blocked-dates`).set(withCsrf(supplier)).send({ date: '2027-02-07', reason: 'Private use' })).status).toBe(204);
    const blocked = await periods(app, venue.id, '2027-02-07');
    expect(blocked.periods.filter((p) => p.quote).every((p) => !p.available && p.issues.includes('BLACKOUT'))).toBe(true);
    expect((await supplier.agent.delete(`${base}/blocked-dates/2027-02-07`).set(withCsrf(supplier))).status).toBe(204);
    expect((await periods(app, venue.id, '2027-02-07')).periods.find((p) => p.period === 'DINNER')!.available).toBe(true);

    // A date with a confirmed booking cannot be blocked; other organizations cannot touch this venue.
    expect((await bookPeriod(app, c, venue.id, 'DINNER')).status).toBe(201);
    expect((await supplier.agent.post(`${base}/blocked-dates`).set(withCsrf(supplier)).send({ date: DATE })).status).toBe(409);
    const outsider = await createUser(prisma);
    const otherOrg = await createOrganizationWithMember(prisma, outsider.id, 'OWNER');
    const o = await loginAs(app, outsider.email);
    expect((await o.agent.put(`/api/v1/organizations/${otherOrg.id}/venues/${venue.id}/periods`).set(withCsrf(o)).send(windows)).status).toBe(404);
    const staffUser = await createUser(prisma);
    await prisma.membership.create({ data: { organizationId: org.id, userId: staffUser.id, role: 'STAFF' } });
    const staff = await loginAs(app, staffUser.email);
    expect((await staff.agent.put(`${base}/periods`).set(withCsrf(staff)).send(windows)).status).toBe(403);
    expect((await staff.agent.get(`/api/v1/organizations/${org.id}/availability`)).status).toBe(200);

    const overview = (await supplier.agent.get(`/api/v1/organizations/${org.id}/availability`)).body.data;
    expect(overview).toHaveLength(1);
    expect(overview[0]).toMatchObject({ kind: 'VENUE', id: venue.id, bookedDates: [{ date: DATE, label: 'Sat 6 Feb 2027 · Dinner' }] });
    expect(await prisma.auditLog.count({ where: { action: { in: ['venue.periods_updated', 'venue.date_blocked', 'venue.date_unblocked'] } } })).toBe(3);
  });

  it('VEN-PER-11 older custom-time bookings still block the periods they overlap', async () => {
    const { app, prisma, venue, customer } = await setup();
    const request0 = await prisma.bookingRequest.create({
      data: {
        venueId: venue.id, customerId: customer.id, status: 'ACCEPTED', startsAt: new Date('2027-02-06T13:00:00Z'), endsAt: new Date('2027-02-06T15:00:00Z'),
        timezone: 'UTC', guestCount: 50, eventType: 'WEDDING', currency: 'USD', totalMinor: 1, depositMinor: 0, quote: {}, idempotencyKey: 'legacy-key-0000000001', requestHash: 'x'.repeat(64),
      },
    });
    await prisma.booking.create({
      data: {
        bookingRequestId: request0.id, venueId: venue.id, customerId: customer.id, startsAt: request0.startsAt, endsAt: request0.endsAt,
        blockStartsAt: new Date('2027-02-06T12:00:00Z'), blockEndsAt: new Date('2027-02-06T16:00:00Z'), currency: 'USD', totalMinor: 1, depositMinor: 0, confirmedAt: new Date(),
      },
    });
    const state = Object.fromEntries((await periods(app, venue.id)).periods.map((p) => [p.period, p.available]));
    expect(state).toEqual({ MORNING: true, LUNCH: false, DINNER: true, FULL_DAY: false });
  });

  it('VEN-PER-12 a planned venue is scheduled by date and period and priced exactly like the booking would be', async () => {
    const { app, venue, c } = await setup();
    const ws = await createWorkspace(c);
    const added = await c.agent.post(`${WS}/${ws.id}/items`).set(withCsrf(c)).send({ source: 'VENUE', venueId: venue.id, status: 'SELECTED' });
    expect(added.body.data.price.status).toBe('AWAITING');
    const res = await c.agent
      .patch(`${WS}/${ws.id}/items/${added.body.data.id}`)
      .set(withCsrf(c))
      .send({ version: added.body.data.version, venue: { schedule: { date: DATE, period: 'LUNCH', guestCount: 80 } } });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ price: { status: 'LISTED', totalMinor: await priceOf(app, venue.id, 'LUNCH') }, venue: { schedule: { period: 'LUNCH' } } });
    const bad = await c.agent
      .patch(`${WS}/${ws.id}/items/${added.body.data.id}`)
      .set(withCsrf(c))
      .send({ version: res.body.data.version, venue: { schedule: { date: DATE, period: 'NOON', guestCount: 80 } } });
    expect(bad.status).toBe(400);
  });

  it('VEN-CAL-01 the month calendar shows each date’s status and free periods before any date is chosen', async () => {
    const { app, org, venue, c, supplier } = await setup();
    const cal = async (from?: string) => {
      const res = await request(app).get(`/api/v1/venues/${venue.id}/calendar`).query(from ? { from } : {});
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      return venueCalendarSchema.parse(res.body.data);
    };
    const first = await cal();
    expect(first).toMatchObject({ today: '2027-02-01', timezone: 'UTC', periods: ['MORNING', 'LUNCH', 'DINNER', 'FULL_DAY'] });
    expect(first.days).toHaveLength(62);
    const on = (c0: typeof first, d: string) => c0.days.find((x) => x.date === d)!;
    // Inside the 48 h notice: not bookable yet.
    expect(on(first, '2027-02-01').status).toBe('TOO_SOON');
    expect(on(first, DATE)).toEqual({ date: DATE, status: 'AVAILABLE', freePeriods: ['MORNING', 'LUNCH', 'DINNER', 'FULL_DAY'] });

    expect((await bookPeriod(app, c, venue.id, 'MORNING')).status).toBe(201);
    expect(on(await cal(), DATE)).toEqual({ date: DATE, status: 'PARTLY_BOOKED', freePeriods: ['LUNCH', 'DINNER'] });
    expect((await bookPeriod(app, c, venue.id, 'LUNCH')).status).toBe(201);
    expect((await bookPeriod(app, c, venue.id, 'DINNER')).status).toBe(201);
    expect(on(await cal(), DATE)).toEqual({ date: DATE, status: 'BOOKED', freePeriods: [] });

    // Closed dates come from the venue’s own blocked dates; periods it does not offer are left out.
    const base = `/api/v1/organizations/${org.id}/venues/${venue.id}`;
    expect((await supplier.agent.post(`${base}/blocked-dates`).set(withCsrf(supplier)).send({ date: '2027-02-08' })).status).toBe(204);
    expect((await supplier.agent.put(`${base}/periods`).set(withCsrf(supplier)).send({ MORNING: null, LUNCH: [720, 960], DINNER: [1080, 1380], FULL_DAY: null })).status).toBe(204);
    const later = await cal();
    expect(later.periods).toEqual(['LUNCH', 'DINNER']);
    expect(on(later, '2027-02-08')).toEqual({ date: '2027-02-08', status: 'CLOSED', freePeriods: [] });

    // Later months by `from`; a date in the past is clamped to today; bad input is refused.
    expect((await cal('2027-04-01')).days[0]!.date).toBe('2027-04-01');
    expect((await cal('2026-01-01')).days[0]!.date).toBe('2027-02-01');
    expect((await request(app).get(`/api/v1/venues/${venue.id}/calendar`).query({ from: 'soon' })).status).toBe(400);
    expect((await request(app).get(`/api/v1/venues/${venue.id}/calendar`).query({ from: '2030-01-01' })).status).toBe(400);
  });

  it('VEN-CAN-01 the customer cancels an upcoming booking: the period is free again and the plan item is no longer booked', async () => {
    const { app, prisma, venue, c } = await setup();
    const ws = await createWorkspace(c);
    const res = await bookPeriod(app, c, venue.id, 'DINNER', { workspaceId: ws.id });
    expect(res.status).toBe(201);
    const id = res.body.data.bookingId as string;

    const stranger = await loginAs(app, (await createUser(prisma)).email);
    expect((await stranger.agent.post(`/api/v1/bookings/venue/${id}/cancel`).set(withCsrf(stranger))).status).toBe(404);
    expect((await c.agent.post(`/api/v1/bookings/venue/${id}/cancel`)).status).toBe(403); // CSRF
    expect((await request(app).post(`/api/v1/bookings/venue/${id}/cancel`)).status).toBe(401);

    const cancel = await c.agent.post(`/api/v1/bookings/venue/${id}/cancel`).set(withCsrf(c));
    expect(cancel.status).toBe(200);
    expect(cancel.body.data).toMatchObject({ id, status: 'CANCELLED' });
    expect(await prisma.booking.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'CANCELLED', cancelledAt: expect.any(Date) });
    expect(await prisma.auditLog.count({ where: { action: 'booking.cancelled_by_customer', targetId: id } })).toBe(1);
    // Cancelling twice is harmless.
    expect((await c.agent.post(`/api/v1/bookings/venue/${id}/cancel`).set(withCsrf(c))).status).toBe(200);

    const cal = venueCalendarSchema.parse((await request(app).get(`/api/v1/venues/${venue.id}/calendar`)).body.data);
    expect(cal.days.find((d) => d.date === DATE)).toMatchObject({ status: 'AVAILABLE', freePeriods: ['MORNING', 'LUNCH', 'DINNER', 'FULL_DAY'] });
    const plan = (await c.agent.get(`${WS}/${ws.id}/items`)).body.data;
    const item = planItemSchema.parse(plan.items[0]);
    expect(item.status).toBe('SELECTED');
    expect(item.booking).toBeNull();
    expect(item.price).toMatchObject({ status: 'LISTED', totalMinor: res.body.data.totalMinor });

    // Someone else can now book the released period.
    const other = await loginAs(app, (await createUser(prisma)).email);
    expect((await bookPeriod(app, other, venue.id, 'DINNER')).status).toBe(201);
  });

  it('VEN-CAN-02 a booking that has started cannot be cancelled here', async () => {
    const { app, venue, c, customer } = await setup();
    const res = await bookPeriod(app, c, venue.id, 'MORNING');
    clock.set(new Date('2027-02-06T09:00:00Z'));
    const again = await loginAs(app, customer.email); // the earlier session has idled out by then
    const late = await again.agent.post(`/api/v1/bookings/venue/${res.body.data.bookingId}/cancel`).set(withCsrf(again));
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('INVALID_STATE_TRANSITION');
  });
});
