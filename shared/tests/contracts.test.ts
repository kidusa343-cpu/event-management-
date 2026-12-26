import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  API_PREFIX,
  ERROR_CODES,
  ROUTES,
  SAFE_HTTP_METHODS,
  apiPath,
  dataEnvelope,
  errorResponseSchema,
  pageEnvelope,
} from '../src/index.js';

describe('FND-CT-01 shared API contracts', () => {
  it('uses a versioned API prefix', () => {
    expect(API_PREFIX).toBe('/api/v1');
    expect(apiPath(ROUTES.auth.login)).toBe('/api/v1/auth/login');
  });

  it('encodes dynamic path segments', () => {
    expect(ROUTES.organizations.item('a/b')).toBe('/organizations/a%2Fb');
    expect(ROUTES.organizations.members('x y')).toBe('/organizations/x%20y/members');
  });

  it('treats only GET/HEAD/OPTIONS as safe methods', () => {
    expect([...SAFE_HTTP_METHODS].sort()).toEqual(['GET', 'HEAD', 'OPTIONS']);
  });

  it('error envelope accepts known codes and rejects unknown ones', () => {
    const ok = { error: { code: 'NOT_FOUND', message: 'x', requestId: 'r' } };
    expect(errorResponseSchema.parse(ok)).toEqual(ok);
    expect(errorResponseSchema.safeParse({ error: { ...ok.error, code: 'TEAPOT' } }).success).toBe(false);
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
  });

  it('data and page envelopes validate payload shape', () => {
    const item = z.object({ id: z.string() });
    expect(dataEnvelope(item).safeParse({ data: { id: '1' } }).success).toBe(true);
    expect(dataEnvelope(item).safeParse({ data: { id: 1 } }).success).toBe(false);
    const page = pageEnvelope(item);
    expect(page.safeParse({ data: [{ id: '1' }], page: { nextCursor: null, limit: 20 } }).success).toBe(true);
    expect(page.safeParse({ data: [], page: { nextCursor: null, limit: 0 } }).success).toBe(false);
  });
});
