import { expect, test, type Page } from '@playwright/test';
import { firstOpenDay, pickDay } from './calendar';

/**
 * RESP-E2E: every page must fit every screen. Each page is loaded once and resized through the
 * widths below; `layoutProblems` then looks for sideways scrolling, content cut off at the edge,
 * clipped text, overlapping controls, undersized touch targets and broken header items.
 */
const WIDTHS = [320, 360, 390, 430, 600, 768, 834, 961, 1024, 1100, 1280, 1440];
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? '';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? '';

async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const problems = new Set<string>();
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}.${String(el.getAttribute('class') ?? '').split(' ')[0]} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`;
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      // Headings hidden on purpose for the card layout stay available to screen readers only.
      if (el.closest('thead') && getComputedStyle(el.closest('thead')!).clipPath !== 'none') return false;
      return r.width > 1 && r.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    };
    // Sideways-scrolling regions (the category chips) may hold content wider than the screen.
    const inScroller = (el: Element) => {
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(a).overflowX)) return true;
      }
      return false;
    };
    // Neighbouring carousel slides intentionally peek in from the edges.
    const decorative = '[aria-hidden="true"], [inert], .carousel__slide:not([data-offset="0"]), next-route-announcer';

    const extra = document.documentElement.scrollWidth - vw;
    if (extra > 0) problems.add(`page scrolls sideways by ${extra}px`);

    const controls: Element[] = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (el.closest(decorative) || !shown(el)) continue;
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const control = el.matches('a, button, select, textarea, input:not([type=radio]):not([type=checkbox])');
      const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
      if ((control || ownText) && (r.right > vw + 1 || r.left < -1) && !inScroller(el)) {
        problems.add(`cut off at the screen edge: ${name(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
      }
      if (ownText && /hidden|clip/.test(style.overflowX) && style.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2) {
        problems.add(`clipped text: ${name(el)}`);
      }
      if (control && style.display !== 'inline') {
        controls.push(el);
        if (r.width < 24 || r.height < 24) problems.add(`touch target under 24px: ${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
    controls.forEach((a, i) => {
      const ar = a.getBoundingClientRect();
      for (const b of controls.slice(i + 1)) {
        // The sticky header/category bar and fields with a button inside them overlap by design.
        if (a.contains(b) || b.contains(a) || a.closest('.site-header') !== b.closest('.site-header')) continue;
        if (a.closest('.category-rail') !== b.closest('.category-rail') || (a.tagName === 'INPUT' && b.parentElement === a.parentElement)) continue;
        const br = b.getBoundingClientRect();
        const w = Math.min(ar.right, br.right) - Math.max(ar.left, br.left);
        const h = Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top);
        if (w > 2 && h > 2) problems.add(`overlap: ${name(a)} and ${name(b)}`);
      }
    });

    const bar = document.querySelector('.site-header')!.getBoundingClientRect();
    const toggle = document.querySelector('.site-nav__toggle')!;
    const items = shown(toggle) ? [toggle] : [...document.querySelectorAll('.site-nav__links a, .site-nav__links button, .theme-switcher__option')];
    for (const el of [document.querySelector('.wordmark')!, ...items]) {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!shown(el) || !hit || !el.contains(hit)) problems.add(`header item not reachable: ${name(el)}`);
      if (r.top < bar.top || r.bottom > bar.bottom) problems.add(`header item outside the bar: ${name(el)}`);
      if (el.matches('a:not(.wordmark), .link-button') && r.height > 50) problems.add(`header item wraps: ${name(el)}`);
    }
    return [...problems];
  });
}

async function checkAllWidths(page: Page, label: string) {
  const found: string[] = [];
  await page.mouse.move(0, 0); // hover effects would skew the measurements
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(150); // let the layout settle (motion is off)
    found.push(...(await layoutProblems(page)).map((p) => `${label} @${width}: ${p}`));
  }
  expect.soft(found).toEqual([]);
}

async function signIn(page: Page) {
  test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD are not configured (.env)');
  await page.goto('/login');
  await page.getByLabel('Email').fill(ADMIN_EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/venues$/);
}

test.describe('RESP-E2E layout fits every screen', () => {
  test.setTimeout(180_000);
  // Reduced motion shows every scroll-reveal section at once, so none is skipped as "not visible yet".
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

  test('signed-out pages', async ({ page }) => {
    for (const path of ['/', '/venues', '/venues?location=vienna', '/venues?location=nowhere-at-all', '/venues/grand-aurelia-ballroom',
      '/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/no-such-page']) {
      await page.goto(path);
      await checkAllWidths(page, path);
    }
  });

  test('the header still fits a 320px phone while the web fonts have not loaded', async ({ page }) => {
    await page.route(/\.woff2?(\?|$)/, (route) => route.abort());
    await page.setViewportSize({ width: 320, height: 568 });
    for (const path of ['/venues', '/login', '/register']) {
      await page.goto(path);
      expect(await layoutProblems(page), path).toEqual([]);
    }
  });

  test('a long password does not run under the "Show password" button', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/login');
    const space = await page.getByLabel('Password', { exact: true }).evaluate((input) => ({
      reserved: parseFloat(getComputedStyle(input).paddingRight),
      needed: input.getBoundingClientRect().right - input.parentElement!.querySelector('button')!.getBoundingClientRect().left,
    }));
    expect(space.reserved).toBeGreaterThanOrEqual(space.needed);
  });

  test('signed-in pages, including the price breakdown and event workspace', async ({ page }) => {
    await signIn(page);
    for (const path of ['/venues', '/planning', '/manage', '/account']) {
      await page.goto(path);
      await checkAllWidths(page, path);
    }
    await page.goto('/planning');
    const workspace = page.getByRole('link', { name: 'Open event workspace' }).first();
    if (await workspace.count()) {
      await page.goto((await workspace.getAttribute('href'))!);
      await checkAllWidths(page, '/events/[id]');
    }
    await page.goto('/venues/grand-aurelia-ballroom');
    const panel = page.getByTestId('venue-booking');
    await pickDay(panel, await firstOpenDay(panel, new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10)));
    await panel.locator('.period-card:not([disabled])').first().click();
    await expect(page.getByLabel('Your booking')).toBeVisible();
    await checkAllWidths(page, 'venue with quote');
  });
});

test.describe('NAV-E2E navigation bar', () => {
  test('phone menu: every item is reachable; closes on Escape, outside click and navigation', async ({ page }) => {
    await signIn(page);
    // 568x320 is a small phone held sideways: the menu must scroll rather than run off the screen.
    for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 834, height: 1112 }, { width: 568, height: 320 }]) {
      await page.setViewportSize(size);
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      const nav = page.getByRole('navigation', { name: 'Main' });
      await expect(nav).toBeHidden();
      await menu.click();
      for (const item of [...['Explore', 'Venues', 'My Planning', 'Manage', 'Account'].map((name) => nav.getByRole('link', { name })),
        nav.getByRole('button', { name: 'Sign out' }), page.getByRole('radiogroup', { name: 'Appearance' }).getByText('Dark')]) {
        await item.click({ trial: true }); // scrolls it into view and proves nothing covers it
        await expect(item).toBeInViewport({ ratio: 0.95 }); // allow sub-pixel rounding
      }
      await page.keyboard.press('Escape');
      await expect(nav).toBeHidden();
      await expect(menu).toBeFocused();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.mouse.click(195, 800);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'My Planning' }).click();
    await expect(page).toHaveURL(/\/planning(\/[0-9a-f-]{36})?$/);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  });

  test('desktop bar: links work and the current page is marked', async ({ page }) => {
    await signIn(page);
    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const [name, path] of [['My Planning', '/planning'], ['Manage', '/manage'], ['Account', '/account'], ['Explore', '/explore'], ['Venues', '/venues']] as const) {
      await nav.getByRole('link', { name }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(nav.locator('[aria-current="page"]')).toHaveText(name);
    }
    await nav.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(nav.getByRole('link', { name: 'Create account' })).toBeVisible();
  });
});
