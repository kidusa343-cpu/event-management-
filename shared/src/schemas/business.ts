import { z } from 'zod';
import { COUNTRY_NAMES, LISTING_CURRENCIES } from '../catalog/places.js';
import { orgRoleSchema } from './organization.js';
import { bookingPeriodSchema, venuePeriodWindowsSchema } from './booking-periods.js';
import { isoDateTimeSchema, uuidSchema } from './common.js';
import { extraUnitSchema, priceUnitSchema, vendorExtraSchema, vendorPackageSchema, vendorPriceSchema } from './vendor.js';
import { eventTypeSchema, localDateSchema, venueCategorySchema, venueImageSchema, venueSettingSchema } from './venue.js';
import { planCategorySchema } from './workspace.js';

/**
 * The vendor website: a business manages its profile, listings, photos, availability and bookings.
 * Everything here works on the same organizations, venues, vendors and bookings customers use.
 */

// ── Text building blocks ─────────────────────────────────────────────────────────────────────

const line = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);
const required = (max: number, message: string) => line(max).min(1, message);
/** Short lines a vendor adds one by one; blanks and repeats are refused. */
const lines = (max: number, each = 120) =>
  z
    .array(required(each, 'Remove the empty line.'))
    .max(max, `Add up to ${max}.`)
    .refine((v) => new Set(v.map((s) => s.toLowerCase())).size === v.length, 'Each line can only be added once.');

/** Highest price of one unit (10,000,000.00). A booking's total is limited separately. */
export const MAX_PRICE_MINOR = 1_000_000_000;
/** The largest booking total the platform stores. */
export const MAX_TOTAL_MINOR = 2_000_000_000;
const price = z.number('Enter an amount, for example 1500 or 1500.50.').int('Enter an exact amount.').max(MAX_PRICE_MINOR, 'That price is too high.');
const count = z.number('Enter a whole number.').int('Use a whole number.').min(1, 'Use at least 1.').max(100_000, 'That number is too high.');

/** A photo already uploaded by this business (`/photos/<id>`) or one the listing already shows. */
export const photoInputSchema = z.object({ url: z.string().min(1).max(500), alt: line(240) }).strict();
const photos = (max: number) =>
  z
    .array(photoInputSchema)
    .max(max, `Add up to ${max} photos.`)
    .refine((v) => new Set(v.map((p) => p.url)).size === v.length, 'Each photo can only be added once.');
export const MAX_LISTING_PHOTOS = 20;
export const MAX_OPTION_PHOTOS = 12;

export const LISTING_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ListingPhotoMimeType = (typeof LISTING_PHOTO_MIME_TYPES)[number];
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const uploadedPhotoSchema = z.object({ id: uuidSchema, url: z.string(), sizeBytes: z.number().int() });
export type UploadedPhoto = z.infer<typeof uploadedPhotoSchema>;

const timezone = z.string().max(64).refine((tz) => {
  try {
    return Boolean(new Intl.DateTimeFormat('en', { timeZone: tz }));
  } catch {
    return false;
  }
}, 'Choose a time zone from the list.');
/** Customers choose where they are going from the same list. */
const country = z.enum(COUNTRY_NAMES, 'Choose the country from the list.');
const currency = z.enum(LISTING_CURRENCIES, 'Choose a currency from the list.');
const daysOfWeek = z.array(z.number().int().min(0).max(6)).max(7).refine((v) => new Set(v).size === v.length, 'Each day can only be chosen once.');

// ── Business profile ───────────────────────────────────────────────────────────────────────────

export const businessProfileSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  about: z.string(),
  city: z.string(),
  country: z.string(),
  contactEmail: z.string().nullable(),
  contactPhone: z.string().nullable(),
  website: z.string().nullable(),
  coverUrl: z.string().nullable(),
  myRole: orgRoleSchema,
  createdAt: isoDateTimeSchema,
});
export type BusinessProfile = z.infer<typeof businessProfileSchema>;

