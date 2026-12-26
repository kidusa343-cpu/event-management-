/**
 * Server-side venue pricing. All amounts are integer minor units; the client never supplies prices.
 */
import { durationMinutes, type TimeRange } from './time-range.js';
import { zonedParts } from './zoned-time.js';

export interface PricingRule {
  label: string;
  /** 0 = Sunday … 6 = Saturday, venue-local */
  daysOfWeek: readonly number[];
  /** Venue-local minutes after midnight, half-open [start, end) */
  startMinute: number;
  endMinute: number;
  /** Multiplier on the base hourly rate in basis points (15000 = 150 %). */
  rateBasisPoints: number;
}

export type Fee =
  | { label: string; kind: 'FIXED'; amountMinor: number }
  | { label: string; kind: 'PERCENT'; basisPoints: number };

export interface VenuePricing {
  currency: string;
  hourlyRateMinor: number;
  rules: readonly PricingRule[];
  fees: readonly Fee[];
  taxBasisPoints: number;
  depositBasisPoints: number;
}

export interface QuoteSegment {
  label: string;
  minutes: number;
  rateBasisPoints: number;
  amountMinor: number;
}

export interface QuoteLine {
  kind: 'RENTAL' | 'FEE' | 'TAX';
  label: string;
  amountMinor: number;
}

export interface Quote {
  currency: string;
  durationMinutes: number;
  segments: QuoteSegment[];
  lines: QuoteLine[];
  rentalMinor: number;
  feesMinor: number;
  taxMinor: number;
  totalMinor: number;
  depositMinor: number;
}

export const STANDARD_RATE_LABEL = 'Standard rate';

function divideHalfEven(a: bigint, b: bigint): bigint {
  const negative = a < 0n;
  const absA = negative ? -a : a;
  let q = absA / b;
  const twice = (absA % b) * 2n;
  if (twice > b || (twice === b && q % 2n === 1n)) q += 1n;
  return negative ? -q : q;
}

const bps = (amount: number, basisPoints: number) =>
  Number(divideHalfEven(BigInt(amount) * BigInt(basisPoints), 10_000n));

function assertPricing(p: VenuePricing): void {
  if (!/^[A-Z]{3}$/.test(p.currency)) throw new Error('currency must be an ISO-4217 code');
  if (!Number.isSafeInteger(p.hourlyRateMinor) || p.hourlyRateMinor < 0) {
    throw new Error('hourlyRateMinor must be a non-negative integer');
  }
}

function rateAt(rules: readonly PricingRule[], dayOfWeek: number, minute: number) {
  let best: { label: string; rateBasisPoints: number } = { label: STANDARD_RATE_LABEL, rateBasisPoints: 10_000 };
  for (const r of rules) {
    if (r.daysOfWeek.includes(dayOfWeek) && minute >= r.startMinute && minute < r.endMinute) {
      if (best.label === STANDARD_RATE_LABEL || r.rateBasisPoints > best.rateBasisPoints) best = r;
    }
  }
  return best;
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ') || '0 min';
}

export function calculateQuote(pricing: VenuePricing, range: TimeRange, timeZone: string, stepMinutes: number): Quote {
  assertPricing(pricing);
  const total = durationMinutes(range);
  const segments: QuoteSegment[] = [];

  for (let offset = 0; offset < total; offset += stepMinutes) {
    const minutes = Math.min(stepMinutes, total - offset);
    const at = new Date(range.start.getTime() + offset * 60_000);
    const local = zonedParts(at, timeZone);
    const rate = rateAt(pricing.rules, local.dayOfWeek, local.minuteOfDay);
    const last = segments.at(-1);
    if (last && last.label === rate.label && last.rateBasisPoints === rate.rateBasisPoints) last.minutes += minutes;
    else segments.push({ label: rate.label, minutes, rateBasisPoints: rate.rateBasisPoints, amountMinor: 0 });
  }
  for (const s of segments) {
    s.amountMinor = Number(
      divideHalfEven(BigInt(pricing.hourlyRateMinor) * BigInt(s.minutes) * BigInt(s.rateBasisPoints), 600_000n),
    );
  }

  const rentalMinor = segments.reduce((sum, s) => sum + s.amountMinor, 0);
  const lines: QuoteLine[] = [{ kind: 'RENTAL', label: `Venue rental (${formatDuration(total)})`, amountMinor: rentalMinor }];
  for (const fee of pricing.fees) {
    const amountMinor = fee.kind === 'FIXED' ? fee.amountMinor : bps(rentalMinor, fee.basisPoints);
    lines.push({ kind: 'FEE', label: fee.label, amountMinor });
  }
  const feesMinor = lines.filter((l) => l.kind === 'FEE').reduce((s, l) => s + l.amountMinor, 0);
  const taxMinor = bps(rentalMinor + feesMinor, pricing.taxBasisPoints);
  if (pricing.taxBasisPoints > 0) lines.push({ kind: 'TAX', label: 'Tax', amountMinor: taxMinor });
  const totalMinor = rentalMinor + feesMinor + taxMinor;

  return {
    currency: pricing.currency,
    durationMinutes: total,
    segments,
    lines,
    rentalMinor,
    feesMinor,
    taxMinor,
    totalMinor,
    depositMinor: bps(totalMinor, pricing.depositBasisPoints),
  };
}
