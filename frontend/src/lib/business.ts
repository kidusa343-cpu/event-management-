/** Wording, links and small rules shared by the vendor website's pages (server and client). */
import {
  LISTING_FORMS,
  PLAN_CATEGORY_LABELS,
  VENDOR_CATEGORY_INFO,
  parseAmount,
  type BookingBucket,
  type BusinessBooking,
  type BusinessBookingStatus,
  type CalendarDay,
  type ListingSection,
  type ListingStatus,
  type PlanCategory,
  type VendorCategory,
} from '@event-platform/shared';

/** Remembers which business is open for people who manage several. Checked against their memberships. */
export const BUSINESS_COOKIE = 'business';

export function rememberBusiness(id: string, doc: Document = document): void {
  const secure = doc.location?.protocol === 'https:' ? '; secure' : '';
  doc.cookie = `${BUSINESS_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax${secure}`;
}

export const vendorLinks = {
  home: '/vendor',
  login: '/vendor/login',
  register: '/vendor/register',
  setup: '/vendor/setup',
  dashboard: '/vendor/dashboard',
  listings: '/vendor/listings',
  newListing: '/vendor/listings/new',
  listing: (id: string, section?: ListingSection) => `/vendor/listings/${id}${section ? `?section=${section}` : ''}`,
  newOption: (id: string) => `/vendor/listings/${id}/options/new`,
  option: (id: string, optionId: string) => `/vendor/listings/${id}/options/${optionId}`,
  availability: '/vendor/availability',
  calendar: (listingId: string, optionId?: string, month?: string) => `/vendor/availability?listing=${listingId}${optionId ? `&option=${optionId}` : ''}${month ? `&month=${month}` : ''}`,
  bookings: '/vendor/bookings',
  bucket: (bucket: BookingBucket) => `/vendor/bookings?show=${bucket}`,
  booking: (b: Pick<BusinessBooking, 'source' | 'id'>) => `/vendor/bookings/${b.source.toLowerCase()}/${b.id}`,
  profile: '/vendor/profile',
} as const;

/** Where customers see a published listing. */
export const publicHref = (l: { kind: 'VENUE' | 'VENDOR'; slug: string }) => (l.kind === 'VENUE' ? `/venues/${l.slug}` : `/vendors/${l.slug}`);

/** "vehicle" / "vehicles": what one option is called in a category. */
export const optionNoun = (category: VendorCategory): readonly [string, string] => VENDOR_CATEGORY_INFO[category].optionNoun;
export const categoryName = (c: PlanCategory) => PLAN_CATEGORY_LABELS[c];
export const formFor = (category: VendorCategory) => LISTING_FORMS[category];
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const LISTING_STATUS: Readonly<Record<ListingStatus, { label: string; tone: Tone }>> = {
  PUBLISHED: { label: 'Live', tone: 'confirmed' },
  DRAFT: { label: 'Draft', tone: 'neutral' },
  SUSPENDED: { label: 'Suspended', tone: 'declined' },
};

export type Tone = 'confirmed' | 'pending' | 'neutral' | 'declined';
export const BOOKING_STATUS: Readonly<Record<BusinessBookingStatus, { label: string; tone: Tone }>> = {
  PENDING: { label: 'Waiting for your answer', tone: 'pending' },
  CONFIRMED: { label: 'Confirmed', tone: 'confirmed' },
  COMPLETED: { label: 'Completed', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'declined' },
  DECLINED: { label: 'Declined', tone: 'declined' },
  WITHDRAWN: { label: 'Withdrawn by the customer', tone: 'neutral' },
};

/** The booking page's sections, in the order a vendor works through them. */
export const BUCKETS: readonly { key: BookingBucket; label: string; hint: string; empty: string }[] = [
  { key: 'new', label: 'New requests', hint: 'Requests for a venue at the customer’s own hours. They wait for your answer. Every other booking is confirmed as soon as the customer books an open date.', empty: 'No requests are waiting for you.' },
  { key: 'upcoming', label: 'Upcoming', hint: 'Confirmed bookings in the next 30 days.', empty: 'Nothing is booked in the next 30 days.' },
  { key: 'confirmed', label: 'Confirmed', hint: 'Every confirmed booking still ahead, soonest first.', empty: 'No confirmed bookings are ahead yet.' },
  { key: 'completed', label: 'Completed', hint: 'Bookings whose last day has passed.', empty: 'No bookings have taken place yet.' },
  { key: 'cancelled', label: 'Cancelled', hint: 'Cancelled bookings, and requests that were declined or withdrawn. Their dates are free again.', empty: 'Nothing has been cancelled.' },
];

