import { describe, expect, it } from 'vitest';
import {
  PASSWORD_POLICY,
  createOrganizationRequestSchema,
  emailSchema,
  loginRequestSchema,
  opaqueTokenSchema,
  orgIdParamsSchema,
  paginationQuerySchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
} from '../src/index.js';

const validRegister = {
  email: 'Alice@Example.COM ',
  password: 'correct horse battery',
  displayName: 'Alice',
};

describe('FND-VAL-01 shared request schemas', () => {
  describe('emailSchema', () => {
    it('normalizes by trimming and lower-casing', () => {
      expect(emailSchema.parse('  Bob@Example.Com ')).toBe('bob@example.com');
    });

    it.each(['', 'not-an-email', 'a@', '@b.com', "x' OR 1=1--@"])('rejects %j', (v) => {
      expect(emailSchema.safeParse(v).success).toBe(false);
    });

    it('enforces 254-char maximum boundary', () => {
      const local = 'a'.repeat(64);
      const domain = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`; // 64+1+189 = 254
      const ok = `${local}@${domain}`;
      expect(ok.length).toBe(254);
      expect(emailSchema.safeParse(ok).success).toBe(true);
      expect(emailSchema.safeParse(`a${ok}`).success).toBe(false);
    });
  });

  describe('registerRequestSchema', () => {
    it('accepts valid input and normalizes email', () => {
      const r = registerRequestSchema.parse(validRegister);
      expect(r.email).toBe('alice@example.com');
    });

    it('password length boundaries (min-1, min, max, max+1)', () => {
      const pw = (n: number) => ({ ...validRegister, password: 'x'.repeat(n) });
      expect(registerRequestSchema.safeParse(pw(PASSWORD_POLICY.minLength - 1)).success).toBe(false);
      expect(registerRequestSchema.safeParse(pw(PASSWORD_POLICY.minLength)).success).toBe(true);
      expect(registerRequestSchema.safeParse(pw(PASSWORD_POLICY.maxLength)).success).toBe(true);
      expect(registerRequestSchema.safeParse(pw(PASSWORD_POLICY.maxLength + 1)).success).toBe(false);
    });

    it('SEC-AUTHZ-05 rejects unknown fields (mass assignment)', () => {
      const r = registerRequestSchema.safeParse({ ...validRegister, platformRole: 'ADMIN' });
      expect(r.success).toBe(false);
    });

    it('rejects blank or control-character display names', () => {
      expect(registerRequestSchema.safeParse({ ...validRegister, displayName: '   ' }).success).toBe(false);
      expect(registerRequestSchema.safeParse({ ...validRegister, displayName: 'a\u0000b' }).success).toBe(false);
      expect(registerRequestSchema.safeParse({ ...validRegister, displayName: 'x'.repeat(101) }).success).toBe(false);
    });

    it('accepts Unicode display names', () => {
      expect(registerRequestSchema.parse({ ...validRegister, displayName: 'አበበ ቢቂላ' }).displayName).toBe('አበበ ቢቂላ');
    });

    it('rejects wrong types', () => {
      expect(registerRequestSchema.safeParse({ ...validRegister, password: 123456789012 }).success).toBe(false);
      expect(registerRequestSchema.safeParse(null).success).toBe(false);
    });
  });

  it('loginRequestSchema requires a non-empty password but does not apply the creation policy', () => {
    expect(loginRequestSchema.safeParse({ email: 'a@b.co', password: 'short' }).success).toBe(true);
    expect(loginRequestSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
    expect(loginRequestSchema.safeParse({ email: 'a@b.co', password: 'x'.repeat(129) }).success).toBe(false);
  });

  it('opaqueTokenSchema only accepts 43-char base64url tokens', () => {
    expect(opaqueTokenSchema.safeParse('A'.repeat(43)).success).toBe(true);
    expect(opaqueTokenSchema.safeParse('A'.repeat(42)).success).toBe(false);
    expect(opaqueTokenSchema.safeParse(`${'A'.repeat(42)}=`).success).toBe(false);
    expect(resetPasswordRequestSchema.safeParse({ token: '../etc/passwd', password: 'x'.repeat(12) }).success).toBe(false);
  });

  describe('PERF-05 paginationQuerySchema', () => {
    it('defaults limit to 20', () => {
      expect(paginationQuerySchema.parse({})).toEqual({ limit: 20 });
    });

    it('coerces numeric strings from query params', () => {
      expect(paginationQuerySchema.parse({ limit: '50' }).limit).toBe(50);
    });

    it.each(['0', '101', '-1', '1.5', 'abc'])('rejects limit %j', (limit) => {
      expect(paginationQuerySchema.safeParse({ limit }).success).toBe(false);
    });

    it('accepts limit boundaries 1 and 100', () => {
      expect(paginationQuerySchema.parse({ limit: '1' }).limit).toBe(1);
      expect(paginationQuerySchema.parse({ limit: '100' }).limit).toBe(100);
    });

    it('requires UUID cursors and rejects unknown params', () => {
      expect(paginationQuerySchema.safeParse({ cursor: '1' }).success).toBe(false);
      expect(paginationQuerySchema.safeParse({ offset: '10' }).success).toBe(false);
    });
  });

  it('orgIdParamsSchema rejects non-UUID ids before reaching the database', () => {
    expect(orgIdParamsSchema.safeParse({ orgId: '1 OR 1=1' }).success).toBe(false);
    expect(orgIdParamsSchema.safeParse({ orgId: '8f14e45f-ceea-467f-a8f9-1e6b1c4f6f3a' }).success).toBe(true);
  });

  it('createOrganizationRequestSchema validates name and kind', () => {
    expect(createOrganizationRequestSchema.safeParse({ name: 'A', kind: 'VENDOR' }).success).toBe(false);
    expect(createOrganizationRequestSchema.safeParse({ name: 'Acme Halls', kind: 'BANK' }).success).toBe(false);
    expect(createOrganizationRequestSchema.parse({ name: '  Acme Halls ', kind: 'VENUE_OPERATOR' }).name).toBe('Acme Halls');
  });
});
