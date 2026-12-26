import argon2 from 'argon2';
import { describe, expect, it } from 'vitest';
import { hashPassword, passwordNeedsRehash, verifyDummyPassword, verifyPassword } from '../../src/lib/password.js';

describe('SEC-AUTH-01 password hashing', () => {
  it('produces salted argon2id hashes with the configured parameters', async () => {
    const a = await hashPassword('correct horse battery');
    const b = await hashPassword('correct horse battery');
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(a).not.toBe(b); // unique salt
  });

  it('verifies correct passwords and rejects wrong ones', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(await verifyPassword(hash, 'correct horse battery')).toBe(true);
    expect(await verifyPassword(hash, 'correct horse batterY')).toBe(false);
    expect(await verifyPassword(hash, '')).toBe(false);
  });

  it('treats malformed hashes as mismatch instead of throwing', async () => {
    expect(await verifyPassword('not-a-hash', 'x')).toBe(false);
  });

  it('flags weaker or malformed hashes for rehash', async () => {
    expect(passwordNeedsRehash(await hashPassword('x'))).toBe(false);
    const weak = await argon2.hash('x', { type: argon2.argon2id, timeCost: 1, memoryCost: 8192 });
    expect(passwordNeedsRehash(weak)).toBe(true);
    expect(passwordNeedsRehash('garbage')).toBe(true);
  });

  it('dummy verification completes without throwing', async () => {
    await expect(verifyDummyPassword('anything')).resolves.toBeUndefined();
  });
});
