/**
 * Half-open time range [start, end). Adjacent ranges (a.end === b.start) do NOT overlap,
 * which is what allows back-to-back bookings. Mirrors PostgreSQL `tstzrange '[)'`.
 */
export interface TimeRange {
  readonly start: Date;
  readonly end: Date;
}

export class InvalidTimeRangeError extends Error {
  override readonly name = 'InvalidTimeRangeError';
}

const MINUTE_MS = 60_000;

function assertValidDate(value: Date, label: string): void {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new InvalidTimeRangeError(`${label} must be a valid date`);
  }
}

export function createTimeRange(start: Date, end: Date): TimeRange {
  assertValidDate(start, 'start');
  assertValidDate(end, 'end');
  if (start.getTime() >= end.getTime()) {
    throw new InvalidTimeRangeError('start must be strictly before end');
  }
  return Object.freeze({ start: new Date(start.getTime()), end: new Date(end.getTime()) });
}

export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();
}

export function contains(outer: TimeRange, inner: TimeRange): boolean {
  return (
    outer.start.getTime() <= inner.start.getTime() && inner.end.getTime() <= outer.end.getTime()
  );
}

export function durationMinutes(range: TimeRange): number {
  return (range.end.getTime() - range.start.getTime()) / MINUTE_MS;
}

/** True when both boundaries fall on a multiple of `stepMinutes` (e.g. 15/30-minute slots). */
export function isAlignedTo(range: TimeRange, stepMinutes: number): boolean {
  if (!Number.isInteger(stepMinutes) || stepMinutes <= 0) {
    throw new InvalidTimeRangeError('stepMinutes must be a positive integer');
  }
  const step = stepMinutes * MINUTE_MS;
  return range.start.getTime() % step === 0 && range.end.getTime() % step === 0;
}

/** Expands a range by setup/cleanup buffers (used for reservation periods). */
export function withBuffers(range: TimeRange, beforeMinutes: number, afterMinutes: number): TimeRange {
  if (beforeMinutes < 0 || afterMinutes < 0) {
    throw new InvalidTimeRangeError('buffers must be non-negative');
  }
  return createTimeRange(
    new Date(range.start.getTime() - beforeMinutes * MINUTE_MS),
    new Date(range.end.getTime() + afterMinutes * MINUTE_MS),
  );
}
