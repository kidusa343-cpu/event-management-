import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { LISTING_FORMS, VENDOR_CATEGORIES, listingSchema, vendorCategoryOverviewSchema, vendorDetailSchema, venueDetailSchema, type Listing, type VendorCategory } from '@event-platform/shared';
import type { Prisma } from '../../src/lib/prisma.js';
import { resetDatabase } from '../helpers/db.js';
import { createOrganizationWithMember, createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';

/**
 * The marketplace and the vendor website are two views of the same rows. These tests go through the API
 * the way both sides do: what a vendor changes is what the very next customer request shows, in every
 * category, and a change that collides with a booking always ends in one of the two orders, never in between.
 */
const NOW = new Date('2026-12-28T09:00:00Z');
const clock = controllableClock(NOW);
const { app, prisma } = createTestApp({ clock });
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);
const DAY = '2027-02-10';

interface Vendor { s: LoggedIn; orgId: string }
const send = (v: Vendor, method: 'post' | 'patch' | 'put' | 'delete', path: string, body?: object) => {
  const call = v.s.agent[method](`/api/v1/organizations/${v.orgId}${path}`).set(withCsrf(v.s));
  return body ? call.send(body) : call.send({});
};

async function vendor(): Promise<Vendor> {
  const user = await createUser(prisma, { verified: false });
  const org = await createOrganizationWithMember(prisma, user.id, 'OWNER');
  return { s: await loginAs(app, user.email), orgId: org.id };
}
const customer = async () => loginAs(app, (await createUser(prisma)).email);

async function photo(v: Vendor): Promise<string> {
  const res = await v.s.agent.post(`/api/v1/organizations/${v.orgId}/photos`).set(withCsrf(v.s)).set('Content-Type', 'image/jpeg').send(JPEG).expect(201);
  return res.body.data.url as string;
}

const option = (category: VendorCategory, priceMinor: number, name = 'Signature choice') => ({
  name, subtitle: 'The one people ask for', description: 'Everything our guests come back for.', capacity: LISTING_FORMS[category].option.capacity ? 40 : null,
  features: [], specs: [], photos: [], active: true, extras: [],
  packages: [{ name: 'Classic', description: '', priceMinor, unit: LISTING_FORMS[category].units[0], capacity: null, minQuantity: 1, maxQuantity: null, includes: ['Service'] }],
});

/** A complete draft, made as the website makes it. */
async function complete(v: Vendor, category: VendorCategory | 'VENUES', name: string, priceMinor = 1_800_000): Promise<Listing> {
  const created = await send(v, 'post', '/listings', { category, name, city: 'Addis Ababa', country: 'Ethiopia', timezone: 'Africa/Addis_Ababa', currency: 'ETB' }).expect(201);
  const id = created.body.data.id as string;
  const words = { tagline: 'Made with care', description: 'Something customers will remember long after the evening is over.', cancellationPolicy: 'Free up to 14 days before.' };
  await send(v, 'patch', `/listings/${id}`, category === 'VENUES' ? { ...words, address: 'Entoto Road 1', venueCategory: 'GARDEN', setting: 'OUTDOOR', maxCapacity: 200, eventTypes: ['WEDDING'], hourlyRateMinor: priceMinor } : words).expect(200);
  await send(v, 'put', `/listings/${id}/photos`, { photos: [{ url: await photo(v), alt: 'What it looks like' }] }).expect(200);
  if (category !== 'VENUES') await send(v, 'post', `/listings/${id}/options`, option(category, priceMinor)).expect(201);
  return read(v, id);
}
const read = async (v: Vendor, id: string) => listingSchema.parse((await v.s.agent.get(`/api/v1/organizations/${v.orgId}/listings/${id}`).expect(200)).body.data);
const publish = (v: Vendor, id: string) => send(v, 'post', `/listings/${id}/publish`).expect(200);

