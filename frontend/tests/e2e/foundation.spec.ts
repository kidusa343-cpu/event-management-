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
      if (msg.type() === 'error' && /Content[- ]Security[- ]Policy/i.test(msg.text())) violations.push(msg.text());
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

  test('UI-GLASS-01 the frosted bars and cards are frosted in the built stylesheets too', async ({ page }) => {
    await page.goto('/login');
    // The build adds the -webkit- twin of this rule for Safari. Written by hand as well, it kept only the
    // twin, which no other browser reads.
    const built = await page.evaluate(async () => {
      const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
      const css = (await Promise.all(links.map(async (l) => (await fetch(l.href)).text()))).join('\n');
      const count = (rule: RegExp) => (css.match(rule) ?? []).length;
      return { standard: count(/(?<!-webkit-)backdrop-filter:/g), safari: count(/-webkit-backdrop-filter:/g) };
    });
    expect(built.safari).toBeGreaterThan(5);
    expect(built.standard).toBe(built.safari);
    expect(await page.locator('.site-header').evaluate((bar) => getComputedStyle(bar).backdropFilter)).toContain('blur');
  });

  test('UI-GLASS-02 the search panel over the hero photo is frosted, not just see-through', async ({ page, context, browserName }) => {
    // Without a graphics card, Firefox and WebKit leave the blur out of every page, also of one with nothing else on it.
    test.skip(browserName !== 'chromium', 'Only Chromium draws the blur in a headless run');
    // Narrow stripes instead of the photos: glass turns them into one even grey, a see-through panel does not.
    const stripes = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><pattern id="p" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M0 0h8v16H0z" fill="#fff"/></pattern><path d="M0 0h1600v1000H0z"/><path d="M0 0h1600v1000H0z" fill="url(#p)"/></svg>';
    await page.route('**/_next/image?*', (route) => route.fulfill({ contentType: 'image/svg+xml', body: stripes }));
    await page.goto('/venues');
    const panel = page.getByRole('search', { name: 'Search venues' });
    const reader = await context.newPage(); // a blank page may read pixels; the site's own content policy forbids it
    /** How far the lightest and the darkest point lie apart on a line `offset` px below the panel's top edge. */
    const contrast = async (offset: number) => {
      const box = (await panel.boundingBox())!;
      const shot = await page.screenshot({ clip: { x: box.x + 40, y: box.y + offset, width: 320, height: 1 } });
      return reader.evaluate(async (png) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const canvas = new OffscreenCanvas(image.width, 1).getContext('2d')!;
        canvas.drawImage(image, 0, 0);
        const { data } = canvas.getImageData(0, 0, image.width, 1);
        const green = Array.from({ length: image.width }, (_, x) => data[x * 4 + 1]!);
        return Math.max(...green) - Math.min(...green);
      }, shot.toString('base64'));
    };
    await expect.poll(() => contrast(-14), { message: 'the stripes show above the panel' }).toBeGreaterThan(40);
    await expect.poll(() => contrast(4), { message: 'and are blurred away inside it' }).toBeLessThan(12);
  });

  test('SES-E2E-01 a connection cut in the middle of loading ends on our own page, and "Try again" recovers', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /Content[- ]Security[- ]Policy/i.test(msg.text())) violations.push(msg.text());
    });
    const couldNotLoad = page.getByRole('heading', { name: 'We couldn’t load this page' });
    // The first request loses the end of the page; the second one (the whole page again) loses even its frame.
    let cut: 'content' | 'frame' | 'nothing' = 'content';
    await page.route((url) => url.pathname === '/venues' && !url.search.includes('category'), async (route) => {
      if (cut === 'nothing') return route.continue();
      const answer = await route.fetch();
      const body = await answer.text();
      const frame = body.indexOf('\n', body.indexOf('\n0:') + 1) + 1;
      expect(frame, 'the answer starts with the plan of the page').toBeGreaterThan(1);
      return route.fulfill({ response: answer, body: body.slice(0, cut === 'frame' ? frame : body.length / 2) });
    });
    await page.goto('/explore');
    await page.waitForLoadState('networkidle');
    await page.getByRole('contentinfo').getByRole('link', { name: 'Browse venues' }).click();
    await expect(couldNotLoad).toBeVisible();
    await expect(page.getByRole('banner')).toBeVisible();

    cut = 'frame';
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('banner')).toBeHidden();
    await expect(couldNotLoad).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'classic');
    // Its styles are there too: the heading is set in the site's own typeface.
    expect(await couldNotLoad.evaluate((h) => getComputedStyle(h).fontFamily)).toMatch(/Cormorant/);

    cut = 'nothing';
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(couldNotLoad).toBeHidden();
    expect(violations).toEqual([]);
  });

  test('API is reachable same-origin and returns the error envelope for unknown routes', async ({ request }) => {
    const res = await request.get('/api/v1/does-not-exist');
    expect(res.status()).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('NOT_FOUND');
    expect(res.headers()['x-request-id']).toBe(body.error.requestId);
  });
});
