import { optionAvailabilitySchema, planItemSchema, vendorBookingSchema, vendorDetailSchema } from '@event-platform/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/lib/prisma.js';
import { createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { createVendor, createVendorOrganization, type VendorOverrides } from '../helpers/vendor-factory.js';
import { WS, addMember, createWorkspace } from '../helpers/workspace-factory.js';

const clock = controllableClock(new Date('2027-02-01T00:00:00Z'));
let seq = 0;
const key = () => `vendor-key-${Date.now()}-${++seq}-abcdef`;
const DAY_RATE = 3_500_000;

/** A vendor whose options' first package is priced per day, with an hourly package and an hourly extra too. */
async function vendorWith(prisma: PrismaClient, o: VendorOverrides) {
  const org = await createVendorOrganization(prisma);
  const vendor = await createVendor(prisma, org.id, o);
  const services = await prisma.vendorService.findMany({ where: { vendorId: vendor.id }, orderBy: { position: 'asc' }, include: { packages: { orderBy: { position: 'asc' } }, extras: true } });
  return { org, vendor, services };
}

async function setup() {
  const ctx = createTestApp({ clock });
  const c = await loginAs(ctx.app, (await createUser(ctx.prisma, { displayName: 'Customer One' })).email);
  return { ...ctx, c };
}

async function transport(prisma: PrismaClient) {
  const t = await vendorWith(prisma, { name: 'Ride Co', category: 'TRANSPORTATION', services: 3, tags: [] });
  for (const s of t.services) {
    await prisma.vendorPackage.update({ where: { id: s.packages[0]!.id }, data: { name: 'Day hire', unit: 'PER_DAY', priceMinor: DAY_RATE } });
    await prisma.vendorPackage.create({ data: { serviceId: s.id, name: 'By the hour', unit: 'PER_HOUR', priceMinor: 400_000, includes: [], position: 9 } });
    await prisma.vendorExtra.create({ data: { serviceId: s.id, name: 'Extra hour', unit: 'PER_HOUR', priceMinor: 300_000, position: 9 } });
  }
  const services = await prisma.vendorService.findMany({ where: { vendorId: t.vendor.id }, orderBy: { position: 'asc' }, include: { packages: { orderBy: { position: 'asc' } }, extras: { orderBy: { position: 'asc' } } } });
  return { ...t, services };
}

const availability = async (app: Parameters<typeof request>[0], slug: string, option: string, from?: string) => {
  const res = await request(app).get(`/api/v1/vendors/${slug}/options/${option}/availability`).query(from ? { from } : {});
  expect(res.status).toBe(200);
  return optionAvailabilitySchema.parse(res.body.data);
};
const statusOn = (a: { days: { date: string; status: string }[] }, date: string) => a.days.find((d) => d.date === date)?.status;

const book = (s: LoggedIn, body: Record<string, unknown>, idempotencyKey = key()) =>
  s.agent.post('/api/v1/bookings/vendor').set(withCsrf(s)).set('Idempotency-Key', idempotencyKey).send(body);

describe('VND-BKG vendor bookings by period or by whole days', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('VND-BKG-01 vehicles are hired by the day: a date range books every day of it, priced from the dates', async () => {
    const { app, prisma, c } = await setup();
    const { vendor, services } = await transport(prisma);
    const car = services[0]!;
    const cal = await availability(app, vendor.slug, car.slug);
    expect(cal).toMatchObject({ category: 'TRANSPORTATION', mode: 'DAYS', periods: [], maxDays: 30, today: '2027-02-01' });
    expect(cal.days).toHaveLength(62);

    // The client cannot price fewer days than it books: days come from the dates.
    const body = { vendorSlug: vendor.slug, optionSlug: car.slug, packageId: car.packages[0]!.id, date: '2027-02-10', endDate: '2027-02-12', quantities: { days: 1 }, expectedTotalMinor: DAY_RATE };
    const short = await book(c, body);
    expect(short.status).toBe(409);
    expect(short.body.error.code).toBe('PRICE_CHANGED');

    const res = await book(c, { ...body, expectedTotalMinor: 3 * DAY_RATE });
    expect(res.status).toBe(201);
    const dto = vendorBookingSchema.parse(res.body.data);
    expect(dto).toMatchObject({ status: 'CONFIRMED', category: 'TRANSPORTATION', startDate: '2027-02-10', endDate: '2027-02-12', period: null, totalMinor: 3 * DAY_RATE, packageName: 'Day hire' });
    expect(dto.lines[0]).toMatchObject({ label: 'Day hire', detail: '3 days', amountMinor: 3 * DAY_RATE });
    expect(await prisma.vendorBookingSlot.count({ where: { serviceId: car.id } })).toBe(3);

    const after = await availability(app, vendor.slug, car.slug);
    expect(['2027-02-09', '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13'].map((d) => statusOn(after, d))).toEqual(['AVAILABLE', 'BOOKED', 'BOOKED', 'BOOKED', 'AVAILABLE']);
    // The vendor profile's per-option calendar shows the same dates as taken.
    const detail = vendorDetailSchema.parse((await request(app).get(`/api/v1/vendors/${vendor.slug}`)).body.data);
    expect(detail.services[0]!.unavailableDates).toEqual(expect.arrayContaining(['2027-02-10', '2027-02-11', '2027-02-12']));
    expect(detail.services[1]!.unavailableDates).not.toContain('2027-02-10');
  });

  it('VND-BKG-02 booking one vehicle never blocks the supplier’s other vehicles; overlapping days of the same vehicle are refused', async () => {
    const { app, prisma, c } = await setup();
    const { vendor, services } = await transport(prisma);
    const [car, van] = services;
    const hire = (o: typeof car, date: string, endDate: string, days: number) =>
      book(c, { vendorSlug: vendor.slug, optionSlug: o!.slug, packageId: o!.packages[0]!.id, date, endDate, expectedTotalMinor: days * DAY_RATE });
    expect((await hire(car, '2027-02-10', '2027-02-12', 3)).status).toBe(201);
    expect((await hire(van, '2027-02-10', '2027-02-12', 3)).status).toBe(201);
    const overlap = await hire(car, '2027-02-12', '2027-02-13', 2);
    expect(overlap.status).toBe(409);
    expect(overlap.body.error.code).toBe('SLOT_UNAVAILABLE');
    expect((await hire(car, '2027-02-13', '2027-02-13', 1)).status).toBe(201);
    expect(statusOn(await availability(app, vendor.slug, services[2]!.slug), '2027-02-11')).toBe('AVAILABLE');
    expect(await prisma.vendorBooking.count({ where: { vendorId: vendor.id } })).toBe(3);
  });

  it('VND-BKG-03 hourly vehicle hire is refused; a period, a reversed range or more than 30 days are refused', async () => {
    const { prisma, c } = await setup();
    const { vendor, services } = await transport(prisma);
    const car = services[0]!;
    const base = { vendorSlug: vendor.slug, optionSlug: car.slug, packageId: car.packages[0]!.id, date: '2027-02-10', expectedTotalMinor: DAY_RATE };
    const hourly = await book(c, { ...base, packageId: car.packages.find((p) => p.unit === 'PER_HOUR')!.id });
    expect(hourly.status).toBe(400);
    expect(hourly.body.error.details[0].message).toMatch(/by the day/);
    expect((await book(c, { ...base, extras: [{ id: car.extras.find((e) => e.unit === 'PER_HOUR')!.id, quantity: 2 }] })).status).toBe(400);
    expect((await book(c, { ...base, period: 'MORNING' })).status).toBe(400);
    expect((await book(c, { ...base, endDate: '2027-02-09' })).status).toBe(400);
    expect((await book(c, { ...base, endDate: '2027-03-15' })).status).toBe(400);
    expect(await prisma.vendorBooking.count()).toBe(0);
  });

  it('VND-BKG-04 caterers are booked by meal period; Full Package takes the whole day', async () => {
    const { app, prisma, c } = await setup();
    const { vendor, services } = await vendorWith(prisma, { name: 'Feast Co', category: 'FOOD_CATERING' });
    const menu = services[0]!;
    const cal = await availability(app, vendor.slug, menu.slug);
    expect(cal).toMatchObject({ mode: 'PERIOD', periods: ['MORNING', 'LUNCH', 'DINNER', 'FULL_PACKAGE'], maxDays: null });
    const meal = (period: string, date = '2027-02-14') =>
      book(c, { vendorSlug: vendor.slug, optionSlug: menu.slug, packageId: menu.packages[0]!.id, date, period, expectedTotalMinor: menu.packages[0]!.priceMinor });
    expect((await meal('LUNCH')).status).toBe(201);
    expect((await meal('FULL_PACKAGE')).status).toBe(409);
    expect((await meal('DINNER')).status).toBe(201);
    const day = (await availability(app, vendor.slug, menu.slug)).days.find((d) => d.date === '2027-02-14')!;
    expect(day).toEqual({ date: '2027-02-14', status: 'PARTLY_BOOKED', freePeriods: ['MORNING'] });
    expect((await meal('LUNCH')).status).toBe(409);
    expect((await meal('MORNING')).status).toBe(201);
    expect(statusOn(await availability(app, vendor.slug, menu.slug), '2027-02-14')).toBe('BOOKED');

    expect((await meal('FULL_PACKAGE', '2027-02-15')).status).toBe(201);
    expect((await meal('MORNING', '2027-02-15')).status).toBe(409);
    expect((await meal('AFTERNOON', '2027-02-16')).status).toBe(400); // not a catering period
    expect((await book(c, { vendorSlug: vendor.slug, optionSlug: menu.slug, packageId: menu.packages[0]!.id, date: '2027-02-16', expectedTotalMinor: menu.packages[0]!.priceMinor })).status).toBe(400);
  });

  it('VND-BKG-05 customers racing for the same vehicle and day: exactly one wins', async () => {
    const { app, prisma } = await setup();
    const { vendor, services } = await transport(prisma);
    const car = services[0]!;
    const racers = await Promise.all(Array.from({ length: 6 }, async () => loginAs(app, (await createUser(prisma)).email)));
    const results = await Promise.all(
      racers.map((s) => book(s, { vendorSlug: vendor.slug, optionSlug: car.slug, packageId: car.packages[0]!.id, date: '2027-02-20', endDate: '2027-02-21', expectedTotalMinor: 2 * DAY_RATE })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
    expect(await prisma.vendorBooking.count({ where: { serviceId: car.id } })).toBe(1);
    expect(await prisma.vendorBookingSlot.count({ where: { serviceId: car.id } })).toBe(2);
  });

  it('VND-BKG-06 closed, blocked, too-soon and past dates cannot be booked', async () => {
    const { app, prisma, c } = await setup();
    const { vendor, services } = await vendorWith(prisma, {
      name: 'Bloom Decor', category: 'DECORATION_SETUP', workingDays: [1, 2, 3, 4, 5, 6], leadTimeDays: 3, blackouts: ['2027-02-10'], serviceBlackouts: [['2027-02-11']],
    });
    const opt = services[0]!;
    const on = (date: string) => book(c, { vendorSlug: vendor.slug, optionSlug: opt.slug, packageId: opt.packages[0]!.id, date, expectedTotalMinor: opt.packages[0]!.priceMinor });
    const cal = await availability(app, vendor.slug, opt.slug);
    expect(cal.mode).toBe('DATE');
    expect(['2027-02-02', '2027-02-07', '2027-02-10', '2027-02-11', '2027-02-12'].map((d) => statusOn(cal, d))).toEqual(['TOO_SOON', 'CLOSED', 'CLOSED', 'CLOSED', 'AVAILABLE']);
    for (const d of ['2027-01-20', '2027-02-02', '2027-02-07', '2027-02-10', '2027-02-11']) {
      const res = await on(d);
      expect(res.status, d).toBe(422);
      expect(res.body.error.code).toBe('NOT_AVAILABLE');
    }
    expect((await on('2027-02-12')).status).toBe(201);
    expect((await on('2027-02-12')).status).toBe(409);
  });

  it('VND-BKG-07 the booked option lands in My Choices with its photo, package inclusions and supplier; replay is idempotent', async () => {
    const { app, prisma, c } = await setup();
    const { vendor, services } = await vendorWith(prisma, { name: 'Feast Co', category: 'FOOD_CATERING' });
    const menu = services[0]!;
    const ws = await createWorkspace(c);
    const k = key();
    const body = { vendorSlug: vendor.slug, optionSlug: menu.slug, packageId: menu.packages[1]!.id, extras: [{ id: menu.extras[0]!.id, quantity: 10 }], date: '2027-02-14', period: 'DINNER', expectedTotalMinor: menu.packages[1]!.priceMinor + 10 * 60_000, workspaceId: ws.id };
    const res = await book(c, body, k);
    expect(res.status).toBe(201);
    expect((await book(c, body, k)).body.data.id).toBe(res.body.data.id);
    expect((await book(c, { ...body, period: 'LUNCH' }, k)).status).toBe(422);

    const plan = (await c.agent.get(`${WS}/${ws.id}/items`)).body.data;
    expect(plan.items).toHaveLength(1);
    const item = planItemSchema.parse(plan.items[0]);
    expect(item).toMatchObject({
      status: 'SELECTED',
      title: menu.name,
      providerName: 'Feast Co',
      location: 'Addis Ababa',
      image: { url: '/vendors/test/options/1/1.jpg' },
      href: `/vendors/${vendor.slug}/${menu.slug}`,
      vendor: { packageId: menu.packages[1]!.id },
      price: { status: 'BOOKED', currency: 'ETB', totalMinor: body.expectedTotalMinor },
      booking: { kind: 'VENDOR', status: 'CONFIRMED', period: 'DINNER', label: 'Sun 14 Feb 2027 · Dinner' },
    });
    expect(item.details).toEqual(expect.arrayContaining(['Service staff', 'Crockery', 'Style: Buffet']));
    expect(plan.budget.selected[0]).toMatchObject({ currency: 'ETB', bookedMinor: body.expectedTotalMinor });
    expect(res.body.data.planItemId).toBe(item.id);

    // A booked item stays chosen and cannot be removed while the booking stands.
    const removed = await c.agent.delete(`${WS}/${ws.id}/items/${item.id}`).set(withCsrf(c)).send({ version: item.version });
    expect(removed.status).toBe(409);
    const mine = (await c.agent.get('/api/v1/bookings/vendor')).body.data;
    expect(mine.map((b: { id: string }) => b.id)).toEqual([res.body.data.id]);

    // An admin of the event cannot book into it.
    const admin = await addMember(app, prisma, ws.id, 'ADMIN');
    expect((await book(admin.s, { ...body, period: 'LUNCH' })).status).toBe(403);
  });

  it('VND-BKG-08 suppliers choose the periods each option is offered in and block dates per option', async () => {
    const { app, prisma, c } = await setup();
    const { org, vendor, services } = await vendorWith(prisma, { name: 'Lens Co', category: 'PHOTOGRAPHY_MEDIA', services: 2 });
    const ownerUser = await createUser(prisma);
    await prisma.membership.create({ data: { organizationId: org.id, userId: ownerUser.id, role: 'OWNER' } });
    const owner = await loginAs(app, ownerUser.email);
    const [shoot, film] = services;
    const base = `/api/v1/organizations/${org.id}/options/${shoot!.id}`;
    expect((await owner.agent.put(`${base}/periods`).set(withCsrf(owner)).send({ periods: ['MORNING', 'FULL_DAY'] })).status).toBe(204);
    expect((await availability(app, vendor.slug, shoot!.slug)).periods).toEqual(['MORNING', 'FULL_DAY']);
    expect((await availability(app, vendor.slug, film!.slug)).periods).toEqual(['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY']);
    expect((await owner.agent.put(`${base}/periods`).set(withCsrf(owner)).send({ periods: ['LUNCH'] })).status).toBe(400);
    expect((await owner.agent.put(`${base}/periods`).set(withCsrf(owner)).send({ periods: [] })).status).toBe(400);
    const evening = await book(c, { vendorSlug: vendor.slug, optionSlug: shoot!.slug, packageId: shoot!.packages[0]!.id, date: '2027-02-14', period: 'EVENING', expectedTotalMinor: shoot!.packages[0]!.priceMinor });
    expect(evening.status).toBe(400);

    expect((await owner.agent.post(`${base}/blocked-dates`).set(withCsrf(owner)).send({ date: '2027-02-18', reason: 'Away' })).status).toBe(204);
    expect(statusOn(await availability(app, vendor.slug, shoot!.slug), '2027-02-18')).toBe('CLOSED');
    expect(statusOn(await availability(app, vendor.slug, film!.slug), '2027-02-18')).toBe('AVAILABLE');
    expect((await owner.agent.delete(`${base}/blocked-dates/2027-02-18`).set(withCsrf(owner))).status).toBe(204);
    expect((await owner.agent.delete(`${base}/blocked-dates/2027-02-18`).set(withCsrf(owner))).status).toBe(404);

    const morning = await book(c, { vendorSlug: vendor.slug, optionSlug: shoot!.slug, packageId: shoot!.packages[0]!.id, date: '2027-02-20', period: 'MORNING', expectedTotalMinor: shoot!.packages[0]!.priceMinor });
    expect(morning.status).toBe(201);
    expect((await owner.agent.post(`${base}/blocked-dates`).set(withCsrf(owner)).send({ date: '2027-02-20' })).status).toBe(409);
    const overview = (await owner.agent.get(`/api/v1/organizations/${org.id}/availability`)).body.data as { id: string; bookedDates: unknown[]; periods: { period: string; offered: boolean }[] }[];
    const row = overview.find((o) => o.id === shoot!.id)!;
    expect(row.bookedDates).toEqual([{ date: '2027-02-20', label: 'Sat 20 Feb 2027 · Morning' }]);
    expect(row.periods.filter((p) => p.offered).map((p) => p.period)).toEqual(['MORNING', 'FULL_DAY']);

    // Another organization cannot change this option.
    const other = await createVendorOrganization(prisma);
    const otherUser = await createUser(prisma);
    await prisma.membership.create({ data: { organizationId: other.id, userId: otherUser.id, role: 'OWNER' } });
    const o = await loginAs(app, otherUser.email);
    expect((await o.agent.put(`/api/v1/organizations/${other.id}/options/${shoot!.id}/periods`).set(withCsrf(o)).send({ periods: ['MORNING'] })).status).toBe(404);
  });

  it('VND-BKG-09 requires sign-in, CSRF, a verified email and an Idempotency-Key', async () => {
    const { app, prisma, c } = await setup();
    const { vendor, services } = await vendorWith(prisma, { name: 'Bloom Decor', category: 'DECORATION_SETUP' });
    const body = { vendorSlug: vendor.slug, optionSlug: services[0]!.slug, packageId: services[0]!.packages[0]!.id, date: '2027-02-12', expectedTotalMinor: services[0]!.packages[0]!.priceMinor };
    expect((await request(app).post('/api/v1/bookings/vendor').send(body)).status).toBe(401);
    expect((await c.agent.post('/api/v1/bookings/vendor').set('Idempotency-Key', key()).send(body)).status).toBe(403);
    expect((await c.agent.post('/api/v1/bookings/vendor').set(withCsrf(c)).send(body)).status).toBe(400);
    expect((await book(c, { ...body, totalMinor: 1 })).status).toBe(400);
    const unverified = await loginAs(app, (await createUser(prisma, { verified: false })).email);
    expect((await book(unverified, body)).status).toBe(403);
    expect((await request(app).get(`/api/v1/vendors/${vendor.slug}/options/nope/availability`)).status).toBe(404);
    expect(await prisma.vendorBooking.count()).toBe(0);
  });

  it('VND-CAN-01 the customer cancels a vehicle hire: its days are free again at once and the plan item reverts', async () => {
    const { app, prisma, c } = await setup();
    const { vendor, services } = await transport(prisma);
    const car = services[0]!;
    const ws = await createWorkspace(c);
    const res = await book(c, { vendorSlug: vendor.slug, optionSlug: car.slug, packageId: car.packages[0]!.id, date: '2027-02-10', endDate: '2027-02-11', expectedTotalMinor: 2 * DAY_RATE, workspaceId: ws.id });
    expect(res.status).toBe(201);
    const id = res.body.data.id as string;
    expect(statusOn(await availability(app, vendor.slug, car.slug), '2027-02-10')).toBe('BOOKED');

    const stranger = await loginAs(app, (await createUser(prisma)).email);
    expect((await stranger.agent.post(`/api/v1/bookings/vendor/${id}/cancel`).set(withCsrf(stranger))).status).toBe(404);
    expect((await c.agent.post(`/api/v1/bookings/vendor/${id}/cancel`)).status).toBe(403);

    const cancel = await c.agent.post(`/api/v1/bookings/vendor/${id}/cancel`).set(withCsrf(c));
    expect(cancel.status).toBe(200);
    expect(cancel.body.data).toMatchObject({ id, status: 'CANCELLED' });
    expect(await prisma.vendorBookingSlot.count({ where: { bookingId: id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: 'vendor_booking.cancelled_by_customer', targetId: id } })).toBe(1);
    const after = await availability(app, vendor.slug, car.slug);
    expect(['2027-02-10', '2027-02-11'].map((d) => statusOn(after, d))).toEqual(['AVAILABLE', 'AVAILABLE']);

    const item = planItemSchema.parse((await c.agent.get(`${WS}/${ws.id}/items`)).body.data.items[0]);
    expect(item.booking).toBeNull();
    expect(item.price.status).toBe('LISTED');
    const mine = (await c.agent.get('/api/v1/bookings/vendor')).body.data as { id: string; status: string }[];
    expect(mine.find((b) => b.id === id)!.status).toBe('CANCELLED');

    // The freed days can be booked again; a booking starting today cannot be cancelled.
    const again = await book(c, { vendorSlug: vendor.slug, optionSlug: car.slug, packageId: car.packages[0]!.id, date: '2027-02-10', expectedTotalMinor: DAY_RATE });
    expect(again.status).toBe(201);
    clock.set(new Date('2027-02-10T06:00:00Z'));
    const owner = await prisma.vendorBooking.findUniqueOrThrow({ where: { id }, select: { customer: { select: { email: true } } } });
    const later = await loginAs(app, owner.customer.email); // the earlier session has idled out by then
    expect((await later.agent.post(`/api/v1/bookings/vendor/${again.body.data.id}/cancel`).set(withCsrf(later))).status).toBe(409);
  });
});
