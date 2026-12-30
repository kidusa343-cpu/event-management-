import type { PrismaClient } from '../../src/lib/prisma.js';
import { refreshVendorStats } from '../../src/modules/vendors/vendor-stats.js';

let n = 0;

type Category =
  | 'FOOD_CATERING'
  | 'TRANSPORTATION'
  | 'DECORATION_SETUP'
  | 'PHOTOGRAPHY_MEDIA'
  | 'RENTALS_EQUIPMENT'
  | 'ACCOMMODATION'
  | 'ENTERTAINMENT'
  | 'ACTIVITIES_EXPERIENCES'
  | 'OTHER_SERVICES';

export interface VendorOverrides {
  name?: string;
  category?: Category;
  status?: 'DRAFT' | 'PUBLISHED' | 'SUSPENDED';
  featured?: boolean;
  city?: string;
  country?: string;
  serviceAreas?: string[];
  tags?: string[];
  maxCapacity?: number | null;
  workingDays?: number[];
  leadTimeDays?: number;
  timezone?: string;
  currency?: string;
  /** Package prices (minor units) of the first service; the cheapest becomes the starting price. */
  prices?: number[];
  ratings?: number[];
  blackouts?: string[];
  services?: number;
  /** Dates each option (by position) alone is taken. */
  serviceBlackouts?: string[][];
}

export async function createVendorOrganization(prisma: PrismaClient) {
  n += 1;
  return prisma.organization.create({ data: { name: `Vendor Org ${n}`, slug: `vendor-org-${n}-${Date.now()}`, kind: 'VENDOR' } });
}

/** Published test vendor in Addis Ababa (ETB), with services, packages, an extra, reviews and blackouts. */
export async function createVendor(prisma: PrismaClient, organizationId: string, o: VendorOverrides = {}) {
  n += 1;
  const name = o.name ?? `Test Vendor ${n}`;
  const prices = o.prices ?? [3_500_000, 6_500_000];
  const vendor = await prisma.vendor.create({
    data: {
      organizationId,
      slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${n}-${Date.now()}`,
      name,
      tagline: 'A test vendor',
      description: 'Description',
      category: o.category ?? 'FOOD_CATERING',
      status: o.status ?? 'PUBLISHED',
      featured: o.featured ?? false,
      city: o.city ?? 'Addis Ababa',
      region: o.city ?? 'Addis Ababa',
      country: o.country ?? 'Ethiopia',
      timezone: o.timezone ?? 'Africa/Addis_Ababa',
      currency: o.currency ?? 'ETB',
      serviceAreas: o.serviceAreas ?? [o.city ?? 'Addis Ababa'],
      tags: o.tags ?? ['cuisine:ethiopian', 'service:buffet'],
      features: ['Tasting session'],
      policies: ['30 % deposit to confirm'],
      cancellationPolicy: 'Full refund up to 30 days before the event.',
      maxCapacity: o.maxCapacity === undefined ? 300 : o.maxCapacity,
      workingDays: o.workingDays ?? [0, 1, 2, 3, 4, 5, 6],
      leadTimeDays: o.leadTimeDays ?? 0,
      images: {
        create: [
          { url: '/vendors/test/2.jpg', alt: 'Second', position: 1 },
          { url: '/vendors/test/1.jpg', alt: 'Cover', position: 0 },
        ],
      },
      services: {
        create: Array.from({ length: o.services ?? 1 }, (_, s) => ({
          slug: s === 0 ? 'wedding-feast' : `service-${s + 1}`,
          name: s === 0 ? 'Wedding feast' : `Service ${s + 1}`,
          subtitle: 'Buffet menu',
          description: 'Buffet for your guests',
          pricingModel: 'GUEST_TIERS' as const,
          capacity: 400,
          features: ['Coffee ceremony', 'Fasting dishes'],
          images: {
            create: [
              { url: `/vendors/test/options/${s + 1}/2.jpg`, alt: `Service ${s + 1} detail`, position: 1 },
              { url: `/vendors/test/options/${s + 1}/1.jpg`, alt: `Service ${s + 1}`, credit: 'Photo: Test, CC BY 4.0', position: 0 },
            ],
          },
          blackouts: { create: (o.serviceBlackouts?.[s] ?? []).map((d) => ({ date: new Date(`${d}T00:00:00Z`), reason: 'Out on a job' })) },
          specs: [{ label: 'Style', value: 'Buffet' }],
          position: s,
          packages: {
            create: (s === 0 ? prices : [9_000_000]).map((priceMinor, i) => ({
              name: `Tier ${i + 1}`,
              priceMinor,
              unit: 'PER_EVENT' as const,
              capacity: 50 * (i + 1),
              includes: ['Service staff', 'Crockery'],
              position: i,
            })),
          },
          extras: { create: [{ name: 'Additional guest', priceMinor: 60_000, unit: 'PER_PERSON' as const, maxQuantity: 100, position: 0 }] },
        })),
      },
      reviews: {
        create: (o.ratings ?? [5, 4]).map((rating, i) => ({
          authorName: `Reviewer ${i + 1}`,
          rating,
          title: 'Great',
          body: 'Lovely food',
          createdAt: new Date(Date.UTC(2026, 0, 1 + i)),
        })),
      },
      blackouts: { create: (o.blackouts ?? []).map((d) => ({ date: new Date(`${d}T00:00:00Z`), reason: 'Booked' })) },
    },
  });
  await refreshVendorStats(prisma, vendor.id);
  return prisma.vendor.findUniqueOrThrow({ where: { id: vendor.id } });
}
