import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addDays,
  businessBookingListSchema,
  businessCalendarSchema,
  businessDashboardSchema,
  listingSchema,
  type ListingOptionInput,
  type VendorListing,
} from '@event-platform/shared';
import { PhotoService } from '../../src/modules/business/photo.service.js';
import { createOrganizationWithMember, createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { resetDatabase } from '../helpers/db.js';
import { controllableClock, createTestApp, TEST_ORIGIN } from '../helpers/test-app.js';
import { createVendor } from '../helpers/vendor-factory.js';
import { createVenue } from '../helpers/venue-factory.js';

const NOW = new Date('2026-12-27T09:00:00Z');
const clock = controllableClock(NOW);
const { app, prisma } = createTestApp({ clock });
const TODAY = '2026-12-27';
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);

const api = (orgId: string, path = '') => `/api/v1/organizations/${orgId}${path}`;

interface Business {
  s: LoggedIn;
  orgId: string;
  userId: string;
}

/** Moves the clock and signs in again: a session does not outlive a jump of weeks. */
async function at(when: Date, b: Business): Promise<void> {
  clock.set(when);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: b.userId } });
  b.s = await loginAs(app, user.email);
}

async function business(role: 'OWNER' | 'MANAGER' | 'STAFF' = 'OWNER', name?: string): Promise<Business> {
  const user = await createUser(prisma);
  const org = await createOrganizationWithMember(prisma, user.id, role, name);
  return { s: await loginAs(app, user.email), orgId: org.id, userId: user.id };
}

const post = (b: Business, path: string, body: object = {}) => b.s.agent.post(api(b.orgId, path)).set(withCsrf(b.s)).send(body);
const patch = (b: Business, path: string, body: object) => b.s.agent.patch(api(b.orgId, path)).set(withCsrf(b.s)).send(body);
const put = (b: Business, path: string, body: object) => b.s.agent.put(api(b.orgId, path)).set(withCsrf(b.s)).send(body);
const del = (b: Business, path: string) => b.s.agent.delete(api(b.orgId, path)).set(withCsrf(b.s));
const get = (b: Business, path: string) => b.s.agent.get(api(b.orgId, path));

async function upload(b: Business, body: Buffer = JPEG, type = 'image/jpeg') {
  return b.s.agent.post(api(b.orgId, '/photos')).set(withCsrf(b.s)).set('Content-Type', type).send(body);
}

const NEW = { city: 'Addis Ababa', country: 'Ethiopia', timezone: 'Africa/Addis_Ababa', currency: 'ETB' };
const option = (over: Partial<ListingOptionInput> = {}): ListingOptionInput => ({
  name: 'Mercedes S-Class',
  subtitle: '2022',
  description: 'Black sedan with driver',
  capacity: 3,
  features: [],
  specs: [{ label: 'Luggage', value: '2 cases' }],
  photos: [],
  active: true,
  packages: [{ name: 'Full day', description: '', priceMinor: 1_800_000, unit: 'PER_DAY', capacity: null, minQuantity: 1, maxQuantity: null, includes: ['Driver', 'Fuel'] }],
  extras: [{ name: 'Flowers', description: '', priceMinor: 250_000, unit: 'PER_EVENT', maxQuantity: null }],
  ...over,
});

async function draft(b: Business, category = 'TRANSPORTATION', name = 'Abyssinia Fleet'): Promise<string> {
  const res = await post(b, '/listings', { ...NEW, category, name });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
}

/** A vendor listing taken from draft to published through the API, exactly as the website does it. */
async function publishedFleet(b: Business): Promise<VendorListing> {
  const id = await draft(b);
  await patch(b, `/listings/${id}`, { tagline: 'Arrive in style', description: 'Chauffeured cars for weddings and events across the city.', cancellationPolicy: 'Free up to 14 days before.' }).expect(200);
  const photo = await upload(b);
  await put(b, `/listings/${id}/photos`, { photos: [{ url: photo.body.data.url, alt: 'Our fleet' }] }).expect(200);
  await post(b, `/listings/${id}/options`, option()).expect(201);
  const res = await post(b, `/listings/${id}/publish`).expect(200);
  return listingSchema.parse(res.body.data) as VendorListing;
}

async function customer() {
  const user = await createUser(prisma, { displayName: 'Hana Customer' });
  return { user, s: await loginAs(app, user.email) };
}

async function bookDays(c: { s: LoggedIn }, l: VendorListing, start: string, end = start, total?: number) {
  const o = l.options[0]!;
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
  return c.s.agent
    .post('/api/v1/bookings/vendor')
    .set(withCsrf(c.s))
    .set('Idempotency-Key', randomUUID())
    .send({ vendorSlug: l.slug, optionSlug: o.slug, packageId: o.packages[0]!.id, date: start, endDate: end, expectedTotalMinor: total ?? o.packages[0]!.priceMinor * days });
}

beforeEach(async () => {
  clock.set(NOW);
  await resetDatabase(prisma);
});

