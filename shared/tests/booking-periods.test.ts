import { describe, expect, it } from 'vitest';
import {
  BOOKING_MODES,
  DAY_SLOT,
  UNBOOKABLE_UNITS,
  bookablePackages,
  bookingWhenLabel,
  datesBetween,
  periodFree,
  slotsForPeriod,
} from '../src/catalog/booking.js';
import { PLAN_CATEGORIES } from '../src/catalog/workspace.js';
import { ROUTES } from '../src/contracts/api.js';
import { evaluatePeriod, venuePeriodRange, type OpeningRule } from '../src/domain/availability.js';
import {
  createVendorBookingSchema,
  createVenueBookingSchema,
  periodScheduleSchema,
  venuePeriodWindowsSchema,
} from '../src/schemas/booking-periods.js';
import { venueConfigurationSchema } from '../src/schemas/workspace.js';

const everyDay = (open: number, close: number): OpeningRule[] => [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, openMinute: open, closeMinute: close }));
const UUID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('BKP booking modes per category', () => {
  it('BKP-01 venues, catering and transport book the way the request describes; every category has a mode', () => {
    expect(BOOKING_MODES.VENUES).toEqual({ kind: 'PERIOD', periods: ['MORNING', 'LUNCH', 'DINNER', 'FULL_DAY'] });
    expect(BOOKING_MODES.FOOD_CATERING).toEqual({ kind: 'PERIOD', periods: ['MORNING', 'LUNCH', 'DINNER', 'FULL_PACKAGE'] });
    expect(BOOKING_MODES.TRANSPORTATION).toMatchObject({ kind: 'DAYS', maxDays: 30 });
    expect(UNBOOKABLE_UNITS.TRANSPORTATION).toEqual(['PER_HOUR']);
    for (const c of PLAN_CATEGORIES) expect(BOOKING_MODES[c], c).toBeDefined();
  });

  it('BKP-02 a whole-day period occupies every part of the day; a part occupies itself; day modes use one slot', () => {
    const food = BOOKING_MODES.FOOD_CATERING;
    expect(slotsForPeriod(food, 'FULL_PACKAGE')).toEqual(['MORNING', 'LUNCH', 'DINNER']);
    expect(slotsForPeriod(food, 'LUNCH')).toEqual(['LUNCH']);
    expect(slotsForPeriod(BOOKING_MODES.TRANSPORTATION, null)).toEqual([DAY_SLOT]);
    expect(slotsForPeriod(BOOKING_MODES.OTHER_SERVICES, null)).toEqual([DAY_SLOT]);
    expect(() => slotsForPeriod(food, 'AFTERNOON')).toThrow(RangeError);
    expect(() => slotsForPeriod(food, null)).toThrow(RangeError);
  });

  it('BKP-03 periodFree follows the slots already taken', () => {
    const food = BOOKING_MODES.FOOD_CATERING;
    expect(periodFree(food, 'FULL_PACKAGE', new Set())).toBe(true);
    expect(periodFree(food, 'FULL_PACKAGE', new Set(['DINNER']))).toBe(false);
    expect(periodFree(food, 'MORNING', new Set(['DINNER']))).toBe(true);
    expect(periodFree(food, 'MORNING', new Set(['MORNING', 'LUNCH', 'DINNER']))).toBe(false);
  });

  it('BKP-04 datesBetween lists whole days inclusively and never runs away', () => {
    expect(datesBetween('2027-02-27', '2027-03-02')).toEqual(['2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02']);
    expect(datesBetween('2027-02-10', '2027-02-10')).toEqual(['2027-02-10']);
    expect(datesBetween('2027-02-10', '2027-02-09')).toEqual([]);
    expect(datesBetween('2027-01-01', '2027-12-31')).toHaveLength(32); // capped just past the 30-day limit
  });

  it('BKP-05 bookingWhenLabel reads the same everywhere (no locale data)', () => {
    expect(bookingWhenLabel('2027-02-06', null, 'DINNER')).toBe('Sat 6 Feb 2027 · Dinner');
    expect(bookingWhenLabel('2027-02-06', '2027-02-06', null)).toBe('Sat 6 Feb 2027');
    expect(bookingWhenLabel('2027-02-27', '2027-03-01', null)).toBe('Sat 27 Feb 2027 – Mon 1 Mar 2027');
  });
});

