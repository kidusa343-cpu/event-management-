import { z } from 'zod';
import { AVAILABILITY_ISSUES } from '../domain/availability.js';
import { isoDateTimeSchema, uuidSchema } from './common.js';
import { destinationFields, inOnePlace } from './destination.js';

export const VENUE_CATEGORIES = ['BALLROOM', 'ROOFTOP', 'TERRACE', 'GARDEN', 'VILLA', 'HOTEL', 'RESTAURANT', 'LOFT', 'WATERFRONT'] as const;
export const venueCategorySchema = z.enum(VENUE_CATEGORIES);

export const EVENT_TYPES = ['WEDDING', 'CORPORATE', 'BIRTHDAY', 'GALA', 'CONFERENCE', 'PRIVATE_DINNER', 'PRODUCT_LAUNCH', 'CELEBRATION'] as const;
export const eventTypeSchema = z.enum(EVENT_TYPES);

export const venueSettingSchema = z.enum(['INDOOR', 'OUTDOOR', 'INDOOR_OUTDOOR']);

export const localDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
  }, 'Date does not exist');

export const timeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM (24-hour)');

const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

export const venueSearchQuerySchema = z
  .object({
    ...destinationFields,
    location: z.string().trim().max(100).optional(),
    date: localDateSchema.optional(),
    eventType: eventTypeSchema.optional(),
    guests: z.coerce.number().int().min(1).max(10_000).optional(),
    category: venueCategorySchema.optional(),
    featured: booleanQuery.optional(),
    cursor: uuidSchema.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .strict()
  .transform(inOnePlace);

export const venueImageSchema = z.object({ url: z.string(), alt: z.string(), credit: z.string().nullable() });

export const venueSummarySchema = z.object({
  id: uuidSchema,
  slug: z.string(),
  name: z.string(),
  tagline: z.string(),
  city: z.string(),
  country: z.string(),
  category: venueCategorySchema,
  setting: venueSettingSchema,
  coverImage: venueImageSchema.nullable(),
  maxCapacity: z.number().int(),
  hourlyRateMinor: z.number().int(),
  currency: z.string(),
  ratingAverage: z.number().nullable(),
  reviewCount: z.number().int(),
  featured: z.boolean(),
  isDemo: z.boolean(),
});

const capacitySchema = z.object({
  standing: z.number().int().nullable(),
  banquet: z.number().int().nullable(),
  theatre: z.number().int().nullable(),
  classroom: z.number().int().nullable(),
  cocktail: z.number().int().nullable(),
});

export const venueSpaceSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  setting: z.enum(['INDOOR', 'OUTDOOR']),
  areaSqm: z.number(),
  lengthM: z.number().nullable(),
  widthM: z.number().nullable(),
  ceilingHeightM: z.number().nullable(),
  capacities: capacitySchema,
});

export const pricingRuleSchema = z.object({
  label: z.string(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)),
  startMinute: z.number().int(),
  endMinute: z.number().int(),
  rateBasisPoints: z.number().int(),
});

export const feeSchema = z.discriminatedUnion('kind', [
  z.object({ label: z.string(), kind: z.literal('FIXED'), amountMinor: z.number().int() }),
  z.object({ label: z.string(), kind: z.literal('PERCENT'), basisPoints: z.number().int() }),
]);

export const bookingPolicySchema = z.object({
  slotStepMinutes: z.number().int(),
  minDurationMinutes: z.number().int(),
  maxDurationMinutes: z.number().int(),
  leadTimeMinutes: z.number().int(),
  horizonDays: z.number().int(),
  bufferBeforeMinutes: z.number().int(),
  bufferAfterMinutes: z.number().int(),
  maxGuests: z.number().int(),
});

export const openingRuleSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  openMinute: z.number().int(),
  closeMinute: z.number().int(),
});

export const reviewSchema = z.object({
  id: uuidSchema,
  authorName: z.string(),
  rating: z.number().int().min(1).max(5),
  title: z.string(),
  body: z.string(),
  eventType: eventTypeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  isDemo: z.boolean(),
});

export const venueDetailSchema = venueSummarySchema.extend({
  description: z.string(),
  address: z.string(),
  region: z.string(),
  timezone: z.string(),
  eventTypes: z.array(eventTypeSchema),
  images: z.array(venueImageSchema),
  spaces: z.array(venueSpaceSchema),
  facilities: z.array(z.string()),
  accessibility: z.array(z.string()),
  parking: z.object({ available: z.boolean(), spaces: z.number().int().nullable(), details: z.string() }),
  pricing: z.object({
    currency: z.string(),
    hourlyRateMinor: z.number().int(),
    rules: z.array(pricingRuleSchema),
    fees: z.array(feeSchema),
    taxBasisPoints: z.number().int(),
    depositBasisPoints: z.number().int(),
  }),
  policy: bookingPolicySchema,
  openingHours: z.array(openingRuleSchema),
  bookingConditions: z.array(z.string()),
  cancellationPolicy: z.string(),
  reviews: z.array(reviewSchema),
});

export const availabilityQuerySchema = z.object({ date: localDateSchema }).strict();

export const dayAvailabilitySchema = z.object({
  date: z.string(),
  timezone: z.string(),
  openingWindows: z.array(z.object({ start: isoDateTimeSchema, end: isoDateTimeSchema })),
  busy: z.array(z.object({ start: isoDateTimeSchema, end: isoDateTimeSchema, kind: z.enum(['BOOKED', 'BLACKOUT']) })),
});

export const scheduleInputSchema = z.object({
  date: localDateSchema,
  startTime: timeOfDaySchema,
  endTime: timeOfDaySchema,
  guestCount: z.coerce.number().int().min(1).max(10_000),
});

export const quoteRequestSchema = scheduleInputSchema.strict();

export const availabilityIssueSchema = z.enum(AVAILABILITY_ISSUES);

export const quoteSchema = z.object({
  currency: z.string(),
  durationMinutes: z.number().int(),
  segments: z.array(z.object({ label: z.string(), minutes: z.number(), rateBasisPoints: z.number().int(), amountMinor: z.number().int() })),
  lines: z.array(z.object({ kind: z.enum(['RENTAL', 'FEE', 'TAX']), label: z.string(), amountMinor: z.number().int() })),
  rentalMinor: z.number().int(),
  feesMinor: z.number().int(),
  taxMinor: z.number().int(),
  totalMinor: z.number().int(),
  depositMinor: z.number().int(),
});

export const quoteResponseSchema = z.object({
  available: z.boolean(),
  issues: z.array(availabilityIssueSchema),
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
  timezone: z.string(),
  quote: quoteSchema,
  /** Demo listings: availability is simulated and not verified with a real venue. */
  isDemo: z.boolean(),
});
