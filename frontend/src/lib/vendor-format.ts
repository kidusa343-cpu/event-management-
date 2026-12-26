import {
  VENDOR_CATEGORY_INFO,
  type Dimension,
  type PriceUnit,
  type VendorCategory,
  type VendorPrice,
  type VendorVerification,
} from '@event-platform/shared';

/**
 * Vendor price, in the currency's own minor units, without trailing zero decimals:
 * 3_500_000 ETB → "ETB 35,000", 1_250 ETB → "ETB 12.50".
 */
export function formatPrice(minor: number, currency: string, locale = 'en-US'): string {
  const digits = new Intl.NumberFormat(locale, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  const whole = minor % 10 ** digits === 0;
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: whole ? 0 : digits, maximumFractionDigits: digits })
    .format(minor / 10 ** digits);
}

export const UNIT_SUFFIX: Readonly<Record<PriceUnit, string>> = {
  PER_EVENT: 'per event',
  PER_PERSON: 'per person',
  PER_HOUR: 'per hour',
  PER_DAY: 'per day',
  PER_ITEM: 'per item',
  PER_ITEM_PER_DAY: 'per item / day',
  PER_TRIP: 'per trip',
  PER_ROOM_PER_NIGHT: 'per room / night',
};

export const formatPriceWithUnit = (minor: number, unit: PriceUnit, currency: string) => `${formatPrice(minor, currency)} ${UNIT_SUFFIX[unit]}`;

export function formatStartingPrice(price: VendorPrice | null, currency: string): string {
  return price ? `From ${formatPriceWithUnit(price.amountMinor, price.unit, currency)}` : 'Price on request';
}

export const DIMENSION_LABELS: Readonly<Record<Dimension, string>> = {
  guests: 'Guests',
  hours: 'Hours',
  days: 'Days',
  items: 'Items',
  trips: 'Trips',
  rooms: 'Rooms',
  nights: 'Nights',
};

export const VERIFICATION_LABELS: Readonly<Record<VendorVerification, string>> = {
  VERIFIED: 'Verified vendor',
  PENDING: 'Verification in progress',
  UNVERIFIED: 'Not yet verified',
};

export const vendorCategoryHref = (category: VendorCategory) => `/explore/${VENDOR_CATEGORY_INFO[category].slug}`;

/** Human labels for a vendor's `key:value` tags, optionally of one facet only; unknown tags are skipped. */
export function tagLabels(tags: readonly string[], category: VendorCategory, key?: string): string[] {
  const labels: string[] = [];
  for (const tag of tags) {
    const [k, v] = tag.split(':');
    if (key && k !== key) continue;
    const label = VENDOR_CATEGORY_INFO[category].facets.find((f) => f.key === k)?.options.find((o) => o.value === v)?.label;
    if (label) labels.push(label);
  }
  return labels;
}

/** "Addis Ababa, Bishoftu, Adama +1 more". */
export function formatCoverage(areas: readonly string[], shown = 3): string {
  const rest = areas.length - shown;
  return `${areas.slice(0, shown).join(', ')}${rest > 0 ? ` +${rest} more` : ''}`;
}

/** Repeated `tag` query parameters (one per ticked filter) as a de-duplicated list. */
export function readTagParams(value: string | string[] | undefined): string[] {
  const list = (Array.isArray(value) ? value : value ? [value] : []).map((t) => t.trim()).filter(Boolean);
  return [...new Set(list)];
}