export const updateBusinessProfileSchema = z
  .object({
    name: line(120).min(2, 'Enter your business name.'),
    about: line(2000),
    city: line(100),
    country: line(100),
    contactEmail: z.email('Enter a valid email address.').max(254).nullable(),
    contactPhone: z.string().trim().max(40).regex(/^\+?[0-9 ()-]{7,40}$/, 'Enter a phone number, for example +251 911 000 000.').nullable(),
    website: z
      .url({ protocol: /^https?$/, message: 'Enter a full web address starting with https://.' })
      .max(300)
      .nullable(),
    coverUrl: z.string().max(500).nullable(),
  })
  .partial()
  .strict();
export type UpdateBusinessProfile = z.infer<typeof updateBusinessProfileSchema>;

// ── Listings ────────────────────────────────────────────────────────────────────────────────────

export const listingKindSchema = z.enum(['VENUE', 'VENDOR']);
export type ListingKind = z.infer<typeof listingKindSchema>;
/** SUSPENDED is set by the platform; a business can neither publish nor unpublish it. */
export const listingStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'SUSPENDED']);
export type ListingStatus = z.infer<typeof listingStatusSchema>;

export const LISTING_SECTIONS = ['details', 'photos', 'pricing', 'availability', 'terms'] as const;
export type ListingSection = (typeof LISTING_SECTIONS)[number];

/** What still has to be filled in before a listing can be published. */
export const listingCheckSchema = z.object({ key: z.string(), label: z.string(), done: z.boolean(), section: z.enum(LISTING_SECTIONS) });
export type ListingCheck = z.infer<typeof listingCheckSchema>;

export const listingCardSchema = z.object({
  id: uuidSchema,
  kind: listingKindSchema,
  category: planCategorySchema,
  slug: z.string(),
  name: z.string(),
  tagline: z.string(),
  city: z.string(),
  status: listingStatusSchema,
  coverImage: venueImageSchema.nullable(),
  currency: z.string(),
  startingPrice: vendorPriceSchema.nullable(),
  /** Vehicles, menus, rooms… (spaces for a venue). */
  optionCount: z.number().int(),
  photoCount: z.number().int(),
  upcomingBookings: z.number().int(),
  ratingAverage: z.number().nullable(),
  reviewCount: z.number().int(),
  /** Checklist items still missing before it can be published. */
  missing: z.number().int(),
  updatedAt: isoDateTimeSchema,
});
export type ListingCard = z.infer<typeof listingCardSchema>;

export const createListingSchema = z
  .object({
    category: planCategorySchema,
    name: line(160).min(2, 'Give your listing a name.'),
    city: required(100, 'Enter the city.'),
    country,
    timezone,
    currency,
  })
  .strict();
export type CreateListing = z.infer<typeof createListingSchema>;

export const createdListingSchema = z.object({ id: uuidSchema });

const listingFields = {
  name: line(160).min(2, 'Give your listing a name.'),
  tagline: line(240),
  description: line(5000),
  city: required(100, 'Enter the city.'),
  region: line(100),
  country,
  timezone,
  currency,
  cancellationPolicy: line(1000),
};

/** Each part of the editor saves only its own fields, so every field is optional here. */
export const updateVendorListingSchema = z
  .object({
    ...listingFields,
    serviceAreas: lines(20, 100),
    tags: z.array(z.string().max(80)).max(30),
    features: lines(20),
    policies: lines(15, 240),
    workingDays: daysOfWeek.min(1, 'Choose at least one day.'),
    leadTimeDays: z.number('Enter a number of days.').int('Use whole days.').min(0, 'Use 0 or more days.').max(365, 'Use at most 365 days.'),
  })
  .partial()
  .strict();
export type UpdateVendorListing = z.infer<typeof updateVendorListingSchema>;

const time = z.number('Enter a time, for example 18:00.').int();
const minuteOfDay = time.min(0).max(1440, 'End by midnight. Add another rate for the hours after it.');
export const venueHoursInputSchema = z
  .object({ dayOfWeek: z.number().int().min(0).max(6), openMinute: time.min(0).max(1439), closeMinute: time.min(1).max(2880) })
  .strict()
  .refine((h) => h.openMinute < h.closeMinute, { path: ['closeMinute'], message: 'Closing time must be after opening time.' });
export const venueSpaceInputSchema = z
  .object({
    id: uuidSchema.optional(),
    name: required(120, 'Name the space.'),
    setting: z.enum(['INDOOR', 'OUTDOOR']),
    areaSqm: z.number('Enter the floor area.').min(1, 'Enter the floor area.').max(100_000),
    capacityBanquet: count.nullable(),
    capacityStanding: count.nullable(),
    capacityTheatre: count.nullable(),
  })
  .strict();