/** What a customer sees: the category's cards, the number on its tile, and the listing's own page. */
async function seen(category: VendorCategory | 'VENUES', slug: string) {
  const base = category === 'VENUES' ? '/api/v1/venues' : '/api/v1/vendors';
  const cards = (await request(app).get(category === 'VENUES' ? base : `${base}?category=${category}`).expect(200)).body.data as { slug: string; name: string }[];
  const tiles = vendorCategoryOverviewSchema.array().parse((await request(app).get('/api/v1/vendors/categories').expect(200)).body.data);
  return {
    card: cards.find((c) => c.slug === slug) ?? null,
    count: category === 'VENUES' ? cards.length : tiles.find((t) => t.category === category)!.vendorCount,
    page: (await request(app).get(`${base}/${slug}`)).status,
  };
}

beforeEach(async () => {
  clock.set(NOW);
  await resetDatabase(prisma);
});

describe('SYNC-01 what a vendor does is what customers see next, in every category', () => {
  it.each([...VENDOR_CATEGORIES, 'VENUES'] as const)('%s: private draft → live → edited → unpublished → live again → deleted', async (category) => {
    const v = await vendor();
    const l = await complete(v, category, 'Selam Collection');
    expect(await seen(category, l.slug)).toEqual({ card: null, count: 0, page: 404 });

    await publish(v, l.id);
    const live = await seen(category, l.slug);
    expect(live).toMatchObject({ card: { slug: l.slug, name: 'Selam Collection' }, count: 1, page: 200 });
    // …and only there: no other category shows it.
    for (const other of VENDOR_CATEGORIES.filter((c) => c !== category)) {
      expect((await request(app).get(`/api/v1/vendors?category=${other}`)).body.data).toEqual([]);
    }

    await send(v, 'patch', `/listings/${l.id}`, { name: 'Selam Atelier', tagline: 'Now with a new name' }).expect(200);
    expect((await seen(category, l.slug)).card).toMatchObject({ name: 'Selam Atelier' });

    await send(v, 'post', `/listings/${l.id}/unpublish`).expect(200);
    expect(await seen(category, l.slug)).toEqual({ card: null, count: 0, page: 404 });

    await publish(v, l.id);
    expect((await seen(category, l.slug)).card).not.toBeNull();
    await send(v, 'delete', `/listings/${l.id}`).expect(204);
    expect(await seen(category, l.slug)).toEqual({ card: null, count: 0, page: 404 });
  });

  it('SYNC-02 the page shows the vendor’s own photo, words, packages and exact price, and a new price at once', async () => {
    const v = await vendor();
    const l = await complete(v, 'FOOD_CATERING', 'Saba Kitchen', 145_050);
    await publish(v, l.id);
    const page = async () => vendorDetailSchema.parse((await request(app).get(`/api/v1/vendors/${l.slug}`).expect(200)).body.data);
    const first = await page();
    expect(first).toMatchObject({ name: 'Saba Kitchen', description: l.description, currency: 'ETB', startingPrice: { amountMinor: 145_050, unit: 'PER_PERSON' }, images: [{ url: l.images[0]!.url }] });
    expect(first.services[0]!.packages).toEqual([expect.objectContaining({ name: 'Classic', priceMinor: 145_050, includes: ['Service'] })]);
    const options = l.kind === 'VENDOR' ? l.options : [];
    const { packages } = option('FOOD_CATERING', 160_000);
    await send(v, 'put', `/listings/${l.id}/options/${options[0]!.id}`, { ...option('FOOD_CATERING', 160_000), packages: [{ ...packages[0], id: options[0]!.packages[0]!.id }] }).expect(200);
    expect((await page()).startingPrice).toMatchObject({ amountMinor: 160_000 });
    const card = (await request(app).get('/api/v1/vendors?category=FOOD_CATERING')).body.data[0];
    expect(card.startingPrice).toMatchObject({ amountMinor: 160_000 });
  });

  it('SYNC-03 no browser or proxy may show a listing again without asking whether it is still there', async () => {
    const v = await vendor();
    const [car, hall] = [await complete(v, 'TRANSPORTATION', 'Selam Cars'), await complete(v, 'VENUES', 'Selam Hall')];
    await publish(v, car.id);
    await publish(v, hall.id);
    for (const path of ['/vendors', '/vendors/categories', `/vendors/${car.slug}`, '/venues', `/venues/${hall.slug}`]) {
      const res = await request(app).get(`/api/v1${path}`).expect(200);
      expect([path, res.headers['cache-control']]).toEqual([path, 'no-cache']);
      // Nothing changed: the answer is a few bytes.
      await request(app).get(`/api/v1${path}`).set('If-None-Match', String(res.headers['etag'])).expect(304);
    }
    venueDetailSchema.parse((await request(app).get(`/api/v1/venues/${hall.slug}`)).body.data);
  });

  it('SYNC-04 a page that was open when the listing was taken down can no longer book it', async () => {
    const v = await vendor();
    const c = await customer();
    const [car, hall] = [await complete(v, 'TRANSPORTATION', 'Selam Cars'), await complete(v, 'VENUES', 'Selam Hall')];
    for (const l of [car, hall]) {
      await publish(v, l.id);
      await send(v, 'post', `/listings/${l.id}/unpublish`).expect(200);
    }
    expect((await bookCar(c, car)).status).toBe(404);
    expect((await bookHall(c, hall, 1)).status).toBe(404);
    const o = car.kind === 'VENDOR' ? car.options[0]! : null;
    await request(app).get(`/api/v1/vendors/${car.slug}/options/${o!.slug}/availability`).expect(404);
    await request(app).get(`/api/v1/venues/${hall.id}/calendar`).expect(404);
    expect(await prisma.vendorBooking.count() + (await prisma.booking.count())).toBe(0);
  });
});

