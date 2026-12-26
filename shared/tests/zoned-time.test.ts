import { describe, expect, it } from 'vitest';
import {
  InvalidLocalTimeError,
  localDateOf,
  localTimeToUtc,
  rangeFromLocal,
  zonedParts,
} from '../src/domain/zoned-time.js';

describe('DOM-TZ-01 venue-local time conversion', () => {
  it('reads local calendar parts in a time zone', () => {
    const p = zonedParts(new Date('2027-06-05T17:30:00Z'), 'Africa/Addis_Ababa'); // UTC+3
    expect(p).toEqual({ year: 2027, month: 6, day: 5, dayOfWeek: 6, minuteOfDay: 20 * 60 + 30 });
  });

  it('crosses the date line correctly', () => {
    expect(zonedParts(new Date('2027-06-05T22:00:00Z'), 'Africa/Addis_Ababa').day).toBe(6);
    expect(localDateOf(new Date('2027-06-05T22:00:00Z'), 'Africa/Addis_Ababa')).toBe('2027-06-06');
  });

  it('converts local wall time to UTC', () => {
    expect(localTimeToUtc('2027-06-05', 18 * 60, 'Africa/Addis_Ababa').toISOString()).toBe('2027-06-05T15:00:00.000Z');
    expect(localTimeToUtc('2027-01-15', 9 * 60, 'Europe/Paris').toISOString()).toBe('2027-01-15T08:00:00.000Z');
    expect(localTimeToUtc('2027-07-15', 9 * 60, 'Europe/Paris').toISOString()).toBe('2027-07-15T07:00:00.000Z');
  });

  it('rejects wall times that do not exist (DST gap)', () => {
    expect(() => localTimeToUtc('2027-03-28', 2 * 60 + 30, 'Europe/Paris')).toThrow(InvalidLocalTimeError);
  });

  it('rejects malformed dates and unknown zones', () => {
    expect(() => localTimeToUtc('2027-02-30', 0, 'Europe/Paris')).toThrow(InvalidLocalTimeError);
    expect(() => localTimeToUtc('27-1-1', 0, 'Europe/Paris')).toThrow(InvalidLocalTimeError);
    expect(() => localTimeToUtc('2027-01-01', 0, 'Mars/Olympus')).toThrow(InvalidLocalTimeError);
  });

  describe('rangeFromLocal', () => {
    it('builds a same-day range', () => {
      const r = rangeFromLocal('2027-06-05', '14:00', '18:30', 'Africa/Addis_Ababa');
      expect(r.start.toISOString()).toBe('2027-06-05T11:00:00.000Z');
      expect(r.end.toISOString()).toBe('2027-06-05T15:30:00.000Z');
    });

    it('treats an end time at or before the start as the next day (events past midnight)', () => {
      const r = rangeFromLocal('2027-06-05', '20:00', '01:00', 'Africa/Addis_Ababa');
      expect(r.end.toISOString()).toBe('2027-06-05T22:00:00.000Z');
      const full = rangeFromLocal('2027-06-05', '09:00', '09:00', 'Africa/Addis_Ababa');
      expect((full.end.getTime() - full.start.getTime()) / 3_600_000).toBe(24);
    });

    it('rejects malformed times', () => {
      expect(() => rangeFromLocal('2027-06-05', '25:00', '26:00', 'UTC')).toThrow(InvalidLocalTimeError);
      expect(() => rangeFromLocal('2027-06-05', '9am', '10:00', 'UTC')).toThrow(InvalidLocalTimeError);
    });
  });
});