export const venuePricingRuleInputSchema = z
  .object({
    label: required(120, 'Name this rate.'),
    daysOfWeek: daysOfWeek.min(1, 'Choose at least one day.'),
    startMinute: minuteOfDay,
    endMinute: minuteOfDay,
    /** 12_500 = 125% of the hourly rate. */
    rateBasisPoints: z.number('Enter a percentage.').int().min(1000, 'Use at least 10%.').max(50_000, 'Use at most 500%.'),
  })
  .strict()
  .refine((r) => r.startMinute < r.endMinute, { path: ['endMinute'], message: 'The end time must be after the start time.' });
export const venueFeeInputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('FIXED'), label: required(120, 'Name this fee.'), amountMinor: price.min(1, 'Enter the amount.') }).strict(),
  z.object({ kind: z.literal('PERCENT'), label: required(120, 'Name this fee.'), basisPoints: z.number('Enter a percentage.').int().min(1, 'Enter a percentage.').max(10_000, 'Use at most 100%.') }).strict(),
]);

export const updateVenueListingSchema = z
  .object({
    ...listingFields,
    venueCategory: venueCategorySchema,
    setting: venueSettingSchema,
    address: line(240),
    maxCapacity: count,
    eventTypes: z.array(eventTypeSchema).max(8),
    facilities: lines(30),
    accessibility: lines(15),
    parkingAvailable: z.boolean(),
    parkingSpaces: count.nullable(),
    parkingDetails: line(500),
    bookingConditions: lines(15, 240),
    hourlyRateMinor: price.min(0),
    taxBasisPoints: z.number('Enter a percentage.').int().min(0, 'Use 0% or more.').max(10_000, 'Use at most 100%.'),
    depositBasisPoints: z.number('Enter a percentage.').int().min(0, 'Use 0% or more.').max(10_000, 'Use at most 100%.'),
    pricingRules: z.array(venuePricingRuleInputSchema).max(8, 'Add up to 8 special rates.'),
    fees: z.array(venueFeeInputSchema).max(8, 'Add up to 8 fees.'),
    spaces: z.array(venueSpaceInputSchema).max(12, 'Add up to 12 spaces.'),
    openingHours: z
      .array(venueHoursInputSchema)
      .min(1, 'Open on at least one day.')
      .max(7)
      .refine((v) => new Set(v.map((h) => h.dayOfWeek)).size === v.length, 'Each day can only be set once.'),
    leadTimeDays: z.number('Enter a number of days.').int('Use whole days.').min(0, 'Use 0 or more days.').max(365, 'Use at most 365 days.'),
    bufferBeforeMinutes: z.number('Enter a number of minutes.').int().min(0).max(480, 'Use at most 8 hours.'),
    bufferAfterMinutes: z.number('Enter a number of minutes.').int().min(0).max(480, 'Use at most 8 hours.'),
  })
  .partial()
  .strict();
export type UpdateVenueListing = z.infer<typeof updateVenueListingSchema>;

export const listingPhotosSchema = z.object({ photos: photos(MAX_LISTING_PHOTOS) }).strict();

const packageInputSchema = z
  .object({
    /** An existing package keeps its id, so plans and bookings that refer to it stay linked. */
    id: uuidSchema.optional(),
    name: required(160, 'Name the package.'),
    description: line(1000),
    priceMinor: price.min(1, 'Enter the price.'),
    unit: priceUnitSchema,
    capacity: count.nullable(),
    minQuantity: count,
    maxQuantity: count.nullable(),
    includes: lines(20),
  })
  .strict()
  .refine((p) => p.maxQuantity === null || p.maxQuantity >= p.minQuantity, { path: ['maxQuantity'], message: 'The most cannot be less than the least.' });

const extraInputSchema = z
  .object({
    id: uuidSchema.optional(),
    name: required(160, 'Name the additional service.'),
    description: line(500),
    priceMinor: price.min(1, 'Enter the price.'),
    unit: extraUnitSchema,
    maxQuantity: count.nullable(),
  })
  .strict();

