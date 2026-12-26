import { describe, expect, it } from 'vitest';
import { generateToken, hashToken, tokenMatchesHash } from '../../src/lib/crypto.js';

describe('SEC-AUTH-05 token crypto', () => {
  it('generates 256-bit base64url tokens that do not repeat', () => {
    const tokens = new Set(Array.from({ length: 1000 }, generateToken));
    expect(tokens.size).toBe(1000);
    for (const t of tokens) expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('hashes deterministically to 64 hex chars', () => {
    expect(hashToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(hashToken('abc')).toHaveLength(64);
  });

  it('compares tokens against stored hashes', () => {
    const token = generateToken();
    expect(tokenMatchesHash(token, hashToken(token))).toBe(true);
    expect(tokenMatchesHash(`${token}x`, hashToken(token))).toBe(false);
    expect(tokenMatchesHash(token, 'abcd')).toBe(false); // wrong length stored hash
  });
});