describe('BUS-01 accounts: one business never reaches another', () => {
  it('BUS-01a signed-out visitors get 401 and other members 404 on every business route', async () => {
    const mine = await business();
    const other = await business();
    const l = await publishedFleet(mine);
    const o = l.options[0]!.id;
    const id = randomUUID();
    const calls: [string, string, object?][] = [
      ['get', '/dashboard'], ['get', '/profile'], ['patch', '/profile', { name: 'Taken over' }], ['get', '/listings'], ['post', '/listings', { ...NEW, category: 'VENUES', name: 'Mine now' }],
      ['get', `/listings/${l.id}`], ['patch', `/listings/${l.id}`, { name: 'Hijacked' }], ['delete', `/listings/${l.id}`], ['put', `/listings/${l.id}/photos`, { photos: [] }],
      ['post', `/listings/${l.id}/publish`, {}], ['post', `/listings/${l.id}/unpublish`, {}], ['post', `/listings/${l.id}/options`, option()], ['put', `/listings/${l.id}/options/${o}`, option()],
      ['delete', `/listings/${l.id}/options/${o}`], ['get', `/calendar/option/${o}`], ['put', `/calendar/option/${o}/dates`, { dates: ['2027-02-01'], available: false }],
      ['get', '/bookings'], ['get', `/bookings/VENDOR/${id}`], ['post', `/bookings/VENDOR/${id}/cancel`, { reason: 'No reason' }],
    ];
    for (const [method, path, body] of calls) {
      const call = (agent: ReturnType<typeof request.agent>, headers: Record<string, string>) =>
        (agent as unknown as Record<string, (p: string) => request.Test>)[method]!(api(mine.orgId, path)).set(headers).send(body);
      const stranger = await call(other.s.agent, withCsrf(other.s));
      expect([method, path, stranger.status]).toEqual([method, path, 404]);
    }
    await request(app).get(api(mine.orgId, '/dashboard')).expect(401);
    expect((await get(mine, `/listings/${l.id}`)).body.data.name).toBe('Abyssinia Fleet');
  });

  it('BUS-01b another business’s ids are refused inside one’s own organization too', async () => {
    const mine = await business();
    const other = await business();
    const theirs = await publishedFleet(other);
    const own = await publishedFleet(mine);
    const o = theirs.options[0]!.id;
    await get(mine, `/listings/${theirs.id}`).expect(404);
    await patch(mine, `/listings/${theirs.id}`, { name: 'Hijacked' }).expect(404);
    await del(mine, `/listings/${theirs.id}`).expect(404);
    await put(mine, `/listings/${own.id}/options/${o}`, option()).expect(404);
    await del(mine, `/listings/${own.id}/options/${o}`).expect(404);
    await get(mine, `/calendar/option/${o}`).expect(404);
    await put(mine, `/calendar/listing/${theirs.id}/dates`, { dates: ['2027-02-01'], available: false }).expect(404);
    // Nor can a package of theirs be moved into my option.
    const stolen = option({ packages: [{ ...option().packages[0]!, id: theirs.options[0]!.packages[0]!.id }] });
    expect((await put(mine, `/listings/${own.id}/options/${own.options[0]!.id}`, stolen)).status).toBe(400);
    expect((await prisma.vendorPackage.findUniqueOrThrow({ where: { id: theirs.options[0]!.packages[0]!.id } })).serviceId).toBe(o);
    // The same holds for a venue of theirs.
    const hall = await createVenue(prisma, other.orgId);
    await get(mine, `/listings/${hall.id}`).expect(404);
    await patch(mine, `/listings/${hall.id}`, { name: 'Hijacked' }).expect(404);
    await post(mine, `/listings/${hall.id}/unpublish`).expect(404);
    await del(mine, `/listings/${hall.id}`).expect(404);
    await get(mine, `/calendar/venue/${hall.id}`).expect(404);
    await put(mine, `/calendar/venue/${hall.id}/dates`, { dates: ['2027-02-01'], available: false }).expect(404);
    expect(await prisma.venue.findUniqueOrThrow({ where: { id: hall.id }, include: { blackouts: true } })).toMatchObject({ name: hall.name, status: 'PUBLISHED', organizationId: other.orgId, blackouts: [] });
  });

  it('BUS-01c staff can look but not change, and never see money; managers can do both', async () => {
    const staff = await business('STAFF');
    const vendor = await createVendor(prisma, staff.orgId);
    await get(staff, `/listings/${vendor.id}`).expect(200);
    await patch(staff, `/listings/${vendor.id}`, { name: 'Nope' }).expect(403);
    await post(staff, '/listings', { ...NEW, category: 'VENUES', name: 'Nope' }).expect(403);
    await patch(staff, '/profile', { about: 'Nope' }).expect(403);
    expect((await upload(staff)).status).toBe(403);
    expect((await get(staff, '/dashboard').expect(200)).body.data.performance).toBeNull();
    const manager = await business('MANAGER');
    await patch(manager, '/profile', { about: 'We do weddings.' }).expect(200);
    expect((await get(manager, '/dashboard').expect(200)).body.data.performance).not.toBeNull();
  });

  it('BUS-01d changes need a CSRF token, and private answers are never cached', async () => {
    const b = await business();
    await b.s.agent.post(api(b.orgId, '/listings')).set('Origin', TEST_ORIGIN).send({ ...NEW, category: 'VENUES', name: 'No token' }).expect(403);
    await b.s.agent.post(api(b.orgId, '/photos')).set('Origin', TEST_ORIGIN).set('Content-Type', 'image/jpeg').send(JPEG).expect(403);
    expect((await get(b, '/listings')).headers['cache-control']).toBe('no-store');
  });
});

describe('BUS-02 business profile', () => {
  it('BUS-02a saves only valid details and shows them back', async () => {
    const b = await business('OWNER', 'Habesha Events');
    const cover = (await upload(b)).body.data.url as string;
    const res = await patch(b, '/profile', { about: 'Weddings since 2010.', city: 'Addis Ababa', country: 'Ethiopia', contactEmail: 'hello@habesha.test', contactPhone: '+251 911 000 000', website: 'https://habesha.test', coverUrl: cover }).expect(200);
    expect(res.body.data).toMatchObject({ name: 'Habesha Events', about: 'Weddings since 2010.', coverUrl: cover, myRole: 'OWNER' });
    for (const bad of [{ website: 'javascript:alert(1)' }, { website: 'habesha' }, { contactEmail: 'nope' }, { contactPhone: 'call me' }, { name: ' ' }, { coverUrl: 'https://evil.test/x.jpg' }, { coverUrl: `/photos/${randomUUID()}` }, { kind: 'VENDOR' }]) {
      expect([bad, (await patch(b, '/profile', bad)).status]).toEqual([bad, 400]);
    }
  });

  it('BUS-02b customers read about the business on its listing, and reach it only after booking', async () => {
    const b = await business('OWNER', 'Habesha Fleet');
    const l = await publishedFleet(b);
    const page = () => request(app).get(`/api/v1/vendors/${l.slug}`);
    expect((await page()).body.data.business).toBeNull();
    await patch(b, '/profile', { about: 'Family-run since 2010.', contactPhone: '+251 911 000 000' }).expect(200);
    const shown = (await page()).body.data;
    expect(shown.business).toMatchObject({ name: 'Habesha Fleet', about: 'Family-run since 2010.' });
    expect(JSON.stringify(shown)).not.toContain('+251 911 000 000');
    const c = await customer();
    expect((await bookDays(c, l, '2027-02-10')).body.data.contact).toMatchObject({ business: 'Habesha Fleet', phone: '+251 911 000 000' });
  });
});

