import type { Fee, PricingRule, VenueDetail, VenueRef, VenueSummary } from '@event-platform/shared';
import type { Prisma } from '../../lib/prisma.js';

export const COVER_IMAGE = { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true, credit: true } } as const;

export const VENUE_SUMMARY_SELECT = {
  id: true,
  slug: true,
  name: true,
  tagline: true,
  city: true,
  country: true,
  category: true,
  setting: true,
  maxCapacity: true,
  hourlyRateMinor: true,
  currency: true,
  featured: true,
  isDemo: true,
  images: COVER_IMAGE,
} satisfies Prisma.VenueSelect;

export const VENUE_REF_SELECT = {
  id: true,
  slug: true,
  name: true,
  city: true,
  country: true,
  isDemo: true,
  images: COVER_IMAGE,
} satisfies Prisma.VenueSelect;

type SummaryRow = Prisma.VenueGetPayload<{ select: typeof VENUE_SUMMARY_SELECT }>;
type RefRow = Prisma.VenueGetPayload<{ select: typeof VENUE_REF_SELECT }>;

/** A venue's reviews in two numbers; none yet is `null` and 0. */
export interface VenueRating {
  average: number | null;
  count: number;
}

const roundRating = (v: number | null | undefined) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);

export function toVenueSummary(v: SummaryRow, rating: VenueRating | undefined): VenueSummary {
  return {
    id: v.id,
    slug: v.slug,
    name: v.name,
    tagline: v.tagline,
    city: v.city,
    country: v.country,
    category: v.category,
    setting: v.setting,
    coverImage: v.images[0] ?? null,
    maxCapacity: v.maxCapacity,
    hourlyRateMinor: v.hourlyRateMinor,
    currency: v.currency,
    ratingAverage: roundRating(rating?.average),
    reviewCount: rating?.count ?? 0,
    featured: v.featured,
    isDemo: v.isDemo,
  };
}

export function toVenueRef(v: RefRow): VenueRef {
  return { id: v.id, slug: v.slug, name: v.name, city: v.city, country: v.country, isDemo: v.isDemo, coverImage: v.images[0] ?? null };
}

export const VENUE_DETAIL_INCLUDE = {
  images: { orderBy: { position: 'asc' } },
  spaces: { orderBy: { position: 'asc' } },
  pricingRules: { orderBy: { startMinute: 'asc' } },
  fees: { orderBy: { position: 'asc' } },
  openingHours: { orderBy: [{ dayOfWeek: 'asc' }, { openMinute: 'asc' }] },
  reviews: { orderBy: { createdAt: 'desc' }, take: 20 },
} satisfies Prisma.VenueInclude;

export type VenueDetailRow = Prisma.VenueGetPayload<{ include: typeof VENUE_DETAIL_INCLUDE }>;
export type SchedulingVenue = Pick<
  VenueDetailRow,
  | 'id'
  | 'timezone'
  | 'currency'
  | 'hourlyRateMinor'
  | 'taxBasisPoints'
  | 'depositBasisPoints'
  | 'maxCapacity'
  | 'slotStepMinutes'
  | 'minDurationMinutes'
  | 'maxDurationMinutes'
  | 'leadTimeMinutes'
  | 'horizonDays'
  | 'bufferBeforeMinutes'
  | 'bufferAfterMinutes'
  | 'isDemo'
  | 'periodWindows'
> & {
  pricingRules: VenueDetailRow['pricingRules'];
  fees: VenueDetailRow['fees'];
  openingHours: VenueDetailRow['openingHours'];
};

const num = (d: { toNumber(): number } | null) => (d === null ? null : d.toNumber());

export function toPricingRules(rows: SchedulingVenue['pricingRules']): PricingRule[] {
  return rows.map((r) => ({ label: r.label, daysOfWeek: r.daysOfWeek, startMinute: r.startMinute, endMinute: r.endMinute, rateBasisPoints: r.rateBasisPoints }));
}

export function toFees(rows: SchedulingVenue['fees']): Fee[] {
  return rows.map((f) =>
    f.kind === 'FIXED'
      ? { label: f.label, kind: 'FIXED' as const, amountMinor: f.amountMinor ?? 0 }
      : { label: f.label, kind: 'PERCENT' as const, basisPoints: f.basisPoints ?? 0 },
  );
}

export function toPolicy(v: SchedulingVenue) {
  return {
    slotStepMinutes: v.slotStepMinutes,
    minDurationMinutes: v.minDurationMinutes,
    maxDurationMinutes: v.maxDurationMinutes,
    leadTimeMinutes: v.leadTimeMinutes,
    horizonDays: v.horizonDays,
    bufferBeforeMinutes: v.bufferBeforeMinutes,
    bufferAfterMinutes: v.bufferAfterMinutes,
    maxGuests: v.maxCapacity,
  };
}

export function toPricing(v: SchedulingVenue) {
  return {
    currency: v.currency,
    hourlyRateMinor: v.hourlyRateMinor,
    rules: toPricingRules(v.pricingRules),
    fees: toFees(v.fees),
    taxBasisPoints: v.taxBasisPoints,
    depositBasisPoints: v.depositBasisPoints,
  };
}

export function toVenueDetail(v: VenueDetailRow, rating: VenueRating | undefined): VenueDetail {
  return {
    ...toVenueSummary({ ...v, images: v.images.slice(0, 1) }, rating),
    description: v.description,
    address: v.address,
    region: v.region,
    timezone: v.timezone,
    eventTypes: v.eventTypes,
    images: v.images.map((i) => ({ url: i.url, alt: i.alt, credit: i.credit })),
    spaces: v.spaces.map((s) => ({
      id: s.id,
      name: s.name,
      setting: s.setting,
      areaSqm: s.areaSqm.toNumber(),
      lengthM: num(s.lengthM),
      widthM: num(s.widthM),
      ceilingHeightM: num(s.ceilingHeightM),
      capacities: {
        standing: s.capacityStanding,
        banquet: s.capacityBanquet,
        theatre: s.capacityTheatre,
        classroom: s.capacityClassroom,
        cocktail: s.capacityCocktail,
      },
    })),
    facilities: v.facilities,
    accessibility: v.accessibility,
    parking: { available: v.parkingAvailable, spaces: v.parkingSpaces, details: v.parkingDetails },
    pricing: (() => {
      const p = toPricing(v);
      return { ...p, rules: p.rules.map((r) => ({ ...r, daysOfWeek: [...r.daysOfWeek] })) };
    })(),
    policy: toPolicy(v),
    openingHours: v.openingHours.map((o) => ({ dayOfWeek: o.dayOfWeek, openMinute: o.openMinute, closeMinute: o.closeMinute })),
    bookingConditions: v.bookingConditions,
    cancellationPolicy: v.cancellationPolicy,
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
  };
}
