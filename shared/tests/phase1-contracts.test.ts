import { describe, expect, it } from 'vitest';
import {
  IDEMPOTENCY_KEY_RE,
  ROUTES,
  createBookingRequestSchema,
  declineRequestSchema,
  localDateSchema,
  quoteRequestSchema,
  venueSearchQuerySchema,
} from '../src/index.js';
import { calculateQuote, formatDuration, type VenuePricing } from '../src/domain/pricing.js';
import { InvalidLocalTimeError, formatMinuteOfDay, isValidTimeZone, localDateOf, localTimeToUtc, rangeFromLocal } from '../src/domain/zoned-time.js';

const ID = '3b9f3f7e-8a8e-4c55-9d0c-0d6f2f8f1a01';
const ODD = 'a/b c';

describe('API-P1 route builders encode path parameters', () => {
  it('builds every Phase 1 route with encoded ids', () => {
    expect(ROUTES.venues.bySlug(ODD)).toBe('/venues/a%2Fb%20c');
    expect(ROUTES.venues.availability(ID)).toBe(`/venues/${ID}/availability`);
    expect(ROUTES.venues.quote(ODD)).toBe('/venues/a%2Fb%20c/quote');
    expect(ROUTES.selections.item(ODD)).toBe('/me/selections/a%2Fb%20c');
    expect(ROUTES.bookingRequests.item(ID)).toBe(`/booking-requests/${ID}`);
    expect(ROUTES.bookingRequests.withdraw(ODD)).toBe('/booking-requests/a%2Fb%20c/withdraw');
    expect(ROUTES.events.item(ODD)).toBe('/events/a%2Fb%20c');
    expect(ROUTES.manage.bookingRequests(ODD)).toBe('/organizations/a%2Fb%20c/booking-requests');
    expect(ROUTES.manage.accept(ODD, ID)).toBe(`/organizations/a%2Fb%20c/booking-requests/${ID}/accept`);
    expect(ROUTES.manage.decline(ID, ODD)).toBe(`/organizations/${ID}/booking-requests/a%2Fb%20c/decline`);
  });
});

describe('SCH-P1 venue and booking schemas', () => {
  it('local dates must exist on the calendar', () => {
    expect(localDateSchema.safeParse('2027-02-28').success).toBe(true);
    expect(localDateSchema.safeParse('2028-02-29').success).toBe(true);
    expect(localDateSchema.safeParse('2027-02-29').success).toBe(false);
    expect(localDateSchema.safeParse('2027-2-1').success).toBe(false);
  });

  it('search query coerces numbers, parses booleans, defaults the limit and rejects unknown keys', () => {
    expect(venueSearchQuerySchema.parse({ guests: '120', featured: 'true' })).toEqual({ guests: 120, featured: true, limit: 12 });
    expect(venueSearchQuerySchema.parse({ featured: 'false', limit: '50' })).toEqual({ featured: false, limit: 50 });
    expect(venueSearchQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
    expect(venueSearchQuerySchema.safeParse({ category: 'CASTLE' }).success).toBe(false);
    expect(venueSearchQuerySchema.safeParse({ sort: 'price' }).success).toBe(false);
  });

  it('quote requests accept HH:MM in 24-hour time only', () => {
    const ok = { date: '2027-02-06', startTime: '16:00', endTime: '20:00', guestCount: '120' };
    expect(quoteRequestSchema.parse(ok).guestCount).toBe(120);
    expect(quoteRequestSchema.safeParse({ ...ok, startTime: '24:00' }).success).toBe(false);
    expect(quoteRequestSchema.safeParse({ ...ok, guestCount: 0 }).success).toBe(false);
  });

  it('booking requests never accept client prices (strict) and carry only the reviewed total', () => {
    const base = { venueId: ID, date: '2027-02-06', startTime: '16:00', endTime: '20:00', guestCount: 10, eventType: 'GALA', expectedTotalMinor: 100 };
    expect(createBookingRequestSchema.safeParse(base).success).toBe(true);
    expect(createBookingRequestSchema.safeParse({ ...base, totalMinor: 1 }).success).toBe(false);
    expect(createBookingRequestSchema.safeParse({ ...base, expectedTotalMinor: -1 }).success).toBe(false);
    expect(createBookingRequestSchema.safeParse({ ...base, notes: 'x'.repeat(2001) }).success).toBe(false);
  });

  it('idempotency keys and decline reasons are constrained', () => {
    expect(IDEMPOTENCY_KEY_RE.test('abcdefghijklmnop')).toBe(true);
    expect(IDEMPOTENCY_KEY_RE.test('short')).toBe(false);
    expect(IDEMPOTENCY_KEY_RE.test('has spaces in it here')).toBe(false);
    expect(declineRequestSchema.parse({ reason: '  Private event  ' })).toEqual({ reason: 'Private event' });
    expect(declineRequestSchema.safeParse({ reason: 'x'.repeat(501) }).success).toBe(false);
  });
});

describe('TIME-P1 zoned time helpers', () => {
  it('validates time zones and derives local dates', () => {
    expect(isValidTimeZone('Europe/Vienna')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(localDateOf(new Date('2027-02-06T23:30:00Z'), 'Europe/Vienna')).toBe('2027-02-07');
    expect(formatMinuteOfDay(1560)).toBe('02:00');
  });

  it('rejects out-of-range minutes of day', () => {
    for (const bad of [-1, 2881, 1.5]) expect(() => localTimeToUtc('2027-02-06', bad, 'UTC')).toThrow(InvalidLocalTimeError);
  });
});

describe('PRC-P1 pricing guards and formatting', () => {
  const pricing: VenuePricing = { currency: 'USD', hourlyRateMinor: 40_000, rules: [], fees: [], taxBasisPoints: 0, depositBasisPoints: 0 };
  const range = rangeFromLocal('2027-06-02', '10:00', '12:00', 'UTC');

  it('rejects invalid currency and negative rates', () => {
    expect(() => calculateQuote({ ...pricing, currency: 'usd' }, range, 'UTC', 30)).toThrow(/ISO-4217/);
    expect(() => calculateQuote({ ...pricing, hourlyRateMinor: -1 }, range, 'UTC', 30)).toThrow(/non-negative/);
  });

  it('keeps the highest applicable rule regardless of rule order', () => {
    const rules = [
      { label: 'Peak', daysOfWeek: [3], startMinute: 600, endMinute: 720, rateBasisPoints: 15_000 },
      { label: 'Morning', daysOfWeek: [3], startMinute: 600, endMinute: 720, rateBasisPoints: 12_000 },
    ];
    expect(calculateQuote({ ...pricing, rules }, range, 'UTC', 30).segments).toEqual([
      { label: 'Peak', minutes: 120, rateBasisPoints: 15_000, amountMinor: 120_000 },
    ]);
  });

  it('formats durations', () => {
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(330)).toBe('5 h 30 min');
  });
});