describe('BUS-03 listings', () => {
  it('BUS-03a every category starts as a private draft with its own fields', async () => {
    const b = await business();
    const categories = ['VENUES', 'FOOD_CATERING', 'TRANSPORTATION', 'DECORATION_SETUP', 'PHOTOGRAPHY_MEDIA', 'RENTALS_EQUIPMENT', 'ACCOMMODATION', 'ENTERTAINMENT', 'ACTIVITIES_EXPERIENCES', 'OTHER_SERVICES'];
    for (const category of categories) {
      const id = await draft(b, category, `My ${category.toLowerCase()}`);
      const l = listingSchema.parse((await get(b, `/listings/${id}`)).body.data);
      expect(l).toMatchObject({ category, status: 'DRAFT', kind: category === 'VENUES' ? 'VENUE' : 'VENDOR' });
      expect(l.checklist.some((c) => !c.done)).toBe(true);
      await request(app).get(`/api/v1/${category === 'VENUES' ? 'venues' : 'vendors'}/${l.slug}`).expect(404);
    }
    expect((await get(b, '/listings')).body.data).toHaveLength(10);
  });

  it('BUS-03b names give readable, unique addresses, whatever the alphabet', async () => {
    const b = await business();
    const slug = async (name: string) => (await get(b, `/listings/${await draft(b, 'OTHER_SERVICES', name)}`)).body.data.slug as string;
    expect(await slug('Selam Décor & Co.')).toBe('selam-decor-co');
    expect(await slug('Selam Décor & Co.')).toMatch(/^selam-decor-co-[0-9a-f]{6}$/);
    expect(await slug('ሰላም ዲኮር')).toMatch(/^listing-[0-9a-f]{6}$/);
  });

  it('BUS-03c cannot be published until it is complete; then customers see exactly what the vendor wrote', async () => {
    const b = await business();
    const id = await draft(b);
    const early = await post(b, `/listings/${id}/publish`);
    expect(early.status).toBe(422);
    expect(early.body.error.code).toBe('LISTING_INCOMPLETE');
    expect(early.body.error.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['details', 'photos', 'pricing', 'terms']));

    const l = await publishedFleet(b);
    const page = (await request(app).get(`/api/v1/vendors/${l.slug}`).expect(200)).body.data;
    expect(page).toMatchObject({ name: 'Abyssinia Fleet', tagline: 'Arrive in style', category: 'TRANSPORTATION', maxCapacity: 3, startingPrice: { amountMinor: 1_800_000, unit: 'PER_DAY' }, isDemo: false });
    expect(page.services[0]).toMatchObject({ slug: 'mercedes-s-class', capacity: 3, packages: [expect.objectContaining({ priceMinor: 1_800_000, includes: ['Driver', 'Fuel'] })] });
    const found = (await request(app).get('/api/v1/vendors?category=TRANSPORTATION')).body.data;
    expect(found.map((v: { slug: string }) => v.slug)).toEqual([l.slug]);
    const image = await request(app).get(`/api/v1${page.images[0].url}`).expect(200);
    expect(image.headers['content-type']).toBe('image/jpeg');
  });

  it('BUS-03d a venue is built and published the same way and is bookable by period', async () => {
    const b = await business();
    const id = await draft(b, 'VENUES', 'Entoto Hall');
    const early = await post(b, `/listings/${id}/publish`).expect(422);
    expect(early.body.error.code).toBe('LISTING_INCOMPLETE');
    expect(early.body.error.details.map((d: { message: string }) => d.message)).toEqual(expect.arrayContaining(['Add the address', 'Say how many guests it holds', 'Set your hourly rate']));
    await patch(b, `/listings/${id}`, {
      tagline: 'Above the city', description: 'A light-filled hall in the Entoto hills with a wide terrace.', address: 'Entoto Road 1', venueCategory: 'TERRACE', setting: 'INDOOR_OUTDOOR',
      maxCapacity: 250, eventTypes: ['WEDDING'], facilities: ['Stage'], cancellationPolicy: 'Half back until 30 days before.', hourlyRateMinor: 1_000_000, taxBasisPoints: 1500,
      pricingRules: [{ label: 'Weekend', daysOfWeek: [0, 6], startMinute: 0, endMinute: 1440, rateBasisPoints: 12_000 }], fees: [{ kind: 'FIXED', label: 'Cleaning', amountMinor: 200_000 }],
      spaces: [{ name: 'Main hall', setting: 'INDOOR', areaSqm: 320, capacityBanquet: 250, capacityStanding: null, capacityTheatre: null }],
      leadTimeDays: 5, bufferBeforeMinutes: 0, bufferAfterMinutes: 0,
    }).expect(200);
    const photo = (await upload(b)).body.data.url;
    await put(b, `/listings/${id}/photos`, { photos: [{ url: photo, alt: '' }] }).expect(200);
    const l = listingSchema.parse((await post(b, `/listings/${id}/publish`).expect(200)).body.data);
    expect(l).toMatchObject({ kind: 'VENUE', status: 'PUBLISHED', leadTimeDays: 5, venueCategory: 'TERRACE' });
    const page = (await request(app).get(`/api/v1/venues/${l.slug}`).expect(200)).body.data;
    expect(page).toMatchObject({ name: 'Entoto Hall', maxCapacity: 250, hourlyRateMinor: 1_000_000, images: [{ url: photo, alt: 'Entoto Hall, photo 1' }] });
    const periods = (await request(app).get(`/api/v1/venues/${id}/periods?date=2027-02-10&guests=100`)).body.data.periods;
    const morning = periods.find((p: { period: string }) => p.period === 'MORNING');
    expect(morning.available).toBe(true);
    expect(morning.quote.totalMinor).toBe(Math.round((4 * 1_000_000 + 200_000) * 1.15));
  });

  it('BUS-03e a live listing must stay complete; unpublishing hides it at once', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const refused = await patch(b, `/listings/${l.id}`, { description: 'Too short' });
    expect(refused.body.error.code).toBe('LISTING_INCOMPLETE');
    await put(b, `/listings/${l.id}/photos`, { photos: [] }).expect(422);
    await put(b, `/listings/${l.id}/options/${l.options[0]!.id}`, option({ active: false })).expect(422);
    expect((await get(b, `/listings/${l.id}`)).body.data).toMatchObject({ description: l.description, options: [expect.objectContaining({ active: true })] });
    await post(b, `/listings/${l.id}/unpublish`).expect(200);
    await request(app).get(`/api/v1/vendors/${l.slug}`).expect(404);
    await patch(b, `/listings/${l.id}`, { description: 'Too short' }).expect(200);
  });

  it('BUS-03f a suspended listing cannot be brought back by its owner', async () => {
    const b = await business();
    const v = await createVendor(prisma, b.orgId, { status: 'SUSPENDED' });
    expect((await post(b, `/listings/${v.id}/publish`)).status).toBe(409);
    expect((await post(b, `/listings/${v.id}/unpublish`)).status).toBe(409);
    expect((await prisma.vendor.findUniqueOrThrow({ where: { id: v.id } })).status).toBe('SUSPENDED');
  });

  it('BUS-03g deletes a listing without bookings; one with bookings can only be unpublished', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const c = await customer();
    expect((await bookDays(c, l, '2027-02-10')).status).toBe(201);
    expect((await del(b, `/listings/${l.id}`)).status).toBe(409);
    expect((await del(b, `/listings/${l.id}/options/${l.options[0]!.id}`)).status).toBe(409);
    const spare = await draft(b, 'VENUES', 'Spare');
    await del(b, `/listings/${spare}`).expect(204);
    await get(b, `/listings/${spare}`).expect(404);
  });

  it('BUS-03h refuses fields and values that do not belong to the category', async () => {
    const b = await business();
    const id = await draft(b);
    const bad: [object, string][] = [
      [{ tags: ['cuisine:ethiopian'] }, 'tags'], [{ hourlyRateMinor: 5 }, ''], [{ status: 'PUBLISHED' }, ''], [{ verification: 'VERIFIED' }, ''], [{ featured: true }, ''],
      [{ organizationId: randomUUID() }, ''], [{ workingDays: [] }, 'workingDays'], [{ workingDays: [1, 1] }, 'workingDays'], [{ timezone: 'Mars/Base' }, 'timezone'], [{ currency: 'XXX' }, 'currency'],
    ];
    for (const [body, path] of bad) {
      const res = await patch(b, `/listings/${id}`, body);
      expect([body, res.status]).toEqual([body, 400]);
      if (path) expect(res.body.error.details[0].path).toContain(path);
    }
    const p = option().packages[0]!;
    const wrong: Partial<ListingOptionInput>[] = [
      { packages: [{ ...p, unit: 'PER_HOUR' }] }, { packages: [{ ...p, unit: 'PER_ROOM_PER_NIGHT' }] }, { packages: [] }, { packages: [{ ...p, priceMinor: 0 }] }, { packages: [{ ...p, priceMinor: 12.5 }] },
      { packages: [p, p] }, { packages: [{ ...p, minQuantity: 5, maxQuantity: 2 }] }, { packages: [{ ...p, priceMinor: 900_000_000, maxQuantity: 10 }] }, { extras: [{ ...option().extras[0]!, unit: 'PER_HOUR' }] },
    ];
    for (const w of wrong) expect([w, (await post(b, `/listings/${id}/options`, option(w))).status]).toEqual([w, 400]);
    expect(await prisma.vendorService.count()).toBe(0);
  });

  it('BUS-03i the currency is fixed once something is priced in it', async () => {
    const b = await business();
    const id = await draft(b);
    await patch(b, `/listings/${id}`, { currency: 'USD' }).expect(200);
    await post(b, `/listings/${id}/options`, option()).expect(201);
    const res = await patch(b, `/listings/${id}`, { currency: 'ETB' });
    expect([res.status, res.body.error.details[0].path]).toEqual([400, 'currency']);
  });

  it('BUS-03j a venue rate too large for a booking total is refused in words', async () => {
    const b = await business();
    const id = await draft(b, 'VENUES', 'Palace');
    const res = await patch(b, `/listings/${id}`, { hourlyRateMinor: 1_000_000_000 });
    expect([res.status, res.body.error.details[0].path]).toEqual([400, 'hourlyRateMinor']);
  });

  it('BUS-03l every change is on record: what was done, by whom, for which business', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const o = l.options[0]!;
    await put(b, `/listings/${l.id}/options/${o.id}`, option({ packages: [{ ...option().packages[0]!, id: o.packages[0]!.id, priceMinor: 1_900_000 }] })).expect(200);
    await put(b, `/calendar/option/${o.id}/dates`, { dates: ['2027-02-01'], available: false }).expect(204);
    await put(b, `/calendar/option/${o.id}/dates`, { dates: ['2027-02-01'], available: true }).expect(204);
    await post(b, `/listings/${l.id}/unpublish`).expect(200);
    await del(b, `/listings/${l.id}/options/${o.id}`).expect(200);
    await del(b, `/listings/${l.id}`).expect(204);
    await patch(b, '/profile', { about: 'We do weddings.' }).expect(200);
    const log = await prisma.auditLog.findMany({ where: { organizationId: b.orgId }, orderBy: { createdAt: 'asc' } });
    expect(log.map((a) => a.action)).toEqual([
      'listing.created', 'listing.updated', 'listing.photos_updated', 'option.created', 'listing.published', 'listing.price_changed',
      'calendar.closed', 'calendar.opened', 'listing.unpublished', 'option.deleted', 'listing.deleted', 'business.profile_updated',
    ]);
    expect(log.every((a) => a.actorUserId === b.userId && a.requestId)).toBe(true);
  });

  it('BUS-03k two tabs adding options at once never collide', async () => {
    const b = await business();
    const id = await draft(b);
    const results = await Promise.all(Array.from({ length: 5 }, () => post(b, `/listings/${id}/options`, option())));
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    const l = (await get(b, `/listings/${id}`)).body.data as VendorListing;
    expect(l.options.map((o) => o.slug).sort()).toEqual(['mercedes-s-class', 'mercedes-s-class-2', 'mercedes-s-class-3', 'mercedes-s-class-4', 'mercedes-s-class-5']);
  });
});