const bookCar = (s: LoggedIn, l: Listing, { total = 1_800_000, date = DAY, key = randomUUID() } = {}) => {
  if (l.kind !== 'VENDOR') throw new Error('not a vendor listing');
  const o = l.options[0]!;
  return s.agent.post('/api/v1/bookings/vendor').set(withCsrf(s)).set('Idempotency-Key', key).send({ vendorSlug: l.slug, optionSlug: o.slug, packageId: o.packages[0]!.id, date, expectedTotalMinor: total });
};
const bookHall = (s: LoggedIn, l: Listing, total: number, { date = DAY, period = 'DINNER' } = {}) =>
  s.agent.post('/api/v1/bookings/venue').set(withCsrf(s)).set('Idempotency-Key', randomUUID()).send({ venueId: l.id, date, period, guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: total });

/**
 * Changes something about a listing in a transaction that is still open while `during` runs, the way the
 * vendor website does (it holds the listing's lock), then commits and returns what `during` answered.
 */
async function whileChanging<T>(listingId: string, change: (tx: Prisma.TransactionClient) => Promise<unknown>, during: () => PromiseLike<T>): Promise<T> {
  let pending: Promise<T> | undefined;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`listing:${listingId}`}, 0))`;
    await change(tx);
    pending = Promise.resolve(during());
    await new Promise((done) => setTimeout(done, 400)); // long enough for the booking to have been made, were it not waiting
  }, { timeout: 10_000 });
  return pending!;
}

describe('SYNC-05 a booking and a change to the same listing never pass each other', () => {
  const live = async (category: 'TRANSPORTATION' | 'VENUES') => {
    const v = await vendor();
    const l = await complete(v, category, 'Selam');
    await publish(v, l.id);
    return { v, l, c: await customer() };
  };
  const dinner = async (l: Listing) => {
    const periods = (await request(app).get(`/api/v1/venues/${l.id}/periods?date=${DAY}&guests=80`).expect(200)).body.data.periods as { period: string; quote: { totalMinor: number } }[];
    return periods.find((p) => p.period === 'DINNER')!.quote.totalMinor;
  };
  const dayDate = new Date(`${DAY}T00:00:00Z`);

  it('SYNC-05a the vendor closes the date while a customer confirms: the booking is refused', async () => {
    const { l, c } = await live('TRANSPORTATION');
    const res = await whileChanging(l.id, (tx) => tx.vendorBlackout.create({ data: { vendorId: l.id, date: dayDate, reason: 'Closed' } }), () => bookCar(c, l).then((r) => r));
    expect([res.status, res.body.error?.code]).toEqual([422, 'NOT_AVAILABLE']);
    expect(await prisma.vendorBooking.count()).toBe(0);
  });

  it('SYNC-05b the vendor takes the listing down while a customer confirms: the booking is refused', async () => {
    const { l, c } = await live('TRANSPORTATION');
    const res = await whileChanging(l.id, (tx) => tx.vendor.update({ where: { id: l.id }, data: { status: 'DRAFT' } }), () => bookCar(c, l).then((r) => r));
    expect(res.status).toBe(404);
    expect(await prisma.vendorBooking.count()).toBe(0);
  });

  it('SYNC-05c the vendor changes the price while a customer confirms: the customer is asked again, not charged the old or the new price', async () => {
    const { l, c } = await live('TRANSPORTATION');
    const res = await whileChanging(l.id, (tx) => tx.vendorPackage.updateMany({ where: { service: { vendorId: l.id } }, data: { priceMinor: 2_500_000 } }), () => bookCar(c, l).then((r) => r));
    expect([res.status, res.body.error?.code]).toEqual([409, 'PRICE_CHANGED']);
    expect((await bookCar(c, l, { total: 2_500_000 })).body.data).toMatchObject({ status: 'CONFIRMED', totalMinor: 2_500_000 });
  });

  it('SYNC-05d the same holds for venues: closed, taken down, or priced differently', async () => {
    const { l, c } = await live('VENUES');
    const total = await dinner(l);
    const day = { startsAt: new Date('2027-02-09T21:00:00Z'), endsAt: new Date('2027-02-10T21:00:00Z') };
    const closed = await whileChanging(l.id, (tx) => tx.venueBlackout.create({ data: { venueId: l.id, ...day, reason: 'Closed' } }), () => bookHall(c, l, total).then((r) => r));
    expect(closed.status).toBe(422);
    await prisma.venueBlackout.deleteMany();
    const dearer = await whileChanging(l.id, (tx) => tx.venue.update({ where: { id: l.id }, data: { hourlyRateMinor: 2_000_000 } }), () => bookHall(c, l, total).then((r) => r));
    expect([dearer.status, dearer.body.error?.code]).toEqual([409, 'PRICE_CHANGED']);
    const newTotal = await dinner(l);
    const gone = await whileChanging(l.id, (tx) => tx.venue.update({ where: { id: l.id }, data: { status: 'DRAFT' } }), () => bookHall(c, l, newTotal).then((r) => r));
    expect(gone.status).toBe(404);
    expect(await prisma.booking.count()).toBe(0);
  });

  it('SYNC-05e the other way round: a date that is being booked cannot be closed underneath the customer', async () => {
    const { v, l, c } = await live('TRANSPORTATION');
    const o = l.kind === 'VENDOR' ? l.options[0]! : null;
    const calendar = `/calendar/option/${o!.id}/dates`;
    for (let i = 0; i < 6; i += 1) {
      const date = `2027-03-0${i + 1}`;
      const [booked, closed] = await Promise.all([bookCar(c, l, { date }), send(v, 'put', calendar, { dates: [date], available: false })]);
      // One of them wins; the other is told why.
      expect([[201, 409], [422, 204]]).toContainEqual([booked.status, closed.status]);
      const day = new Date(`${date}T00:00:00Z`);
      expect(await prisma.vendorBookingSlot.count({ where: { serviceId: o!.id, date: day } }) + (await prisma.vendorServiceBlackout.count({ where: { serviceId: o!.id, date: day } }))).toBe(1);
    }
  });

  it('SYNC-06 twenty customers, one car, one day: one booking, nineteen clear answers, and the date is taken for everyone', async () => {
    const { v, l } = await live('TRANSPORTATION');
    const people = await Promise.all(Array.from({ length: 20 }, customer));
    const answers = await Promise.all(people.map((c) => bookCar(c, l)));
    expect(answers.filter((r) => r.status === 201)).toHaveLength(1);
    expect(answers.filter((r) => r.status === 409 && r.body.error.code === 'SLOT_UNAVAILABLE')).toHaveLength(19);
    expect(await prisma.vendorBooking.count({ where: { status: 'CONFIRMED' } })).toBe(1);
    const o = l.kind === 'VENDOR' ? l.options[0]! : null;
    const days = (await request(app).get(`/api/v1/vendors/${l.slug}/options/${o!.slug}/availability?from=${DAY}`)).body.data.days as { date: string; status: string }[];
    expect(days[0]).toMatchObject({ date: DAY, status: 'BOOKED' });
    const list = (await v.s.agent.get(`/api/v1/organizations/${v.orgId}/bookings?bucket=confirmed`).expect(200)).body.data;
    expect(list.items).toHaveLength(1);
  });

  it('SYNC-07 pressing the button twice makes one booking and shows it both times', async () => {
    const { l, c } = await live('TRANSPORTATION');
    const key = randomUUID();
    const answers = await Promise.all(Array.from({ length: 5 }, () => bookCar(c, l, { key })));
    expect(answers.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(answers.map((r) => r.body.data.id)).size).toBe(1);
    expect(await prisma.vendorBooking.count()).toBe(1);
  });

  it('SYNC-08 searching for a date leaves out vendors with nothing left on it, and brings them back when a booking is cancelled', async () => {
    const { v, l, c } = await live('TRANSPORTATION');
    const on = async (date: string, category = 'TRANSPORTATION') => ((await request(app).get(`/api/v1/vendors?category=${category}&date=${date}`).expect(200)).body.data as { slug: string }[]).map((x) => x.slug);
    expect(await on(DAY)).toEqual([l.slug]);
    const booking = (await bookCar(c, l)).body.data as { id: string };
    expect(await on(DAY)).toEqual([]);
    expect(await on('2027-02-11')).toEqual([l.slug]);
    // A second car is free that day: the vendor is worth showing again.
    const second = await send(v, 'post', `/listings/${l.id}/options`, option('TRANSPORTATION', 900_000, 'Second car')).expect(201);
    expect(await on(DAY)).toEqual([l.slug]);
    const added = (await read(v, l.id)) as Extract<Listing, { kind: 'VENDOR' }>;
    expect(second.status).toBe(201);
    await send(v, 'delete', `/listings/${l.id}/options/${added.options.find((o) => o.name === 'Second car')!.id}`).expect(200);
    expect(await on(DAY)).toEqual([]);
    await c.agent.post(`/api/v1/bookings/vendor/${booking.id}/cancel`).set(withCsrf(c)).send({}).expect(200);
    expect(await on(DAY)).toEqual([l.slug]);
  });

  it('SYNC-08b vendors booked by part of the day stay until every part they offer is taken', async () => {
    const v = await vendor();
    const c = await customer();
    const l = (await complete(v, 'FOOD_CATERING', 'Saba Kitchen', 100_000)) as Extract<Listing, { kind: 'VENDOR' }>;
    await publish(v, l.id);
    const o = l.options[0]!;
    const shown = async () => ((await request(app).get(`/api/v1/vendors?date=${DAY}`).expect(200)).body.data as unknown[]).length;
    const book = (period: string) =>
      c.agent.post('/api/v1/bookings/vendor').set(withCsrf(c)).set('Idempotency-Key', randomUUID()).send({ vendorSlug: l.slug, optionSlug: o.slug, packageId: o.packages[0]!.id, date: DAY, period, quantities: { guests: 10 }, expectedTotalMinor: 1_000_000 }).expect(201);
    await book('MORNING');
    expect(await shown()).toBe(1);
    // Only mornings and full days are offered now: with the morning gone, neither is left.
    await send(v, 'put', `/options/${o.id}/periods`, { periods: ['MORNING', 'FULL_PACKAGE'] });
    expect(await shown()).toBe(0);
    await send(v, 'put', `/options/${o.id}/periods`, { periods: ['MORNING', 'LUNCH', 'DINNER', 'FULL_PACKAGE'] });
    await book('LUNCH');
    expect(await shown()).toBe(1);
    await book('DINNER');
    expect(await shown()).toBe(0);
  });
});
