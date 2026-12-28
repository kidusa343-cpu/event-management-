import { expect } from '@playwright/test';
import { test } from './test';

test.describe('FND-FE-01 / SEC-HDR-04 foundation', () => {
  test('home page renders and reports API + database readiness through the proxy', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Event Platform' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('API and database are available.');
  });

  test('pages are served with a nonce-based CSP and security headers', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /Content Security Policy/i.test(msg.text())) violations.push(msg.text());
    });
    const response = await page.goto('/');
    const headers = response!.headers();
    const csp = headers['content-security-policy'] ?? '';
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(csp).toContain("frame-ancestors 'none'");
    // Nothing is relaxed: scripts and <style> are nonce-only and inline style attributes are forbidden.
    expect(csp).toContain("style-src-attr 'none'");
    expect(csp).not.toContain('unsafe');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-powered-by']).toBeUndefined();
    // Next.js applied the nonce to its scripts, so the app hydrated without CSP violations.
    await expect(page.getByRole('status')).toHaveText('API and database are available.');
    expect(violations).toEqual([]);

    const second = await page.goto('/');
    expect(/'nonce-([^']+)'/.exec(second!.headers()['content-security-policy'] ?? '')?.[1]).not.toBe(nonce);
  });

  test('API is reachable same-origin and returns the error envelope for unknown routes', async ({ request }) => {
    const res = await request.get('/api/v1/does-not-exist');
    expect(res.status()).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('NOT_FOUND');
    expect(res.headers()['x-request-id']).toBe(body.error.requestId);
  });
});