describe('BUS-04 photos', () => {
  it('BUS-04a accepts real photos only, checked by content and size', async () => {
    const b = await business();
    const ok = await upload(b);
    expect(ok.status).toBe(201);
    expect(ok.body.data.url).toBe(`/photos/${ok.body.data.id}`);
    expect((await upload(b, Buffer.from('<svg onload=alert(1)>'), 'image/jpeg')).body.error.code).toBe('FILE_REJECTED');
    expect((await upload(b, JPEG, 'image/png')).status).toBe(422);
    expect((await upload(b, Buffer.from('%PDF-1.7'), 'application/pdf')).status).toBe(422);
    expect((await upload(b, Buffer.alloc(0), 'image/jpeg')).status).toBe(422);
    expect((await upload(b, Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]), 'image/jpeg')).status).toBe(413);
  });

  it('BUS-04b serves a photo as an unchangeable public image that cannot run anything', async () => {
    const b = await business();
    const { id } = (await upload(b)).body.data;
    const res = await request(app).get(`/api/v1/photos/${id}`).expect(200);
    expect(res.body).toEqual(JPEG);
    expect(res.headers['cache-control']).toContain('immutable');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    await request(app).get(`/api/v1/photos/${randomUUID()}`).expect(404);
    await request(app).get('/api/v1/photos/..%2f..%2fetc').expect(400);
  });

  it('BUS-04c a listing shows only its own business’s uploads, never a link or another’s photo', async () => {
    const mine = await business();
    const other = await business();
    const theirs = (await upload(other)).body.data.url;
    const id = await draft(mine);
    for (const url of [theirs, 'https://evil.test/a.jpg', '/api/v1/auth/logout', '/photos/x']) {
      expect([url, (await put(mine, `/listings/${id}/photos`, { photos: [{ url, alt: '' }] })).status]).toEqual([url, 400]);
    }
    const a = (await upload(mine)).body.data.url;
    const c = (await upload(mine)).body.data.url;
    await put(mine, `/listings/${id}/photos`, { photos: [{ url: a, alt: 'First' }, { url: c, alt: 'Second' }] }).expect(200);
    const swapped = await put(mine, `/listings/${id}/photos`, { photos: [{ url: c, alt: 'Second' }, { url: a, alt: '' }] }).expect(200);
    expect(swapped.body.data.images).toEqual([{ url: c, alt: 'Second', credit: null }, { url: a, alt: 'First', credit: null }]);
  });

  it('BUS-04d a full library first clears photos nothing shows any more, then refuses', async () => {
    const b = await business();
    const id = await draft(b);
    const used = (await upload(b)).body.data;
    const unused = (await upload(b)).body.data;
    await put(b, `/listings/${id}/photos`, { photos: [{ url: used.url, alt: '' }] }).expect(200);
    const service = new PhotoService(prisma, clock, { photos: 2, bytes: 10_000 });
    const actor = { organizationId: b.orgId, userId: b.userId, meta: { requestId: 'test' } } as Parameters<PhotoService['upload']>[0];
    await expect(service.upload(actor, JPEG, 'image/jpeg')).rejects.toMatchObject({ code: 'FILE_REJECTED' }); // both are from today
    await prisma.listingPhoto.updateMany({ data: { createdAt: new Date(NOW.getTime() - 3 * 86_400_000) } });
    await service.upload(actor, JPEG, 'image/jpeg');
    expect(await prisma.listingPhoto.findUnique({ where: { id: unused.id } })).toBeNull();
    expect(await prisma.listingPhoto.findUnique({ where: { id: used.id } })).not.toBeNull();
  });
});

