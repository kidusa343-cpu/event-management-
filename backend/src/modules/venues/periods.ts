import {
  BOOKING_MODES,
  BOOKING_PERIOD_LABELS,
  DEFAULT_VENUE_PERIOD_WINDOWS,
  MIN_PERIOD_MINUTES,
  addDays,
  calculateQuote,
  localDateOf,
  evaluatePeriod,
  venuePeriodRange,
  type AvailabilityIssue,
  type BookingPeriod,
  type BusyBlock,
  type OptionDay,
  type Quote,
  type TimeRange,
  type VenueCalendar,
  type VenuePeriod,
} from '@event-platform/shared';
import { z } from 'zod';
import { Errors } from '../../lib/errors.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { loadBusyBlocks } from './scheduling.js';
import { toPolicy, toPricing, type SchedulingVenue } from './venue.mapper.js';

type Db = PrismaClient | Prisma.TransactionClient;
export type VenuePeriodKey = 'MORNING' | 'LUNCH' | 'DINNER' | 'FULL_DAY';
export const VENUE_PERIODS = BOOKING_MODES.VENUES.kind === 'PERIOD' ? (BOOKING_MODES.VENUES.periods as readonly VenuePeriodKey[]) : [];

const storedWindows = z
  .record(z.string(), z.tuple([z.number().int(), z.number().int()]).nullable())
  .nullable()
  .catch(null);

/** The venue's own window for each period (null = not offered); platform defaults where it set none. */
export function venueWindows(venue: { periodWindows: Prisma.JsonValue | null }): Record<VenuePeriodKey, readonly [number, number] | null> {
  const own = storedWindows.parse(venue.periodWindows ?? null) ?? {};
  return Object.fromEntries(
    VENUE_PERIODS.map((p) => [p, p in own ? (own[p] ?? null) : DEFAULT_VENUE_PERIOD_WINDOWS[p]]),
  ) as Record<VenuePeriodKey, readonly [number, number] | null>;
}

export const isVenuePeriod = (p: BookingPeriod): p is VenuePeriodKey => (VENUE_PERIODS as readonly string[]).includes(p);

export interface PeriodEvaluation {
  period: VenuePeriodKey;
  range: TimeRange | null;
  available: boolean;
  issues: AvailabilityIssue[];
  quote: Quote | null;
}

/** Bookings and closures from the start of the first of these ranges to the end of the last. */
async function busyDuring(db: Db, venueId: string, ranges: readonly (TimeRange | null)[]): Promise<BusyBlock[]> {
  const all = ranges.filter((r): r is TimeRange => r !== null);
  if (all.length === 0) return [];
  return loadBusyBlocks(db, venueId, new Date(Math.min(...all.map((r) => r.start.getTime()))), new Date(Math.max(...all.map((r) => r.end.getTime()))));
}

/** The window of one period on a date, or null when the venue does not offer it then. */
function periodRange(venue: SchedulingVenue, date: string, period: VenuePeriodKey): TimeRange | null {
  const window = venueWindows(venue)[period];
  return window ? venuePeriodRange(date, window, venue.timezone, venue.openingHours, MIN_PERIOD_MINUTES) : null;
}

function evaluate(venue: SchedulingVenue, period: VenuePeriodKey, range: TimeRange | null, busy: BusyBlock[], guestCount: number | null, now: Date): PeriodEvaluation {
  if (!range) return { period, range: null, available: false, issues: ['OUTSIDE_OPENING_HOURS'], quote: null };
  const { available, issues } = evaluatePeriod({ range, policy: toPolicy(venue), busy, now, guestCount });
  return { period, range, available, issues, quote: calculateQuote(toPricing(venue), range, venue.timezone, venue.slotStepMinutes) };
}

/** Exact window, availability and the venue's own price of one period on a date. */
export async function evaluateVenuePeriod(
  db: Db,
  venue: SchedulingVenue,
  date: string,
  period: VenuePeriodKey,
  guestCount: number | null,
  now: Date,
): Promise<PeriodEvaluation> {
  const range = periodRange(venue, date, period);
  return evaluate(venue, period, range, range ? await loadBusyBlocks(db, venue.id, range.start, range.end) : [], guestCount, now);
}

/** Every period of one date; what is already taken is loaded once for all of them. */
export async function venuePeriodsForDate(
  db: Db,
  venue: SchedulingVenue,
  date: string,
  guestCount: number | null,
  now: Date,
): Promise<VenuePeriod[]> {
  const ranges = VENUE_PERIODS.map((period) => periodRange(venue, date, period));
  const busy = await busyDuring(db, venue.id, ranges);
  const out: VenuePeriod[] = [];
  for (const [i, period] of VENUE_PERIODS.entries()) {
    const e = evaluate(venue, period, ranges[i]!, busy, guestCount, now);
    out.push({
      period,
      label: BOOKING_PERIOD_LABELS[period],
      startsAt: e.range?.start.toISOString() ?? null,
      endsAt: e.range?.end.toISOString() ?? null,
      available: e.available,
      issues: e.issues,
      quote: e.quote,
    });
  }
  return out;
}

export function requireVenuePeriod(period: BookingPeriod): VenuePeriodKey {
  if (!isVenuePeriod(period)) throw Errors.validation([{ path: 'period', message: 'Venues are booked for Morning, Lunch, Dinner or a Full Day.' }]);
  return period;
}

/** How many days one venue calendar response covers. */
export const VENUE_CALENDAR_DAYS = 62;

/**
 * Which dates — and which of the venue's offered periods — can still be booked, for a run of days.
 * Busy blocks (confirmed bookings and closures) are loaded once for the whole range, so the calendar
 * reflects every booking and cancellation the moment it is read.
 */
export async function venueCalendar(db: Db, venue: SchedulingVenue, from: string, days: number, now: Date): Promise<VenueCalendar> {
  const today = localDateOf(now, venue.timezone);
  const windows = venueWindows(venue);
  const offered = VENUE_PERIODS.filter((p) => windows[p] !== null);
  const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
  const ranges = dates.map((date) =>
    offered.map((p) => ({ period: p, range: venuePeriodRange(date, windows[p]!, venue.timezone, venue.openingHours, MIN_PERIOD_MINUTES) })),
  );
  const busy = await busyDuring(db, venue.id, ranges.flat().map((r) => r.range));
  const policy = toPolicy(venue);

  const out: OptionDay[] = dates.map((date, i) => {
    const none = (status: OptionDay['status']): OptionDay => ({ date, status, freePeriods: [] });
    if (date < today) return none('PAST');
    const open = ranges[i]!.filter((r): r is { period: VenuePeriodKey; range: TimeRange } => r.range !== null);
    if (open.length === 0) return none('CLOSED');
    const results = open.map((r) => ({ period: r.period, ...evaluatePeriod({ range: r.range, policy, busy, now, guestCount: null }) }));
    const free = results.filter((r) => r.available).map((r) => r.period);
    const booked = results.some((r) => r.issues.includes('CONFLICT'));
    if (free.length) return { date, status: booked ? 'PARTLY_BOOKED' : 'AVAILABLE', freePeriods: free };
    if (booked) return none('BOOKED');
    if (results.every((r) => r.issues.includes('TOO_SOON') || r.issues.includes('TOO_FAR'))) return none('TOO_SOON');
    return none('CLOSED');
  });
  return { today, timezone: venue.timezone, periods: offered, days: out };
}
