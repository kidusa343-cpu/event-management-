import { expect, type Page } from '@playwright/test';
import { VENDOR_CATEGORIES, VENDOR_CATEGORY_INFO, type Guest } from '@event-platform/shared';
import { test } from './test';
import { firstOpenDay, pickDay } from './calendar';
import { callApi, signInAsVendor } from './vendor';
import { CATEGORY_LABELS } from '../../src/lib/format';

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
    const cuttingBox = (el: Element) => {
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        if (/hidden|clip/.test(getComputedStyle(a).overflowX)) return a;
      }
      return null;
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
      // Words reaching out of the rounded box they lie in (a card, a photo tile) are cut off there.
      const box = ownText && !inScroller(el) ? cuttingBox(el) : null;
      if (box) {
        const words = document.createRange();
        words.selectNodeContents(el);
        const right = Math.max(...[...words.getClientRects()].map((w) => w.right));
        if (right > box.getBoundingClientRect().right + 1) problems.add(`cut off by its box: ${name(el)} by ${Math.round(right - box.getBoundingClientRect().right)}px`);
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
        if (a.contains(b) || b.contains(a) || a.closest('.site-header, .vd-top') !== b.closest('.site-header, .vd-top')) continue;
        if (a.closest('.category-rail') !== b.closest('.category-rail') || (a.tagName === 'INPUT' && b.parentElement === a.parentElement)) continue;
        const br = b.getBoundingClientRect();
        const w = Math.min(ar.right, br.right) - Math.max(ar.left, br.left);
        const h = Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top);
        if (w > 2 && h > 2) problems.add(`overlap: ${name(a)} and ${name(b)}`);
      }
    });

    // Every item of a bar is visible, uncovered, inside the bar and on one line.
    const checkBar = (barEl: Element, items: Element[]) => {
      const bar = barEl.getBoundingClientRect();
      for (const el of items) {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!shown(el) || !hit || !el.contains(hit)) problems.add(`header item not reachable: ${name(el)}`);
        if (r.top < bar.top || r.bottom > bar.bottom) problems.add(`header item outside the bar: ${name(el)}`);
        if (el.matches('a:not(.wordmark, .vd-nav__link), .link-button') && r.height > 50) problems.add(`header item wraps: ${name(el)}`);
      }
    };
    const vendorBar = document.querySelector('.vd-top__inner');
    if (vendorBar) {
      // The vendor website: its bar at the top, and its five sections there or (on a phone) at the bottom.
      for (const words of vendorBar.querySelectorAll('.wordmark__text, .vd-nav__link span, .vd-account__name, .vd-top__links a')) {
        const range = document.createRange();
        range.selectNodeContents(words);
        const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        if (shown(words) && lines.size > 1) problems.add(`header item wraps: ${name(words)}`);
        if (shown(words) && words.scrollWidth > words.clientWidth + 1) problems.add(`header item shortened: ${name(words)}`);
      }
      checkBar(vendorBar, [vendorBar.querySelector('.wordmark')!, ...vendorBar.querySelectorAll('.vd-account__toggle, .vd-top__links .button')]);
      const sections = vendorBar.querySelector('.vd-nav');
      if (sections) {
        const links = [...sections.querySelectorAll('.vd-nav__link')];
        if (links.length !== 5) problems.add(`the vendor navigation has ${links.length} sections`);
        checkBar(sections, links);
        const box = sections.getBoundingClientRect();
        if (box.bottom > window.innerHeight + 1 || box.top < -1) problems.add('the vendor navigation is off the screen');
      }
      return [...problems];
    }
    if (document.querySelector('.inv-room--guest')) return [...problems]; // an invitation stands alone, without the site's header
    const toggle = document.querySelector('.site-nav__toggle')!;
    const items = shown(toggle) ? [toggle] : [...document.querySelectorAll('.site-nav__links a, .site-nav__links button, .theme-switcher__option')];
    checkBar(document.querySelector('.site-header')!, [document.querySelector('.wordmark')!, ...items]);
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
  test.slow();
  // Reduced motion shows every scroll-reveal section at once, so none is skipped as "not visible yet".
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

  test('signed-out pages', async ({ page }) => {
    for (const path of ['/', '/venues', '/venues?location=vienna', '/venues?location=nowhere-at-all', '/venues/grand-aurelia-ballroom',
      '/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/invite/an-invitation-that-is-gone', '/no-such-page', '/vendor', '/vendor/login', '/vendor/register']) {
      await page.goto(path);
      await checkAllWidths(page, path);
    }
  });

  test('Explore, the categories, vendors and their options', async ({ page }) => {
    for (const path of ['/explore', ...VENDOR_CATEGORIES.map((c) => `/explore/${VENDOR_CATEGORY_INFO[c].slug}`), '/explore/no-such-category', '/flights',
      '/vendors/saba-table-catering', '/vendors/meridian-chauffeurs', '/vendors/meridian-chauffeurs/rolls-royce-wraith', '/vendors/pulse-dj-collective']) {
      await page.goto(path);
      await checkAllWidths(page, path);
    }
  });

  test('every kind of venue fits its tile on a small phone, also one that nobody offers yet', async ({ page }) => {
    await page.goto('/venues');
    await expect(page.locator('.category-tile__name').first()).toBeAttached();
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const label of Object.values(CATEGORY_LABELS)) {
        await page.locator('.category-tile__name').first().evaluate((el, words) => { el.textContent = words; }, label);
        expect(await layoutProblems(page), `${label} @${width}`).toEqual([]);
      }
    }
  });

  test('the header still fits a 320px phone while the web fonts have not loaded', async ({ page }) => {
    await page.route(/\.woff2?(\?|$)/, (route) => route.abort());
    await page.setViewportSize({ width: 320, height: 568 });
    for (const path of ['/venues', '/login', '/register', '/vendor', '/vendor/login']) {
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
    for (const path of ['/venues', '/planning', '/account']) {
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

  test('an event with choices in it: My Planning and every page of the event', async ({ page }) => {
    await signIn(page);
    const post = async (path: string, body: unknown) => {
      const answer = await callApi(page, 'POST', path, body);
      expect(answer.status, `${path} ${JSON.stringify(answer.body)}`).toBe(201);
      return (answer.body as { data: { id: string } }).data;
    };
    type Vendor = { slug: string; services: { slug: string; packages: { id: string }[] }[] };
    const { id } = await post('/workspaces', { name: 'Hanna and Dawit’s wedding celebration', eventType: 'WEDDING' });
    for (const [slug, status] of [['saba-table-catering', 'SELECTED'], ['saba-table-catering', 'SAVED'], ['meridian-chauffeurs', 'SELECTED']] as const) {
      const vendor = ((await callApi(page, 'GET', `/vendors/${slug}`)).body as { data: Vendor }).data;
      const option = vendor.services[0]!;
      const choice = option.packages[status === 'SAVED' ? option.packages.length - 1 : 0]!;
      await post(`/workspaces/${id}/items`, { source: 'VENDOR_OPTION', vendorSlug: slug, optionSlug: option.slug, packageId: choice.id, status });
    }
    await post(`/workspaces/${id}/items`, { source: 'CUSTOM', category: 'DECORATION_SETUP', title: 'Flowers from the family garden', amountMinor: 1_250_000, status: 'SELECTED' });
    // Guests with long names and answers, and the invitation as one of them sees it.
    for (const guest of [{ name: 'Alemayehu Woldegebriel Haileselassie', phone: '+251911000001', dietary: 'Fasting food, and no peanuts or sesame please', plusOnes: 3, group: 'Family' }, { name: 'Liya' }]) await post(`/workspaces/${id}/guests`, guest);
    const list = (await callApi(page, 'GET', `/workspaces/${id}/guests`)).body as { data: { guests: Guest[] } };
    await checkInvitation(page, `/rsvp/${list.data.guests.find((g) => g.plusOnes > 0)!.inviteToken}`);
    await checkPages(page, [
      `/planning/${id}`,
      '/my-events',
      ...['overview', 'tasks', 'guests', 'budget', 'schedule', 'ideas', 'people', 'records', 'explore', 'explore/food-catering', 'explore/vendor/saba-table-catering'].map((section) => `/my-events/${id}/${section}`),
    ]);
  });

  test('the rest of an event: making one, venues, vehicles and flights in it, comparing, suggestions, invitations, notifications', async ({ page }) => {
    await signIn(page);
    const post = async (path: string, body: unknown) => {
      const answer = await callApi(page, 'POST', path, body);
      expect(answer.status, `${path} ${JSON.stringify(answer.body)}`).toBe(201);
      return (answer.body as { data: { id: string; link?: string; url?: string } }).data;
    };
    await page.goto('/my-events/new');
    await checkAllWidths(page, '/my-events/new, the kind');
    await page.getByRole('radio', { name: /^Custom/ }).check();
    await page.getByLabel('Name your event').fill('Grandmother’s ninetieth birthday');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('radio').last().check();
    await checkAllWidths(page, '/my-events/new, the place');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByLabel('Starts')).toBeVisible();
    await checkAllWidths(page, '/my-events/new, the details');

    const { id } = await post('/workspaces', { name: 'Grandmother’s ninetieth birthday', eventType: 'CUSTOM' });
    const invitation = await post(`/workspaces/${id}/invitations`, { channel: 'LINK', role: 'EDITOR' });
    const suggestion = await post(`/workspaces/${id}/suggestions`, { kind: 'GENERAL', title: 'A slideshow of all the family photographs', description: 'With music from the sixties.' });
    const departOn = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    await checkPages(page, [
      ...['explore/transportation', 'explore/flights', `explore/flights?from=BJR&to=OSL&departOn=${departOn}&passengers=1`, 'explore/venues', 'explore/venues/grand-aurelia-ballroom',
        'explore/vendor/meridian-chauffeurs', 'explore/vendor/meridian-chauffeurs/rolls-royce-wraith', `people/suggestions/${suggestion.id}`].map((section) => `/my-events/${id}/${section}`),
      `/planning/${id}/transportation`,
      new URL((invitation.url ?? invitation.link)!).pathname,
      '/notifications',
    ]);
  });

  /** A guest's page has no site header: the cover, then the card with the form for the answer. */
  async function checkInvitation(page: Page, path: string) {
    await page.goto(path);
    await checkAllWidths(page, '/rsvp, the cover');
    await page.getByRole('button', { name: /Open the invitation/ }).click();
    await page.getByRole('radio', { name: /^Accept/ }).check();
    await expect(page.getByLabel('Who is coming with you?')).toBeVisible();
    await checkAllWidths(page, '/rsvp, the card');
    // Picture and letter share the screen by its shape: the letter keeps room to be read on a tall tablet and a phone held sideways too.
    for (const size of [{ width: 1024, height: 1366 }, { width: 844, height: 390 }, { width: 1000, height: 980 }]) {
      await page.setViewportSize(size);
      const letter = (await page.locator('.inv__sheet').boundingBox())!;
      expect(letter.width, `the letter at ${size.width} × ${size.height}`).toBeGreaterThan(400);
      expect(letter.x + letter.width, `the letter at ${size.width} × ${size.height}`).toBeLessThanOrEqual(size.width);
    }
  }

  /** Opens each page once and checks it at every width; a function finds the address on the page that is open. */
  async function checkPages(page: Page, paths: readonly (string | (() => Promise<string>))[]) {
    for (const p of paths) {
      const path = typeof p === 'string' ? p : await p();
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(path);
      await checkAllWidths(page, path.replace(/[0-9a-f-]{36}/g, '…'));
    }
  }
  const href = async (page: Page, link: { name: string | RegExp }) => (await page.getByRole('main').getByRole('link', link).first().getAttribute('href'))!;

  test('vendor website: overview, bookings, calendars and profile', async ({ page }) => {
    await signInAsVendor(page);
    await checkPages(page, [
      '/vendor/dashboard',
      '/vendor/profile',
      '/vendor/bookings?show=completed',
      () => href(page, { name: /Completed/ }), // a booking's own page
      '/vendor/bookings?show=new',
      '/vendor/bookings?show=confirmed',
      '/vendor/bookings?show=cancelled',
      '/vendor/listings',
      () => href(page, { name: 'Calendar of Signature Motors' }),
      () => href(page, { name: 'BMW M5' }), // one vehicle's own calendar
      '/vendor/listings',
      () => href(page, { name: 'Calendar of Blue Hour Pavilion' }),
      '/vendor/no-such-page',
    ]);
  });

  test('vendor website: every form', async ({ page }) => {
    await signInAsVendor(page);
    await page.goto('/vendor/listings');
    const [venue, motors, draft] = [await href(page, { name: 'Edit Blue Hour Pavilion' }), await href(page, { name: 'Edit Signature Motors' }), await href(page, { name: 'Finish Signature Dining' })];
    await checkPages(page, [
      '/vendor/listings/new',
      '/vendor/listings/new?category=venues',
      ...['details', 'photos', 'pricing', 'availability', 'terms'].map((s) => `${venue}?section=${s}`),
      `${draft}?section=details`,
      `${motors}?section=pricing`,
      async () => (await page.getByTestId(/^option-/).first().getByRole('link', { name: 'Edit' }).getAttribute('href'))!,
      `${motors}/options/new`,
    ]);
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
      for (const item of [...['Explore', 'My Planning', 'Manage', 'Account'].map((name) => nav.getByRole('link', { name })),
        nav.getByRole('button', { name: 'Sign out' }), page.getByRole('radiogroup', { name: 'Appearance' }).getByTitle('Dark')]) {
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
    for (const [name, path] of [['My Planning', '/planning'], ['Account', '/account'], ['Explore', '/explore']] as const) {
      await nav.getByRole('link', { name }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(nav.locator('[aria-current="page"]')).toHaveText(name);
    }
    // Venues are browsed inside Explore: no item of their own, and Explore stays marked on their pages.
    await expect(nav.getByRole('link', { name: 'Venues' })).toHaveCount(0);
    await page.getByTestId('explore-categories').getByRole('link', { name: /^Venues/ }).click();
    await expect(page).toHaveURL(/\/venues$/);
    await expect(nav.locator('[aria-current="page"]')).toHaveText('Explore');
    // Manage opens the vendor website, which has its own bar and a way back.
    await nav.getByRole('link', { name: 'Manage' }).click();
    await expect(page).toHaveURL(/\/vendor\/dashboard$/);
    await expect(nav).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Vendor' }).locator('[aria-current="page"]')).toHaveText('Overview');
    await page.getByRole('button', { name: /^Account menu/ }).click();
    await page.getByRole('link', { name: 'Visit the marketplace' }).click();
    await expect(page).toHaveURL(/\/venues$/);
    await nav.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(nav.getByRole('link', { name: 'Create account' })).toBeVisible();
  });
});
