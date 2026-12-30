import { z } from 'zod';
import { VENDOR_CATEGORIES, isKnownFacetTag } from '../catalog/vendor-categories.js';
import { EXTRA_UNITS, PRICE_UNITS } from '../domain/vendor-pricing.js';
import { isoDateTimeSchema, uuidSchema } from './common.js';
import { destinationFields, inOnePlace } from './destination.js';
import { eventTypeSchema, localDateSchema, venueImageSchema } from './venue.js';

export const vendorCategorySchema = z.enum(VENDOR_CATEGORIES);
export const priceUnitSchema = z.enum(PRICE_UNITS);
export const extraUnitSchema = z.enum(EXTRA_UNITS);

/** Verification is granted by the platform after document checks; demo listings are never verified. */
export const VENDOR_VERIFICATION = ['UNVERIFIED', 'PENDING', 'VERIFIED'] as const;
export const vendorVerificationSchema = z.enum(VENDOR_VERIFICATION);

/** How a service is priced; drives the wording of the package picker. */
export const SERVICE_PRICING_MODELS = ['GUEST_TIERS', 'VEHICLE_HIRE', 'PACKAGE_TIERS', 'ITEM_RENTAL', 'TIME_BASED', 'ROOM_NIGHTS', 'PER_PERSON'] as const;
export const servicePricingModelSchema = z.enum(SERVICE_PRICING_MODELS);

export const VENDOR_SORTS = ['recommended', 'rating', 'price'] as const;

const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');
const TAG_RE = /^[a-z]+(-[a-z]+)*:[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_TAGS = 10;

export const vendorSearchQuerySchema = z
  .object({
    category: vendorCategorySchema.optional(),
    ...destinationFields,
    location: z.string().trim().max(100).optional(),
    date: localDateSchema.optional(),
    /** Guests or passengers, depending on the category. */
    guests: z.coerce.number().int().min(1).max(10_000).optional(),
    /** Comma-separated facet filters, `key:value`; a vendor must match all of them. */
    tags: z
      .string()
      .max(400)
      .transform((v) => v.split(',').map((t) => t.trim()).filter(Boolean))
      .pipe(z.array(z.string().regex(TAG_RE, 'Filters must look like key:value')).max(MAX_TAGS))
      .optional(),
    sort: z.enum(VENDOR_SORTS).default('recommended'),
    featured: booleanQuery.optional(),
    cursor: uuidSchema.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .strict()
  .superRefine((q, ctx) => {
    for (const tag of q.tags ?? []) {
      if (!isKnownFacetTag(tag, q.category)) {
        ctx.addIssue({ code: 'custom', path: ['tags'], message: `Unknown filter "${tag}"${q.category ? ' for this category' : ''}` });
      }
    }
  })
  .transform(inOnePlace);

/** Over-long slugs are answered 404 by the service, like any other unknown vendor. */
export const vendorSlugParamsSchema = z.object({ slug: z.string().min(1) }).strict();

export const vendorPriceSchema = z.object({ amountMinor: z.number().int(), unit: priceUnitSchema });

/** URL slug of a vendor option (vehicle, menu, package, room…), unique within its vendor. */
export const vendorOptionSlugSchema = z.string().max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, digits and dashes');

export const vendorHighlightSchema = z.object({
  /** The option this highlight links to. */
  slug: vendorOptionSlugSchema,
  name: z.string(),
  image: venueImageSchema.nullable(),
  startingPrice: vendorPriceSchema.nullable(),
});

export const vendorSummarySchema = z.object({
  id: uuidSchema,
  slug: z.string(),
  name: z.string(),
  category: vendorCategorySchema,
  tagline: z.string(),
  city: z.string(),
  country: z.string(),
  serviceAreas: z.array(z.string()),
  verification: vendorVerificationSchema,
  isDemo: z.boolean(),
  featured: z.boolean(),
  coverImage: venueImageSchema.nullable(),
  currency: z.string(),
  startingPrice: vendorPriceSchema.nullable(),
  ratingAverage: z.number().nullable(),
  reviewCount: z.number().int(),
  maxCapacity: z.number().int().nullable(),
  tags: z.array(z.string()),
  /** Up to three signature services, for category galleries. */
  highlights: z.array(vendorHighlightSchema),
});

export const vendorPackageSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  description: z.string(),
  priceMinor: z.number().int().min(0),
  unit: priceUnitSchema,
  capacity: z.number().int().nullable(),
  minQuantity: z.number().int().min(1),
  maxQuantity: z.number().int().nullable(),
  includes: z.array(z.string()),
});

export const vendorExtraSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  description: z.string(),
  priceMinor: z.number().int().min(0),
  unit: extraUnitSchema,
  maxQuantity: z.number().int().nullable(),
});

/**
 * One option a vendor offers — a vehicle, a menu, a decoration package, a room type, a piece of equipment.
 * Customers open a vendor, then compare and choose among its options.
 */
export const vendorServiceSchema = z.object({
  id: uuidSchema,
  slug: vendorOptionSlugSchema,
  name: z.string(),
  /** Model, edition or short qualifier, e.g. "Two-door grand tourer · 2014". Empty when none. */
  subtitle: z.string(),
  description: z.string(),
  pricingModel: servicePricingModelSchema,
  /** The cover photo: the first of `images`, or null. */
  image: venueImageSchema.nullable(),
  images: z.array(venueImageSchema),
  /** Seats, guests or people this option serves at most; null when it does not apply. */
  capacity: z.number().int().min(1).nullable(),
  features: z.array(z.string()),
  /** Dates this option alone is taken (the vendor's own unavailable dates apply too). */
  unavailableDates: z.array(localDateSchema),
  specs: z.array(z.object({ label: z.string(), value: z.string() })),
  packages: z.array(vendorPackageSchema),
  extras: z.array(vendorExtraSchema),
});

export const vendorReviewSchema = z.object({
  id: uuidSchema,
  authorName: z.string(),
  rating: z.number().int().min(1).max(5),
  title: z.string(),
  body: z.string(),
  eventType: eventTypeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  isDemo: z.boolean(),
});

export const vendorAvailabilitySchema = z.object({
  timezone: z.string(),
  today: localDateSchema,
  workingDays: z.array(z.number().int().min(0).max(6)),
  leadTimeDays: z.number().int().min(0),
  unavailableDates: z.array(localDateSchema),
});

export const vendorDetailSchema = vendorSummarySchema.extend({
  description: z.string(),
  region: z.string(),
  timezone: z.string(),
  images: z.array(venueImageSchema),
  features: z.array(z.string()),
  policies: z.array(z.string()),
  cancellationPolicy: z.string(),
  services: z.array(vendorServiceSchema),
  reviews: z.array(vendorReviewSchema),
  availability: vendorAvailabilitySchema,
  /** The business behind the listing, once it has written about itself. */
  business: z.object({ name: z.string(), about: z.string(), city: z.string(), country: z.string() }).nullable().optional(),
});

export const vendorCategoryOverviewSchema = z.object({
  category: vendorCategorySchema,
  vendorCount: z.number().int(),
  coverImage: venueImageSchema.nullable(),
});
