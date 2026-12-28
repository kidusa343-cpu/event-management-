import {
  MAX_TOTAL_MINOR,
  VendorSelectionError,
  estimateVendorSelection,
  type PriceLine,
  type AvailabilityIssue,
  type Quote,
  type PriceStatus,
  type BookingPeriod,
  BOOKING_PERIOD_LABELS,
  bookingPeriodSchema,
} from '@event-platform/shared';
import { z } from 'zod';
import type { Clock } from '../../lib/clock.js';
import { AppError, Errors } from '../../lib/errors.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { evaluateVenuePeriod, isVenuePeriod } from '../venues/periods.js';
import { evaluateSchedule, loadSchedulingVenue } from '../venues/scheduling.js';

type Db = PrismaClient | Prisma.TransactionClient;

/** A price as stored on a plan item (snapshot) or proposed by a listing (pending). */
export interface PriceSnapshot {
  status: PriceStatus;
  currency: string | null;
  lines: PriceLine[];
  totalMinor: number | null;
  note: string | null;
}

/** Stored vendor configuration: ids for the API, names as the stable key that survives listing edits. */
export const storedVendorConfigSchema = z.object({
  packageId: z.string().nullable().default(null),
  packageName: z.string().nullable().default(null),
  quantities: z.record(z.string(), z.number().int()).default({}),
  extras: z.array(z.object({ id: z.string(), name: z.string(), quantity: z.number().int() })).default([]),
});
export type StoredVendorConfig = z.infer<typeof storedVendorConfigSchema>;

export const storedVenueConfigSchema = z.object({
  schedule: z
    .union([
      z.object({ date: z.string(), period: bookingPeriodSchema, guestCount: z.number().int() }),
      z.object({ date: z.string(), startTime: z.string(), endTime: z.string(), guestCount: z.number().int() }),
    ])
    .nullable()
    .default(null),
});
export type VenueSchedule = NonNullable<StoredVenueConfig['schedule']>;
export const isPeriodSchedule = (s: VenueSchedule): s is Extract<VenueSchedule, { period: BookingPeriod }> => 'period' in s;
export type StoredVenueConfig = z.infer<typeof storedVenueConfigSchema>;

export const awaiting = (note: string): PriceSnapshot => ({ status: 'AWAITING', currency: null, lines: [], totalMinor: null, note });

export const VENDOR_OPTION_INCLUDE = {
  images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true, credit: true } },
  packages: { orderBy: { position: 'asc' } },
  extras: { orderBy: { position: 'asc' } },
} satisfies Prisma.VendorServiceInclude;

export type VendorOptionRow = Prisma.VendorServiceGetPayload<{ include: typeof VENDOR_OPTION_INCLUDE }>;

export interface VendorPricingInput {
  packageId?: string | null | undefined;
  packageName?: string | null | undefined;
  quantities?: Partial<Record<string, number>> | undefined;
  extras?: readonly { id?: string; name?: string; quantity: number }[] | undefined;
}

const SELECTION_ERRORS: Record<VendorSelectionError['code'], string> = {
  INVALID_QUANTITY: 'Quantities must be whole numbers.',
  QUANTITY_BELOW_MIN: 'The quantity is below what this package allows.',
  QUANTITY_ABOVE_MAX: 'The quantity is above what this package allows.',
  UNKNOWN_EXTRA: 'That extra is not offered with this option.',
};

export class ListingGoneError extends Error {
  override readonly name = 'ListingGoneError';
}

/**
 * Prices a vendor option exactly as the marketplace does: the chosen package × its quantities plus
 * each extra. Packages and extras are matched by id first (fresh input) and by name second (stored
 * configuration after the vendor re-published the option). Throws ListingGoneError when the chosen
 * package or extra is no longer offered, and a 400 when the client asked for something invalid.
 */
