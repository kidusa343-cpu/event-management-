/**
 * Pure availability evaluation used for UX and request validation.
 * It is ADVISORY: the PostgreSQL exclusion constraint on bookings is the source of truth.
 */
import { contains, createTimeRange, durationMinutes, overlaps, withBuffers, type TimeRange } from './time-range.js';
import { addDays, dayOfWeekOfDate, localDateOf, localTimeToUtc, zonedParts } from './zoned-time.js';

export interface OpeningRule {
  dayOfWeek: number;
  openMinute: number;
  /** May exceed 1440 for venues open past midnight (e.g. 1560 = 02:00 next day). */
  closeMinute: number;
}

export interface BookingPolicy {
  slotStepMinutes: number;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  leadTimeMinutes: number;
  horizonDays: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  maxGuests: number;
}

/** BOOKED blocks are stored already expanded by their buffers; BLACKOUT blocks are raw. */
export interface BusyBlock {
  start: Date;
  end: Date;
  kind: 'BOOKED' | 'BLACKOUT';
}

export const AVAILABILITY_ISSUES = [
  'MISALIGNED',
  'TOO_SHORT',
  'TOO_LONG',
  'TOO_SOON',
  'TOO_FAR',
  'OUTSIDE_OPENING_HOURS',
  'CONFLICT',
  'BLACKOUT',
  'OVER_CAPACITY',
] as const;
export type AvailabilityIssue = (typeof AVAILABILITY_ISSUES)[number];

export interface AvailabilityInput {
  range: TimeRange;
  timeZone: string;
  rules: readonly OpeningRule[];
  policy: BookingPolicy;
  busy: readonly BusyBlock[];
  now: Date;
  guestCount: number;
}

export function openingWindowsForDate(date: string, timeZone: string, rules: readonly OpeningRule[]): TimeRange[] {
  const dow = dayOfWeekOfDate(date);
  const windows: TimeRange[] = [];
  for (const r of rules.filter((x) => x.dayOfWeek === dow)) {
    try {
      windows.push(createTimeRange(localTimeToUtc(date, r.openMinute, timeZone), localTimeToUtc(date, r.closeMinute, timeZone)));
    } catch {
      // A window whose boundary falls into a DST gap is skipped rather than guessed.
    }
  }
  return windows;
}

/** Booking block period stored for a confirmed booking (event period + setup/cleanup buffers). */
export function blockPeriod(range: TimeRange, policy: Pick<BookingPolicy, 'bufferBeforeMinutes' | 'bufferAfterMinutes'>): TimeRange {
  return withBuffers(range, policy.bufferBeforeMinutes, policy.bufferAfterMinutes);
}

export function evaluateAvailability(input: AvailabilityInput): { available: boolean; issues: AvailabilityIssue[] } {
  const { range, timeZone, rules, policy, busy, now, guestCount } = input;
  const issues = new Set<AvailabilityIssue>();

  if (!Number.isInteger(guestCount) || guestCount < 1 || guestCount > policy.maxGuests) issues.add('OVER_CAPACITY');

  const startLocal = zonedParts(range.start, timeZone);
  const endLocal = zonedParts(range.end, timeZone);
  if (startLocal.minuteOfDay % policy.slotStepMinutes !== 0 || endLocal.minuteOfDay % policy.slotStepMinutes !== 0) {
    issues.add('MISALIGNED');
  }

  const minutes = durationMinutes(range);
  if (minutes < policy.minDurationMinutes) issues.add('TOO_SHORT');
  if (minutes > policy.maxDurationMinutes) issues.add('TOO_LONG');

  if (range.start.getTime() < now.getTime() + policy.leadTimeMinutes * 60_000) issues.add('TOO_SOON');
  if (range.start.getTime() > now.getTime() + policy.horizonDays * 86_400_000) issues.add('TOO_FAR');

  const startDate = localDateOf(range.start, timeZone);
  const windows = [
    ...openingWindowsForDate(addDays(startDate, -1), timeZone, rules),
    ...openingWindowsForDate(startDate, timeZone, rules),
  ];
  if (!windows.some((w) => contains(w, range))) issues.add('OUTSIDE_OPENING_HOURS');

  const block = blockPeriod(range, policy);
  for (const b of busy) {
    const other = { start: b.start, end: b.end };
    if (b.kind === 'BOOKED' && overlaps(block, other)) issues.add('CONFLICT');
    if (b.kind === 'BLACKOUT' && overlaps(range, other)) issues.add('BLACKOUT');
  }

  const ordered = AVAILABILITY_ISSUES.filter((i) => issues.has(i));
  return { available: ordered.length === 0, issues: ordered };
}

/** A venue's local window for a period, in minutes after midnight [start, end). */
export type PeriodWindows = Partial<Record<string, readonly [number, number]>>;

/**
 * The exact time a venue period covers on a date: the venue's window for that period, clipped to its
 * opening hours that day. Null when the venue is closed then (or what is left is too short to offer).
 */
export function venuePeriodRange(
  date: string,
  window: readonly [number, number],
  timeZone: string,
  rules: readonly OpeningRule[],
  minMinutes: number,
): TimeRange | null {
  let wanted: TimeRange;
  try {
    wanted = createTimeRange(localTimeToUtc(date, window[0], timeZone), localTimeToUtc(date, window[1], timeZone));
  } catch {
    return null; // a boundary in a DST gap is not guessed
  }
  let best: TimeRange | null = null;
  for (const open of openingWindowsForDate(date, timeZone, rules)) {
    const start = open.start > wanted.start ? open.start : wanted.start;
    const end = open.end < wanted.end ? open.end : wanted.end;
    if (end <= start) continue;
    const clipped = { start, end };
    if (!best || durationMinutes(clipped) > durationMinutes(best)) best = clipped;
  }
  return best && durationMinutes(best) >= minMinutes ? best : null;
}

/**
 * Availability of a venue period. Periods are defined by the venue, so the period itself is what is
 * blocked (no extra set-up buffers, no booking-length or step rules); notice, horizon, capacity,
 * closures and existing bookings still apply.
 */
export function evaluatePeriod(input: {
  range: TimeRange;
  policy: Pick<BookingPolicy, 'leadTimeMinutes' | 'horizonDays' | 'maxGuests'>;
  busy: readonly BusyBlock[];
  now: Date;
  guestCount: number | null;
}): { available: boolean; issues: AvailabilityIssue[] } {
  const { range, policy, busy, now, guestCount } = input;
  const issues = new Set<AvailabilityIssue>();
  if (guestCount !== null && (!Number.isInteger(guestCount) || guestCount < 1 || guestCount > policy.maxGuests)) issues.add('OVER_CAPACITY');
  if (range.start.getTime() < now.getTime() + policy.leadTimeMinutes * 60_000) issues.add('TOO_SOON');
  if (range.start.getTime() > now.getTime() + policy.horizonDays * 86_400_000) issues.add('TOO_FAR');
  for (const b of busy) {
    if (!overlaps(range, { start: b.start, end: b.end })) continue;
    issues.add(b.kind === 'BOOKED' ? 'CONFLICT' : 'BLACKOUT');
  }
  const ordered = AVAILABILITY_ISSUES.filter((i) => issues.has(i));
  return { available: ordered.length === 0, issues: ordered };
}
