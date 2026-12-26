/**
 * Simple booking periods (no start/end times, no 30-minute slots). Each plan category books the way
 * its suppliers actually work:
 *  - venues and caterers by date + service period (Full Day / Full Package covers the whole day);
 *  - entertainment, activities and photography by date + part of the day;
 *  - vehicles, rentals and rooms by whole days (a date range, one day at least);
 *  - decoration and other services by date.
 * Availability is per listing option: booking one vehicle never blocks the supplier's other vehicles.
 */
import { addDays } from '../domain/zoned-time.js';
import type { PlanCategory } from './workspace.js';

export const BOOKING_PERIODS = ['MORNING', 'LUNCH', 'AFTERNOON', 'DINNER', 'EVENING', 'FULL_DAY', 'FULL_PACKAGE'] as const;
export type BookingPeriod = (typeof BOOKING_PERIODS)[number];

export const BOOKING_PERIOD_LABELS: Readonly<Record<BookingPeriod, string>> = {
  MORNING: 'Morning',
  LUNCH: 'Lunch',
  AFTERNOON: 'Afternoon',
  DINNER: 'Dinner',
  EVENING: 'Evening',
  FULL_DAY: 'Full Day',
  FULL_PACKAGE: 'Full Package',
};

/** Periods that take the whole day: they occupy every other period of their category. */
export const WHOLE_DAY_PERIODS: ReadonlySet<BookingPeriod> = new Set(['FULL_DAY', 'FULL_PACKAGE']);

export type BookingMode =
  | { kind: 'PERIOD'; periods: readonly BookingPeriod[] }
  /** A date range of whole days (vehicles, equipment, rooms); one day at least. */
  | { kind: 'DAYS'; maxDays: number; rangeLabel: { start: string; end: string } }
  /** One date, the whole day. */
  | { kind: 'DATE' };

export const MAX_BOOKING_DAYS = 30;

export const BOOKING_MODES: Readonly<Record<PlanCategory, BookingMode>> = {
  VENUES: { kind: 'PERIOD', periods: ['MORNING', 'LUNCH', 'DINNER', 'FULL_DAY'] },
  FOOD_CATERING: { kind: 'PERIOD', periods: ['MORNING', 'LUNCH', 'DINNER', 'FULL_PACKAGE'] },
  TRANSPORTATION: { kind: 'DAYS', maxDays: MAX_BOOKING_DAYS, rangeLabel: { start: 'First hire day', end: 'Last hire day' } },
  DECORATION_SETUP: { kind: 'DATE' },
  PHOTOGRAPHY_MEDIA: { kind: 'PERIOD', periods: ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'] },
  RENTALS_EQUIPMENT: { kind: 'DAYS', maxDays: MAX_BOOKING_DAYS, rangeLabel: { start: 'First day', end: 'Last day' } },
  ACCOMMODATION: { kind: 'DAYS', maxDays: MAX_BOOKING_DAYS, rangeLabel: { start: 'First night', end: 'Last night' } },
  ENTERTAINMENT: { kind: 'PERIOD', periods: ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'] },
  ACTIVITIES_EXPERIENCES: { kind: 'PERIOD', periods: ['MORNING', 'AFTERNOON', 'EVENING', 'FULL_DAY'] },
  OTHER_SERVICES: { kind: 'DATE' },
};

/** Price units that cannot be booked in a category (vehicles are hired by the day, never by the hour). */
export const UNBOOKABLE_UNITS: Readonly<Partial<Record<PlanCategory, readonly string[]>>> = {
  TRANSPORTATION: ['PER_HOUR'],
};

/** The packages that can be booked in a category — the only ones offered or used for "from" prices. */
export function bookablePackages<T extends { unit: string }>(category: PlanCategory, packages: readonly T[]): T[] {
  const refused = UNBOOKABLE_UNITS[category] ?? [];
  return packages.filter((p) => !refused.includes(p.unit));
}

/** Local window of each venue period, in minutes after midnight (end exclusive). Venues may override. */
export const DEFAULT_VENUE_PERIOD_WINDOWS: Readonly<Record<'MORNING' | 'LUNCH' | 'DINNER' | 'FULL_DAY', readonly [number, number]>> = {
  MORNING: [8 * 60, 12 * 60],
  LUNCH: [12 * 60, 16 * 60],
  DINNER: [18 * 60, 23 * 60],
  FULL_DAY: [8 * 60, 23 * 60],
};

/** A clipped period shorter than this is not offered (a venue that opens at 11:00 has no Morning). */
export const MIN_PERIOD_MINUTES = 120;

/** Slot key used for whole-day bookings in DAYS and DATE modes. */
export const DAY_SLOT = 'DAY';

/**
 * The slots one booking occupies on its date: a part of the day occupies itself; a whole-day period
 * occupies every period of the category, so it conflicts with any part already taken (and the
 * reverse), which a unique (option, date, slot) index enforces in the database.
 */
export function slotsForPeriod(mode: BookingMode, period: BookingPeriod | null): string[] {
  if (mode.kind !== 'PERIOD') return [DAY_SLOT];
  if (!period || !mode.periods.includes(period)) throw new RangeError('Period not offered in this category');
  return WHOLE_DAY_PERIODS.has(period) ? mode.periods.filter((p) => !WHOLE_DAY_PERIODS.has(p)) : [period];
}

/** Every date from `start` to `end` inclusive (YYYY-MM-DD). */
export function datesBetween(start: string, end: string): string[] {
  if (end < start) return [];
  const out: string[] = [];
  for (let d = start; d <= end && out.length <= MAX_BOOKING_DAYS + 1; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Whether a period is still free given the slots already taken on that date. */
export function periodFree(mode: BookingMode, period: BookingPeriod, taken: ReadonlySet<string>): boolean {
  return slotsForPeriod(mode, period).every((s) => !taken.has(s));
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
/** "Sat 6 Feb 2027" — built by hand so server and browser always agree (no locale data involved). */
function fmtDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** When a booking takes place, in words: "Sat 20 Mar 2027 · Dinner" or "Sat 20 Mar 2027 – Mon 22 Mar 2027". */
export function bookingWhenLabel(startDate: string, endDate: string | null, period: BookingPeriod | null): string {
  const days = endDate && endDate !== startDate ? `${fmtDay(startDate)} – ${fmtDay(endDate)}` : fmtDay(startDate);
  return period ? `${days} · ${BOOKING_PERIOD_LABELS[period]}` : days;
}