export function priceVendorOption(
  currency: string,
  option: VendorOptionRow,
  input: VendorPricingInput,
  { strict }: { strict: boolean },
): { price: PriceSnapshot; config: StoredVendorConfig } {
  const byIdOrName = <T extends { id: string; name: string }>(rows: readonly T[], ref: { id?: string | null | undefined; name?: string | null | undefined }) =>
    (ref.id ? rows.find((r) => r.id === ref.id) : undefined) ?? (ref.name ? rows.find((r) => r.name === ref.name) : undefined);

  let pkg = input.packageId || input.packageName ? byIdOrName(option.packages, { id: input.packageId, name: input.packageName }) : undefined;
  if ((input.packageId || input.packageName) && !pkg) {
    if (strict) throw Errors.validation([{ path: 'packageId', message: 'That package is not offered with this option.' }]);
    throw new ListingGoneError('The chosen package is no longer offered.');
  }
  if (!pkg && option.packages.length === 1) pkg = option.packages[0];

  const extras = (input.extras ?? []).map((e) => {
    const row = byIdOrName(option.extras, { id: e.id, name: e.name });
    if (!row) {
      if (strict) throw Errors.validation([{ path: 'extras', message: 'That extra is not offered with this option.' }]);
      throw new ListingGoneError(`The extra “${e.name ?? ''}” is no longer offered.`);
    }
    return { row, quantity: e.quantity };
  });
  const config: StoredVendorConfig = {
    packageId: pkg?.id ?? null,
    packageName: pkg?.name ?? null,
    quantities: Object.fromEntries(Object.entries(input.quantities ?? {}).filter((e): e is [string, number] => e[1] !== undefined)),
    extras: extras.map(({ row, quantity }) => ({ id: row.id, name: row.name, quantity })),
  };
  if (!pkg) {
    return { price: awaiting('Choose a package to see the exact price.'), config };
  }
  try {
    const estimate = estimateVendorSelection(
      currency,
      { id: pkg.id, name: pkg.name, priceMinor: pkg.priceMinor, unit: pkg.unit, minQuantity: pkg.minQuantity, maxQuantity: pkg.maxQuantity, capacity: pkg.capacity },
      option.extras.map((e) => ({ id: e.id, name: e.name, priceMinor: e.priceMinor, unit: e.unit as 'PER_EVENT', maxQuantity: e.maxQuantity })),
      { quantities: input.quantities ?? {}, extras: extras.map(({ row, quantity }) => ({ id: row.id, quantity })) },
    );
    if (estimate.totalMinor > MAX_TOTAL_MINOR) {
      // Beyond what a booking can store: refused in words instead of failing in the database.
      if (strict) throw Errors.validation([{ path: 'quantities', message: 'This total is too large to book online. Choose smaller quantities.' }]);
      throw new ListingGoneError('This total is too large to book online.');
    }
    const lines: PriceLine[] = estimate.lines.map((l, i) => ({ kind: i === 0 ? 'BASE' : 'EXTRA', label: l.label, detail: l.detail, amountMinor: l.amountMinor }));
    return { price: { status: 'LISTED', currency, lines, totalMinor: estimate.totalMinor, note: null }, config };
  } catch (error) {
    if (!(error instanceof VendorSelectionError)) throw error;
    if (strict) throw Errors.validation([{ path: 'quantities', message: SELECTION_ERRORS[error.code] }]);
    throw new ListingGoneError(SELECTION_ERRORS[error.code]);
  }
}

const ISSUE_TEXT: Record<AvailabilityIssue, string> = {
  MISALIGNED: 'times must match the venue’s booking steps',
  TOO_SHORT: 'shorter than the minimum hire',
  TOO_LONG: 'longer than the maximum hire',
  TOO_SOON: 'too soon to book',
  TOO_FAR: 'too far ahead to book',
  OUTSIDE_OPENING_HOURS: 'outside opening hours',
  CONFLICT: 'already booked then',
  BLACKOUT: 'closed that day',
  OVER_CAPACITY: 'more guests than it holds',
};

/**
 * Prices a venue for the chosen date, times and guests with the venue's own quote engine. Without a
 * schedule the price awaits confirmation — a venue's hire depends on when and how long.
 */
export async function priceVenue(db: Db, clock: Clock, venueId: string, schedule: VenueSchedule | null): Promise<PriceSnapshot> {
  const venue = await loadSchedulingVenue(db, venueId); // 404 when unpublished
  if (!schedule) return awaiting('Choose a date, a period and the guest count to see the exact price.');
  let quote: Quote;
  let available: boolean;
  let issues: AvailabilityIssue[];
  if (isPeriodSchedule(schedule)) {
    if (!isVenuePeriod(schedule.period)) return awaiting('Venues are booked for Morning, Lunch, Dinner or a Full Day.');
    const e = await evaluateVenuePeriod(db, venue, schedule.date, schedule.period, schedule.guestCount, clock());
    if (!e.quote) return awaiting(`${BOOKING_PERIOD_LABELS[schedule.period]} is not offered on that date.`);
    ({ quote, available, issues } = { quote: e.quote, available: e.available, issues: e.issues });
  } else {
    ({ quote, available, issues } = await evaluateSchedule(db, venue, schedule, clock()));
  }
  const lines: PriceLine[] = quote.lines.map((l) => ({
    kind: l.kind === 'RENTAL' ? 'BASE' : l.kind,
    label: l.label,
    detail: null,
    amountMinor: l.amountMinor,
  }));
  const note = available ? null : `Not available at the chosen time (${issues.map((i) => ISSUE_TEXT[i]).join(', ')}).`;
  return { status: 'LISTED', currency: quote.currency, lines, totalMinor: quote.totalMinor, note };
}

export const isNotFound = (error: unknown) => error instanceof AppError && error.status === 404;

/** Two prices are the same when currency, total and every line match. */
export function samePrice(a: Pick<PriceSnapshot, 'currency' | 'lines' | 'totalMinor'>, b: Pick<PriceSnapshot, 'currency' | 'lines' | 'totalMinor'>): boolean {
  if (a.currency !== b.currency || a.totalMinor !== b.totalMinor || a.lines.length !== b.lines.length) return false;
  return a.lines.every((l, i) => {
    const m = b.lines[i]!;
    return l.kind === m.kind && l.label === m.label && l.amountMinor === m.amountMinor && (l.detail ?? null) === (m.detail ?? null);
  });
}

export const priceLinesSchema = z.array(
  z.object({
    kind: z.enum(['BASE', 'EXTRA', 'FEE', 'TAX', 'CUSTOM', 'BOOKED']),
    label: z.string(),
    detail: z.string().nullable(),
    amountMinor: z.number().int(),
  }),
);

export const pendingPriceSchema = z.object({
  currency: z.string().nullable(),
  lines: priceLinesSchema,
  totalMinor: z.number().int().nullable(),
  pricedAt: z.string(),
  note: z.string().nullable().default(null),
});
export type PendingPrice = z.infer<typeof pendingPriceSchema>;