const uniqueNames = <T extends { name: string }>(rows: readonly T[]) => new Set(rows.map((r) => r.name.toLowerCase())).size === rows.length;

export const listingOptionInputSchema = z
  .object({
    name: line(160).min(2, 'Give it a name.'),
    subtitle: line(160),
    description: line(3000),
    capacity: count.nullable(),
    features: lines(20),
    specs: z.array(z.object({ label: required(40, 'Name this detail.'), value: required(120, 'Fill in this detail.') }).strict()).max(12, 'Add up to 12 details.'),
    photos: photos(MAX_OPTION_PHOTOS),
    active: z.boolean(),
    packages: z.array(packageInputSchema).min(1, 'Add at least one price.').max(12, 'Add up to 12 packages.').refine(uniqueNames, 'Give each package its own name.'),
    extras: z.array(extraInputSchema).max(20, 'Add up to 20 additional services.').refine(uniqueNames, 'Give each additional service its own name.'),
  })
  .strict();
export type ListingOptionInput = z.infer<typeof listingOptionInputSchema>;

export const listingOptionSchema = z.object({
  id: uuidSchema,
  slug: z.string(),
  name: z.string(),
  subtitle: z.string(),
  description: z.string(),
  capacity: z.number().int().nullable(),
  features: z.array(z.string()),
  specs: z.array(z.object({ label: z.string(), value: z.string() })),
  images: z.array(venueImageSchema),
  active: z.boolean(),
  packages: z.array(vendorPackageSchema),
  extras: z.array(vendorExtraSchema),
  bookingCount: z.number().int(),
});
export type ListingOption = z.infer<typeof listingOptionSchema>;

const listingCommon = {
  id: uuidSchema,
  slug: z.string(),
  name: z.string(),
  tagline: z.string(),
  description: z.string(),
  status: listingStatusSchema,
  city: z.string(),
  region: z.string(),
  country: z.string(),
  timezone: z.string(),
  currency: z.string(),
  cancellationPolicy: z.string(),
  images: z.array(venueImageSchema),
  checklist: z.array(listingCheckSchema),
  /** Bookings ever made; a listing with bookings can be unpublished but not deleted. */
  bookingCount: z.number().int(),
  maxCapacity: z.number().int().nullable(),
  leadTimeDays: z.number().int(),
};

export const vendorListingSchema = z.object({
  ...listingCommon,
  kind: z.literal('VENDOR'),
  category: planCategorySchema.exclude(['VENUES']),
  serviceAreas: z.array(z.string()),
  tags: z.array(z.string()),
  features: z.array(z.string()),
  policies: z.array(z.string()),
  workingDays: z.array(z.number().int()),
  options: z.array(listingOptionSchema),
});
export type VendorListing = z.infer<typeof vendorListingSchema>;

export const venueListingSchema = z.object({
  ...listingCommon,
  kind: z.literal('VENUE'),
  category: z.literal('VENUES'),
  venueCategory: venueCategorySchema,
  setting: venueSettingSchema,
  address: z.string(),
  eventTypes: z.array(eventTypeSchema),
  facilities: z.array(z.string()),
  accessibility: z.array(z.string()),
  parkingAvailable: z.boolean(),
  parkingSpaces: z.number().int().nullable(),
  parkingDetails: z.string(),
  bookingConditions: z.array(z.string()),
  hourlyRateMinor: z.number().int(),
  taxBasisPoints: z.number().int(),
  depositBasisPoints: z.number().int(),
  pricingRules: z.array(z.object({ label: z.string(), daysOfWeek: z.array(z.number().int()), startMinute: z.number().int(), endMinute: z.number().int(), rateBasisPoints: z.number().int() })),
  fees: z.array(
    z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('FIXED'), label: z.string(), amountMinor: z.number().int() }),
      z.object({ kind: z.literal('PERCENT'), label: z.string(), basisPoints: z.number().int() }),
    ]),
  ),
  spaces: z.array(
    z.object({
      id: uuidSchema,
      name: z.string(),
      setting: z.enum(['INDOOR', 'OUTDOOR']),
      areaSqm: z.number(),
      capacityBanquet: z.number().int().nullable(),
      capacityStanding: z.number().int().nullable(),
      capacityTheatre: z.number().int().nullable(),
    }),
  ),
  openingHours: z.array(z.object({ dayOfWeek: z.number().int(), openMinute: z.number().int(), closeMinute: z.number().int() })),
  bufferBeforeMinutes: z.number().int(),
  bufferAfterMinutes: z.number().int(),
  periodWindows: venuePeriodWindowsSchema,
});
export type VenueListing = z.infer<typeof venueListingSchema>;

