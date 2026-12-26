import { vendorCategoryOverviewSchema, vendorDetailSchema, vendorSummarySchema } from '@event-platform/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { refreshVendorStats } from '../../src/modules/vendors/vendor-stats.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { createVendor, createVendorOrganization } from '../helpers/vendor-factory.js';

// 2027-03-01 is a Monday. 21:30 UTC is already 00:30 on 2027-03-02 in Addis Ababa (UTC+3).
const clock = controllableClock(new Date('2027-03-01T09:00:00Z'));

async function setup() {
  const ctx = createTestApp({ clock });
  const org = await createVendorOrganization(ctx.prisma);
  return { ...ctx, org };
}

const names = (body: { data: { name: string }[] }) => body.data.map((v) => v.name);

describe('EXP-API vendor discovery (VND-03)', () => {
  beforeEach(() => clock.set(new Date('2027-03-01T09:00:00Z')));

  it('EXP-API-01 lists only published vendors, featured first, with cover, starting price, rating and highlights', async () => {
    const { app, prisma, org } = await setup();
    await createVendor(prisma, org.id, { name: 'Bravo Catering', prices: [6_500_000, 3_500_000, 12_000_000], ratings: [5, 4], services: 4 });
    await createVendor(prisma, org.id, { name: 'Alpha Catering' });
    await createVendor(prisma, org.id, { name: 'Zeta Catering', featured: true });
    await createVendor(prisma, org.id, { name: 'Draft Catering', status: 'DRAFT' });
    await createVendor(prisma, org.id, { name: 'Suspended Catering', status: 'SUSPENDED' });

    const res = await request(app).get('/api/v1/vendors');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=30');
    expect(names(res.body)).toEqual(['Zeta Catering', 'Alpha Catering', 'Bravo Catering']);
    const bravo = vendorSummarySchema.parse(res.body.data[2]);
    expect(bravo).toMatchObject({
      category: 'FOOD_CATERING',
      currency: 'ETB',
      startingPrice: { amountMinor: 3_500_000, unit: 'PER_EVENT' },
      ratingAverage: 4.5,
      reviewCount: 2,
      verification: 'UNVERIFIED',
      isDemo: false,
      maxCapacity: 300,
      serviceAreas: ['Addis Ababa'],
    });
    expect(bravo.coverImage).toEqual({ url: '/vendors/test/1.jpg', alt: 'Cover', credit: null });
    expect(bravo.highlights.map((h) => h.name)).toEqual(['Wedding feast', 'Service 2', 'Service 3']);
    expect(bravo.highlights[0]).toEqual({
      slug: 'wedding-feast',
      name: 'Wedding feast',
      image: { url: '/vendors/test/options/1/1.jpg', alt: 'Service 1', credit: 'Photo: Test, CC BY 4.0' },
      startingPrice: { amountMinor: 3_500_000, unit: 'PER_EVENT' },
    });
  });

  it('EXP-API-02 filters by category, location (city, service area or name), capacity and facet tags', async () => {
    const { app, prisma, org } = await setup();
    await createVendor(prisma, org.id, { name: 'Addis Feasts', tags: ['cuisine:ethiopian', 'dietary:fasting'], maxCapacity: 500 });
    await createVendor(prisma, org.id, { name: 'Lakeside Grill', city: 'Hawassa', serviceAreas: ['Hawassa', 'Bishoftu'], tags: ['cuisine:grill'], maxCapacity: 120 });
    await createVendor(prisma, org.id, { name: 'Coach Co', category: 'TRANSPORTATION', tags: ['vehicle:coach'], maxCapacity: 60 });
    await createVendor(prisma, org.id, { name: 'Lens Studio', category: 'PHOTOGRAPHY_MEDIA', tags: ['service:photography'], maxCapacity: null });
    const q = async (query: string) => names((await request(app).get(`/api/v1/vendors?${query}`)).body);

    expect(await q('category=TRANSPORTATION')).toEqual(['Coach Co']);
    expect(await q('category=FOOD_CATERING&location=bishoftu')).toEqual(['Lakeside Grill']); // a service area
    expect(await q('location=HAWASSA')).toEqual(['Lakeside Grill']);
    expect(await q('location=feasts')).toEqual(['Addis Feasts']); // the name
    expect(await q('category=FOOD_CATERING&guests=200')).toEqual(['Addis Feasts']);
    expect(await q('guests=60')).toEqual(['Addis Feasts', 'Coach Co', 'Lakeside Grill']); // no capacity → excluded
    expect(await q('category=FOOD_CATERING&tags=cuisine:ethiopian,dietary:fasting')).toEqual(['Addis Feasts']);
    expect(await q('category=FOOD_CATERING&tags=cuisine:ethiopian,cuisine:grill')).toEqual([]); // all tags must match
    // LIKE wildcards in the search term are matched literally.
    expect(await q('location=%25')).toEqual([]);
    expect(await q('location=_')).toEqual([]);
  });

  it('EXP-API-03 a date filter excludes vendors closed that weekday, already booked, or inside their lead time', async () => {
    const { app, prisma, org } = await setup();
    await createVendor(prisma, org.id, { name: 'Weekdays Only', workingDays: [1, 2, 3, 4, 5] });
    await createVendor(prisma, org.id, { name: 'Booked Saturday', blackouts: ['2027-03-13'] });
    await createVendor(prisma, org.id, { name: 'Two Weeks Notice', leadTimeDays: 14 });
    await createVendor(prisma, org.id, { name: 'Always Ready' });
    const q = async (date: string) => names((await request(app).get(`/api/v1/vendors?date=${date}`)).body);

    expect(await q('2027-03-13')).toEqual(['Always Ready']); // Saturday, 12 days ahead
    expect(await q('2027-03-15')).toEqual(['Always Ready', 'Booked Saturday', 'Two Weeks Notice', 'Weekdays Only']);
    expect(await q('2027-02-28')).toEqual([]); // in the past
    // "Today" is the vendor's local date: at 21:30 UTC it is already 2 March in Addis Ababa.
    clock.set(new Date('2027-03-01T21:30:00Z'));
    expect(await q('2027-03-01')).toEqual([]);
    expect(await q('2027-03-02')).toEqual(['Always Ready', 'Booked Saturday', 'Weekdays Only']);
  });

  it('EXP-API-03b a date filter keeps a vendor while at least one of its options is free that day', async () => {
    const { app, prisma, org } = await setup();
    await createVendor(prisma, org.id, { name: 'Fleet Partly Out', services: 2, serviceBlackouts: [['2027-03-13'], []] });
    await createVendor(prisma, org.id, { name: 'Fleet All Out', services: 2, serviceBlackouts: [['2027-03-13'], ['2027-03-13']] });
    const q = async (date: string) => names((await request(app).get(`/api/v1/vendors?date=${date}`)).body);
    expect(await q('2027-03-13')).toEqual(['Fleet Partly Out']);
    expect(await q('2027-03-14')).toEqual(['Fleet All Out', 'Fleet Partly Out']);
  });

  it('EXP-API-04 sorts by price or rating and pages through every vendor exactly once', async () => {
    const { app, prisma, org } = await setup();
    await createVendor(prisma, org.id, { name: 'Mid', prices: [5_000_000], ratings: [3] });
    await createVendor(prisma, org.id, { name: 'Cheap', prices: [1_000_000], ratings: [4] });
    await createVendor(prisma, org.id, { name: 'Pricey', prices: [9_000_000], ratings: [5], featured: true });
    await createVendor(prisma, org.id, { name: 'Unrated', prices: [2_000_000], ratings: [] });
    await createVendor(prisma, org.id, { name: 'Same Price', prices: [1_000_000], ratings: [4] });

    const all = async (sort: string) => {
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const res = await request(app).get(`/api/v1/vendors?sort=${sort}&limit=2${cursor ? `&cursor=${cursor}` : ''}`);
        expect(res.status).toBe(200);
        seen.push(...names(res.body));
        cursor = res.body.page.nextCursor;
      } while (cursor);
      return seen;
    };
    expect(await all('price')).toEqual(['Cheap', 'Same Price', 'Unrated', 'Mid', 'Pricey']);
    expect(await all('rating')).toEqual(['Pricey', 'Cheap', 'Same Price', 'Mid', 'Unrated']); // unrated last
    expect(await all('recommended')).toEqual(['Pricey', 'Cheap', 'Mid', 'Same Price', 'Unrated']);
  });

  it('EXP-API-05 rejects invalid filters with a validation error', async () => {
    const { app } = await setup();
    for (const query of ['category=TRANSPORTATION&tags=cuisine:ethiopian', 'colour=red', 'date=2027-02-30', 'sort=cheapest', 'cursor=nope']) {
      const res = await request(app).get(`/api/v1/vendors?${query}`);
      expect(res.status, query).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('EXP-API-06 vendor detail: ordered services, packages, extras, reviews and availability in vendor time', async () => {
    const { app, prisma, org } = await setup();
    const vendor = await createVendor(prisma, org.id, {
      name: 'Saba Table',
      prices: [3_500_000, 6_500_000, 12_000_000],
      services: 2,
      workingDays: [1, 2, 3, 4, 5, 6],
      leadTimeDays: 7,
      blackouts: ['2027-03-20', '2027-03-13', '2026-12-31', '2028-06-01'],
      serviceBlackouts: [['2027-03-18', '2027-03-11', '2026-12-30', '2028-06-02'], []],
    });
    const res = await request(app).get(`/api/v1/vendors/${vendor.slug}`);
    expect(res.status).toBe(200);
    const d = vendorDetailSchema.parse(res.body.data);
    expect(d.images.map((i) => i.alt)).toEqual(['Cover', 'Second']);
    expect(d.services.map((s) => s.name)).toEqual(['Wedding feast', 'Service 2']);
    expect(d.services[0]!.packages.map((p) => [p.name, p.priceMinor, p.capacity])).toEqual([
      ['Tier 1', 3_500_000, 50],
      ['Tier 2', 6_500_000, 100],
      ['Tier 3', 12_000_000, 150],
    ]);
    expect(d.services[0]!.extras[0]).toMatchObject({ name: 'Additional guest', priceMinor: 60_000, unit: 'PER_PERSON', maxQuantity: 100 });
    expect(d.services[0]!.specs).toEqual([{ label: 'Style', value: 'Buffet' }]);
    // Each option: its own slug, subtitle, capacity, features, ordered gallery (cover first) and booked dates.
    expect(d.services[0]).toMatchObject({ slug: 'wedding-feast', subtitle: 'Buffet menu', capacity: 400, features: ['Coffee ceremony', 'Fasting dishes'] });
    expect(d.services[0]!.images.map((i) => i.url)).toEqual(['/vendors/test/options/1/1.jpg', '/vendors/test/options/1/2.jpg']);
    expect(d.services[0]!.image).toEqual(d.services[0]!.images[0]);
    expect(d.services[0]!.unavailableDates).toEqual(['2027-03-11', '2027-03-18']);
    expect(d.services[1]!.unavailableDates).toEqual([]);
    expect(d.reviews.map((r) => r.authorName)).toEqual(['Reviewer 2', 'Reviewer 1']); // newest first
    // Only dates from today (vendor-local) to a year ahead, ascending.
    expect(d.availability).toEqual({
      timezone: 'Africa/Addis_Ababa',
      today: '2027-03-01',
      workingDays: [1, 2, 3, 4, 5, 6],
      leadTimeDays: 7,
      unavailableDates: ['2027-03-13', '2027-03-20'],
    });
  });

  it('EXP-API-06b the database refuses duplicate option slugs, malformed slugs and zero capacity', async () => {
    const { prisma, org } = await setup();
    const vendor = await createVendor(prisma, org.id, { services: 1 });
    const option = { vendorId: vendor.id, name: 'Another', description: '', pricingModel: 'GUEST_TIERS' as const, position: 5 };
    await expect(prisma.vendorService.create({ data: { ...option, slug: 'wedding-feast' } })).rejects.toThrow();
    await expect(prisma.vendorService.create({ data: { ...option, slug: 'Bad Slug' } })).rejects.toThrow();
    await expect(prisma.vendorService.create({ data: { ...option, slug: 'zero-seats', capacity: 0 } })).rejects.toThrow();
    await expect(prisma.vendorService.create({ data: { ...option, slug: 'fine-option', capacity: 4 } })).resolves.toMatchObject({ slug: 'fine-option' });
  });

  it('EXP-API-07 unpublished, unknown or absurd slugs are 404', async () => {
    const { app, prisma, org } = await setup();
    const draft = await createVendor(prisma, org.id, { status: 'DRAFT' });
    for (const slug of [draft.slug, 'no-such-vendor', 'x'.repeat(200)]) {
      const res = await request(app).get(`/api/v1/vendors/${slug}`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
  });

  it('EXP-API-08 category overview counts published vendors in every category, with a cover photo', async () => {
    const { app, prisma, org } = await setup();
    await createVendor(prisma, org.id, { name: 'B Coach', category: 'TRANSPORTATION' });
    await createVendor(prisma, org.id, { name: 'A Coach', category: 'TRANSPORTATION', featured: true });
    await createVendor(prisma, org.id, { name: 'Hidden', category: 'TRANSPORTATION', status: 'DRAFT' });
    await createVendor(prisma, org.id, { name: 'Feast', category: 'FOOD_CATERING' });
    const res = await request(app).get('/api/v1/vendors/categories');
    expect(res.status).toBe(200);
    const rows = res.body.data.map((r: unknown) => vendorCategoryOverviewSchema.parse(r));
    expect(rows).toHaveLength(9);
    expect(rows.find((r: { category: string }) => r.category === 'TRANSPORTATION')).toEqual({
      category: 'TRANSPORTATION',
      vendorCount: 2,
      coverImage: { url: '/vendors/test/1.jpg', alt: 'Cover', credit: null },
    });
    expect(rows.find((r: { category: string }) => r.category === 'ACCOMMODATION')).toEqual({ category: 'ACCOMMODATION', vendorCount: 0, coverImage: null });
  });

  it('EXP-API-09 refreshVendorStats keeps the starting price and rating in step with packages and reviews', async () => {
    const { prisma, org } = await setup();
    const vendor = await createVendor(prisma, org.id, { prices: [3_500_000], ratings: [5] });
    const service = await prisma.vendorService.findFirstOrThrow({ where: { vendorId: vendor.id } });
    await prisma.vendorPackage.create({ data: { serviceId: service.id, name: 'Per item', priceMinor: 15_000, unit: 'PER_ITEM_PER_DAY', position: 9 } });
    await prisma.vendorReview.create({ data: { vendorId: vendor.id, authorName: 'X', rating: 2, title: 't', body: 'b' } });
    await refreshVendorStats(prisma, vendor.id);
    expect(await prisma.vendor.findUniqueOrThrow({ where: { id: vendor.id } })).toMatchObject({
      startingPriceMinor: 15_000,
      startingPriceUnit: 'PER_ITEM_PER_DAY',
      ratingAverage: 3.5,
      reviewCount: 2,
    });
    await prisma.vendorService.deleteMany({ where: { vendorId: vendor.id } });
    await prisma.vendorReview.deleteMany({ where: { vendorId: vendor.id } });
    await refreshVendorStats(prisma, vendor.id);
    expect(await prisma.vendor.findUniqueOrThrow({ where: { id: vendor.id } })).toMatchObject({
      startingPriceMinor: null,
      startingPriceUnit: null,
      ratingAverage: null,
      reviewCount: 0,
    });
  });
});
