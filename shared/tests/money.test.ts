import { describe, expect, it } from 'vitest';
import {
  MoneyError,
  add,
  allocate,
  applyBasisPoints,
  compare,
  isZero,
  money,
  multiply,
  subtract,
} from '../src/domain/money.js';

const usd = (n: number) => money(n, 'USD');

describe('DOM-MON-01 Money (integer minor units)', () => {
  describe('money()', () => {
    it('creates frozen values', () => {
      const m = usd(1050);
      expect(m).toEqual({ amountMinor: 1050, currency: 'USD' });
      expect(Object.isFrozen(m)).toBe(true);
    });

    it.each([10.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects non-safe-integer %s', (v) => {
      expect(() => usd(v)).toThrow(MoneyError);
    });

    it.each(['usd', 'US', 'USDT', '', '12A'])('rejects invalid currency %j', (c) => {
      expect(() => money(100, c)).toThrow('currency must be an ISO-4217 code');
    });

    it('accepts negative amounts (refunds/adjustments) and safe-integer bounds', () => {
      expect(usd(-500).amountMinor).toBe(-500);
      expect(usd(Number.MAX_SAFE_INTEGER).amountMinor).toBe(Number.MAX_SAFE_INTEGER);
    });
  });

  it('adds and subtracts exactly (no floating-point drift)', () => {
    expect(add(usd(10), usd(20)).amountMinor).toBe(30);
    expect(subtract(usd(10), usd(25)).amountMinor).toBe(-15);
  });

  it('rejects mixing currencies', () => {
    expect(() => add(usd(1), money(1, 'EUR'))).toThrow('Currency mismatch: USD vs EUR');
    expect(() => compare(usd(1), money(1, 'ETB'))).toThrow(MoneyError);
  });

  it('detects overflow beyond safe integers', () => {
    expect(() => add(usd(Number.MAX_SAFE_INTEGER), usd(1))).toThrow('Amount exceeds safe integer range');
    expect(() => subtract(usd(Number.MIN_SAFE_INTEGER), usd(1))).toThrow(MoneyError);
    expect(() => multiply(usd(Number.MAX_SAFE_INTEGER), 2)).toThrow(MoneyError);
  });

  it('multiplies by integer quantities only', () => {
    expect(multiply(usd(2500), 4).amountMinor).toBe(10000);
    expect(multiply(usd(2500), 0).amountMinor).toBe(0);
    expect(() => multiply(usd(2500), 1.5)).toThrow('quantity must be an integer');
  });

  describe('applyBasisPoints (banker’s rounding)', () => {
    it.each([
      [10000, 1500, 1500], // 15 % of 100.00
      [999, 1000, 100], // 99.9 → 100 (rounds up above half)
      [5, 5000, 2], // 2.5 → 2 (half to even)
      [15, 5000, 8], // 7.5 → 8 (half to even)
      [-5, 5000, -2], // symmetric for negatives
      [-15, 5000, -8],
      [1, 4999, 0], // below half rounds down
      [12345, 0, 0],
    ])('%i minor × %i bp = %i', (amount, bp, expected) => {
      expect(applyBasisPoints(usd(amount), bp).amountMinor).toBe(expected);
    });

    it('rejects fractional basis points', () => {
      expect(() => applyBasisPoints(usd(100), 12.5)).toThrow(MoneyError);
    });
  });

  describe('allocate', () => {
    it('splits without losing minor units', () => {
      const parts = allocate(usd(100), [1, 1, 1]);
      expect(parts.map((p) => p.amountMinor)).toEqual([34, 33, 33]);
      expect(parts.reduce((s, p) => s + p.amountMinor, 0)).toBe(100);
    });

    it('respects weighted ratios (deposit 30 % / balance 70 %)', () => {
      expect(allocate(usd(9999), [30, 70]).map((p) => p.amountMinor)).toEqual([3000, 6999]);
    });

    it('never assigns remainder to zero-ratio shares', () => {
      expect(allocate(usd(5), [0, 1, 1]).map((p) => p.amountMinor)).toEqual([0, 3, 2]);
    });

    it('allocates negative amounts symmetrically', () => {
      const parts = allocate(usd(-100), [1, 1, 1]);
      expect(parts.map((p) => p.amountMinor)).toEqual([-34, -33, -33]);
    });

    it.each([[[]], [[0, 0]], [[1, -1]], [[1.5, 1]]])('rejects invalid ratios %j', (ratios) => {
      expect(() => allocate(usd(100), ratios)).toThrow(MoneyError);
    });
  });

  it('compare and isZero', () => {
    expect(compare(usd(1), usd(2))).toBe(-1);
    expect(compare(usd(2), usd(1))).toBe(1);
    expect(compare(usd(2), usd(2))).toBe(0);
    expect(isZero(usd(0))).toBe(true);
    expect(isZero(usd(-1))).toBe(false);
  });
});
