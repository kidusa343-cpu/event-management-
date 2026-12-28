import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  EXTRA_UNITS,
  LISTING_COUNTRIES,
  LISTING_CURRENCIES,
  LISTING_FORMS,
  MAX_LISTING_PHOTOS,
  MAX_OPTION_PHOTOS,
  MAX_PRICE_MINOR,
  PLAN_CATEGORIES,
  POLICY_SUGGESTIONS,
  PRICE_UNITS,
  ROUTES,
  UNBOOKABLE_UNITS,
  VENDOR_CATEGORIES,
  VENUE_SUGGESTIONS,
  amountToInput,
  businessBookingParamsSchema,
  businessBookingsQuerySchema,
  calendarParamsSchema,
  calendarQuerySchema,
  createListingSchema,
  listingOptionInputSchema,
  listingPhotosSchema,
  parseAmount,
  setCalendarDatesSchema,
  supplierCancelSchema,
  unitsFor,
  updateBusinessProfileSchema,
  updateVendorListingSchema,
  updateVenueListingSchema,
} from '../src/index.js';

const ORG = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';
const photo = (n: number) => `/photos/aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;

/** The first message for `path`, or null when the value is accepted. */
function refusal(schema: z.ZodType, value: unknown, path = ''): string | null {
  const result = schema.safeParse(value);
  if (result.success) return null;
  const issue = result.error.issues.find((i) => i.path.join('.') === path);
  return issue ? issue.message : `no message at "${path}": ${JSON.stringify(result.error.issues.map((i) => [i.path.join('.'), i.message]))}`;
}

describe('BIZ-SH prices as vendors type them', () => {
  it('BIZ-SH-01 reads plain and grouped amounts exactly, never through floating point', () => {
    const typed: [string, number][] = [
      ['0', 0], ['1500', 150_000], ['1500.5', 150_050], ['0.29', 29], ['1.10', 110], [' 42 ', 4_200],
      ['35,000', 3_500_000], ['1,234,567.89', 123_456_789], ['1 250.50', 125_050], ['1\u00a0250', 125_000], ['1\u202f250', 125_000],
      ['999999999999.99', 99_999_999_999_999], ['999,999,999,999.99', 99_999_999_999_999],
    ];
    for (const [text, minor] of typed) expect([text, parseAmount(text)]).toEqual([text, minor]);
  });

  it('BIZ-SH-02 refuses anything that could be read two ways, and anything that is not an amount', () => {
    // "12,50" is twelve and a half in much of Europe: it must never quietly become 1,250.
    for (const text of ['12,50', '1,5', '12,5000', '1,00,000', '1.250', '1.234,50', '1 2', ',500', '5,', '', ' ', '.5', '5.', '-5', '+5', '1e3', 'abc', '10 ETB', '1234567890123', '1,234,567,890,123']) {
      expect([text, parseAmount(text)]).toEqual([text, null]);
    }
  });

  it('BIZ-SH-03 shows a stored price for editing as text that reads back to the same price', () => {
    expect([0, 5, 150_050, 3_500_000, 125_050].map(amountToInput)).toEqual(['0', '0.05', '1500.50', '35000', '1250.50']);
    for (const minor of [0, 1, 9, 10, 99, 100, 101, 110, 12_345, 999_999_999, MAX_PRICE_MINOR]) expect(parseAmount(amountToInput(minor))).toBe(minor);
  });
});

describe('BIZ-SH what each category is asked for', () => {
  it('BIZ-SH-04 every category has a form of its own, with units it can really be booked in', () => {
    expect(Object.keys(LISTING_FORMS).sort()).toEqual([...VENDOR_CATEGORIES].sort());
    for (const category of VENDOR_CATEGORIES) {
      const form = LISTING_FORMS[category];
      expect([category, form.units.length > 0 && form.units.every((u) => PRICE_UNITS.includes(u))]).toEqual([category, true]);
      expect([category, form.extraUnits.every((u) => EXTRA_UNITS.includes(u))]).toEqual([category, true]);
      expect([category, form.units.filter((u) => (UNBOOKABLE_UNITS[category] ?? []).includes(u))]).toEqual([category, []]);
      expect(unitsFor(category)).toEqual(form.units);
    }
    expect(unitsFor('VENUES')).toEqual([]); // a venue has an hourly rate instead of packages
    expect(new Set(VENDOR_CATEGORIES.map((c) => LISTING_FORMS[c].option.name)).size).toBe(VENDOR_CATEGORIES.length);
  });

  it('BIZ-SH-05 every suggestion could be saved as it is', () => {
    const option = { name: 'Any', subtitle: '', description: '', capacity: null, photos: [], active: true, extras: [] };
    for (const category of VENDOR_CATEGORIES) {
      const form = LISTING_FORMS[category];
      const base = { description: '', priceMinor: 100, capacity: null, minQuantity: 1, maxQuantity: null };
      const filled = {
        ...option,
        features: [...form.features],
        specs: form.specs.map((s) => ({ label: s.label, value: s.placeholder })),
        packages: form.units.map((unit) => ({ ...base, name: unit, unit, includes: [...form.includes] })),
        extras: form.extras.map((name) => ({ name, description: '', priceMinor: 100, unit: form.extraUnits[0], maxQuantity: null })),
      };
      expect([category, listingOptionInputSchema.safeParse(filled).error?.issues ?? null]).toEqual([category, null]);
    }
    expect(updateVendorListingSchema.safeParse({ policies: [...POLICY_SUGGESTIONS] }).success).toBe(true);
    expect(updateVenueListingSchema.safeParse({ facilities: [...VENUE_SUGGESTIONS.facilities], accessibility: [...VENUE_SUGGESTIONS.accessibility], bookingConditions: [...VENUE_SUGGESTIONS.conditions] }).success).toBe(true);
  });

  it('BIZ-SH-06 every country comes with a real time zone and a currency listings can use', () => {
    expect(new Set(LISTING_COUNTRIES.map((c) => c.name)).size).toBe(LISTING_COUNTRIES.length);
    for (const { name, timezone, currency } of LISTING_COUNTRIES) {
      expect([name, refusal(createListingSchema, { category: 'TRANSPORTATION', name: 'Ride Co', city: 'Anywhere', country: name, timezone, currency })]).toEqual([name, null]);
    }
    // Every stored amount has two decimals, so a currency without them (JPY, UGX, RWF…) cannot be offered.
    for (const currency of LISTING_CURRENCIES) expect([currency, new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits]).toEqual([currency, 2]);
  });
});

describe('BIZ-SH what a vendor may send', () => {
  it('BIZ-SH-07 the profile: any part alone, real contact details, only web links', () => {
    expect(updateBusinessProfileSchema.parse({ name: '  Ride Co ', contactPhone: ' +251 911-000 000 ' })).toEqual({ name: 'Ride Co', contactPhone: '+251 911-000 000' });
    expect(refusal(updateBusinessProfileSchema, { contactEmail: null, contactPhone: null, website: null, coverUrl: null })).toBeNull();
    expect(refusal(updateBusinessProfileSchema, { website: 'https://ride.example/fleet?x=1' })).toBeNull();
    expect(refusal(updateBusinessProfileSchema, { name: 'A' }, 'name')).toBe('Enter your business name.');
    expect(refusal(updateBusinessProfileSchema, { contactEmail: 'nobody' }, 'contactEmail')).toBe('Enter a valid email address.');
    expect(refusal(updateBusinessProfileSchema, { contactPhone: 'call me' }, 'contactPhone')).toContain('Enter a phone number');
    for (const website of ['javascript:alert(1)', 'ftp://ride.example', 'ride.example']) expect(refusal(updateBusinessProfileSchema, { website }, 'website')).toContain('https://');
    expect(updateBusinessProfileSchema.safeParse({ kind: 'VENUE_OPERATOR' }).success).toBe(false);
  });

  it('BIZ-SH-08 a new listing: one of the ten categories, a known time zone and currency, nothing else', () => {
    const start = { category: 'VENUES', name: 'Garden Hall', city: 'Addis Ababa', country: 'Ethiopia', timezone: 'Africa/Addis_Ababa', currency: 'ETB' };
    for (const category of PLAN_CATEGORIES) expect(refusal(createListingSchema, { ...start, category })).toBeNull();
    expect(refusal(createListingSchema, { ...start, name: ' ' }, 'name')).toBe('Give your listing a name.');
    expect(refusal(createListingSchema, { ...start, city: '' }, 'city')).toBe('Enter the city.');
    expect(refusal(createListingSchema, { ...start, timezone: 'Mars/Base' }, 'timezone')).toBe('Choose a time zone from the list.');
    expect(refusal(createListingSchema, { ...start, currency: 'JPY' }, 'currency')).toBe('Choose a currency from the list.');
    expect(createListingSchema.safeParse({ ...start, status: 'PUBLISHED' }).success).toBe(false);
  });

  it('BIZ-SH-09 lists of short lines: no blanks, no repeats whatever the capitals, no more than fit', () => {
    expect(updateVendorListingSchema.parse({ features: [' Insured ', 'Chauffeur'] })).toEqual({ features: ['Insured', 'Chauffeur'] });
    expect(refusal(updateVendorListingSchema, { features: ['Insured', 'insured'] }, 'features')).toBe('Each line can only be added once.');
    expect(refusal(updateVendorListingSchema, { features: ['  '] }, 'features.0')).toBe('Remove the empty line.');
    expect(refusal(updateVendorListingSchema, { serviceAreas: Array.from({ length: 21 }, (_, i) => `Area ${i}`) }, 'serviceAreas')).toBe('Add up to 20.');
    expect(refusal(updateVendorListingSchema, { workingDays: [] }, 'workingDays')).toBe('Choose at least one day.');
    expect(refusal(updateVendorListingSchema, { workingDays: [1, 1] }, 'workingDays')).toBe('Each day can only be chosen once.');
    expect(refusal(updateVendorListingSchema, { leadTimeDays: 366 }, 'leadTimeDays')).toBe('Use at most 365 days.');
  });

  it('BIZ-SH-10 a venue’s hours, rates, fees and spaces hold together', () => {
    const hours = (dayOfWeek: number, openMinute: number, closeMinute: number) => ({ dayOfWeek, openMinute, closeMinute });
    const rate = { label: 'Weekend', daysOfWeek: [0, 6], startMinute: 0, endMinute: 1440, rateBasisPoints: 12_500 };
    expect(refusal(updateVenueListingSchema, { openingHours: [hours(5, 1080, 1560)], pricingRules: [rate] })).toBeNull(); // Friday 18:00 to 02:00 the next day
    expect(refusal(updateVenueListingSchema, { openingHours: [hours(5, 1080, 1080)] }, 'openingHours.0.closeMinute')).toBe('Closing time must be after opening time.');
    expect(refusal(updateVenueListingSchema, { openingHours: [] }, 'openingHours')).toBe('Open on at least one day.');
    expect(refusal(updateVenueListingSchema, { openingHours: [hours(5, 0, 60), hours(5, 120, 180)] }, 'openingHours')).toBe('Each day can only be set once.');
    expect(refusal(updateVenueListingSchema, { pricingRules: [{ ...rate, startMinute: 600, endMinute: 600 }] }, 'pricingRules.0.endMinute')).toBe('The end time must be after the start time.');
    expect(refusal(updateVenueListingSchema, { pricingRules: [{ ...rate, rateBasisPoints: 999 }] }, 'pricingRules.0.rateBasisPoints')).toBe('Use at least 10%.');
    expect(refusal(updateVenueListingSchema, { fees: [{ kind: 'FIXED', label: 'Cleaning', amountMinor: 50_000 }, { kind: 'PERCENT', label: 'Service', basisPoints: 1_000 }] })).toBeNull();
    expect(refusal(updateVenueListingSchema, { fees: [{ kind: 'PERCENT', label: 'Service', basisPoints: 10_001 }] }, 'fees.0.basisPoints')).toBe('Use at most 100%.');
    expect(updateVenueListingSchema.safeParse({ fees: [{ kind: 'FIXED', label: 'Both', amountMinor: 1, basisPoints: 1 }] }).success).toBe(false);
    expect(refusal(updateVenueListingSchema, { spaces: [{ name: 'Hall', setting: 'INDOOR', areaSqm: 0, capacityBanquet: null, capacityStanding: null, capacityTheatre: null }] }, 'spaces.0.areaSqm')).toBe('Enter the floor area.');
    expect(refusal(updateVenueListingSchema, { hourlyRateMinor: 12.5 }, 'hourlyRateMinor')).toBe('Enter an exact amount.');
  });

  it('BIZ-SH-11 an option: at least one exact price, limits that make sense, names of their own', () => {
    const pack = { name: 'Full day', description: '', priceMinor: 1_400_000, unit: 'PER_DAY', capacity: null, minQuantity: 1, maxQuantity: null, includes: ['Driver'] };
    const extra = { name: 'Extra stop', description: '', priceMinor: 50_000, unit: 'PER_ITEM', maxQuantity: null };
    const option = { name: 'Audi RS 6', subtitle: '', description: '', capacity: 4, features: [], specs: [], photos: [], active: true, packages: [pack], extras: [extra] };
    const check = (over: object, path = '') => refusal(listingOptionInputSchema, { ...option, ...over }, path);
    expect(check({})).toBeNull();
    expect(check({ packages: [{ ...pack, id: ID, maxQuantity: 1 }] })).toBeNull();
    expect(check({ packages: [] }, 'packages')).toBe('Add at least one price.');
    expect(check({ packages: [pack, { ...pack, name: 'FULL DAY' }] }, 'packages')).toBe('Give each package its own name.');
    expect(check({ extras: [extra, extra] }, 'extras')).toBe('Give each additional service its own name.');
    expect(check({ packages: [{ ...pack, priceMinor: 0 }] }, 'packages.0.priceMinor')).toBe('Enter the price.');
    expect(check({ packages: [{ ...pack, priceMinor: Number.NaN }] }, 'packages.0.priceMinor')).toBe('Enter an amount, for example 1500 or 1500.50.');
    expect(check({ packages: [{ ...pack, priceMinor: MAX_PRICE_MINOR + 1 }] }, 'packages.0.priceMinor')).toBe('That price is too high.');
    expect(check({ packages: [{ ...pack, minQuantity: 5, maxQuantity: 2 }] }, 'packages.0.maxQuantity')).toBe('The most cannot be less than the least.');
    expect(check({ specs: [{ label: 'Seats', value: '' }] }, 'specs.0.value')).toBe('Fill in this detail.');
    expect(listingOptionInputSchema.safeParse({ ...option, slug: 'mine' }).success).toBe(false);
  });

  it('BIZ-SH-12 photos: each one once, and only as many as fit', () => {
    const photos = (n: number) => Array.from({ length: n }, (_, i) => ({ url: photo(i), alt: '' }));
    expect(refusal(listingPhotosSchema, { photos: photos(MAX_LISTING_PHOTOS) })).toBeNull();
    expect(refusal(listingPhotosSchema, { photos: photos(MAX_LISTING_PHOTOS + 1) }, 'photos')).toBe('Add up to 20 photos.');
    expect(refusal(listingPhotosSchema, { photos: [...photos(1), ...photos(1)] }, 'photos')).toBe('Each photo can only be added once.');
    expect(refusal(listingOptionInputSchema, { photos: photos(MAX_OPTION_PHOTOS + 1) }, 'photos')).toBe('Add up to 12 photos.');
  });

  it('BIZ-SH-13 calendars and bookings: known targets, real months and dates, a reason to cancel', () => {
    for (const target of ['venue', 'listing', 'option']) expect(refusal(calendarParamsSchema, { orgId: ORG, target, id: ID })).toBeNull();
    expect(calendarParamsSchema.safeParse({ orgId: ORG, target: 'business', id: ID }).success).toBe(false);
    expect(calendarQuerySchema.parse({})).toEqual({});
    for (const month of ['2027-13', '2027-00', '27-01', '2027-1']) expect(refusal(calendarQuerySchema, { month }, 'month')).toBe('Month must be YYYY-MM');
    expect(refusal(setCalendarDatesSchema, { dates: [], available: false }, 'dates')).toBe('Choose at least one date.');
    expect(refusal(setCalendarDatesSchema, { dates: Array.from({ length: 63 }, () => '2027-01-01'), available: true }, 'dates')).toBe('Choose up to 62 dates at a time.');
    expect(setCalendarDatesSchema.safeParse({ dates: ['2027-02-30'], available: true }).success).toBe(false);
    expect(businessBookingsQuerySchema.parse({})).toEqual({ bucket: 'confirmed', limit: 60 });
    expect(businessBookingsQuerySchema.parse({ bucket: 'new', limit: '5' })).toEqual({ bucket: 'new', limit: 5 });
    expect(businessBookingsQuerySchema.safeParse({ limit: '301' }).success).toBe(false);
    expect(businessBookingParamsSchema.safeParse({ orgId: ORG, source: 'EVENT', id: ID }).success).toBe(false);
    expect(refusal(supplierCancelSchema, { reason: ' no ' }, 'reason')).toBe('Tell the customer why, in a few words.');
  });
});

describe('BIZ-SH addresses of the vendor website’s API', () => {
  it('BIZ-SH-14 every address stays inside its own business, whatever the ids contain', () => {
    const HOSTILE = '../x/../y?z=1#f';
    const own = `/organizations/${encodeURIComponent(HOSTILE)}`;
    const { calendar, calendarDates, booking, cancelBooking, ...plain } = ROUTES.business;
    const all = [
      ...Object.values(plain as Record<string, (...ids: string[]) => string>).map((build) => build(HOSTILE, HOSTILE, HOSTILE)),
      calendar(HOSTILE, 'option', HOSTILE), calendarDates(HOSTILE, 'venue', HOSTILE), booking(HOSTILE, 'REQUEST', HOSTILE), cancelBooking(HOSTILE, 'VENDOR', HOSTILE),
    ];
    for (const path of all) {
      expect([path, path.startsWith(`${own}/`), /[?#]/.test(path), path.split('/').includes('..')]).toEqual([path, true, false, false]);
    }
    expect(ROUTES.photos.item(HOSTILE)).toBe(`/photos/${encodeURIComponent(HOSTILE)}`);
    expect(ROUTES.business.option(ORG, ID, ORG)).toBe(`/organizations/${ORG}/listings/${ID}/options/${ORG}`);
    expect(ROUTES.business.calendarDates(ORG, 'listing', ID)).toBe(`/organizations/${ORG}/calendar/listing/${ID}/dates`);
  });
});