export const listingSchema = z.discriminatedUnion('kind', [vendorListingSchema, venueListingSchema]);
export type Listing = z.infer<typeof listingSchema>;

export const listingIdParamsSchema = z.object({ orgId: uuidSchema, listingId: uuidSchema }).strict();
export const listingOptionParamsSchema = z.object({ orgId: uuidSchema, listingId: uuidSchema, optionId: uuidSchema }).strict();

// ── Availability calendar ────────────────────────────────────────────────────────────────────────

/** A venue, a whole vendor listing, or one of its options (a single vehicle, room, menu…). */
export const calendarTargetSchema = z.enum(['venue', 'listing', 'option']);
export type CalendarTarget = z.infer<typeof calendarTargetSchema>;
export const calendarParamsSchema = z.object({ orgId: uuidSchema, target: calendarTargetSchema, id: uuidSchema }).strict();
/** The calendar opens a year back (to look bookings up) and two years ahead. */
export const CALENDAR_BACK_DAYS = 370;
export const CALENDAR_AHEAD_DAYS = 740;
export const calendarMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be YYYY-MM');
export const calendarQuerySchema = z.object({ month: calendarMonthSchema.optional() }).strict();

export const CALENDAR_DAY_STATES = ['OPEN', 'BLOCKED', 'CLOSED', 'PARTLY_BOOKED', 'BOOKED', 'PAST'] as const;
export const calendarDaySchema = z.object({
  date: localDateSchema,
  /** CLOSED = not a working day; BLOCKED = switched off by the business. */
  state: z.enum(CALENDAR_DAY_STATES),
  reason: z.string().nullable(),
  /** The whole listing is blocked that day, not only this option. */
  blockedByListing: z.boolean(),
  bookings: z.array(z.object({ id: uuidSchema, source: z.enum(['VENUE', 'VENDOR']), label: z.string(), customer: z.string() })),
});
export type CalendarDay = z.infer<typeof calendarDaySchema>;
export const businessCalendarSchema = z.object({
  target: calendarTargetSchema,
  id: uuidSchema,
  listingId: uuidSchema,
  name: z.string(),
  category: planCategorySchema,
  today: localDateSchema,
  month: calendarMonthSchema,
  days: z.array(calendarDaySchema),
  /** Booking periods customers can choose, where the category has them. */
  periods: z.array(z.object({ period: bookingPeriodSchema, offered: z.boolean(), window: z.tuple([z.number().int(), z.number().int()]).nullable() })),
});
export type BusinessCalendar = z.infer<typeof businessCalendarSchema>;

export const setCalendarDatesSchema = z
  .object({ dates: z.array(localDateSchema).min(1, 'Choose at least one date.').max(62, 'Choose up to 62 dates at a time.'), available: z.boolean(), reason: line(160).optional() })
  .strict();
export type SetCalendarDates = z.infer<typeof setCalendarDatesSchema>;

// ── Bookings ─────────────────────────────────────────────────────────────────────────────────────

export const BOOKING_BUCKETS = ['new', 'confirmed', 'upcoming', 'completed', 'cancelled'] as const;
export const bookingBucketSchema = z.enum(BOOKING_BUCKETS);
export type BookingBucket = z.infer<typeof bookingBucketSchema>;
/** "Upcoming" is the next 30 days; "confirmed" is every booking still ahead. */
export const UPCOMING_DAYS = 30;