describe('BUS-05 prices', () => {
  it('BUS-05a a new price is live for new customers and never touches a confirmed booking', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const c = await customer();
    const booked = await bookDays(c, l, '2027-02-10', '2027-02-11');
    expect(booked.body.data.totalMinor).toBe(3_600_000);
    const o = l.options[0]!;
    const res = await put(b, `/listings/${l.id}/options/${o.id}`, option({ packages: [{ ...option().packages[0]!, id: o.packages[0]!.id, priceMinor: 2_500_000 }], extras: [{ ...option().extras[0]!, id: o.extras[0]!.id }] })).expect(200);
    expect(res.body.data.options[0].packages[0]).toMatchObject({ id: o.packages[0]!.id, priceMinor: 2_500_000 });

    const kept = await prisma.vendorBooking.findUniqueOrThrow({ where: { id: booked.body.data.id } });
    expect([kept.totalMinor, (kept.priceLines as { amountMinor: number }[])[0]!.amountMinor]).toEqual([3_600_000, 3_600_000]);
    expect((await get(b, `/bookings/VENDOR/${kept.id}`)).body.data.totalMinor).toBe(3_600_000);
    // A customer still looking at the old price is told, not charged.
    const stale = await bookDays(c, l, '2027-03-10');
    expect([stale.status, stale.body.error.code]).toEqual([409, 'PRICE_CHANGED']);
    expect((await bookDays(c, l, '2027-03-10', '2027-03-10', 2_500_000)).status).toBe(201);
    expect((await request(app).get(`/api/v1/vendors/${l.slug}`)).body.data.startingPrice.amountMinor).toBe(2_500_000);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'listing.price_changed' } });
    expect(log.metadata).toMatchObject({ changes: [{ item: 'Full day', from: 1_800_000, to: 2_500_000 }] });
  });

  it('BUS-05e a confirmed booking goes on saying what was agreed, whatever the listing says later', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const c = await customer();
    const { id } = (await bookDays(c, l, '2027-02-10', '2027-02-11')).body.data;
    const o = l.options[0]!;
    await put(b, `/listings/${l.id}/options/${o.id}`, option({ name: 'Toyota Corolla', subtitle: '2009', packages: [{ ...option().packages[0]!, id: o.packages[0]!.id, name: 'Half day', includes: ['Driver'] }], extras: [] })).expect(200);
    expect((await request(app).get(`/api/v1/vendors/${l.slug}`)).body.data.services[0]).toMatchObject({ name: 'Toyota Corolla' });

    const agreed = { option: { name: 'Mercedes S-Class', subtitle: '2022' }, packageName: 'Full day' };
    expect((await get(b, `/bookings/VENDOR/${id}`)).body.data).toMatchObject({ ...agreed, includes: ['Driver', 'Fuel'] });
    expect((await get(b, '/bookings?bucket=confirmed')).body.data.items[0]).toMatchObject(agreed);
    expect((await c.s.agent.get('/api/v1/bookings/vendor')).body.data[0]).toMatchObject(agreed);
    expect(businessDashboardSchema.parse((await get(b, '/dashboard')).body.data).activity.map((a) => a.title)).toContain('Hana Customer booked Mercedes S-Class');
    const month = businessCalendarSchema.parse((await get(b, `/calendar/listing/${l.id}?month=2027-02`)).body.data);
    expect(month.days.find((d) => d.date === '2027-02-10')!.bookings[0]!.label).toMatch(/^Mercedes S-Class · /);

    await post(b, `/bookings/VENDOR/${id}/cancel`, { reason: 'The car was sold.' }).expect(200);
    const told = await prisma.notification.findFirstOrThrow({ where: { userId: c.user.id, kind: 'BOOKING' } });
    expect(told.title).toBe('Abyssinia Fleet cancelled Mercedes S-Class');
  });

  it('BUS-05f a booking made before the agreed words were kept shows the listing as it is now', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const c = await customer();
    const { id } = (await bookDays(c, l, '2027-02-10')).body.data;
    await prisma.vendorBooking.update({ where: { id }, data: { configuration: { packageId: null, packageName: 'Full day', quantities: { days: 1 }, extras: [] } } });
    expect((await get(b, `/bookings/VENDOR/${id}`)).body.data).toMatchObject({ option: { name: 'Mercedes S-Class', subtitle: '2022' }, includes: [], quantities: [{ label: 'Days', value: 1 }] });
  });

  it('BUS-05b a customer’s plan keeps its price until they accept the new one', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const c = await customer();
    const ws = (await c.s.agent.post('/api/v1/workspaces').set(withCsrf(c.s)).send({ name: 'Wedding', eventType: 'WEDDING', currency: 'ETB' })).body.data.id;
    const o = l.options[0]!;
    const add = await c.s.agent.post(`/api/v1/workspaces/${ws}/items`).set(withCsrf(c.s)).send({ source: 'VENDOR_OPTION', vendorSlug: l.slug, optionSlug: o.slug, packageId: o.packages[0]!.id, quantities: { days: 1 }, status: 'SAVED' });
    expect(add.status).toBe(201);
    await put(b, `/listings/${l.id}/options/${o.id}`, option({ name: 'Renamed car', packages: [{ ...option().packages[0]!, id: o.packages[0]!.id, priceMinor: 2_000_000 }], extras: [] })).expect(200);
    const item = (await c.s.agent.get(`/api/v1/workspaces/${ws}/items`)).body.data.items[0];
    expect(item).toMatchObject({ listingState: 'CHANGED', price: expect.objectContaining({ totalMinor: 1_800_000 }), pendingPrice: expect.objectContaining({ totalMinor: 2_000_000 }) });
  });

  it('BUS-05c packages and extras are added, reordered and removed in place', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const o = l.options[0]!;
    const p = option().packages[0]!;
    const one = await put(b, `/listings/${l.id}/options/${o.id}`, option({ packages: [{ ...p, name: 'Wedding', unit: 'PER_EVENT', priceMinor: 900 }, { ...p, id: o.packages[0]!.id }], extras: [] }));
    expect(one.body.data.options[0].packages.map((x: { name: string }) => x.name)).toEqual(['Wedding', 'Full day']);
    expect(one.body.data.options[0].packages[1].id).toBe(o.packages[0]!.id);
    expect(one.body.data.options[0].extras).toEqual([]);
    const two = await put(b, `/listings/${l.id}/options/${o.id}`, option({ packages: [{ ...p, id: o.packages[0]!.id }] }));
    expect(two.body.data.options[0].packages).toHaveLength(1);
  });

  it('BUS-05d a paused option disappears for customers and cannot be booked, while its bookings stand', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    await post(b, `/listings/${l.id}/options`, option({ name: 'Minibus', capacity: 14, packages: [{ ...option().packages[0]!, priceMinor: 900_000 }] })).expect(201);
    const c = await customer();
    expect((await bookDays(c, l, '2027-02-10')).status).toBe(201);
    const o = l.options[0]!;
    await put(b, `/listings/${l.id}/options/${o.id}`, option({ active: false, packages: [{ ...option().packages[0]!, id: o.packages[0]!.id }] })).expect(200);
    const page = (await request(app).get(`/api/v1/vendors/${l.slug}`)).body.data;
    expect(page.services.map((s: { name: string }) => s.name)).toEqual(['Minibus']);
    expect([page.maxCapacity, page.startingPrice.amountMinor]).toEqual([14, 900_000]);
    expect((await bookDays(c, l, '2027-02-20')).status).toBe(404);
    expect((await get(b, '/bookings')).body.data.items).toHaveLength(1);
  });
});