/** What each part of the listing editor is called. Prices are named after what the business sells. */
export function sectionLabel(section: ListingSection, category: PlanCategory): string {
  if (section === 'pricing') return category === 'VENUES' ? 'Prices' : `${capitalize(optionNoun(category)[1])} & prices`;
  return { details: 'Details', photos: 'Photos', availability: 'Availability', terms: 'Terms' }[section];
}

/** What a day on the vendor's calendar is, in the vendor's words. */
export const DAY_STATE: Readonly<Record<CalendarDay['state'], string>> = {
  OPEN: 'Available',
  BLOCKED: 'Not available',
  CLOSED: 'Closed that day',
  PARTLY_BOOKED: 'Partly booked',
  BOOKED: 'Booked',
  PAST: 'Past',
};

const DATE_PARTS = { day: new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric' }), month: new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' }), weekday: new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short' }), year: new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', year: 'numeric' }) };
/** "2027-02-10" → { day: "10", month: "Feb", weekday: "Wed", year: "2027" }. */
export function dateParts(date: string): { day: string; month: string; weekday: string; year: string } {
  const d = new Date(`${date}T00:00:00Z`);
  return { day: DATE_PARTS.day.format(d), month: DATE_PARTS.month.format(d), weekday: DATE_PARTS.weekday.format(d), year: DATE_PARTS.year.format(d) };
}

/** "2026-12" → "December 2026" (or "Dec"). */
export const monthLabel = (month: string, length: 'long' | 'short' = 'long') =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: length, ...(length === 'long' ? { year: 'numeric' as const } : {}) }).format(new Date(`${month}-01T00:00:00Z`));

/** The month `by` months away: ("2026-12", 1) → "2027-01". */
export function shiftMonth(month: string, by: number): string {
  const [year, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7);
}

const LONG_DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** "Friday 12 February 2027", for reading aloud. */
export const longDate = (date: string) => LONG_DAY.format(new Date(`${date}T00:00:00Z`)).replace(',', '');

/** "3 hours ago", "yesterday", "12 Nov". The caller passes the current time, so the server decides it once. */
export function timeAgo(iso: string, now: Date): string {
  const minutes = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${plural(hours, 'hour')} ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' as const } : {}) }).format(new Date(iso));
}

/** 480 → "08:00"; hours past midnight wrap (1560 → "02:00"), as a time field shows them. */
export const minuteToTime = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** "18:00" → 1080. With `after`, a time at or before it belongs to the next day (18:00 – 02:00). */
export function timeToMinute(value: string, after?: number): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!m) return null;
  const minute = Number(m[1]) * 60 + Number(m[2]);
  return after !== undefined && minute <= after ? minute + 1440 : minute;
}

/** Monday first, the way vendors read a week. */
export const WEEK = [
  { day: 1, short: 'Mon', long: 'Monday' },
  { day: 2, short: 'Tue', long: 'Tuesday' },
  { day: 3, short: 'Wed', long: 'Wednesday' },
  { day: 4, short: 'Thu', long: 'Thursday' },
  { day: 5, short: 'Fri', long: 'Friday' },
  { day: 6, short: 'Sat', long: 'Saturday' },
  { day: 0, short: 'Sun', long: 'Sunday' },
] as const;

/** What a number field holds, as the API expects it: blank is null, anything that is not a whole number is NaN (and refused with a message). */
export function parseWhole(text: string): number | null {
  const typed = text.trim();
  if (typed === '') return null;
  // "12,500" and "12 500" are grouped; "1,5" could be one and a half, so it is refused rather than read as 15.
  return /^(\d{1,9}|\d{1,3}([,\s]\d{3}){1,2})$/.test(typed) ? Number(typed.replace(/[\s,]/g, '')) : Number.NaN;
}
/** The same for a field that must be filled in: blank is refused too. */
export const requireWhole = (text: string): number => parseWhole(text) ?? Number.NaN;

/** "15" or "12.5" (percent) → 1500 / 1250 basis points; anything else is NaN. */
export function percentToBasisPoints(text: string): number {
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text.trim().replace(/%$/, '').trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || '0') : Number.NaN;
}
export const basisPointsToPercent = (bps: number) => (bps % 100 === 0 ? String(bps / 100) : (bps / 100).toFixed(2).replace(/0$/, ''));

/** A price as typed → minor units; anything that is not an amount is NaN (and refused with a message). */
export const requireAmount = (text: string): number => parseAmount(text) ?? Number.NaN;
