import pg from 'pg';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createOrganizationWithMember, createUser } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { createVenue } from '../helpers/venue-factory.js';

// 2027-02-01 is a Monday; 2027-02-06 a Saturday.
const clock = controllableClock(new Date('2027-02-01T00:00:00Z'));

async function setup() {
  const ctx = createTestApp({ clock });
  const owner = await createUser(ctx.prisma);
  const org = await createOrganizationWithMember(ctx.prisma, owner.id, 'OWNER');
  return { ...ctx, org };
}

describe('SRCH venue discovery', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('VEN-08 lists only published venues, featured first', async () => {
    const { app, prisma, org } = await setup();
    await createVenue(prisma, org.id, { name: 'Bravo Hall' });
    await createVenue(prisma, org.id, { name: 'Alpha Hall' });
    await createVenue(prisma, org.id, { name: 'Zeta Terrace', featured: true });
    await createVenue(prisma, org.id, { name: 'Draft Hall', status: 'DRAFT' });
    await createVenue(prisma, org.id, { name: 'Old Hall', status: 'ARCHIVED' });
    const res = await request(app).get('/api/v1/venues');
    expect(res.status).toBe(200);
    expect(res.body.data.map((v: { name: string }) => v.name)).toEqual(['Zeta Terrace', 'Alpha Hall', 'Bravo Hall']);
    const v = res.body.data[1];
    expect(v).toMatchObject({ category: 'BALLROOM', maxCapacity: 200, hourlyRateMinor: 40_000, currency: 'USD', reviewCount: 2, ratingAverage: 4.5 });
    expect(v.coverImage).toEqual({ url: '/venues/test/1.jpg', alt: 'Hall', credit: null });
  });

  it('SRCH-09 filters by location (case-insensitive city or country), category, event type and guests', async () => {
    const { app, prisma, org } = await setup();
    await createVenue(prisma, org.id, { name: 'Addis Ballroom', city: 'Addis Ababa', maxCapacity: 300 });
    await createVenue(prisma, org.id, { name: 'Nairobi Garden', city: 'Nairobi', country: 'Kenya', category: 'GARDEN', maxCapacity: 80, eventTypes: ['BIRTHDAY'] });
    const names = async (q: string) => (await request(app).get(`/api/v1/venues?${q}`)).body.data.map((v: { name: string }) => v.name);
    expect(await names('location=addis')).toEqual(['Addis Ballroom']);
    expect(await names('location=KENYA')).toEqual(['Nairobi Garden']);
    expect(await names('category=GARDEN')).toEqual(['Nairobi Garden']);
    expect(await names('eventType=BIRTHDAY')).toEqual(['Nairobi Garden']);
    expect(await names('guests=100')).toEqual(['Addis Ballroom']);
    expect(await names('guests=80')).toEqual(['Addis Ballroom', 'Nairobi Garden']);
  });

  it('SRCH-10 date filter excludes venues closed on that weekday', async () => {
    const { app, prisma, org } = await setup();
    await createVenue(prisma, org.id, { name: 'Weekdays Only', openDays: [1, 2, 3, 4, 5] });
    await createVenue(prisma, org.id, { name: 'Every Day' });
    const res = await request(app).get('/api/v1/venues?date=2027-02-06');
    expect(res.body.data.map((v: { name: string }) => v.name)).toEqual(['Every Day']);
  });

  it('SRCH-05 paginates with a cursor', async () => {
    const { app, prisma, org } = await setup();
    for (const name of ['A', 'B', 'C']) await createVenue(prisma, org.id, { name: `${name} Hall` });
    const p1 = await request(app).get('/api/v1/venues?limit=2');
    expect(p1.body.data).toHaveLength(2);
    const p2 = await request(app).get(`/api/v1/venues?limit=2&cursor=${p1.body.page.nextCursor}`);
    expect(p2.body.data.map((v: { name: string }) => v.name)).toEqual(['C Hall']);
    expect(p2.body.page.nextCursor).toBeNull();
  });

  it('SRCH-05 keyset pages cross the featured boundary and equal names without gaps or repeats (with and without a location term)', async () => {
    const { app, prisma, org } = await setup();
    await createVenue(prisma, org.id, { name: 'Twin Hall', city: 'Lalibela' });
    await createVenue(prisma, org.id, { name: 'Twin Hall', city: 'Lalibela' });
    await createVenue(prisma, org.id, { name: 'Zed Hall', city: 'Lalibela', featured: true });
    await createVenue(prisma, org.id, { name: 'Apex Hall', city: 'Lalibela' });
    await createVenue(prisma, org.id, { name: 'Elsewhere', city: 'Gondar' });
    for (const filter of ['', 'location=lalibela&']) {
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const res = await request(app).get(`/api/v1/venues?${filter}limit=2${cursor ? `&cursor=${cursor}` : ''}`);
        expect(res.status).toBe(200);
        seen.push(...res.body.data.map((v: { id: string; name: string }) => `${v.name}|${v.id}`));
        cursor = res.body.page.nextCursor;
      } while (cursor);
      const names = seen.map((s) => s.split('|')[0]);
      expect(new Set(seen).size).toBe(seen.length);
      expect(names).toEqual(
        filter ? ['Zed Hall', 'Apex Hall', 'Twin Hall', 'Twin Hall'] : ['Zed Hall', 'Apex Hall', 'Elsewhere', 'Twin Hall', 'Twin Hall'],
      );
    }
  });

  it.each(['guests=0', 'date=2027-02-30', 'limit=51', 'category=CASTLE', 'unknown=1'])('rejects invalid query %s', async (q) => {
    const { app } = await setup();
    const res = await request(app).get(`/api/v1/venues?${q}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('SRCH-11 every combination of filters finds exactly the venues a look at each one would, in listing order, on every page', async () => {
    const { app, prisma } = createTestApp({ clock });
    const org = await createOrganizationWithMember(prisma, (await createUser(prisma)).id, 'OWNER');
    const places = [['Paris', 'France'], ['Paris', 'United States'], ['Parison', 'France'], ['Lyon', 'France'], ['Franceville', 'Gabon'], ['Rome', 'Italy']] as const;
    const categories = ['BALLROOM', 'GARDEN', 'VILLA'] as const;
    // 60 venues, some named after a place they are not in, some equal in name, some not published.
    for (let i = 0; i < 60; i += 1) {
      const [city, country] = places[i % places.length]!;
      await createVenue(prisma, org.id, {
        name: i % 7 === 0 ? 'Little Paris' : i % 11 === 0 ? 'Casa Roma' : `Hall ${i % 9}`,
        city, country,
        category: categories[i % 3]!,
        featured: i % 5 === 0,
        maxCapacity: 50 + (i % 4) * 50,
        status: i % 13 === 0 ? 'DRAFT' : 'PUBLISHED',
        openDays: i % 2 ? [6] : [0, 1, 2, 3, 4, 5, 6],
        eventTypes: i % 3 ? ['WEDDING'] : ['CORPORATE'],
      });
    }
    // The database's own listing order, narrowed one venue at a time.
    const order = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM venues WHERE status = 'PUBLISHED' ORDER BY featured DESC, name, id`;
    const all = new Map((await prisma.venue.findMany({ include: { openingHours: true } })).map((v) => [v.id, v]));
    const expected = (q: { location?: string; category?: string; guests?: number; eventType?: string; featured?: boolean; date?: string }) =>
      order.map((o) => all.get(o.id)!).filter((v) => {
        const has = (text: string) => text.toLowerCase().includes(q.location!.toLowerCase());
        return (!q.location || [v.city, v.region, v.country, v.name].some(has)) && (!q.category || v.category === q.category) && (!q.guests || v.maxCapacity >= q.guests)
          && (!q.eventType || v.eventTypes.includes(q.eventType as 'WEDDING')) && (q.featured === undefined || v.featured === q.featured)
          && (!q.date || v.openingHours.some((h) => h.dayOfWeek === new Date(`${q.date}T00:00:00Z`).getUTCDay()));
      }).map((v) => v.id);

    const other = [{}, { category: 'GARDEN' }, { guests: 120 }, { eventType: 'WEDDING' }, { featured: false }, { featured: true }, { date: '2027-03-01' }, { category: 'VILLA', guests: 100, eventType: 'WEDDING', date: '2027-03-06' }];
    for (const location of [undefined, 'paris', 'FRANCE', 'pa', 'ital', 'Little', 'nowhere at all']) {
      for (const filters of other) {
        const q = { ...(location ? { location } : {}), ...filters };
        const found: string[] = [];
        for (let cursor: string | null = null, pages = 0; pages < 20; pages += 1) {
          const res = await request(app).get('/api/v1/venues').query({ ...q, limit: 7, ...(cursor ? { cursor } : {}) });
          expect(res.status, JSON.stringify(q)).toBe(200);
          found.push(...(res.body.data as { id: string }[]).map((v) => v.id));
          cursor = res.body.page.nextCursor;
          if (!cursor) break;
        }
        expect(found, JSON.stringify(q)).toEqual(expected(q));
      }
    }
  });

  it('SRCH-12 a venue’s open weekdays follow its opening hours, whoever changes them and however', async () => {
    const { prisma, org } = await setup();
    const [hall, other] = [await createVenue(prisma, org.id, { name: 'Hall', openDays: [1, 6] }), await createVenue(prisma, org.id, { name: 'Other', openDays: [0] })];
    const days = async (id: string) => {
      const [row] = await prisma.$queryRaw<{ d: number }[]>`SELECT open_days::int AS d FROM venues WHERE id = ${id}::uuid`;
      return [0, 1, 2, 3, 4, 5, 6].filter((d) => row!.d & (1 << d));
    };
    const hours = (venueId: string, dayOfWeek: number, openMinute = 480) => ({ venueId, dayOfWeek, openMinute, closeMinute: openMinute + 240 });
    expect(await days(hall.id)).toEqual([1, 6]);
    expect(await days(other.id)).toEqual([0]);

    await prisma.venueOpeningHour.createMany({ data: [hours(hall.id, 3), hours(hall.id, 3, 960), hours(other.id, 5)] });
    expect(await days(hall.id)).toEqual([1, 3, 6]);
    expect(await days(other.id)).toEqual([0, 5]);

    await prisma.venueOpeningHour.deleteMany({ where: { venueId: hall.id, dayOfWeek: 3, openMinute: 960 } });
    expect(await days(hall.id)).toEqual([1, 3, 6]); // still open that morning
    await prisma.venueOpeningHour.updateMany({ where: { venueId: hall.id, dayOfWeek: 3 }, data: { dayOfWeek: 4 } });
    expect(await days(hall.id)).toEqual([1, 4, 6]);
    await prisma.venueOpeningHour.updateMany({ where: { venueId: hall.id, dayOfWeek: 4 }, data: { venueId: other.id } });
    expect(await days(hall.id)).toEqual([1, 6]);
    expect(await days(other.id)).toEqual([0, 4, 5]);

    // Two people saving hours of one venue at the same moment: neither's weekday is lost.
    for (let round = 0; round < 5; round += 1) {
      await prisma.venueOpeningHour.deleteMany({ where: { venueId: hall.id } });
      expect(await days(hall.id)).toEqual([]);
      await Promise.all([0, 2, 4, 6].map((d) => prisma.venueOpeningHour.create({ data: hours(hall.id, d) })));
      expect(await days(hall.id)).toEqual([0, 2, 4, 6]);
    }
    await prisma.venue.delete({ where: { id: other.id } });
    expect(await prisma.venueOpeningHour.count({ where: { venueId: other.id } })).toBe(0);
  });

  it('SRCH-13 a date is answered from the venue itself: no search looks through opening hours', async () => {
    const { app, prisma, org } = await setup();
    await createVenue(prisma, org.id, { name: 'Closed Hall', openDays: [1] });
    await createVenue(prisma, org.id, { name: 'Open Hall' });
    const sent: string[] = [];
    const original = pg.Client.prototype.query as (...args: unknown[]) => unknown;
    const spy = vi.spyOn(pg.Client.prototype, 'query').mockImplementation(function (this: pg.Client, ...args: unknown[]) {
      const q = args[0] as string | { text: string };
      sent.push(typeof q === 'string' ? q : q.text);
      return original.apply(this, args);
    } as never);
    try {
      for (const q of ['', 'location=ethiopia&', 'location=et&']) {
        const res = await request(app).get(`/api/v1/venues?${q}date=2027-02-06`);
        expect(res.body.data.map((v: { name: string }) => v.name), q).toEqual(['Open Hall']);
      }
    } finally {
      spy.mockRestore();
    }
    expect(sent.filter((s) => s.includes('max_capacity') || s.includes('FROM venues')).length).toBeGreaterThanOrEqual(3);
    expect(sent.filter((s) => s.includes('venue_opening_hours'))).toEqual([]);
  });

  it('SRCH-06 treats SQL/wildcard characters in location as data', async () => {
    const { app, prisma, org } = await setup();
    await createVenue(prisma, org.id);
    for (const q of ["' OR 1=1 --", '%', '_']) {
      const res = await request(app).get(`/api/v1/venues?location=${encodeURIComponent(q)}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    }
  });
});

describe('VEN venue details', () => {
  it('returns the full detail for a published venue by slug', async () => {
    const { app, prisma, org } = await setup();
    const venue = await createVenue(prisma, org.id, { name: 'Detail Hall' });
    const res = await request(app).get(`/api/v1/venues/${venue.slug}`);
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.images.map((i: { url: string }) => i.url)).toEqual(['/venues/test/1.jpg', '/venues/test/2.jpg']);
    expect(d.spaces[0]).toMatchObject({ name: 'Main hall', setting: 'INDOOR', areaSqm: 500, lengthM: 25, widthM: 20, capacities: { banquet: 200, theatre: 300, standing: null } });
    expect(d.pricing).toMatchObject({ hourlyRateMinor: 40_000, taxBasisPoints: 1500, depositBasisPoints: 3000 });
    expect(d.pricing.rules).toEqual([{ label: 'Saturday evening', daysOfWeek: [6], startMinute: 1080, endMinute: 1440, rateBasisPoints: 15_000 }]);
    expect(d.pricing.fees).toEqual([
      { label: 'Cleaning', kind: 'FIXED', amountMinor: 25_000 },
      { label: 'Service fee', kind: 'PERCENT', basisPoints: 500 },
    ]);
    expect(d.policy).toMatchObject({ slotStepMinutes: 30, minDurationMinutes: 120, maxGuests: 200 });
    expect(d.openingHours).toHaveLength(7);
    expect(d.parking).toEqual({ available: true, spaces: 40, details: 'On-site parking' });
    expect(d.reviews).toHaveLength(2);
    expect(d).not.toHaveProperty('organizationId');
  });

  it('draft and unknown venues are 404', async () => {
    const { app, prisma, org } = await setup();
    const draft = await createVenue(prisma, org.id, { status: 'DRAFT' });
    expect((await request(app).get(`/api/v1/venues/${draft.slug}`)).status).toBe(404);
    expect((await request(app).get('/api/v1/venues/does-not-exist')).status).toBe(404);
  });
});

describe('AVL availability & PRC quotes', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('AVL-09 day availability lists opening windows and busy blocks without customer details', async () => {
    const { app, prisma, org } = await setup();
    const venue = await createVenue(prisma, org.id);
    await prisma.venueBlackout.create({ data: { venueId: venue.id, startsAt: new Date('2027-02-06T08:00:00Z'), endsAt: new Date('2027-02-06T10:00:00Z'), reason: 'Private maintenance' } });
    const res = await request(app).get(`/api/v1/venues/${venue.id}/availability?date=2027-02-06`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      date: '2027-02-06',
      timezone: 'UTC',
      openingWindows: [{ start: '2027-02-06T08:00:00.000Z', end: '2027-02-07T02:00:00.000Z' }],
      busy: [{ start: '2027-02-06T08:00:00.000Z', end: '2027-02-06T10:00:00.000Z', kind: 'BLACKOUT' }],
    });
    expect(JSON.stringify(res.body)).not.toContain('maintenance');
  });

  it('PRC-01/02/05/06 quote is computed server-side with time-band rules, fees and tax', async () => {
    const { app, prisma, org } = await setup();
    const venue = await createVenue(prisma, org.id);
    const res = await request(app)
      .post(`/api/v1/venues/${venue.id}/quote`)
      .send({ date: '2027-02-06', startTime: '16:00', endTime: '20:00', guestCount: 120 });
    expect(res.status).toBe(200);
    const { quote, available, issues, startsAt, endsAt } = res.body.data;
    expect(available).toBe(true);
    expect(issues).toEqual([]);
    expect([startsAt, endsAt]).toEqual(['2027-02-06T16:00:00.000Z', '2027-02-06T20:00:00.000Z']);
    expect(quote.rentalMinor).toBe(80_000 + 120_000);
    expect(quote.feesMinor).toBe(25_000 + 10_000);
    expect(quote.taxMinor).toBe(35_250);
    expect(quote.totalMinor).toBe(270_250);
    expect(quote.depositMinor).toBe(81_075);
  });

  it('AVL-08 quotes and availability checks are advisory: they never create requests, bookings or locks', async () => {
    const { app, prisma, org } = await setup();
    const venue = await createVenue(prisma, org.id);
    const body = { date: '2027-02-06', startTime: '16:00', endTime: '20:00', guestCount: 120 };
    const first = await request(app).post(`/api/v1/venues/${venue.id}/quote`).send(body);
    await request(app).get(`/api/v1/venues/${venue.id}/availability?date=2027-02-06`);
    const second = await request(app).post(`/api/v1/venues/${venue.id}/quote`).send(body);
    expect(second.body.data.available).toBe(true); // the first quote did not take the slot
    expect(second.body.data.quote).toEqual(first.body.data.quote);
    expect(await prisma.bookingRequest.count()).toBe(0);
    expect(await prisma.booking.count()).toBe(0);
  });

  it('reports availability issues with the quote', async () => {
    const { app, prisma, org } = await setup();
    const venue = await createVenue(prisma, org.id);
    const res = await request(app)
      .post(`/api/v1/venues/${venue.id}/quote`)
      .send({ date: '2027-02-06', startTime: '05:00', endTime: '06:00', guestCount: 500 });
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(false);
    expect(res.body.data.issues).toEqual(['TOO_SHORT', 'OUTSIDE_OPENING_HOURS', 'OVER_CAPACITY']);
  });

  it('SEC-BKG / PRC-08 rejects client-supplied price fields', async () => {
    const { app, prisma, org } = await setup();
    const venue = await createVenue(prisma, org.id);
    const res = await request(app)
      .post(`/api/v1/venues/${venue.id}/quote`)
      .send({ date: '2027-02-06', startTime: '16:00', endTime: '20:00', guestCount: 10, totalMinor: 1 });
    expect(res.status).toBe(400);
  });

  it('rejects invalid dates/times and unknown venues', async () => {
    const { app, prisma, org } = await setup();
    const venue = await createVenue(prisma, org.id);
    const bad = await request(app).post(`/api/v1/venues/${venue.id}/quote`).send({ date: '2027-02-06', startTime: '25:00', endTime: '20:00', guestCount: 10 });
    expect(bad.status).toBe(400);
    const missing = await request(app).post('/api/v1/venues/00000000-0000-4000-8000-000000000000/quote').send({ date: '2027-02-06', startTime: '16:00', endTime: '20:00', guestCount: 10 });
    expect(missing.status).toBe(404);
    expect((await request(app).get(`/api/v1/venues/${venue.id}/availability?date=nope`)).status).toBe(400);
  });
});