describe('BUS-06 availability calendar', () => {
  it('BUS-06a one vehicle is switched off without touching the others, and customers see it at once', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const two = (await post(b, `/listings/${l.id}/options`, option({ name: 'Minibus' }))).body.data as VendorListing;
    const [car, bus] = two.options as [VendorListing['options'][0], VendorListing['options'][0]];
    await put(b, `/calendar/option/${car.id}/dates`, { dates: ['2027-02-10', '2027-02-11'], available: false, reason: 'Service' }).expect(204);
    const cal = businessCalendarSchema.parse((await get(b, `/calendar/option/${car.id}?month=2027-02`)).body.data);
    expect(cal.days).toHaveLength(28);
    expect(cal.days.filter((d) => d.state === 'BLOCKED').map((d) => [d.date, d.reason])).toEqual([['2027-02-10', 'Service'], ['2027-02-11', 'Service']]);
    const status = async (slug: string) => (await request(app).get(`/api/v1/vendors/${l.slug}/options/${slug}/availability?from=2027-02-10`)).body.data.days[0].status;
    expect([await status(car.slug), await status(bus.slug)]).toEqual(['CLOSED', 'AVAILABLE']);
    const c = await customer();
    expect((await bookDays(c, l, '2027-02-10')).status).toBe(422);
    await put(b, `/calendar/option/${car.id}/dates`, { dates: ['2027-02-10'], available: true }).expect(204);
    expect((await bookDays(c, l, '2027-02-10')).status).toBe(201);
  });

  it('BUS-06b bookings appear on the calendar and their dates cannot be switched off — all or nothing', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const o = l.options[0]!.id;
    const c = await customer();
    await bookDays(c, l, '2027-02-10', '2027-02-12');
    const refused = await put(b, `/calendar/option/${o}/dates`, { dates: ['2027-02-09', '2027-02-10'], available: false });
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toContain('10 Feb 2027');
    const cal = (await get(b, `/calendar/option/${o}?month=2027-02`)).body.data;
    const day = (d: string) => cal.days.find((x: { date: string }) => x.date === d);
    expect(day('2027-02-09').state).toBe('OPEN');
    expect(day('2027-02-11')).toMatchObject({ state: 'BOOKED', bookings: [{ source: 'VENDOR', customer: 'Hana Customer' }] });
    const whole = (await get(b, `/calendar/listing/${l.id}?month=2027-02`)).body.data;
    expect(whole.days[9]).toMatchObject({ state: 'PARTLY_BOOKED', bookings: [{ label: expect.stringContaining('Mercedes S-Class') }] });
  });

  it('BUS-06c the whole listing can be closed; an option cannot be opened inside that closure', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const o = l.options[0]!.id;
    await put(b, `/calendar/listing/${l.id}/dates`, { dates: ['2027-01-19'], available: false, reason: 'Timkat' }).expect(204);
    expect((await get(b, `/calendar/option/${o}?month=2027-01`)).body.data.days[18]).toMatchObject({ state: 'BLOCKED', blockedByListing: true, reason: 'Timkat' });
    expect((await put(b, `/calendar/option/${o}/dates`, { dates: ['2027-01-19'], available: true })).status).toBe(409);
    await put(b, `/calendar/listing/${l.id}/dates`, { dates: ['2027-01-19'], available: true }).expect(204);
    expect((await get(b, `/calendar/option/${o}?month=2027-01`)).body.data.days[18].state).toBe('OPEN');
  });

  it('BUS-06d days off, past dates and the calendar’s limits', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const o = l.options[0]!.id;
    await patch(b, `/listings/${l.id}`, { workingDays: [1, 2, 3, 4, 5, 6] }).expect(200);
    const jan = (await get(b, `/calendar/option/${o}?month=2027-01`)).body.data;
    expect(jan.days[2]).toMatchObject({ date: '2027-01-03', state: 'CLOSED' }); // a Sunday
    const now = (await get(b, `/calendar/option/${o}?month=2026-12`)).body.data;
    expect([now.month, now.today, now.days[0].state]).toEqual(['2026-12', TODAY, 'PAST']);
    // Four days are left in December: the calendar opens on January.
    expect((await get(b, `/calendar/option/${o}`)).body.data.month).toBe('2027-01');
    await put(b, `/calendar/option/${o}/dates`, { dates: ['2026-12-26'], available: false }).expect(400);
    await put(b, `/calendar/option/${o}/dates`, { dates: [addDays(TODAY, 900)], available: false }).expect(400);
    await get(b, `/calendar/option/${o}?month=2031-01`).expect(400);
    await get(b, `/calendar/option/${o}?month=2027-13`).expect(400);
  });

  it('BUS-06e a venue is closed and opened by date, with its periods', async () => {
    const b = await business();
    const v = await createVenue(prisma, b.orgId);
    await put(b, `/calendar/venue/${v.id}/dates`, { dates: ['2027-02-10', '2027-02-11'], available: false }).expect(204);
    await put(b, `/calendar/venue/${v.id}/dates`, { dates: ['2027-02-10', '2027-02-11'], available: false }).expect(204);
    expect(await prisma.venueBlackout.count()).toBe(2);
    const cal = businessCalendarSchema.parse((await get(b, `/calendar/venue/${v.id}?month=2027-02`)).body.data);
    expect([cal.days[8]!.state, cal.days[9]!.state]).toEqual(['OPEN', 'BLOCKED']);
    expect(cal.periods.map((p) => p.period)).toEqual(['MORNING', 'LUNCH', 'DINNER', 'FULL_DAY']);
    await put(b, `/calendar/venue/${v.id}/dates`, { dates: ['2027-02-10'], available: true }).expect(204);
    expect((await request(app).get(`/api/v1/venues/${v.id}/calendar?from=2027-02-10`)).body.data.days.slice(0, 2).map((d: { status: string }) => d.status)).toEqual(['AVAILABLE', 'CLOSED']);
    // A longer closure made elsewhere is not silently cut open.
    await prisma.venueBlackout.create({ data: { venueId: v.id, startsAt: new Date('2027-03-01T00:00:00Z'), endsAt: new Date('2027-03-08T00:00:00Z'), reason: 'Renovation' } });
    expect((await put(b, `/calendar/venue/${v.id}/dates`, { dates: ['2027-03-03'], available: true })).status).toBe(409);
  });
});

