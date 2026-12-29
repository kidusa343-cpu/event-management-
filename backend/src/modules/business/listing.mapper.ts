import {
  VENDOR_CATEGORY_INFO,
  type Listing,
  type ListingCard,
  type ListingCheck,
  type ListingStatus,
  type VendorListing,
  type VenueListing,
} from '@event-platform/shared';
import { z } from 'zod';
import type { Prisma } from '../../lib/prisma.js';
import { venueWindows } from '../venues/periods.js';

const IMAGE = { orderBy: { position: 'asc' }, select: { url: true, alt: true, credit: true } } as const;

export const VENDOR_LISTING_INCLUDE = {
  images: IMAGE,
  services: {
    orderBy: { position: 'asc' },
    include: { images: IMAGE, packages: { orderBy: { position: 'asc' } }, extras: { orderBy: { position: 'asc' } } },
  },
  _count: { select: { bookings: true } },
} satisfies Prisma.VendorInclude;

export const VENUE_LISTING_INCLUDE = {
  images: IMAGE,
  spaces: { orderBy: { position: 'asc' } },
  pricingRules: { orderBy: [{ startMinute: 'asc' }, { id: 'asc' }] },
  fees: { orderBy: { position: 'asc' } },
  openingHours: { orderBy: [{ dayOfWeek: 'asc' }, { openMinute: 'asc' }] },
  _count: { select: { bookings: true, bookingRequests: true, reviews: true } },
} satisfies Prisma.VenueInclude;

/** Just what a card and its checklist need: a business may have sixty listings with dozens of options each. */
export const VENDOR_CARD_INCLUDE = {
  images: IMAGE,
  services: { orderBy: { position: 'asc' }, select: { active: true, images: { ...IMAGE, take: 1 }, packages: { select: { priceMinor: true } } } },
} satisfies Prisma.VendorInclude;

export const VENUE_CARD_INCLUDE = {
  images: IMAGE,
  openingHours: { select: { id: true }, take: 1 },
  spaces: { select: { id: true } },
} satisfies Prisma.VenueInclude;

type VendorCardRow = Prisma.VendorGetPayload<{ include: typeof VENDOR_CARD_INCLUDE }>;
type VenueCardRow = Prisma.VenueGetPayload<{ include: typeof VENUE_CARD_INCLUDE }>;

type VendorRow = Prisma.VendorGetPayload<{ include: typeof VENDOR_LISTING_INCLUDE }>;
/** With the bookings of every option, which are counted apart (ListingService#find). */
export type VendorListingRow = Omit<VendorRow, 'services'> & { services: (VendorRow['services'][number] & { bookingCount: number })[] };
export type VenueListingRow = Prisma.VenueGetPayload<{ include: typeof VENUE_LISTING_INCLUDE }>;

const specsSchema = z.array(z.object({ label: z.string(), value: z.string() }));
/** Long enough to tell a customer something; the marketplace shows it in full. */
const MIN_DESCRIPTION = 40;
const LEAD_DAY = 1440;

const venueStatus = (s: VenueCardRow['status']): ListingStatus => (s === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT');

const commonChecks = (v: { tagline: string; description: string; images: unknown[]; cancellationPolicy: string }): ListingCheck[] => [
  { key: 'tagline', label: 'Write a one-line summary', done: v.tagline.trim().length > 0, section: 'details' },
  { key: 'description', label: `Describe it in at least ${MIN_DESCRIPTION} characters`, done: v.description.trim().length >= MIN_DESCRIPTION, section: 'details' },
  { key: 'photos', label: 'Add at least one photo', done: v.images.length > 0, section: 'photos' },
  { key: 'cancellation', label: 'Say what happens when a customer cancels', done: v.cancellationPolicy.trim().length > 0, section: 'terms' },
];

export function vendorChecklist(v: VendorCardRow): ListingCheck[] {
  const [one] = VENDOR_CATEGORY_INFO[v.category].optionNoun;
  const priced = v.services.some((s) => s.active && s.packages.some((p) => p.priceMinor > 0));
  return [
    ...commonChecks(v),
    { key: 'options', label: `Add at least one ${one} with a price`, done: priced, section: 'pricing' },
    { key: 'days', label: 'Choose the days you work', done: v.workingDays.length > 0, section: 'availability' },
  ];
}

export function venueChecklist(v: Omit<VenueCardRow, 'spaces'>): ListingCheck[] {
  return [
    ...commonChecks(v),
    { key: 'address', label: 'Add the address', done: v.address.trim().length > 0, section: 'details' },
    { key: 'capacity', label: 'Say how many guests it holds', done: v.maxCapacity > 1, section: 'details' },
    { key: 'events', label: 'Choose the events it suits', done: v.eventTypes.length > 0, section: 'details' },
    { key: 'rate', label: 'Set your hourly rate', done: v.hourlyRateMinor > 0, section: 'pricing' },
    { key: 'hours', label: 'Set your opening hours', done: v.openingHours.length > 0, section: 'availability' },
  ];
}

export function toVendorListing(v: VendorListingRow): VendorListing {
  return {
    kind: 'VENDOR',
    id: v.id,
    slug: v.slug,
    category: v.category,
    name: v.name,
    tagline: v.tagline,
    description: v.description,
    status: v.status,
    city: v.city,
    region: v.region,
    country: v.country,
    timezone: v.timezone,
    currency: v.currency,
    cancellationPolicy: v.cancellationPolicy,
    images: v.images,
    checklist: vendorChecklist(v),
    bookingCount: v._count.bookings,
    maxCapacity: v.maxCapacity,
    leadTimeDays: v.leadTimeDays,
    serviceAreas: v.serviceAreas,
    tags: v.tags,
    features: v.features,
    policies: v.policies,
    workingDays: [...v.workingDays].sort((a, b) => a - b),
    options: v.services.map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      subtitle: s.subtitle,
      description: s.description,
      capacity: s.capacity,
      features: s.features,
      specs: specsSchema.parse(s.specs),
      images: s.images,
      active: s.active,
      packages: s.packages.map((p) => ({ id: p.id, name: p.name, description: p.description, priceMinor: p.priceMinor, unit: p.unit, capacity: p.capacity, minQuantity: p.minQuantity, maxQuantity: p.maxQuantity, includes: p.includes })),
      extras: s.extras.map((e) => ({ id: e.id, name: e.name, description: e.description, priceMinor: e.priceMinor, unit: e.unit as 'PER_EVENT', maxQuantity: e.maxQuantity })),
      bookingCount: s.bookingCount,
    })),
  };
}