describe('BKP venue period windows', () => {
  it('BKP-06 a period is clipped to the opening hours; too short or closed is not offered', () => {
    const tz = 'Africa/Addis_Ababa'; // UTC+3
    const r = venuePeriodRange('2027-02-06', [480, 720], tz, everyDay(600, 1380), 120);
    expect(r && [r.start.toISOString(), r.end.toISOString()]).toEqual(['2027-02-06T07:00:00.000Z', '2027-02-06T09:00:00.000Z']);
    expect(venuePeriodRange('2027-02-06', [480, 720], tz, everyDay(660, 1380), 120)).toBeNull(); // only 1 h left
    expect(venuePeriodRange('2027-02-06', [480, 720], tz, [], 120)).toBeNull(); // closed that day
    const late = venuePeriodRange('2027-02-06', [1080, 1500], tz, everyDay(480, 1560), 120);
    expect(late && late.end.toISOString()).toBe('2027-02-06T22:00:00.000Z'); // past midnight is allowed
  });

  it('BKP-07 a period boundary inside a DST gap is not guessed', () => {
    // Europe/London skips 01:00–02:00 on 2027-03-28.
    expect(venuePeriodRange('2027-03-28', [60, 300], 'Europe/London', everyDay(0, 1440), 60)).toBeNull();
  });

  it('BKP-08 evaluatePeriod: capacity, notice, horizon, conflicts and closures; touching periods do not conflict', () => {
    const range = { start: new Date('2027-02-06T12:00:00Z'), end: new Date('2027-02-06T16:00:00Z') };
    const policy = { leadTimeMinutes: 2880, horizonDays: 540, maxGuests: 100 };
    const now = new Date('2027-02-01T00:00:00Z');
    expect(evaluatePeriod({ range, policy, busy: [], now, guestCount: 80 })).toEqual({ available: true, issues: [] });
    expect(evaluatePeriod({ range, policy, busy: [], now, guestCount: null }).available).toBe(true);
    expect(evaluatePeriod({ range, policy, busy: [], now, guestCount: 101 }).issues).toEqual(['OVER_CAPACITY']);
    expect(evaluatePeriod({ range, policy, busy: [], now: new Date('2027-02-05T00:00:00Z'), guestCount: 1 }).issues).toEqual(['TOO_SOON']);
    expect(evaluatePeriod({ range, policy: { ...policy, horizonDays: 2 }, busy: [], now, guestCount: 1 }).issues).toEqual(['TOO_FAR']);
    const morning = { start: new Date('2027-02-06T08:00:00Z'), end: new Date('2027-02-06T12:00:00Z'), kind: 'BOOKED' as const };
    expect(evaluatePeriod({ range, policy, busy: [morning], now, guestCount: 1 }).available).toBe(true);
    const overlap = { ...morning, end: new Date('2027-02-06T12:30:00Z') };
    expect(evaluatePeriod({ range, policy, busy: [overlap], now, guestCount: 1 }).issues).toEqual(['CONFLICT']);
    expect(evaluatePeriod({ range, policy, busy: [{ ...overlap, kind: 'BLACKOUT' }], now, guestCount: 1 }).issues).toEqual(['BLACKOUT']);
  });
});

