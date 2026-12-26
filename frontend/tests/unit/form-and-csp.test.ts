import { describe, expect, it } from 'vitest';
import { loginRequestSchema } from '@event-platform/shared';
import { validateForm } from '@/lib/form';
import { buildCsp } from '@/proxy';

describe('validateForm', () => {
  it('returns parsed data on success', () => {
    expect(validateForm(loginRequestSchema, { email: 'A@B.co', password: 'p' })).toEqual({
      ok: true,
      data: { email: 'a@b.co', password: 'p' },
    });
  });

  it('returns the first error per field', () => {
    const r = validateForm(loginRequestSchema, { email: '', password: '' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['email', 'password']);
  });

  it('reports root-level errors under "form"', () => {
    const r = validateForm(loginRequestSchema, null);
    expect(r).toEqual({ ok: false, errors: { form: expect.any(String) } });
  });
});

describe('SEC-HDR-04 buildCsp', () => {
  it('production policy is nonce-based without unsafe directives', () => {
    const csp = buildCsp('abc', false);
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).toContain("style-src 'self' 'nonce-abc'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    // Inline style attributes are forbidden too (images are positioned by CSS classes, not next/image).
    expect(csp).toContain("style-src-attr 'none'");
    expect(csp).not.toContain('unsafe');
  });

  it('development policy allows eval/inline styles for tooling only', () => {
    const csp = buildCsp('abc', true);
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("style-src-attr 'unsafe-inline'");
    expect(csp).toContain('connect-src \'self\' ws: wss:');
  });
});
