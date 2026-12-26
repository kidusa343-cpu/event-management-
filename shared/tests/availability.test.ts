import { describe, expect, it } from 'vitest';
import { evaluateAvailability, openingWindowsForDate, type BookingPolicy, type OpeningRule } from '../src/domain/availability.js';
import { withBuffers } from '../src/domain/time-range.js';
import { rangeFromLocal } from '../src/domain/zoned-time.js';

const TZ = 'Africa/Addis_Ababa';
const everyDay = (open: number, close: number): OpeningRule[] =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, openMinute: open, closeMinute: close }));
const policy: BookingPolicy = {
  slotStepMinutes: 30,
  minDurationMinutes: 120,
  maxDurationMinutes: 720,
  leadTimeMinutes: 24 * 60,
  horizonDays: 365,
  bufferBeforeMinutes: 60,
  bufferAfterMinutes: 60,
  maxGuests: 200,
};
const now = new Date('2027-06-01T09:00:00Z');
const evaluate = (start: string, end: string, extra: Partial<Parameters<typeof evaluateAvailability>[0]> = {}) =>
  evaluateAvailability({
    range: rangeFromLocal('2027-06-05', start, end, TZ),
    timeZone: TZ,
    rules: everyDay(8 * 60, 24 * 60 + 120), // 08:00 → 02:00 next day
    policy,
    busy: [],
    now,
    guestCount: 100,
    ...extra,
  });

describe('AVL availability evaluation (advisory; DB constraint is authoritative)', () => {
  it('accepts a request inside opening hours', () => {
    expect(evaluate('14:00', '18:00')).toEqual({ available: true, issues: [] });
  });

  it('AVL-01 accepts events running past midnight within the overflow window', () => {
    expect(evaluate('20:00', '01:30').available).toBe(true);
    expect(evaluate('20:00', '02:30').issues).toContain('OUTSIDE_OPENING_HOURS');
  });

  it('AVL-01 rejects requests outside opening hours and on closed days', () => {
    expect(evaluate('06:00', '09:00').issues).toContain('OUTSIDE_OPENING_HOURS');
    const closedSaturday = [0, 1, 2, 3, 4, 5].map((d) => ({ dayOfWeek: d, openMinute: 480, closeMinute: 1320 }));
    expect(evaluate('10:00', '14:00', { rules: closedSaturday }).issues).toContain('OUTSIDE_OPENING_HOURS');
  });

  it('AVL-04 rejects start/end not aligned to the slot step', () => {
    expect(evaluate('14:15', '18:00').issues).toContain('MISALIGNED');
  });

  it('AVL-05 duration boundaries (min-30, min, max, max+30)', () => {
    expect(evaluate('14:00', '15:30').issues).toContain('TOO_SHORT');
    expect(evaluate('14:00', '16:00').available).toBe(true);
    expect(evaluate('09:00', '21:00').available).toBe(true);
    expect(evaluate('09:00', '21:30').issues).toContain('TOO_LONG');
  });

  it('AVL-06 lead time and booking horizon', () => {
    expect(evaluate('14:00', '18:00', { now: new Date('2027-06-04T12:00:00Z') }).issues).toContain('TOO_SOON');
    expect(evaluate('14:00', '18:00', { now: new Date('2026-05-01T00:00:00Z') }).issues).toContain('TOO_FAR');
  });

  it('rejects requests in the past', () => {
    expect(evaluate('14:00', '18:00', { now: new Date('2027-07-01T00:00:00Z') }).issues).toContain('TOO_SOON');
  });

  it('BKG-10 / AVL-07 conflicts respect buffers; back-to-back incl. buffers is allowed', () => {
    // Confirmed bookings are stored with their buffered block period (event 10:00–12:00 → block 09:00–13:00).
    const block = withBuffers(rangeFromLocal('2027-06-05', '10:00', '12:00', TZ), 60, 60);
    const busy = [{ start: block.start, end: block.end, kind: 'BOOKED' as const }];
    // 1 h after-buffer of the existing booking + 1 h before-buffer of ours: next free start is 14:00
    expect(evaluate('13:30', '16:00', { busy }).issues).toContain('CONFLICT');
    expect(evaluate('14:00', '16:00', { busy }).available).toBe(true);
    expect(evaluate('10:30', '11:30', { busy, policy: { ...policy, minDurationMinutes: 60 } }).issues).toContain('CONFLICT');
  });

  it('blackouts block the raw requested period', () => {
    const b = rangeFromLocal('2027-06-05', '00:00', '12:00', TZ);
    const busy = [{ start: b.start, end: b.end, kind: 'BLACKOUT' as const }];
    expect(evaluate('11:00', '14:00', { busy }).issues).toContain('BLACKOUT');
    expect(evaluate('12:00', '14:00', { busy }).available).toBe(true);
  });

  it('rejects guest counts above capacity and below 1', () => {
    expect(evaluate('14:00', '18:00', { guestCount: 201 }).issues).toContain('OVER_CAPACITY');
    expect(evaluate('14:00', '18:00', { guestCount: 200 }).available).toBe(true);
    expect(evaluate('14:00', '18:00', { guestCount: 0 }).issues).toContain('OVER_CAPACITY');
  });

  it('reports every applicable issue at once', () => {
    const r = evaluate('06:15', '07:00', { guestCount: 500 });
    expect(r.available).toBe(false);
    expect(r.issues).toEqual(expect.arrayContaining(['MISALIGNED', 'TOO_SHORT', 'OUTSIDE_OPENING_HOURS', 'OVER_CAPACITY']));
  });

  it('openingWindowsForDate returns UTC windows for the local date', () => {
    const w = openingWindowsForDate('2027-06-05', TZ, everyDay(8 * 60, 22 * 60));
    expect(w.map((x) => [x.start.toISOString(), x.end.toISOString()])).toEqual([
      ['2027-06-05T05:00:00.000Z', '2027-06-05T19:00:00.000Z'],
    ]);
    expect(openingWindowsForDate('2027-06-05', TZ, [])).toEqual([]);
  });
});