describe('BKP schemas', () => {
  it('BKP-09 booking inputs are strict: no client price, known periods only', () => {
    const venue = { venueId: UUID, date: '2027-02-06', period: 'DINNER', guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: 100 };
    expect(createVenueBookingSchema.safeParse(venue).success).toBe(true);
    expect(createVenueBookingSchema.safeParse({ ...venue, totalMinor: 1 }).success).toBe(false);
    expect(createVenueBookingSchema.safeParse({ ...venue, period: 'NOON' }).success).toBe(false);
    expect(createVenueBookingSchema.safeParse({ ...venue, startTime: '18:00' }).success).toBe(false);
    const vendor = { vendorSlug: 'ride-co', optionSlug: 'sedan', packageId: UUID, date: '2027-02-06', endDate: '2027-02-08', expectedTotalMinor: 1 };
    expect(createVendorBookingSchema.safeParse(vendor).success).toBe(true);
    expect(createVendorBookingSchema.safeParse({ ...vendor, quantities: { days: 3 } }).success).toBe(true);
    expect(createVendorBookingSchema.safeParse({ ...vendor, quantities: { minutes: 3 } }).success).toBe(false);
  });

  it('BKP-10 plan items accept the simple period schedule and still read older time-based ones', () => {
    expect(periodScheduleSchema.safeParse({ date: '2027-02-06', period: 'LUNCH', guestCount: 50 }).success).toBe(true);
    expect(venueConfigurationSchema.parse({ schedule: { date: '2027-02-06', period: 'LUNCH', guestCount: 50 } }).schedule).toMatchObject({ period: 'LUNCH' });
    expect(venueConfigurationSchema.parse({ schedule: { date: '2027-02-06', startTime: '10:00', endTime: '14:00', guestCount: 50 } }).schedule).toMatchObject({ startTime: '10:00' });
  });

  it('BKP-11 supplier period windows must end after they start', () => {
    const w = { MORNING: [480, 720], LUNCH: null, DINNER: [1080, 1380], FULL_DAY: [480, 1380] };
    expect(venuePeriodWindowsSchema.safeParse(w).success).toBe(true);
    expect(venuePeriodWindowsSchema.safeParse({ ...w, MORNING: [720, 480] }).success).toBe(false);
    expect(venuePeriodWindowsSchema.safeParse({ ...w, BRUNCH: [600, 700] }).success).toBe(false);
  });
});

describe('BKP packages and routes', () => {
  it('BKP-12 vehicles never offer (or start from) an hourly price; other categories keep theirs', () => {
    const packages = [{ id: 'h', unit: 'PER_HOUR' }, { id: 't', unit: 'PER_TRIP' }, { id: 'd', unit: 'PER_DAY' }];
    expect(bookablePackages('TRANSPORTATION', packages).map((p) => p.id)).toEqual(['t', 'd']);
    expect(bookablePackages('PHOTOGRAPHY_MEDIA', packages).map((p) => p.id)).toEqual(['h', 't', 'd']);
  });

  it('BKP-13 booking and supplier routes encode every path segment', () => {
    const odd = 'a/b?c';
    const e = encodeURIComponent(odd);
    expect(ROUTES.venues.periods(odd)).toBe(`/venues/${e}/periods`);
    expect(ROUTES.vendors.optionAvailability(odd, odd)).toBe(`/vendors/${e}/options/${e}/availability`);
    const { cancelVenue, cancelVendor, cancelFlight, ...paths } = ROUTES.instantBookings;
    expect(paths).toEqual({ venue: '/bookings/venue', vendor: '/bookings/vendor', vendorMine: '/bookings/vendor', flight: '/bookings/flight' });
    expect(cancelVenue(odd)).toBe(`/bookings/venue/${e}/cancel`);
    expect(cancelVendor(odd)).toBe(`/bookings/vendor/${e}/cancel`);
    expect(cancelFlight(odd)).toBe(`/bookings/flight/${e}/cancel`);
    expect(ROUTES.venues.calendar(odd)).toBe(`/venues/${e}/calendar`);
    const org = `/organizations/${e}`;
    expect(ROUTES.supplier.availability(odd)).toBe(`${org}/availability`);
    expect(ROUTES.supplier.venuePeriods(odd, odd)).toBe(`${org}/venues/${e}/periods`);
    expect(ROUTES.supplier.venueBlocked(odd, odd)).toBe(`${org}/venues/${e}/blocked-dates`);
    expect(ROUTES.supplier.venueBlockedDate(odd, odd, odd)).toBe(`${org}/venues/${e}/blocked-dates/${e}`);
    expect(ROUTES.supplier.optionPeriods(odd, odd)).toBe(`${org}/options/${e}/periods`);
    expect(ROUTES.supplier.optionBlocked(odd, odd)).toBe(`${org}/options/${e}/blocked-dates`);
    expect(ROUTES.supplier.optionBlockedDate(odd, odd, odd)).toBe(`${org}/options/${e}/blocked-dates/${e}`);
  });
});