export const bookingSourceSchema = z.enum(['REQUEST', 'VENUE', 'VENDOR']);
export type BookingSource = z.infer<typeof bookingSourceSchema>;
export const businessBookingStatusSchema = z.enum(['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'DECLINED', 'WITHDRAWN']);
export type BusinessBookingStatus = z.infer<typeof businessBookingStatusSchema>;

export const businessBookingSchema = z.object({
  id: uuidSchema,
  source: bookingSourceSchema,
  status: businessBookingStatusSchema,
  /** Short code both sides can quote. */
  reference: z.string(),
  listing: z.object({ id: uuidSchema, kind: listingKindSchema, name: z.string(), category: planCategorySchema }),
  option: z.object({ name: z.string(), subtitle: z.string() }).nullable(),
  packageName: z.string().nullable(),
  /** What the price included when it was booked. */
  includes: z.array(z.string()),
  image: venueImageSchema.nullable(),
  customer: z.object({ name: z.string(), email: z.string() }),
  when: z.string(),
  startDate: localDateSchema,
  endDate: localDateSchema,
  period: bookingPeriodSchema.nullable(),
  /** Exact hours, for venues. */
  hours: z.string().nullable(),
  /** Guests, rooms, days… as chosen by the customer. */
  quantities: z.array(z.object({ label: z.string(), value: z.number().int() })),
  eventType: eventTypeSchema.nullable(),
  notes: z.string().nullable(),
  currency: z.string(),
  totalMinor: z.number().int(),
  depositMinor: z.number().int().nullable(),
  lines: z.array(z.object({ label: z.string(), detail: z.string().nullable(), amountMinor: z.number().int() })),
  createdAt: isoDateTimeSchema,
  cancelledAt: isoDateTimeSchema.nullable(),
  cancelledBy: z.enum(['CUSTOMER', 'BUSINESS']).nullable(),
  cancelReason: z.string().nullable(),
  /** What the business can still do with it. */
  actions: z.array(z.enum(['ACCEPT', 'DECLINE', 'CANCEL'])),
});
export type BusinessBooking = z.infer<typeof businessBookingSchema>;

export const businessBookingsQuerySchema = z.object({ bucket: bookingBucketSchema.default('confirmed'), limit: z.coerce.number().int().min(1).max(300).default(60) }).strict();
export const bookingCountsSchema = z.object({ new: z.number().int(), confirmed: z.number().int(), upcoming: z.number().int(), completed: z.number().int(), cancelled: z.number().int() });
export type BookingCounts = z.infer<typeof bookingCountsSchema>;
export const businessBookingListSchema = z.object({ bucket: bookingBucketSchema, counts: bookingCountsSchema, items: z.array(businessBookingSchema), hasMore: z.boolean() });
export type BusinessBookingList = z.infer<typeof businessBookingListSchema>;

export const businessBookingParamsSchema = z.object({ orgId: uuidSchema, source: bookingSourceSchema, id: uuidSchema }).strict();
export const supplierCancelSchema = z.object({ reason: line(500).min(5, 'Tell the customer why, in a few words.') }).strict();

// ── Dashboard ────────────────────────────────────────────────────────────────────────────────────

export const businessActivitySchema = z.object({
  id: z.string(),
  kind: z.enum(['BOOKING', 'CANCELLATION', 'REQUEST', 'LISTING']),
  title: z.string(),
  detail: z.string(),
  at: isoDateTimeSchema,
  href: z.string().nullable(),
});
export type BusinessActivity = z.infer<typeof businessActivitySchema>;

export const businessPerformanceSchema = z.object({
  /** The currency most bookings are in; amounts below count only that currency. */
  currency: z.string(),
  months: z.array(z.object({ month: calendarMonthSchema, bookings: z.number().int(), valueMinor: z.number().int() })),
  /** Bookings made in another currency in the same months (not converted, so not included). */
  otherCurrencyBookings: z.number().int(),
  topListing: z.object({ id: uuidSchema, name: z.string(), bookings: z.number().int() }).nullable(),
});
export type BusinessPerformance = z.infer<typeof businessPerformanceSchema>;

export const businessDashboardSchema = z.object({
  business: z.object({ name: z.string(), coverUrl: z.string().nullable(), profileComplete: z.boolean() }),
  listings: z.object({ active: z.number().int(), drafts: z.number().int() }),
  bookings: bookingCountsSchema.extend({ total: z.number().int() }),
  rating: z.object({ average: z.number().nullable(), reviews: z.number().int() }),
  next: z.array(businessBookingSchema),
  requests: z.array(businessBookingSchema),
  activity: z.array(businessActivitySchema),
  /** Only for members who may see money (owners and managers). */
  performance: businessPerformanceSchema.nullable(),
});
export type BusinessDashboard = z.infer<typeof businessDashboardSchema>;
