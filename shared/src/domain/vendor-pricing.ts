/**
 * Vendor package pricing. Every category prices differently (guest tiers, trips, items per day,
 * rooms per night, hours…), so a price carries a unit, and each unit declares the quantities it is
 * multiplied by. All amounts are integer minor units; overflow is refused by the money helpers.
 */
import { add, money, multiply } from './money.js';
import { addDays, dayOfWeekOfDate } from './zoned-time.js';

export const PRICE_UNITS = [
  'PER_EVENT',
  'PER_PERSON',
  'PER_HOUR',
  'PER_DAY',
  'PER_ITEM',
  'PER_ITEM_PER_DAY',
  'PER_TRIP',
  'PER_ROOM_PER_NIGHT',
] as const;
export type PriceUnit = (typeof PRICE_UNITS)[number];

export type Dimension = 'guests' | 'hours' | 'days' | 'items' | 'trips' | 'rooms' | 'nights';

/** The quantities a unit price is multiplied by. The first one is bounded by the package's min/max. */
export const PRICE_UNIT_DIMENSIONS: Readonly<Record<PriceUnit, readonly Dimension[]>> = {
  PER_EVENT: [],
  PER_PERSON: ['guests'],
  PER_HOUR: ['hours'],
  PER_DAY: ['days'],
  PER_ITEM: ['items'],
  PER_ITEM_PER_DAY: ['items', 'days'],
  PER_TRIP: ['trips'],
  PER_ROOM_PER_NIGHT: ['rooms', 'nights'],
};

/** Extras are counted with a single quantity. */
export const EXTRA_UNITS = ['PER_EVENT', 'PER_PERSON', 'PER_HOUR', 'PER_ITEM'] as const;
export type ExtraUnit = (typeof EXTRA_UNITS)[number];

/** Upper bound for a secondary dimension (days, nights). */
export const MAX_SECONDARY_QUANTITY = 30;

export interface PricedPackage {
  id: string;
  name: string;
  priceMinor: number;
  unit: PriceUnit;
  minQuantity: number;
  maxQuantity: number | null;
  /** Guests or passengers the package is sized for (informational). */
  capacity: number | null;
}

export interface PricedExtra {
  id: string;
  name: string;
  priceMinor: number;
  unit: ExtraUnit;
  maxQuantity: number | null;
}

export interface VendorSelection {
  quantities?: Partial<Record<Dimension, number>>;
  extras?: readonly { id: string; quantity: number }[];
}

export interface EstimateLine {
  label: string;
  /** e.g. "100 items × 2 days"; null for a one-off price. */
  detail: string | null;
  amountMinor: number;
}

export interface VendorEstimate {
  currency: string;
  lines: EstimateLine[];
  totalMinor: number;
}

export type VendorSelectionErrorCode = 'INVALID_QUANTITY' | 'QUANTITY_BELOW_MIN' | 'QUANTITY_ABOVE_MAX' | 'UNKNOWN_EXTRA';

export class VendorSelectionError extends Error {
  override readonly name = 'VendorSelectionError';
  constructor(readonly code: VendorSelectionErrorCode) {
    super(code);
  }
}

function checkQuantity(value: number, min: number, max: number | null): number {
  if (!Number.isSafeInteger(value)) throw new VendorSelectionError('INVALID_QUANTITY');
  if (value < min) throw new VendorSelectionError('QUANTITY_BELOW_MIN');
  if (max !== null && value > max) throw new VendorSelectionError('QUANTITY_ABOVE_MAX');
  return value;
}

/** "1 day", "2 days": dimensions are plural nouns that lose their final "s" for one. */
const count = (n: number, dim: Dimension) => `${n} ${n === 1 ? dim.slice(0, -1) : dim}`;

const EXTRA_DIMENSION: Record<ExtraUnit, Dimension | null> = { PER_EVENT: null, PER_PERSON: 'guests', PER_HOUR: 'hours', PER_ITEM: 'items' };

/**
 * Price of one package plus chosen extras. Quantities default to the package minimum (and 1 for a
 * secondary dimension); out-of-range quantities are refused rather than silently clamped.
 */
export function estimateVendorSelection(
  currency: string,
  pkg: PricedPackage,
  extras: readonly PricedExtra[],
  selection: VendorSelection = {},
): VendorEstimate {
  const dims = PRICE_UNIT_DIMENSIONS[pkg.unit];
  const counts = dims.map((dim, i) => {
    const given = selection.quantities?.[dim];
    const fallback = i === 0 ? Math.max(1, pkg.minQuantity) : 1;
    return i === 0
      ? checkQuantity(given ?? fallback, Math.max(1, pkg.minQuantity), pkg.maxQuantity)
      : checkQuantity(given ?? fallback, 1, MAX_SECONDARY_QUANTITY);
  });
  let base = money(pkg.priceMinor, currency);
  for (const n of counts) base = multiply(base, n);
  const lines: EstimateLine[] = [
    { label: pkg.name, detail: dims.length ? dims.map((d, i) => count(counts[i]!, d)).join(' × ') : null, amountMinor: base.amountMinor },
  ];

  let total = base;
  for (const chosen of selection.extras ?? []) {
    const extra = extras.find((e) => e.id === chosen.id);
    if (!extra) throw new VendorSelectionError('UNKNOWN_EXTRA');
    const dim = EXTRA_DIMENSION[extra.unit];
    const quantity = dim ? checkQuantity(chosen.quantity, 1, extra.maxQuantity) : 1;
    const amount = multiply(money(extra.priceMinor, currency), quantity);
    lines.push({ label: extra.name, detail: dim ? `${quantity} × ${dim}` : null, amountMinor: amount.amountMinor });
    total = add(total, amount);
  }
  return { currency, lines, totalMinor: total.amountMinor };
}

/** The cheapest package, shown as "from …" on vendor cards. */
export function startingPrice(packages: readonly Pick<PricedPackage, 'priceMinor' | 'unit'>[]): { amountMinor: number; unit: PriceUnit } | null {
  if (packages.length === 0) return null;
  const cheapest = packages.reduce((min, p) => (p.priceMinor < min.priceMinor ? p : min));
  return { amountMinor: cheapest.priceMinor, unit: cheapest.unit };
}

export interface VendorAvailability {
  /** 0 = Sunday … 6 = Saturday */
  workingDays: readonly number[];
  leadTimeDays: number;
  /** Dates already taken (YYYY-MM-DD), in the vendor's time zone. */
  unavailableDates: readonly string[];
  /** Today in the vendor's time zone (YYYY-MM-DD). */
  today: string;
}

export type VendorDateStatus = 'PAST' | 'TOO_SOON' | 'CLOSED' | 'BOOKED' | 'AVAILABLE';

/** Whether a vendor can take an event on a calendar date. ISO dates compare correctly as strings. */
/** Availability of one option: the vendor's calendar plus the option's own booked dates. */
export function optionAvailability<A extends VendorAvailability>(vendor: A, optionDates: readonly string[]): A {
  const unavailableDates = [...new Set([...vendor.unavailableDates, ...optionDates])].sort();
  return { ...vendor, unavailableDates };
}

export function vendorDateStatus(a: VendorAvailability, date: string): VendorDateStatus {
  if (date < a.today) return 'PAST';
  if (date < addDays(a.today, a.leadTimeDays)) return 'TOO_SOON';
  if (!a.workingDays.includes(dayOfWeekOfDate(date))) return 'CLOSED';
  if (a.unavailableDates.includes(date)) return 'BOOKED';
  return 'AVAILABLE';
}
