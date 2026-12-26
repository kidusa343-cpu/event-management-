import { describe, expect, it } from 'vitest';
import { calculateQuote, type VenuePricing } from '../src/domain/pricing.js';
import { rangeFromLocal } from '../src/domain/zoned-time.js';

const TZ = 'UTC';
const base: VenuePricing = {
  currency: 'USD',
  hourlyRateMinor: 40_000, // $400/h
  rules: [],
  fees: [],
  taxBasisPoints: 0,
  depositBasisPoints: 3000,
};
// 2027-06-05 is a Saturday, 2027-06-02 a Wednesday.
const quote = (p: VenuePricing, date: string, s: string, e: string) =>
  calculateQuote(p, rangeFromLocal(date, s, e, TZ), TZ, 30);

describe('PRC pricing calculation (server-side, integer minor units)', () => {
  it('PRC-01 base hourly rate × duration', () => {
    const q = quote(base, '2027-06-02', '10:00', '13:30');
    expect(q.durationMinutes).toBe(210);
    expect(q.rentalMinor).toBe(140_000);
    expect(q.totalMinor).toBe(140_000);
    expect(q.segments).toEqual([{ label: 'Standard rate', minutes: 210, rateBasisPoints: 10_000, amountMinor: 140_000 }]);
  });

  it('PRC-02 day-of-week/time-band rules apply only to overlapping segments', () => {
    const p: VenuePricing = {
      ...base,
      rules: [{ label: 'Saturday evening', daysOfWeek: [6], startMinute: 18 * 60, endMinute: 24 * 60, rateBasisPoints: 15_000 }],
    };
    const q = quote(p, '2027-06-05', '16:00', '20:00'); // 2h standard + 2h at 150%
    expect(q.segments).toEqual([
      { label: 'Standard rate', minutes: 120, rateBasisPoints: 10_000, amountMinor: 80_000 },
      { label: 'Saturday evening', minutes: 120, rateBasisPoints: 15_000, amountMinor: 120_000 },
    ]);
    expect(q.rentalMinor).toBe(200_000);
    // Same hours on a Wednesday: no surcharge
    expect(quote(p, '2027-06-02', '16:00', '20:00').rentalMinor).toBe(160_000);
  });

  it('PRC-03 overlapping rules: the highest rate wins', () => {
    const p: VenuePricing = {
      ...base,
      rules: [
        { label: 'Weekend', daysOfWeek: [0, 6], startMinute: 0, endMinute: 1440, rateBasisPoints: 12_000 },
        { label: 'Peak evening', daysOfWeek: [5, 6], startMinute: 19 * 60, endMinute: 23 * 60, rateBasisPoints: 16_000 },
      ],
    };
    const q = quote(p, '2027-06-05', '18:00', '20:00');
    expect(q.segments.map((s) => [s.label, s.minutes])).toEqual([['Weekend', 60], ['Peak evening', 60]]);
  });

  it('applies rules by venue-local time, across midnight', () => {
    const p: VenuePricing = {
      ...base,
      rules: [{ label: 'Late night', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startMinute: 0, endMinute: 6 * 60, rateBasisPoints: 20_000 }],
    };
    const q = calculateQuote(p, rangeFromLocal('2027-06-02', '22:00', '02:00', 'Africa/Addis_Ababa'), 'Africa/Addis_Ababa', 30);
    expect(q.segments.map((s) => [s.label, s.minutes])).toEqual([['Standard rate', 120], ['Late night', 120]]);
  });

  it('PRC-05 fixed and percentage fees, PRC-06 tax on rental + fees, deposit on total', () => {
    const p: VenuePricing = {
      ...base,
      fees: [
        { label: 'Cleaning', kind: 'FIXED', amountMinor: 25_000 },
        { label: 'Service fee', kind: 'PERCENT', basisPoints: 500 },
      ],
      taxBasisPoints: 1500,
    };
    const q = quote(p, '2027-06-02', '10:00', '15:00'); // rental 200_000
    expect(q.rentalMinor).toBe(200_000);
    expect(q.feesMinor).toBe(25_000 + 10_000);
    expect(q.taxMinor).toBe(35_250); // 15% of 235_000
    expect(q.totalMinor).toBe(270_250);
    expect(q.depositMinor).toBe(81_075); // 30%
    expect(q.lines.map((l) => [l.kind, l.label, l.amountMinor])).toEqual([
      ['RENTAL', 'Venue rental (5 h)', 200_000],
      ['FEE', 'Cleaning', 25_000],
      ['FEE', 'Service fee', 10_000],
      ['TAX', 'Tax', 35_250],
    ]);
    expect(q.lines.reduce((s, l) => s + l.amountMinor, 0)).toBe(q.totalMinor);
  });

  it('rounds sub-unit amounts half-to-even and keeps lines summing to the total', () => {
    const p: VenuePricing = { ...base, hourlyRateMinor: 333, taxBasisPoints: 750 };
    const q = quote(p, '2027-06-02', '10:00', '10:30'); // 166.5 → 166 (even)
    expect(q.rentalMinor).toBe(166);
    expect(q.taxMinor).toBe(12); // 12.45 → 12
    expect(q.lines.reduce((s, l) => s + l.amountMinor, 0)).toBe(q.totalMinor);
  });

  it('labels durations with minutes when not whole hours', () => {
    expect(quote(base, '2027-06-02', '10:00', '12:30').lines[0]?.label).toBe('Venue rental (2 h 30 min)');
  });

  it('rejects invalid pricing configuration', () => {
    expect(() => quote({ ...base, hourlyRateMinor: -1 }, '2027-06-02', '10:00', '11:00')).toThrow(/hourlyRateMinor/);
    expect(() => quote({ ...base, currency: 'usd' }, '2027-06-02', '10:00', '11:00')).toThrow(/currency/);
  });
});
