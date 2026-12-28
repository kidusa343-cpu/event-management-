import { z } from 'zod';
import { BOOKING_PERIODS } from '../catalog/booking.js';
import { PLAN_CATEGORIES } from '../catalog/workspace.js';
import { supplierContactSchema } from './booking.js';
import { isoDateTimeSchema, uuidSchema } from './common.js';
import { availabilityIssueSchema, eventTypeSchema, localDateSchema, quoteSchema } from './venue.js';
import { vendorOptionSlugSchema } from './vendor.js';

export const bookingPeriodSchema = z.enum(BOOKING_PERIODS);

/** A venue in a plan, scheduled by date + period (the simple way) — guests decide capacity only. */
export const periodScheduleSchema = z
  .object({ date: localDateSchema, period: bookingPeriodSchema, guestCount: z.coerce.number().int().min(1).max(100_000) })
  .strict();
export type PeriodSchedule = z.infer<typeof periodScheduleSchema>;

// ── Venues ───────────────────────────────────────────────────────────────────────────────────

export const venuePeriodsQuerySchema = z
  .object({ date: localDateSchema, guests: z.coerce.number().int().min(1).max(100_000).optional() })
  .strict();

export const venuePeriodSchema = z.object({
  period: bookingPeriodSchema,
  label: z.string(),
  /** Exact local window that day (clipped to opening hours); null when the venue is closed then. */
  startsAt: isoDateTimeSchema.nullable(),
  endsAt: isoDateTimeSchema.nullable(),
  available: z.boolean(),
  issues: z.array(availabilityIssueSchema),
  /** The venue's own price for that window; null when the period is not offered that day. */
  quote: quoteSchema.nullable(),
});
export type VenuePeriod = z.infer<typeof venuePeriodSchema>;

export const venuePeriodsSchema = z.object({ date: localDateSchema, timezone: z.string(), periods: z.array(venuePeriodSchema) });
export type VenuePeriods = z.infer<typeof venuePeriodsSchema>;

/** A month-style view of which dates (and periods) a venue can still be booked. */
export const venueCalendarQuerySchema = z.object({ from: localDateSchema.optional() }).strict();

/** Optional link to the customer's event: the booked item lands in its My Choices. */
const planLink = {
  workspaceId: uuidSchema.optional(),
  /** An item already in that plan (e.g. from Maybe) that this booking confirms. */
  planItemId: uuidSchema.optional(),
};

export const createVenueBookingSchema = z
  .object({
    venueId: uuidSchema,
    date: localDateSchema,
    period: bookingPeriodSchema,
    guestCount: z.number().int().min(1).max(100_000),
    eventType: eventTypeSchema,
    notes: z.string().trim().max(2000).optional(),
    /** The total the customer reviewed: only detects a price change, never sets the price. */
    expectedTotalMinor: z.number().int().nonnegative(),
    ...planLink,
  })
  .strict();
export type CreateVenueBooking = z.infer<typeof createVenueBookingSchema>;

// ── Vendor options ───────────────────────────────────────────────────────────────────────────

export const optionParamsSchema = z.object({ slug: z.string().min(1).max(160), option: vendorOptionSlugSchema }).strict();
export const optionAvailabilityQuerySchema = z.object({ from: localDateSchema.optional() }).strict();

export const OPTION_DAY_STATUSES = ['AVAILABLE', 'PARTLY_BOOKED', 'BOOKED', 'CLOSED', 'TOO_SOON', 'PAST'] as const;
export const optionDaySchema = z.object({
  date: localDateSchema,
  status: z.enum(OPTION_DAY_STATUSES),
  /** Periods still free that day (period categories only). */
  freePeriods: z.array(bookingPeriodSchema),
});
export const optionAvailabilitySchema = z.object({
  today: localDateSchema,
  category: z.enum(PLAN_CATEGORIES),
  mode: z.enum(['PERIOD', 'DAYS', 'DATE']),
  periods: z.array(bookingPeriodSchema),
  maxDays: z.number().int().nullable(),
  days: z.array(optionDaySchema),
});
export type OptionAvailability = z.infer<typeof optionAvailabilitySchema>;
export type OptionDay = z.infer<typeof optionDaySchema>;

/** Venue calendar: same day statuses as vendor options, over the venue's offered periods. */
export const venueCalendarSchema = z.object({
  today: localDateSchema,
  timezone: z.string(),
  periods: z.array(bookingPeriodSchema),
  days: z.array(optionDaySchema),
});
export type VenueCalendar = z.infer<typeof venueCalendarSchema>;

