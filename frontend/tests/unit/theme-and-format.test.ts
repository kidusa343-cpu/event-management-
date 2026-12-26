import { describe, expect, it } from 'vitest';
import { formatBasisPoints, formatDurationLong, formatMinuteOfDay, formatMoney, formatRange, formatRating } from '@/lib/format';
import { applyTheme, parseTheme, THEME_STORAGE_KEY } from '@/lib/theme';

describe('THEME-01 theme helpers', () => {
  it('accepts only known modes and falls back to classic', () => {
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('neon')).toBe('classic');
    expect(parseTheme(undefined)).toBe('classic');
  });

  it('applies the mode to <html> and persists it in a cookie and localStorage', () => {
    applyTheme('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.cookie).toContain('theme=dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });
});

describe('FMT formatting', () => {
  it('formats minor units using the currency exponent', () => {
    expect(formatMoney(270_250, 'USD')).toBe('$2,702.50');
    expect(formatMoney(120_000, 'EUR')).toBe('€1,200.00');
    expect(formatMoney(5000, 'JPY')).toBe('¥5,000');
  });

  it('formats minutes of day, including past midnight', () => {
    expect(formatMinuteOfDay(480)).toBe('08:00');
    expect(formatMinuteOfDay(1560)).toBe('02:00 (next day)');
    expect(formatMinuteOfDay(1440)).toBe('24:00');
  });

  it('formats durations for policies', () => {
    expect(formatDurationLong(10_080)).toBe('7 days');
    expect(formatDurationLong(1440)).toBe('1 day');
    expect(formatDurationLong(90)).toBe('1 h 30 min');
    expect(formatDurationLong(120)).toBe('2 h');
    expect(formatDurationLong(0)).toBe('0 min');
  });

  it('formats percentages, ratings and venue-local ranges', () => {
    expect(formatBasisPoints(1500)).toBe('15%');
    expect(formatBasisPoints(888)).toBe('8.88%');
    expect(formatRating(null, 0)).toBe('No reviews yet');
    expect(formatRating(4.5, 1)).toBe('4.5 · 1 review');
    expect(formatRange('2027-02-06T16:00:00Z', '2027-02-06T20:00:00Z', 'Europe/Vienna')).toBe('Sat, 6 Feb 2027 · 17:00 – 21:00');
    expect(formatRange('2027-02-06T22:00:00Z', '2027-02-07T01:00:00Z', 'UTC')).toBe('Sat, 6 Feb 2027 22:00 – Sun, 7 Feb 2027 01:00');
  });
});
