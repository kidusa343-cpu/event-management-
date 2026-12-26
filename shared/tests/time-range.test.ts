import { describe, expect, it } from 'vitest';
import {
  InvalidTimeRangeError,
  contains,
  createTimeRange,
  durationMinutes,
  isAlignedTo,
  overlaps,
  withBuffers,
} from '../src/domain/time-range.js';

const at = (iso: string) => new Date(iso);
const range = (a: string, b: string) => createTimeRange(at(a), at(b));

describe('DOM-TR-01 TimeRange (half-open [start, end))', () => {
  describe('createTimeRange', () => {
    it('creates a frozen range with copied dates', () => {
      const start = at('2027-01-01T10:00:00Z');
      const r = createTimeRange(start, at('2027-01-01T12:00:00Z'));
      start.setUTCHours(0);
      expect(r.start.toISOString()).toBe('2027-01-01T10:00:00.000Z');
      expect(Object.isFrozen(r)).toBe(true);
    });

    it('rejects end equal to start (zero-length boundary)', () => {
      expect(() => range('2027-01-01T10:00:00Z', '2027-01-01T10:00:00Z')).toThrow(
        InvalidTimeRangeError,
      );
    });

    it('rejects end before start', () => {
      expect(() => range('2027-01-01T12:00:00Z', '2027-01-01T10:00:00Z')).toThrow(
        'start must be strictly before end',
      );
    });

    it('rejects invalid dates', () => {
      expect(() => createTimeRange(new Date('nope'), at('2027-01-01T10:00:00Z'))).toThrow(
        'start must be a valid date',
      );
      expect(() => createTimeRange(at('2027-01-01T10:00:00Z'), new Date(NaN))).toThrow(
        'end must be a valid date',
      );
    });

    it('accepts a 1 ms range (smallest valid boundary)', () => {
      const r = createTimeRange(new Date(0), new Date(1));
      expect(r.end.getTime() - r.start.getTime()).toBe(1);
    });
  });

  describe('overlaps', () => {
    const base = range('2027-01-01T10:00:00Z', '2027-01-01T12:00:00Z');

    it.each([
      ['identical', '2027-01-01T10:00:00Z', '2027-01-01T12:00:00Z', true],
      ['partial start', '2027-01-01T09:00:00Z', '2027-01-01T10:30:00Z', true],
      ['partial end', '2027-01-01T11:59:00Z', '2027-01-01T13:00:00Z', true],
      ['contained', '2027-01-01T10:30:00Z', '2027-01-01T11:00:00Z', true],
      ['containing', '2027-01-01T08:00:00Z', '2027-01-01T14:00:00Z', true],
      ['adjacent before (back-to-back)', '2027-01-01T08:00:00Z', '2027-01-01T10:00:00Z', false],
      ['adjacent after (back-to-back)', '2027-01-01T12:00:00Z', '2027-01-01T14:00:00Z', false],
      ['disjoint', '2027-01-02T10:00:00Z', '2027-01-02T12:00:00Z', false],
    ])('%s → %s', (_label, s, e, expected) => {
      const other = range(s, e);
      expect(overlaps(base, other)).toBe(expected);
      expect(overlaps(other, base)).toBe(expected); // symmetric
    });
  });

  it('contains is inclusive of equal boundaries and false when exceeding', () => {
    const outer = range('2027-01-01T08:00:00Z', '2027-01-01T18:00:00Z');
    expect(contains(outer, range('2027-01-01T08:00:00Z', '2027-01-01T18:00:00Z'))).toBe(true);
    expect(contains(outer, range('2027-01-01T07:59:00Z', '2027-01-01T09:00:00Z'))).toBe(false);
    expect(contains(outer, range('2027-01-01T17:00:00Z', '2027-01-01T18:00:01Z'))).toBe(false);
  });

  it('durationMinutes computes fractional minutes', () => {
    expect(durationMinutes(range('2027-01-01T10:00:00Z', '2027-01-01T12:30:00Z'))).toBe(150);
    expect(durationMinutes(range('2027-01-01T10:00:00Z', '2027-01-01T10:00:30Z'))).toBe(0.5);
  });

  it('durationMinutes spans midnight and DST-independent UTC instants', () => {
    expect(durationMinutes(range('2027-03-27T23:00:00Z', '2027-03-28T03:00:00Z'))).toBe(240);
  });

  describe('isAlignedTo', () => {
    it('detects aligned and misaligned boundaries', () => {
      expect(isAlignedTo(range('2027-01-01T10:15:00Z', '2027-01-01T11:30:00Z'), 15)).toBe(true);
      expect(isAlignedTo(range('2027-01-01T10:15:00Z', '2027-01-01T11:30:00Z'), 30)).toBe(false);
      expect(isAlignedTo(range('2027-01-01T10:00:00Z', '2027-01-01T11:10:00Z'), 30)).toBe(false);
    });

    it.each([0, -15, 1.5])('rejects invalid step %s', (step) => {
      expect(() =>
        isAlignedTo(range('2027-01-01T10:00:00Z', '2027-01-01T11:00:00Z'), step),
      ).toThrow(InvalidTimeRangeError);
    });
  });

  describe('withBuffers', () => {
    it('expands the period by setup and cleanup buffers', () => {
      const r = withBuffers(range('2027-01-01T10:00:00Z', '2027-01-01T12:00:00Z'), 30, 45);
      expect(r.start.toISOString()).toBe('2027-01-01T09:30:00.000Z');
      expect(r.end.toISOString()).toBe('2027-01-01T12:45:00.000Z');
    });

    it('makes previously adjacent bookings overlap once buffers apply', () => {
      const a = withBuffers(range('2027-01-01T10:00:00Z', '2027-01-01T12:00:00Z'), 0, 30);
      const b = range('2027-01-01T12:00:00Z', '2027-01-01T14:00:00Z');
      expect(overlaps(a, b)).toBe(true);
    });

    it('rejects negative buffers', () => {
      const r = range('2027-01-01T10:00:00Z', '2027-01-01T12:00:00Z');
      expect(() => withBuffers(r, -1, 0)).toThrow('buffers must be non-negative');
      expect(() => withBuffers(r, 0, -1)).toThrow('buffers must be non-negative');
    });
  });
});