export function toVenueListing(v: VenueListingRow): VenueListing {
  const windows = venueWindows(v);
  const window = (w: readonly [number, number] | null): [number, number] | null => (w ? [w[0], w[1]] : null);
  return {
    kind: 'VENUE',
    category: 'VENUES',
    id: v.id,
    slug: v.slug,
    name: v.name,
    tagline: v.tagline,
    description: v.description,
    status: venueStatus(v.status),
    city: v.city,
    region: v.region,
    country: v.country,
    timezone: v.timezone,
    currency: v.currency,
    cancellationPolicy: v.cancellationPolicy,
    images: v.images,
    checklist: venueChecklist(v),
    bookingCount: v._count.bookings + v._count.bookingRequests,
    maxCapacity: v.maxCapacity,
    leadTimeDays: Math.ceil(v.leadTimeMinutes / LEAD_DAY),
    venueCategory: v.category,
    setting: v.setting,
    address: v.address,
    eventTypes: v.eventTypes,
    facilities: v.facilities,
    accessibility: v.accessibility,
    parkingAvailable: v.parkingAvailable,
    parkingSpaces: v.parkingSpaces,
    parkingDetails: v.parkingDetails,
    bookingConditions: v.bookingConditions,
    hourlyRateMinor: v.hourlyRateMinor,
    taxBasisPoints: v.taxBasisPoints,
    depositBasisPoints: v.depositBasisPoints,
    pricingRules: v.pricingRules.map((r) => ({ label: r.label, daysOfWeek: r.daysOfWeek, startMinute: r.startMinute, endMinute: r.endMinute, rateBasisPoints: r.rateBasisPoints })),
    fees: v.fees.map((f) =>
      f.kind === 'FIXED' ? { kind: 'FIXED' as const, label: f.label, amountMinor: f.amountMinor ?? 0 } : { kind: 'PERCENT' as const, label: f.label, basisPoints: f.basisPoints ?? 0 },
    ),
    spaces: v.spaces.map((s) => ({ id: s.id, name: s.name, setting: s.setting, areaSqm: s.areaSqm.toNumber(), capacityBanquet: s.capacityBanquet, capacityStanding: s.capacityStanding, capacityTheatre: s.capacityTheatre })),
    openingHours: v.openingHours.map((h) => ({ dayOfWeek: h.dayOfWeek, openMinute: h.openMinute, closeMinute: h.closeMinute })),
    bufferBeforeMinutes: v.bufferBeforeMinutes,
    bufferAfterMinutes: v.bufferAfterMinutes,
    periodWindows: { MORNING: window(windows.MORNING), LUNCH: window(windows.LUNCH), DINNER: window(windows.DINNER), FULL_DAY: window(windows.FULL_DAY) },
  };
}

const missing = (checks: ListingCheck[]) => checks.filter((c) => !c.done).length;
const round = (v: number | null | undefined) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);

export function vendorCard(v: VendorCardRow, upcomingBookings: number): ListingCard {
  return {
    id: v.id,
    kind: 'VENDOR',
    category: v.category,
    slug: v.slug,
    name: v.name,
    tagline: v.tagline,
    city: v.city,
    status: v.status,
    coverImage: v.images[0] ?? v.services.find((s) => s.images[0])?.images[0] ?? null,
    currency: v.currency,
    startingPrice: v.startingPriceMinor !== null && v.startingPriceUnit !== null ? { amountMinor: v.startingPriceMinor, unit: v.startingPriceUnit } : null,
    optionCount: v.services.length,
    photoCount: v.images.length,
    upcomingBookings,
    ratingAverage: round(v.ratingAverage),
    reviewCount: v.reviewCount,
    missing: missing(vendorChecklist(v)),
    updatedAt: v.updatedAt.toISOString(),
  };
}

export function venueCard(v: VenueCardRow, upcomingBookings: number, rating: { average: number | null; count: number } | undefined): ListingCard {
  return {
    id: v.id,
    kind: 'VENUE',
    category: 'VENUES',
    slug: v.slug,
    name: v.name,
    tagline: v.tagline,
    city: v.city,
    status: venueStatus(v.status),
    coverImage: v.images[0] ?? null,
    currency: v.currency,
    startingPrice: v.hourlyRateMinor > 0 ? { amountMinor: v.hourlyRateMinor, unit: 'PER_HOUR' } : null,
    optionCount: v.spaces.length,
    photoCount: v.images.length,
    upcomingBookings,
    ratingAverage: round(rating?.average),
    reviewCount: rating?.count ?? 0,
    missing: missing(venueChecklist(v)),
    updatedAt: v.updatedAt.toISOString(),
  };
}

export const toListing = (l: { kind: 'VENDOR'; row: VendorListingRow } | { kind: 'VENUE'; row: VenueListingRow }): Listing =>
  l.kind === 'VENDOR' ? toVendorListing(l.row) : toVenueListing(l.row);
