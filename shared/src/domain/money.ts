/**
 * Money in integer minor units (e.g. cents) with an ISO-4217 currency code.
 * Floating point is never used for amounts.
 */
export interface Money {
  readonly amountMinor: number;
  readonly currency: string;
}

export class MoneyError extends Error {
  override readonly name = 'MoneyError';
}

const CURRENCY_RE = /^[A-Z]{3}$/;

function toSafe(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new MoneyError('Amount exceeds safe integer range');
  }
  return Number(value);
}

export function money(amountMinor: number, currency: string): Money {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new MoneyError('amountMinor must be a safe integer (minor units)');
  }
  if (!CURRENCY_RE.test(currency)) {
    throw new MoneyError('currency must be an ISO-4217 code');
  }
  return Object.freeze({ amountMinor, currency });
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new MoneyError(`Currency mismatch: ${a.currency} vs ${b.currency}`);
  }
}

export function add(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(toSafe(BigInt(a.amountMinor) + BigInt(b.amountMinor)), a.currency);
}

export function subtract(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(toSafe(BigInt(a.amountMinor) - BigInt(b.amountMinor)), a.currency);
}

export function multiply(m: Money, quantity: number): Money {
  if (!Number.isSafeInteger(quantity)) {
    throw new MoneyError('quantity must be an integer');
  }
  return money(toSafe(BigInt(m.amountMinor) * BigInt(quantity)), m.currency);
}

/** Round-half-to-even integer division of a by b (b > 0). */
function divideHalfEven(a: bigint, b: bigint): bigint {
  const negative = a < 0n;
  const absA = negative ? -a : a;
  let q = absA / b;
  const r = absA % b;
  const twice = r * 2n;
  if (twice > b || (twice === b && q % 2n === 1n)) q += 1n;
  return negative ? -q : q;
}

/** Apply a rate in basis points (1 bp = 0.01 %), banker's rounding. 1500 bp = 15 %. */
export function applyBasisPoints(m: Money, basisPoints: number): Money {
  if (!Number.isSafeInteger(basisPoints)) {
    throw new MoneyError('basisPoints must be an integer');
  }
  return money(
    toSafe(divideHalfEven(BigInt(m.amountMinor) * BigInt(basisPoints), 10_000n)),
    m.currency,
  );
}

/**
 * Split an amount by integer ratios without losing a minor unit
 * (largest-remainder method; leftover units go to the earliest shares).
 */
export function allocate(m: Money, ratios: readonly number[]): Money[] {
  if (ratios.length === 0) throw new MoneyError('ratios must not be empty');
  if (ratios.some((r) => !Number.isSafeInteger(r) || r < 0)) {
    throw new MoneyError('ratios must be non-negative integers');
  }
  const total = ratios.reduce((s, r) => s + BigInt(r), 0n);
  if (total === 0n) throw new MoneyError('ratios must not all be zero');
  const amount = BigInt(m.amountMinor);
  const shares = ratios.map((r) => (amount * BigInt(r)) / total);
  let remainder = amount - shares.reduce((s, v) => s + v, 0n);
  const step = remainder >= 0n ? 1n : -1n;
  for (let i = 0; remainder !== 0n; i = (i + 1) % shares.length) {
    if (ratios[i] === 0) continue;
    shares[i] = (shares[i] ?? 0n) + step;
    remainder -= step;
  }
  return shares.map((s) => money(toSafe(s), m.currency));
}

export function compare(a: Money, b: Money): -1 | 0 | 1 {
  assertSameCurrency(a, b);
  if (a.amountMinor === b.amountMinor) return 0;
  return a.amountMinor < b.amountMinor ? -1 : 1;
}

export function isZero(m: Money): boolean {
  return m.amountMinor === 0;
}
