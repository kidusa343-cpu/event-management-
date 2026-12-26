/**
 * Venue-local wall time ⇄ UTC instants using the platform Intl time-zone database.
 * Venues store an IANA time zone; customers pick local dates and times.
 */
import { createTimeRange, type TimeRange } from './time-range.js';

export class InvalidLocalTimeError extends Error {
  override readonly name = 'InvalidLocalTimeError';
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  /** 0 = Sunday … 6 = Saturday */
  dayOfWeek: number;
  minuteOfDay: number;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'short',
      });
    } catch {
      throw new InvalidLocalTimeError(`Unknown time zone: ${timeZone}`);
    }
    formatters.set(timeZone, f);
  }
  return f;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    formatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts: Record<string, string> = {};
  for (const p of formatter(timeZone).formatToParts(date)) parts[p.type] = p.value;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    dayOfWeek: WEEKDAYS[parts.weekday ?? ''] ?? 0,
    minuteOfDay: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function formatLocalDate(p: Pick<ZonedParts, 'year' | 'month' | 'day'>): string {
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

export function localDateOf(date: Date, timeZone: string): string {
  return formatLocalDate(zonedParts(date, timeZone));
}

export function formatMinuteOfDay(minute: number): string {
  const m = ((minute % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Parses YYYY-MM-DD into UTC midnight epoch ms, validating that the calendar date exists. */
export function parseLocalDate(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new InvalidLocalTimeError('Date must be YYYY-MM-DD');
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    throw new InvalidLocalTimeError('Date does not exist');
  }
  return ms;
}

export function dayOfWeekOfDate(date: string): number {
  return new Date(parseLocalDate(date)).getUTCDay();
}

export function addDays(date: string, days: number): string {
  const d = new Date(parseLocalDate(date) + days * 86_400_000);
  return formatLocalDate({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() });
}

function offsetMinutes(instantMs: number, timeZone: string): number {
  const p = zonedParts(new Date(instantMs), timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, 0, p.minuteOfDay);
  return Math.round((asUtc - Math.floor(instantMs / 60_000) * 60_000) / 60_000);
}

/**
 * Converts a local wall time (date + minutes after local midnight; values ≥ 1440 roll into
 * following days) to a UTC instant. Throws for wall times skipped by a DST transition.
 */
export function localTimeToUtc(date: string, minuteOfDay: number, timeZone: string): Date {
  formatter(timeZone);
  if (!Number.isInteger(minuteOfDay) || minuteOfDay < 0 || minuteOfDay > 2 * 1440) {
    throw new InvalidLocalTimeError('Invalid minute of day');
  }
  const naive = parseLocalDate(date) + minuteOfDay * 60_000;
  const first = offsetMinutes(naive, timeZone);
  let candidate = naive - first * 60_000;
  const second = offsetMinutes(candidate, timeZone);
  if (second !== first) candidate = naive - second * 60_000;

  const expected = new Date(naive);
  const actual = zonedParts(new Date(candidate), timeZone);
  if (
    actual.year !== expected.getUTCFullYear() ||
    actual.month !== expected.getUTCMonth() + 1 ||
    actual.day !== expected.getUTCDate() ||
    actual.minuteOfDay !== expected.getUTCHours() * 60 + expected.getUTCMinutes()
  ) {
    throw new InvalidLocalTimeError('This local time does not exist (daylight-saving transition)');
  }
  return new Date(candidate);
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTimeOfDay(value: string): number {
  const m = TIME_RE.exec(value);
  if (!m) throw new InvalidLocalTimeError('Time must be HH:MM (24-hour)');
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Customer-chosen local date + start/end time → half-open UTC range.
 * An end time at or before the start time means the event ends on the following day.
 */
export function rangeFromLocal(date: string, startTime: string, endTime: string, timeZone: string): TimeRange {
  const start = parseTimeOfDay(startTime);
  let end = parseTimeOfDay(endTime);
  if (end <= start) end += 1440;
  return createTimeRange(localTimeToUtc(date, start, timeZone), localTimeToUtc(date, end, timeZone));
}
