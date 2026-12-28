import type { VendorDetail, VendorSummary } from '@event-platform/shared';
import { z } from 'zod';
import type { Prisma } from '../../lib/prisma.js';

const IMAGE = { select: { url: true, alt: true, credit: true } } as const;
const CHEAPEST = {
  // Vehicles are never hired by the hour, so an hourly package is never a vehicle's "from" price.
  where: { NOT: { unit: 'PER_HOUR', service: { vendor: { category: 'TRANSPORTATION' } } } },
  orderBy: [{ priceMinor: 'asc' as const }, { id: 'asc' as const }],
  take: 1,
  select: { priceMinor: true, unit: true },
} satisfies Prisma.VendorPackageFindManyArgs;

export const VENDOR_SUMMARY_SELECT = {
  id: true,
  slug: true,
  name: true,
  category: true,
  tagline: true,
  city: true,
  country: true,
  serviceAreas: true,
  verification: true,
  isDemo: true,
  featured: true,
  currency: true,
  startingPriceMinor: true,
  startingPriceUnit: true,
  ratingAverage: true,
  reviewCount: true,
  maxCapacity: true,
  tags: true,
  images: { orderBy: { position: 'asc' }, take: 1, ...IMAGE },
  services: {
    where: { active: true },
    orderBy: { position: 'asc' },
    take: 3,
    select: { slug: true, name: true, images: { orderBy: { position: 'asc' }, take: 1, ...IMAGE }, packages: CHEAPEST },
  },
} satisfies Prisma.VendorSelect;

export const VENDOR_DETAIL_INCLUDE = {
  images: { orderBy: { position: 'asc' } },
  services: {
    where: { active: true }, // paused options are the vendor's business, not the customer's
    orderBy: { position: 'asc' },
    include: {
      images: { orderBy: { position: 'asc' }, ...IMAGE },
      packages: { orderBy: { position: 'asc' } },
      extras: { orderBy: { position: 'asc' } },
    },
  },
  reviews: { orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 30 },
  organization: { select: { name: true, about: true, city: true, country: true } },
} satisfies Prisma.VendorInclude;

type SummaryRow = Prisma.VendorGetPayload<{ select: typeof VENDOR_SUMMARY_SELECT }>;
type DetailRow = Prisma.VendorGetPayload<{ include: typeof VENDOR_DETAIL_INCLUDE }>;

const roundRating = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);

/** Specs are stored as JSON; anything else is a data bug and must fail loudly, not render blank. */
const specsSchema = z.array(z.object({ label: z.string(), value: z.string() }));

export function toVendorSummary(v: SummaryRow): VendorSummary {
  return {
    id: v.id,
    slug: v.slug,
    name: v.name,
    category: v.category,
    tagline: v.tagline,
    city: v.city,
    country: v.country,
    serviceAreas: v.serviceAreas,
    verification: v.verification,
    isDemo: v.isDemo,
    featured: v.featured,
    coverImage: v.images[0] ?? null,
    currency: v.currency,
    startingPrice:
      v.startingPriceMinor !== null && v.startingPriceUnit !== null ? { amountMinor: v.startingPriceMinor, unit: v.startingPriceUnit } : null,
    ratingAverage: roundRating(v.ratingAverage),
    reviewCount: v.reviewCount,
    maxCapacity: v.maxCapacity,
    tags: v.tags,
    highlights: v.services.map((s) => ({
      slug: s.slug,
      name: s.name,
      image: s.images[0] ?? null,
      startingPrice: s.packages[0] ? { amountMinor: s.packages[0].priceMinor, unit: s.packages[0].unit } : null,
    })),
  };
}

export function toVendorDetail(
  v: DetailRow,
  availability: { today: string; unavailableDates: string[]; optionDates: ReadonlyMap<string, string[]> },
): VendorDetail {
  const summary = toVendorSummary({
    ...v,
    images: v.images.slice(0, 1),
    services: v.services.slice(0, 3).map((s) => ({ ...s, images: s.images.slice(0, 1), packages: [...s.packages].sort((a, b) => a.priceMinor - b.priceMinor).slice(0, 1) })),
  });
  return {
    ...summary,
    description: v.description,
    region: v.region,
    timezone: v.timezone,
    images: v.images.map(({ url, alt, credit }) => ({ url, alt, credit })),
    features: v.features,
    policies: v.policies,
    cancellationPolicy: v.cancellationPolicy,
    services: v.services.map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      subtitle: s.subtitle,
      description: s.description,
      pricingModel: s.pricingModel,
      image: s.images[0] ?? null,
      images: s.images,
      capacity: s.capacity,
      features: s.features,
      unavailableDates: availability.optionDates.get(s.id) ?? [],
      specs: specsSchema.parse(s.specs),
      packages: s.packages.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        priceMinor: p.priceMinor,
        unit: p.unit,
        capacity: p.capacity,
        minQuantity: p.minQuantity,
        maxQuantity: p.maxQuantity,
        includes: p.includes,
      })),
      extras: s.extras.map((e) => {
        if (e.unit !== 'PER_EVENT' && e.unit !== 'PER_PERSON' && e.unit !== 'PER_HOUR' && e.unit !== 'PER_ITEM') {
          throw new Error(`Vendor extra ${e.id} has unsupported unit ${e.unit}`); // also a database CHECK
        }
        return { id: e.id, name: e.name, description: e.description, priceMinor: e.priceMinor, unit: e.unit, maxQuantity: e.maxQuantity };
      }),
    })),
    reviews: v.reviews.map((r) => ({
      id: r.id,
      authorName: r.authorName,
      rating: r.rating,
      title: r.title,
      body: r.body,
      eventType: r.eventType,
      createdAt: r.createdAt.toISOString(),
      isDemo: r.isDemo,
    })),
    availability: {
      timezone: v.timezone,
      today: availability.today,
      workingDays: [...v.workingDays].sort((a, b) => a - b),
      leadTimeDays: v.leadTimeDays,
      unavailableDates: availability.unavailableDates,
    },
    business: v.organization.about.trim() ? v.organization : null,
  };
}