/** Customer cancellation of an immediate booking. */
export const cancelBookingResultSchema = z.object({ id: uuidSchema, status: z.literal('CANCELLED'), cancelledAt: isoDateTimeSchema });
export type CancelBookingResult = z.infer<typeof cancelBookingResultSchema>;

export const createVendorBookingSchema = z
  .object({
    vendorSlug: z.string().min(1).max(160),
    optionSlug: vendorOptionSlugSchema,
    packageId: uuidSchema,
    quantities: z.partialRecord(z.enum(['guests', 'hours', 'days', 'items', 'trips', 'rooms', 'nights']), z.number().int().min(1).max(100_000)).optional(),
    extras: z.array(z.object({ id: uuidSchema, quantity: z.number().int().min(1).max(100_000) }).strict()).max(30).optional(),
    date: localDateSchema,
    /** Whole-day categories: the last day (inclusive); defaults to `date`. */
    endDate: localDateSchema.optional(),
    /** Period categories: which part of the day. */
    period: bookingPeriodSchema.optional(),
    expectedTotalMinor: z.number().int().nonnegative(),
    notes: z.string().trim().max(2000).optional(),
    ...planLink,
  })
  .strict();
export type CreateVendorBooking = z.infer<typeof createVendorBookingSchema>;

const priceLine = z.object({ label: z.string(), detail: z.string().nullable(), amountMinor: z.number().int() });

export const vendorBookingSchema = z.object({
  id: uuidSchema,
  status: z.enum(['CONFIRMED', 'CANCELLED']),
  category: z.enum(PLAN_CATEGORIES),
  vendor: z.object({ slug: z.string(), name: z.string() }),
  option: z.object({ slug: z.string(), name: z.string(), subtitle: z.string() }),
  packageName: z.string(),
  period: bookingPeriodSchema.nullable(),
  startDate: localDateSchema,
  endDate: localDateSchema,
  currency: z.string(),
  lines: z.array(priceLine),
  totalMinor: z.number().int(),
  confirmedAt: isoDateTimeSchema,
  workspaceId: uuidSchema.nullable(),
  planItemId: uuidSchema.nullable(),
  /** Why the business cancelled it, when it did. */
  cancelReason: z.string().nullable().optional(),
  contact: supplierContactSchema.nullable().optional(),
});
export type VendorBookingDto = z.infer<typeof vendorBookingSchema>;

/** Result of an immediate venue booking. */
export const venueBookingResultSchema = z.object({
  bookingId: uuidSchema,
  venue: z.object({ id: uuidSchema, slug: z.string(), name: z.string() }),
  date: localDateSchema,
  period: bookingPeriodSchema,
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
  timezone: z.string(),
  currency: z.string(),
  totalMinor: z.number().int(),
  depositMinor: z.number().int(),
  workspaceId: uuidSchema.nullable(),
  planItemId: uuidSchema.nullable(),
});
export type VenueBookingResult = z.infer<typeof venueBookingResultSchema>;

// ── Suppliers manage their own availability ─────────────────────────────────────────────────

const minute = z.number().int().min(0).max(1440 * 2);
export const venuePeriodWindowsSchema = z
  .object({
    MORNING: z.tuple([minute, minute]).nullable(),
    LUNCH: z.tuple([minute, minute]).nullable(),
    DINNER: z.tuple([minute, minute]).nullable(),
    FULL_DAY: z.tuple([minute, minute]).nullable(),
  })
  .strict()
  .refine((w) => Object.values(w).every((v) => v === null || v[0] < v[1]), { message: 'Each period must end after it starts.' });

export const blockedDateSchema = z.object({ date: localDateSchema, reason: z.string().trim().max(160).optional() }).strict();
export const offeredPeriodsSchema = z.object({ periods: z.array(bookingPeriodSchema).max(7) }).strict();

export const supplierAvailabilitySchema = z.object({
  kind: z.enum(['VENUE', 'VENDOR_OPTION']),
  id: uuidSchema,
  name: z.string(),
  category: z.enum(PLAN_CATEGORIES),
  periods: z.array(z.object({ period: bookingPeriodSchema, window: z.tuple([z.number().int(), z.number().int()]).nullable(), offered: z.boolean() })),
  blockedDates: z.array(z.object({ date: localDateSchema, reason: z.string() })),
  bookedDates: z.array(z.object({ date: localDateSchema, label: z.string() })),
});
export type SupplierAvailability = z.infer<typeof supplierAvailabilitySchema>;
