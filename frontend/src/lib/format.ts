import type { EventType, VenueCategory } from '@event-platform/shared';

export const CATEGORY_LABELS: Record<VenueCategory, string> = {
  BALLROOM: 'Ballrooms',
  ROOFTOP: 'Rooftops',
  TERRACE: 'Terraces',
  GARDEN: 'Gardens',
  VILLA: 'Villas',
  HOTEL: 'Hotels',
  RESTAURANT: 'Restaurants',
  LOFT: 'Lofts',
  WATERFRONT: 'Waterfront',
};

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  WEDDING: 'Wedding',
  CORPORATE: 'Corporate event',
  BIRTHDAY: 'Birthday',
  GALA: 'Gala',
  CONFERENCE: 'Conference',
  PRIVATE_DINNER: 'Private dinner',
  PRODUCT_LAUNCH: 'Product launch',
  CELEBRATION: 'Celebration',
};

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** Formats integer minor units with the currency's own exponent (e.g. 270250 USD → $2,702.50). */
export function formatMoney(minor: number, currency: string, locale = 'en-US'): string {
  const fmt = new Intl.NumberFormat(locale, { style: 'currency', currency });
  const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
  return fmt.format(minor / 10 ** digits);
}

/** 1560 → "02:00 (next day)"; 480 → "08:00"; 1440 (end of day) → "24:00". */
export function formatMinuteOfDay(minute: number): string {
  if (minute === 1440) return '24:00';
  const m = ((minute % 1440) + 1440) % 1440;
  const hhmm = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return minute >= 1440 ? `${hhmm} (next day)` : hhmm;
}

export function formatBasisPoints(bps: number): string {
  return `${(bps / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
}

/** Event window in the venue's own timezone, e.g. "Sat, 6 Feb 2027 · 16:00 – 20:00". */
export function formatRange(startsAt: string, endsAt: string, timeZone: string): string {
  const date = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const sameDay = date.format(start) === date.format(end);
  return sameDay
    ? `${date.format(start)} · ${time.format(start)} – ${time.format(end)}`
    : `${date.format(start)} ${time.format(start)} – ${date.format(end)} ${time.format(end)}`;
}

export function formatRating(average: number | null, count: number): string {
  if (average === null || count === 0) return 'No reviews yet';
  return `${average.toFixed(1)} · ${count} review${count === 1 ? '' : 's'}`;
}

/** 2880 → "2 days"; 90 → "1 h 30 min"; 120 → "2 h". */
export function formatDurationLong(minutes: number): string {
  if (minutes >= 1440 && minutes % 1440 === 0) {
    const d = minutes / 1440;
    return `${d} day${d === 1 ? '' : 's'}`;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ') || '0 min';
}