describe('BUS-07 bookings', () => {
  async function venueBooking(b: Business, c: { s: LoggedIn }, date: string, workspaceId?: string) {
    const v = await createVenue(prisma, b.orgId, { name: 'Entoto Hall' });
    const periods = (await request(app).get(`/api/v1/venues/${v.id}/periods?date=${date}&guests=80`)).body.data.periods;
    const total = periods.find((p: { period: string }) => p.period === 'DINNER').quote.totalMinor;
    const res = await c.s.agent.post('/api/v1/bookings/venue').set(withCsrf(c.s)).set('Idempotency-Key', randomUUID()).send({ venueId: v.id, date, period: 'DINNER', guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: total, notes: 'Vegan table please', ...(workspaceId ? { workspaceId } : {}) });
    expect(res.status).toBe(201);
    return { venue: v, bookingId: res.body.data.bookingId as string, total };
  }

  it('BUS-07a sorts every booking into new, confirmed, upcoming, completed and cancelled', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const c = await customer();
    await bookDays(c, l, '2027-01-05'); // within 30 days
    await bookDays(c, l, '2027-03-05'); // further ahead
    const cancelled = (await bookDays(c, l, '2027-04-05')).body.data.id;
    await c.s.agent.post(`/api/v1/bookings/vendor/${cancelled}/cancel`).set(withCsrf(c.s)).send({}).expect(200);
    const { bookingId } = await venueBooking(b, c, '2027-02-20');
    const list = async (bucket: string) => businessBookingListSchema.parse((await get(b, `/bookings?bucket=${bucket}`)).body.data);
    const confirmed = await list('confirmed');
    expect(confirmed.counts).toEqual({ new: 0, confirmed: 3, upcoming: 1, completed: 0, cancelled: 1 });
    expect(confirmed.items.map((i) => i.startDate)).toEqual(['2027-01-05', '2027-02-20', '2027-03-05']);
    expect((await list('upcoming')).items.map((i) => i.startDate)).toEqual(['2027-01-05']);
    expect((await list('cancelled')).items[0]).toMatchObject({ id: cancelled, cancelledBy: 'CUSTOMER', actions: [] });

    const detail = (await get(b, `/bookings/VENUE/${bookingId}`)).body.data;
    expect(detail).toMatchObject({ listing: { name: 'Entoto Hall' }, customer: { name: 'Hana Customer' }, period: 'DINNER', hours: '18:00 – 23:00', quantities: [{ label: 'Guests', value: 80 }], notes: 'Vegan table please', actions: ['CANCEL'] });
    expect(detail.lines.reduce((n: number, x: { amountMinor: number }) => n + x.amountMinor, 0)).toBe(detail.totalMinor);

    await at(new Date('2027-03-20T09:00:00Z'), b);
    const later = await list('completed');
    expect(later.counts).toEqual({ new: 0, confirmed: 0, upcoming: 0, completed: 3, cancelled: 1 });
    expect(later.items.map((i) => [i.startDate, i.status, i.actions.length])).toEqual([['2027-03-05', 'COMPLETED', 0], ['2027-02-20', 'COMPLETED', 0], ['2027-01-05', 'COMPLETED', 0]]);
  });

  it('BUS-07b a venue request waits under “new” until it is confirmed or declined', async () => {
    const b = await business();
    const c = await customer();
    const v = await createVenue(prisma, b.orgId);
    const quote = (await request(app).post(`/api/v1/venues/${v.id}/quote`).set('Origin', TEST_ORIGIN).send({ date: '2027-02-10', startTime: '16:00', endTime: '20:00', guestCount: 50 })).body.data;
    const ask = () => c.s.agent.post('/api/v1/booking-requests').set(withCsrf(c.s)).set('Idempotency-Key', randomUUID()).send({ venueId: v.id, date: '2027-02-10', startTime: '16:00', endTime: '20:00', guestCount: 50, eventType: 'BIRTHDAY', expectedTotalMinor: quote.quote.totalMinor });
    const [first, second] = [(await ask()).body.data.id, (await ask()).body.data.id];
    const fresh = (await get(b, '/bookings?bucket=new')).body.data;
    expect(fresh.counts.new).toBe(2);
    expect(fresh.items[0]).toMatchObject({ source: 'REQUEST', status: 'PENDING', actions: ['ACCEPT', 'DECLINE'], hours: '16:00 – 20:00' });
    await post(b, `/booking-requests/${first}/accept`).expect(200);
    await post(b, `/booking-requests/${second}/decline`, { reason: 'Already taken' }).expect(200);
    const after = (await get(b, '/bookings?bucket=cancelled')).body.data;
    expect(after.counts).toMatchObject({ new: 0, confirmed: 1, cancelled: 1 });
    expect(after.items[0]).toMatchObject({ status: 'DECLINED', cancelledBy: 'BUSINESS', cancelReason: 'Already taken' });

    // The customer hears both answers, and an accepted request is from then on the booking it became.
    const told = await prisma.notification.findMany({ where: { userId: c.user.id }, orderBy: { createdAt: 'asc' } });
    expect(told.map((n) => [n.kind, n.title, n.href])).toEqual([
      ['BOOKING', `${v.name} confirmed your booking`, '/planning'],
      ['BOOKING', `${v.name} declined your request`, '/planning'],
    ]);
    expect(told[1]!.body).toBe('Wed 10 Feb 2027. Already taken');
    const booking = await prisma.booking.findFirstOrThrow({ where: { bookingRequestId: first } });
    expect((await get(b, `/bookings/REQUEST/${first}`)).body.data).toMatchObject({ id: booking.id, source: 'VENUE', status: 'CONFIRMED', actions: ['CANCEL'] });
    expect((await get(b, `/bookings/REQUEST/${second}`)).body.data).toMatchObject({ id: second, source: 'REQUEST', status: 'DECLINED', actions: [] });
  });

  it('BUS-07f another business’s bookings and requests cannot be read, answered or cancelled', async () => {
    const mine = await business();
    const other = await business();
    const c = await customer();
    const cars = await publishedFleet(other);
    const vendorBooking = (await bookDays(c, cars, '2027-02-10')).body.data.id as string;
    const { bookingId: venueId, venue } = await venueBooking(other, c, '2027-02-20');
    const slot = { date: '2027-02-12', startTime: '16:00', endTime: '20:00', guestCount: 50 };
    const quote = (await request(app).post(`/api/v1/venues/${venue.id}/quote`).set('Origin', TEST_ORIGIN).send(slot)).body.data;
    const asked = await c.s.agent.post('/api/v1/booking-requests').set(withCsrf(c.s)).set('Idempotency-Key', randomUUID()).send({ venueId: venue.id, ...slot, eventType: 'BIRTHDAY', expectedTotalMinor: quote.quote.totalMinor });
    const requestId = asked.body.data.id as string;
    for (const [source, id] of [['VENDOR', vendorBooking], ['VENUE', venueId], ['REQUEST', requestId]] as const) {
      expect([source, (await get(other, `/bookings/${source}/${id}`)).status]).toEqual([source, 200]);
      expect([source, (await get(mine, `/bookings/${source}/${id}`)).status]).toEqual([source, 404]);
    }
    await post(mine, `/bookings/VENDOR/${vendorBooking}/cancel`, { reason: 'Not mine to cancel' }).expect(404);
    await post(mine, `/bookings/VENUE/${venueId}/cancel`, { reason: 'Not mine to cancel' }).expect(404);
    await post(mine, `/booking-requests/${requestId}/accept`).expect(404);
    await post(mine, `/booking-requests/${requestId}/decline`, { reason: 'Not mine to answer' }).expect(404);
    expect((await get(mine, '/bookings?bucket=new')).body.data.counts).toEqual({ new: 0, confirmed: 0, upcoming: 0, completed: 0, cancelled: 0 });
    expect((await get(other, '/bookings?bucket=new')).body.data.counts).toMatchObject({ new: 1, confirmed: 2, cancelled: 0 });
  });

  it('BUS-07c cancelling frees the date and tells the customer why, once', async () => {
    const b = await business();
    const l = await publishedFleet(b);
    const c = await customer();
    const ws = (await c.s.agent.post('/api/v1/workspaces').set(withCsrf(c.s)).send({ name: 'Wedding', eventType: 'WEDDING', currency: 'ETB' })).body.data.id;
    const o = l.options[0]!;
    const booked = await c.s.agent.post('/api/v1/bookings/vendor').set(withCsrf(c.s)).set('Idempotency-Key', randomUUID()).send({ vendorSlug: l.slug, optionSlug: o.slug, packageId: o.packages[0]!.id, date: '2027-02-10', expectedTotalMinor: 1_800_000, workspaceId: ws });
    const id = booked.body.data.id;
    await post(b, `/bookings/VENDOR/${id}/cancel`, { reason: 'no' }).expect(400);
    const res = await post(b, `/bookings/VENDOR/${id}/cancel`, { reason: 'The car needs repairs.' }).expect(200);
    expect(res.body.data).toMatchObject({ status: 'CANCELLED', cancelledBy: 'BUSINESS', cancelReason: 'The car needs repairs.', actions: [] });
    expect((await post(b, `/bookings/VENDOR/${id}/cancel`, { reason: 'Again please' })).status).toBe(409);

    const notes = await prisma.notification.findMany({ where: { userId: c.user.id } });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ kind: 'BOOKING', title: 'Abyssinia Fleet cancelled Mercedes S-Class', workspaceId: ws });
    expect(notes[0]!.body).toContain('The car needs repairs.');
    const item = (await c.s.agent.get(`/api/v1/workspaces/${ws}/items`)).body.data.items[0];
    expect(item.price.status).not.toBe('BOOKED');
    const mine = (await c.s.agent.get('/api/v1/bookings/vendor')).body.data[0];
    expect(mine).toMatchObject({ status: 'CANCELLED', cancelReason: 'The car needs repairs.', contact: null });
    expect((await bookDays(c, l, '2027-02-10')).status).toBe(201);
  });

  it('BUS-07d a venue booking is cancelled the same way; one that has started cannot be', async () => {
    const b = await business();
    const c = await customer();
    const { bookingId, venue } = await venueBooking(b, c, '2027-02-20');
    await at(new Date('2027-02-20T19:00:00Z'), b);
    expect((await post(b, `/bookings/VENUE/${bookingId}/cancel`, { reason: 'Too late now' })).status).toBe(409);
    await at(NOW, b);
    await post(b, `/bookings/VENUE/${bookingId}/cancel`, { reason: 'Burst pipe in the hall' }).expect(200);
    expect(await prisma.notification.findFirstOrThrow({ where: { userId: c.user.id } })).toMatchObject({ title: 'Entoto Hall cancelled your booking', href: '/planning' });
    const day = (await request(app).get(`/api/v1/venues/${venue.id}/calendar?from=2027-02-20`)).body.data.days[0];
    expect(day.status).toBe('AVAILABLE');
    expect((await c.s.agent.get('/api/v1/bookings')).body.data[0]).toMatchObject({ status: 'CANCELLED', cancelReason: 'Burst pipe in the hall' });
  });

  it('BUS-07e staff see bookings but cannot cancel them', async () => {
    const owner = await business();
    const l = await publishedFleet(owner);
    const c = await customer();
    const id = (await bookDays(c, l, '2027-02-10')).body.data.id;
    const user = await createUser(prisma);
    await prisma.membership.create({ data: { organizationId: owner.orgId, userId: user.id, role: 'STAFF' } });
    const staff: Business = { s: await loginAs(app, user.email), orgId: owner.orgId, userId: user.id };
    await get(staff, `/bookings/VENDOR/${id}`).expect(200);
    await post(staff, `/bookings/VENDOR/${id}/cancel`, { reason: 'Not allowed' }).expect(403);
  });
});

