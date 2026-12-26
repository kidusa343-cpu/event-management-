import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { VENDOR_CATEGORIES, isKnownFacetTag, vendorDetailSchema, vendorOptionSlugSchema } from '@event-platform/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { DEMO_VENDORS, optionSlug } from '../../src/seed/demo-vendors.js';
import { DEMO_VENDOR_ORG_SLUG, runSeed } from '../../src/seed/run-seed.js';
import { createUser } from '../helpers/factories.js';
import { createTestApp } from '../helpers/test-app.js';

const config = { adminEmail: 'dev-admin@example.test', adminPassword: 'seed-Secret-for-tests-91' };
const PUBLIC_DIR = resolve(import.meta.dirname, '..', '..', '..', 'frontend', 'public');

describe('SEED-VND demo vendor catalogue', () => {
  it('SEED-VND-01 the demo catalogue is well-formed: every category, real photo files, valid filters and prices', () => {
    const slugs = DEMO_VENDORS.map((v) => v.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const c of VENDOR_CATEGORIES) {
      const inCategory = DEMO_VENDORS.filter((v) => v.category === c);
      expect(inCategory.length, c).toBeGreaterThanOrEqual(3);
      expect(inCategory.some((v) => v.featured), c).toBe(true);
    }
    for (const v of DEMO_VENDORS) {
      // Exactly the photos on disk, in order: /vendors/<slug>/1.jpg … n.jpg
      const files = readdirSync(resolve(PUBLIC_DIR, 'vendors', v.slug)).filter((f) => f.endsWith('.jpg')).sort();
      expect(files, v.slug).toEqual(v.images.map((_, i) => `${i + 1}.jpg`));
      for (const tag of v.tags) expect(isKnownFacetTag(tag, v.category), `${v.slug} ${tag}`).toBe(true);
      expect(v.services.length, v.slug).toBeGreaterThan(0);
      const optionSlugs = v.services.map(optionSlug);
      expect(new Set(optionSlugs).size, v.slug).toBe(optionSlugs.length);
      // Every option has its own cover photo: a vendor photo, or its own gallery under options/<option>/.
      const covers = v.services.map((s) => (s.gallery ? `options/${optionSlug(s)}/1.jpg` : `${s.photos?.[0]}.jpg`));
      expect(new Set(covers).size, `${v.slug} option covers`).toBe(covers.length);
      for (const s of v.services) {
        const key = `${v.slug}/${optionSlug(s)}`;
        vendorOptionSlugSchema.parse(optionSlug(s));
        expect(!!s.gallery !== !!s.photos, `${key}: photos or gallery, not both`).toBe(true);
        for (const n of s.photos ?? []) expect(n >= 1 && n <= v.images.length, key).toBe(true);
        if (s.gallery) {
          const dir = resolve(PUBLIC_DIR, 'vendors', v.slug, 'options', optionSlug(s));
          expect(readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort(), key).toEqual(s.gallery.map((_, i) => `${i + 1}.jpg`));
          for (const photo of s.gallery) expect(photo.credit, key).toMatch(/^Photo: .+, (CC BY(-SA)? [0-9.]+|CC0), via Wikimedia Commons$/);
        }
        if (s.capacity !== undefined && v.maxCapacity !== null) expect(s.capacity, key).toBeLessThanOrEqual(v.maxCapacity);
        expect(s.packages.length, `${v.slug}/${s.name}`).toBeGreaterThan(0);
        for (const p of s.packages) {
          expect(Number.isSafeInteger(p.priceMinor) && p.priceMinor > 0, `${v.slug}/${p.name}`).toBe(true);
          expect(p.includes.length, `${v.slug}/${p.name}`).toBeGreaterThan(0);
        }
      }
      expect(v.reviews.every((r) => r.rating >= 1 && r.rating <= 5)).toBe(true);
    }
  });

  it('SEED-VND-01b every rental vehicle is its own option with a photo gallery, passengers, luggage and features', () => {
    const vehicles = DEMO_VENDORS.filter((v) => v.category === 'TRANSPORTATION').flatMap((v) => v.services.map((s) => ({ v, s })));
    expect(vehicles.length).toBeGreaterThanOrEqual(9);
    for (const { v, s } of vehicles) {
      const key = `${v.slug}/${s.name}`;
      expect(s.gallery?.length ?? 0, key).toBeGreaterThanOrEqual(2);
      expect(s.subtitle, key).toBeTruthy();
      expect(s.capacity, key).toBeGreaterThan(0);
      expect(s.features?.length ?? 0, key).toBeGreaterThanOrEqual(2);
      const labels = s.specs.map(([label]) => label);
      expect(labels, key).toEqual(expect.arrayContaining(['Passengers', 'Luggage']));
    }
    // Seat counts differ, so customers can compare 4-, 7- and larger vehicles.
    expect(new Set(vehicles.map(({ s }) => s.capacity)).size).toBeGreaterThanOrEqual(5);
  });

  it('SEED-VND-02 seeds every sample vendor as a published, unverified listing flagged isDemo internally', async () => {
    const { app, prisma } = createTestApp();
    const result = await runSeed(prisma, config);
    expect(result.vendors).toBe(DEMO_VENDORS.length);

    const org = await prisma.organization.findUniqueOrThrow({ where: { slug: DEMO_VENDOR_ORG_SLUG } });
    expect(org.kind).toBe('VENDOR');
    expect(org.name).toBe('Vendor Collection'); // no "Demo" wording anywhere customer-facing (§8)
    expect(org.name).not.toMatch(/demo/i);

    const vendors = await prisma.vendor.findMany({ include: { images: true, reviews: true, blackouts: true } });
    expect(vendors).toHaveLength(DEMO_VENDORS.length);
    for (const v of vendors) {
      expect(v).toMatchObject({ isDemo: true, status: 'PUBLISHED', verification: 'UNVERIFIED', organizationId: org.id, currency: 'ETB' });
      expect(v.startingPriceMinor).not.toBeNull();
      expect(v.images.every((i) => i.url.startsWith(`/vendors/${v.slug}/`) && existsSync(resolve(PUBLIC_DIR, i.url.slice(1))))).toBe(true);
      expect(v.reviews.every((r) => r.isDemo)).toBe(true);
      expect(v.blackouts.length).toBeGreaterThan(0);
    }

    // Every vendor detail satisfies the public contract.
    for (const v of DEMO_VENDORS) {
      const res = await request(app).get(`/api/v1/vendors/${v.slug}`);
      expect(res.status, v.slug).toBe(200);
      const detail = vendorDetailSchema.parse(res.body.data);
      expect(detail.services.map((s) => s.slug)).toEqual(v.services.map(optionSlug));
      for (const s of detail.services) {
        expect(s.images.length, `${v.slug}/${s.slug}`).toBeGreaterThan(0);
        for (const i of s.images) {
          expect(existsSync(resolve(PUBLIC_DIR, i.url.slice(1))), i.url).toBe(true);
          expect(i.credit, i.url).toBeTruthy();
        }
      }
    }
    const meridian = vendorDetailSchema.parse((await request(app).get('/api/v1/vendors/meridian-chauffeurs')).body.data);
    expect(meridian.services.map((s) => [s.name, s.capacity, s.images.length])).toEqual([
      ['Rolls-Royce Wraith', 3, 4],
      ['Mercedes-Benz S-Class', 3, 4],
      ['Mercedes-Benz V-Class', 7, 3],
    ]);
    // Some vehicles are already out on simulated jobs, so per-vehicle availability is visible.
    expect(meridian.services.some((s) => s.unavailableDates.length > 0)).toBe(true);

    // Vehicles are hired by the day, never by the hour: an hourly package never sets a "from" price,
    // on the vendor card or on a vehicle highlight, and the vendor's own words say so.
    const transport = (await request(app).get('/api/v1/vendors?category=TRANSPORTATION&limit=50')).body.data as { slug: string; tagline: string; startingPrice: { unit: string } | null; highlights: { startingPrice: { unit: string } | null }[] }[];
    expect(transport.length).toBeGreaterThan(0);
    for (const v of transport) {
      expect(v.startingPrice?.unit, v.slug).not.toBe('PER_HOUR');
      for (const h of v.highlights) expect(h.startingPrice?.unit, v.slug).not.toBe('PER_HOUR');
      expect(v.tagline, v.slug).not.toMatch(/by the hour/i);
    }
    expect(transport.find((v) => v.slug === 'meridian-chauffeurs')!.startingPrice).toEqual({ amountMinor: 320_000, unit: 'PER_TRIP' });
  });

  it('SEED-VND-03 is repeatable and never overwrites a real (non-demo) vendor that shares a slug', async () => {
    const { prisma } = createTestApp();
    await runSeed(prisma, config);
    const counts = async () =>
      Promise.all([
        prisma.vendor.count(),
        prisma.vendorImage.count(),
        prisma.vendorService.count(),
        prisma.vendorServiceImage.count(),
        prisma.vendorServiceBlackout.count(),
        prisma.vendorPackage.count(),
        prisma.vendorExtra.count(),
        prisma.vendorReview.count(),
        prisma.vendorBlackout.count(),
      ]);
    const first = await counts();
    await runSeed(prisma, config);
    expect(await counts()).toEqual(first);

    await prisma.vendor.update({ where: { slug: DEMO_VENDORS[0]!.slug }, data: { isDemo: false } });
    await expect(runSeed(prisma, config)).rejects.toThrow(/non-demo vendor/);
  });

  it('SEED-VND-04 a re-seed keeps option ids, bookings, supplier-set periods and supplier-blocked dates', async () => {
    const { prisma } = createTestApp();
    await runSeed(prisma, config);
    const vendor = await prisma.vendor.findUniqueOrThrow({ where: { slug: 'meridian-chauffeurs' }, include: { services: { orderBy: { position: 'asc' } } } });
    const option = vendor.services[0]!;
    const customer = await createUser(prisma);
    const booking = await prisma.vendorBooking.create({
      data: {
        serviceId: option.id, vendorId: vendor.id, customerId: customer.id, startDate: new Date('2027-05-01T00:00:00Z'), endDate: new Date('2027-05-01T00:00:00Z'),
        packageName: 'Day hire', configuration: {}, currency: 'ETB', totalMinor: 100, priceLines: [], idempotencyKey: 'seed-test-key-000001', requestHash: 'x'.repeat(64),
        slots: { create: [{ serviceId: option.id, date: new Date('2027-05-01T00:00:00Z'), slot: 'DAY' }] },
      },
    });
    await prisma.vendorServiceBlackout.create({ data: { serviceId: option.id, date: new Date('2027-06-02T00:00:00Z'), reason: 'Maintenance' } });
    const photo = (await prisma.vendor.findUniqueOrThrow({ where: { slug: 'golden-hour-studio' }, include: { services: true } })).services[0]!;
    await prisma.vendorService.update({ where: { id: photo.id }, data: { periods: ['MORNING'] } });

    await runSeed(prisma, config);

    const again = await prisma.vendorService.findUniqueOrThrow({ where: { id: option.id }, include: { packages: true } });
    expect(again.slug).toBe(option.slug);
    expect(again.packages.length).toBeGreaterThan(0);
    expect(await prisma.vendorBooking.findUnique({ where: { id: booking.id } })).not.toBeNull();
    expect(await prisma.vendorBookingSlot.count({ where: { bookingId: booking.id } })).toBe(1);
    expect(await prisma.vendorServiceBlackout.findFirst({ where: { serviceId: option.id, reason: 'Maintenance' } })).not.toBeNull();
    expect((await prisma.vendorService.findUniqueOrThrow({ where: { id: photo.id } })).periods).toEqual(['MORNING']);
  });
});