describe('BUS-08 dashboard', () => {
  it('BUS-08a a new business sees an honest, empty dashboard', async () => {
    const b = await business('OWNER', 'New Business');
    const d = businessDashboardSchema.parse((await get(b, '/dashboard')).body.data);
    expect(d).toMatchObject({ business: { name: 'New Business', profileComplete: false }, listings: { active: 0, drafts: 0 }, bookings: { total: 0, new: 0, upcoming: 0 }, rating: { average: null, reviews: 0 }, next: [], requests: [], activity: [] });
    expect(d.performance!.months.map((m) => m.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(d.performance!.months.every((m) => m.valueMinor === 0)).toBe(true);
  });

  it('BUS-08b counts, next bookings, activity and booked value match what happened — for this business only', async () => {
    const other = await business();
    const c = await customer();
    await bookDays(c, await publishedFleet(other), '2027-01-05');
    const b = await business();
    const l = await publishedFleet(b);
    await draft(b, 'VENUES', 'Coming soon');
    await bookDays(c, l, '2027-01-05');
    const gone = (await bookDays(c, l, '2027-02-05')).body.data.id;
    await post(b, `/bookings/VENDOR/${gone}/cancel`, { reason: 'Double booked elsewhere' }).expect(200);
    const soFar = businessDashboardSchema.parse((await get(b, '/dashboard')).body.data);
    expect(soFar.activity.map((a) => a.title).sort()).toEqual(['Draft started', 'Draft started', 'Hana Customer booked Mercedes S-Class', 'Hana Customer booked Mercedes S-Class', 'Listing published', 'You cancelled Mercedes S-Class']);
    const venue = await createVenue(prisma, b.orgId); // two reviews: 5 and 4, priced in USD
    const total = (await request(app).get(`/api/v1/venues/${venue.id}/periods?date=2027-02-20&guests=80`)).body.data.periods[2].quote.totalMinor;
    await c.s.agent.post('/api/v1/bookings/venue').set(withCsrf(c.s)).set('Idempotency-Key', randomUUID()).send({ venueId: venue.id, date: '2027-02-20', period: 'DINNER', guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: total }).expect(201);

    const d = businessDashboardSchema.parse((await get(b, '/dashboard')).body.data);
    expect(d.listings).toEqual({ active: 2, drafts: 1 });
    expect(d.bookings).toEqual({ new: 0, confirmed: 2, upcoming: 1, completed: 0, cancelled: 1, total: 3 });
    expect(d.next.map((n) => n.startDate)).toEqual(['2027-01-05', '2027-02-20']);
    expect(d.rating).toEqual({ average: 4.5, reviews: 2 });
    expect(d.activity).toHaveLength(6); // the latest few, not the whole history
    expect(d.activity.map((a) => a.title)).toContain(`Hana Customer booked ${venue.name}`);
    // Currencies are never added together, and cancelled bookings do not count as value.
    expect(d.performance).toMatchObject({ currency: 'ETB', otherCurrencyBookings: 1 });
    expect(d.performance!.months.at(-1)).toEqual({ month: '2026-12', bookings: 1, valueMinor: 1_800_000 });
  });

  it('BUS-08c what was done to a listing that is gone stays on record, but leads nowhere', async () => {
    const b = await business();
    const kept = await draft(b, 'VENUES', 'Kept Hall');
    const gone = await publishedFleet(b);
    await post(b, `/listings/${gone.id}/unpublish`).expect(200);
    await del(b, `/listings/${gone.id}`).expect(204);
    const { activity } = businessDashboardSchema.parse((await get(b, '/dashboard')).body.data);
    expect(activity.map((a) => [a.title, a.detail, a.href]).sort()).toEqual([
      ['Draft started', gone.name, null],
      ['Draft started', 'Kept Hall', `/vendor/listings/${kept}`],
      ['Listing deleted', gone.name, null],
      ['Listing published', gone.name, null],
      ['Listing unpublished', gone.name, null],
    ].sort());
  });
});
