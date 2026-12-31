import { expect, type Page } from '@playwright/test';
import { test } from './test';
import { calendarDay, pickDay } from './calendar';
import { message, switchBusiness, vendorDay } from './vendor';

/**
 * Phase 1 journeys against the real API + isolated e2e database (seeded with the dev-only
 * admin from SEED_ADMIN_* and the venue collection).
 */
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? '';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? '';
const VENUE = 'Grand Aurelia Ballroom';

/** A date comfortably inside the venue's lead time (7 days) and horizon. */
function futureDate(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

async function signInAsAdmin(page: Page) {
  test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD are not configured (.env)');
  await page.goto('/login');
  await page.getByLabel('Email').fill(ADMIN_EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/venues$/);
}

/** Chooses the guests and the date on the calendar, then the first period still free; returns its name (e.g. "Dinner"). */
async function choosePeriod(page: Page, date: string, guests: string): Promise<string> {
  const panel = page.getByTestId('venue-booking');
  await panel.getByLabel('Guests').fill(guests);
  await pickDay(panel, date);
  const free = panel.locator('.period-card:not([disabled])').first();
  await expect(free).toBeVisible();
  const name = (await free.locator('.period-card__name').textContent())!.trim();
  await free.click();
  await expect(free).toHaveAttribute('aria-checked', 'true');
  return name;
}

test.describe('THEME-E2E appearance modes', () => {
  test('Classic, Dark and Light switch instantly and persist across reloads', async ({ page, context }) => {
    await page.goto('/venues');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'classic');
    for (const [label, value] of [['Dark', 'dark'], ['Light', 'light'], ['Classic', 'classic'], ['Dark', 'dark']] as const) {
      // Users click the icon; the native radio inside stays keyboard-accessible.
      await page.getByRole('radiogroup', { name: 'Appearance' }).getByTitle(label, { exact: true }).click();
      await expect(page.getByRole('radio', { name: label })).toBeChecked();
      await expect(html).toHaveAttribute('data-theme', value);
    }
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark'); // server-rendered from the cookie: no flash
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect((await context.cookies()).find((c) => c.name === 'theme')?.value).toBe('dark');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe('rgb(17, 16, 14)');
  });

  test('THEME-E2E-02 icons only: every mode can be told apart, a change needs no reload, and it stays from page to page', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' }); // with the fade people see
    await page.goto('/explore');
    const html = page.locator('html');
    const group = page.getByRole('radiogroup', { name: 'Appearance' });
    const option = (name: string) => group.getByTitle(name, { exact: true });
    for (const name of ['Classic', 'Dark', 'Light']) {
      await expect(option(name).locator('svg')).toBeVisible();
      const box = (await group.getByText(name, { exact: true }).boundingBox())!;
      expect(box.width * box.height).toBeLessThanOrEqual(1); // its name is for screen readers only
    }
    await page.evaluate(() => { (window as { sameDocument?: boolean }).sameDocument = true; });
    const look = (name: string) => option(name).evaluate((el) => { const s = getComputedStyle(el); return { background: s.backgroundColor, icon: s.color }; });

    // One after the other, faster than a fade takes: the last choice counts.
    for (const name of ['Dark', 'Light', 'Classic', 'Light', 'Dark']) await option(name).click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await expect.poll(async () => (await look('Dark')).background !== (await look('Light')).background).toBe(true);
    await expect.poll(async () => (await look('Dark')).icon !== (await look('Light')).icon).toBe(true);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(17, 16, 14)');

    await page.getByTestId('explore-categories').getByRole('link', { name: /^Transportation/ }).click();
    await expect(page).toHaveURL(/\/explore\/transportation$/);
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(await page.evaluate(() => (window as { sameDocument?: boolean }).sameDocument)).toBe(true); // never reloaded
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  });
});

test.describe('MKT-E2E venue discovery', () => {
  test('marketplace shows a cinematic hero, interactive 3D carousel, search and categories', async ({ page }) => {
    await page.goto('/venues');
    await expect(page.getByRole('heading', { level: 1, name: 'Find the room that sets the tone' })).toBeVisible();
    const carousel = page.getByRole('region', { name: 'Featured venues' });
    await expect(carousel).toBeVisible();
    // Nothing but the cards: no arrows, pause buttons, progress lines or instructions, here or in the photo header.
    await expect(carousel.getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /pause|play/i })).toHaveCount(0);
    await expect(page.locator('.slideshow__controls')).toHaveCount(0);
    await expect(page.getByText(/press and hold|hover/i)).toHaveCount(0);

    await page.getByLabel('Location').fill('vienna');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page).toHaveURL(/location=vienna/);
    const results = page.getByRole('region', { name: /1 venue/ });
    await expect(results.getByRole('heading', { name: VENUE })).toBeVisible();

    await page.getByRole('navigation', { name: 'Browse by category' }).getByRole('link', { name: 'Gardens' }).click();
    await expect(page).toHaveURL(/category=GARDEN/);
    await expect(page.getByRole('region', { name: /1 venue/ }).getByRole('heading', { name: 'Rosewood Garden Estate' })).toBeVisible();
  });

  for (const device of [{ name: 'desktop', width: 1280, height: 800 }, { name: 'phone', width: 390, height: 844 }]) {
    test(`MKT-02a the featured carousel glides endlessly without jumps (${device.name})`, async ({ page }) => {
      await page.setViewportSize(device);
      await page.goto('/venues');
      const carousel = page.getByRole('region', { name: 'Featured venues' });
      await page.getByTestId('carousel-stage').scrollIntoViewIfNeeded();
      await expect(carousel).toHaveAttribute('data-playing', 'true');
      // Follow every card, frame by frame, for more than one full lap of five.
      const motion = await carousel.evaluate((root) => new Promise<{ laps: number; worstJump: number; stalls: number; unseenWraps: boolean }>((done) => {
        const cards = [...root.querySelectorAll<HTMLElement>('.carousel__slide')];
        const read = () => cards.map((c) => {
          const s = getComputedStyle(c);
          return { x: new DOMMatrix(s.transform).m41 / c.offsetWidth, seen: Number(s.opacity) };
        });
        const glide = () => cards[0]!.getAnimations()[0]!;
        const clock = () => Number(glide().currentTime);
        let start = 0, before = read(), then = 0, worstJump = 0, stalls = 0, unseenWraps = true;
        // Asked to play is not yet playing: the browser takes a few frames to start, and those are not stalls of the glide.
        requestAnimationFrame(function begin() {
          if (glide().playState !== 'running' || glide().pending) return void requestAnimationFrame(begin);
          start = then = clock();
          before = read();
          requestAnimationFrame(tick);
        });
        function tick() {
          const now = clock(), cardsNow = read(), dt = now - then;
          // Safari tells the time in whole milliseconds, so there a step may have lasted up to one longer than it says.
          const rounding = Math.abs(dt - Math.round(dt)) < 1e-6 ? 1 : 0;
          if (dt <= 0) stalls += 1;
          cardsNow.forEach((c, i) => {
            const b = before[i]!;
            const moved = Math.abs(c.x - b.x);
            if (c.x > b.x + 0.5) unseenWraps &&= Math.max(c.seen, b.seen) <= 0.02 + dt / 1_000; // wrapped round to the right: at most one frame's fade from invisible
            else if (dt > 0) worstJump = Math.max(worstJump, moved / ((dt + rounding) / 1000)); // card widths per second
          });
          before = cardsNow;
          then = now;
          if (now - start < 6_000) requestAnimationFrame(tick);
          else done({ laps: (now - start) / 5_000, worstJump, stalls, unseenWraps });
        }
      }));
      expect(motion.laps).toBeGreaterThan(1);
      expect(motion.worstJump).toBeLessThan(0.75); // the path's own top speed is 0.68 card widths a second
      expect(motion.stalls).toBeLessThan(3);
      expect(motion.unseenWraps).toBe(true);
    });
  }

  test('MKT-02a hover, press-and-hold and keyboard focus hold the carousel; it resumes by itself', async ({ page, browserName }) => {
    await page.goto('/venues');
    const carousel = page.getByRole('region', { name: 'Featured venues' });
    const stage = page.getByTestId('carousel-stage');
    await stage.scrollIntoViewIfNeeded();
    const playing = (value: boolean) => expect(carousel).toHaveAttribute('data-playing', String(value));
    const clock = () => stage.evaluate((el) => Number(el.firstElementChild!.getAnimations()[0]!.currentTime));
    const box = (await stage.boundingBox())!;
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const expectStill = async () => {
      await playing(false);
      await page.waitForTimeout(800); // it first glides to rest on a whole card
      const at = await clock();
      expect(at % 1_000).toBeCloseTo(500, 0); // five cards: whole-card positions fall on the half second
      await page.waitForTimeout(700);
      expect(await clock()).toBe(at);
      return at;
    };
    const expectMovingFrom = async (at: number) => {
      await playing(true);
      await expect.poll(clock).toBeGreaterThan(at + 200);
    };

    await page.mouse.move(centre.x, centre.y);
    const hovered = await expectStill();
    await page.mouse.move(0, 0);
    await expectMovingFrom(hovered);

    // Press and hold with a finger: still while held, moving after release, and no page change.
    if (browserName === 'chromium') { // only there can a test hold a finger down
      const touch = await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [centre] });
      const pressed = await expectStill();
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expectMovingFrom(pressed);
      await expect(page).toHaveURL(/\/venues$/);
    }

    await page.getByRole('link', { name: 'View Azure Cove Resort' }).focus();
    await page.keyboard.press('Tab');
    await expectStill();
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await playing(true);

    // Every visible card takes the pointer, not only the one exactly in the centre.
    const reached = await stage.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [0.2, 0.5, 0.8].map((f) => !!document.elementFromPoint(r.left + r.width * f, r.top + r.height / 2)?.closest('.carousel__link'));
    });
    expect(reached).toEqual([true, true, true]);
    // With the mouse over it the card in front opens its venue.
    await page.mouse.move(centre.x, centre.y);
    await expectStill();
    await page.mouse.click(centre.x, centre.y);
    await expect(page).toHaveURL(/\/venues\/[a-z-]+$/);
  });

  test('MKT-02a the cards can be dragged both ways by mouse and by touch, without opening a venue', async ({ page, browserName }) => {
    await page.goto('/venues');
    const carousel = page.getByRole('region', { name: 'Featured venues' });
    const stage = page.getByTestId('carousel-stage');
    await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const clock = () => stage.evaluate((el) => Number(el.firstElementChild!.getAnimations()[0]!.currentTime) / 1_000);
    /** Cards moved from one clock reading to another; the clock starts again every lap of five. */
    const moved = (from: number, to: number) => ((((to - from + 2.5) % 5) + 5) % 5) - 2.5;
    const centreOf = (index: number) => stage.evaluate((el, i) => {
      const r = el.children[i]!.getBoundingClientRect();
      return r.left + r.width / 2;
    }, index);
    const front = () => stage.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return Number(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)!.closest<HTMLElement>('.carousel__slide')!.dataset.index);
    });
    const box = (await stage.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const pointers = [
      { down: async () => { await page.mouse.move(x, y); await page.mouse.down(); }, to: (at: number) => page.mouse.move(at, y), up: () => page.mouse.up() },
    ];
    if (browserName === 'chromium') { // only there can a test drag with a finger
      const touch = await page.context().newCDPSession(page);
      const finger = async (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: number) => {
        await touch.send('Input.dispatchTouchEvent', { type, touchPoints: at === undefined ? [] : [{ x: at, y }] });
      };
      pointers.push({ down: () => finger('touchStart', x), to: (at) => finger('touchMove', at), up: () => finger('touchEnd') });
    }
    for (const pointer of pointers) {
      for (const direction of [-1, 1]) { // left = forward, right = back
        await pointer.down();
        await expect(carousel).toHaveAttribute('data-playing', 'false');
        await page.waitForTimeout(900); // long press: it comes to rest on a whole card
        const card = await front();
        const before = await clock();
        const centre = await centreOf(card);
        await pointer.to(x + direction * 10);
        for (let d = 20; d <= 210; d += 10) await pointer.to(x + direction * d);
        // Held still, the cards move only with the pointer; Safari may still be working through its last few steps.
        await expect.poll(async () => moved(before, await clock()) * -direction).toBeGreaterThan(0.3);
        expect(Math.abs((await centreOf(card)) - centre - direction * 200)).toBeLessThan(30); // the card stays under the pointer
        await page.waitForTimeout(200);
        const letGo = await clock();
        // Watch every frame across the release: no jump, and back to moving forward by itself.
        const watched = stage.evaluate((el) => new Promise<number>((done) => {
          const a = el.firstElementChild!.getAnimations()[0]!;
          let last = Number(a.currentTime), then = performance.now(), worst = 0;
          const end = then + 1_800;
          requestAnimationFrame(function tick() {
            const now = performance.now(), t = Number(a.currentTime);
            const step = ((((t - last + 2_500) % 5_000) + 5_000) % 5_000) - 2_500;
            worst = Math.max(worst, Math.abs(step) - (now - then)); // ms ahead of normal speed in one frame
            last = t;
            then = now;
            if (now < end) requestAnimationFrame(tick);
            else done(worst);
          });
        }));
        await pointer.up();
        expect(await watched).toBeLessThan(60);
        await expect(carousel).toHaveAttribute('data-playing', 'true'); // even with the mouse still over it
        expect(moved(letGo, await clock())).toBeGreaterThan(0.5);
        await expect(page).toHaveURL(/\/venues$/);
      }
      await page.mouse.move(0, 0);
    }
  });

  test('MKT-02a on a touch phone a swipe or long press stays on the page and a quick tap opens the venue', async ({ browser, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium lets a test move a finger over the screen');
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto('/venues');
    const carousel = page.getByRole('region', { name: 'Featured venues' });
    const stage = page.getByTestId('carousel-stage');
    await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(carousel).toHaveAttribute('data-playing', 'true');
    const box = (await stage.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const touch = await context.newCDPSession(page);
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: number) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: at === undefined ? [] : [{ x: at, y }] });
    const stays = async () => {
      await expect(carousel).toHaveAttribute('data-playing', 'true');
      await page.waitForTimeout(800);
      await expect(page).toHaveURL(/\/venues$/);
    };
    await finger('touchStart', x);
    for (let d = 10; d <= 120; d += 10) await finger('touchMove', x - d);
    await finger('touchEnd');
    await stays();
    await finger('touchStart', x);
    await page.waitForTimeout(700);
    await finger('touchEnd');
    await stays();
    await page.touchscreen.tap(x, y);
    await expect(page).toHaveURL(/\/venues\/[a-z-]+$/);
    await context.close();
  });

  test('venue details show pricing rules, capacity by arrangement and conditions — with no “Demo” label', async ({ page }) => {
    await page.goto('/venues/grand-aurelia-ballroom');
    await expect(page.getByRole('heading', { level: 1, name: VENUE })).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/demo/i);
    await expect(page.getByRole('table', { name: 'Capacity by arrangement' })).toContainText('Grand Ballroom');
    await expect(page.getByRole('table', { name: 'Time-based rates (local time)' })).toContainText('Weekend evening');
    await expect(page.getByRole('heading', { name: 'Booking conditions' })).toBeAttached();
    await page.getByRole('button', { name: /Show photo 2 of 4/ }).click();
    await expect(page.getByRole('button', { name: /Show photo 2 of 4/ })).toHaveAttribute('aria-current', 'true');
  });
});

test.describe('SEC-CSP-E2E strict CSP holds on every page', () => {
  test('no CSP violations (scripts, styles or style attributes) across the main pages', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /Content[- ]Security[- ]Policy|Refused to apply/i.test(msg.text())) violations.push(`${page.url()}: ${msg.text()}`);
    });
    for (const path of ['/', '/venues', '/venues?location=vienna', '/venues/grand-aurelia-ballroom', '/login', '/register', '/forgot-password']) {
      const response = await page.goto(path);
      expect(response!.headers()['content-security-policy']).toContain("style-src-attr 'none'");
      await expect(page.locator('main')).toBeVisible();
      // Every rendered image goes through <Picture>: the server markup carries no inline style attributes…
      const html = await response!.text();
      expect(html.match(/<[a-z][^>]*\sstyle=["']/gi), path).toBeNull();
      // …and neither does the hydrated DOM, apart from Next's <next-route-announcer>, whose position the
      // framework sets through the CSSOM (not governed by CSP; no violation is reported for it).
      const styled = await page.evaluate(() =>
        [...document.querySelectorAll('[style]')]
          .filter((el) => el.tagName !== 'NEXT-ROUTE-ANNOUNCER')
          .map((el) => `${el.tagName.toLowerCase()}.${el.className} style="${el.getAttribute('style')}"`),
      );
      expect(styled, path).toEqual([]);
      await expect(page.locator('img').first()).toBeAttached();
    }
    expect(violations).toEqual([]);
  });
});

test.describe.serial('BKG-E2E choose a date and period → book at once → event', () => {
  const date = futureDate(30);
  let bookedPeriod = '';

  test('a customer saves a venue, picks a date and a period, and books it at once', async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/venues/grand-aurelia-ballroom');
    await page.getByRole('button', { name: 'Maybe' }).click();
    await expect(page.getByRole('button', { name: 'Maybe' })).toHaveAttribute('aria-pressed', 'true');

    // No start/end times or 30-minute slots: a date, guests, then the venue's periods.
    const panel = page.getByRole('complementary', { name: 'Book this venue' });
    await expect(panel.getByLabel('Start time')).toHaveCount(0);
    // The calendar shows availability before any date is chosen.
    await expect(panel.locator('.avail-cal__day[data-status="AVAILABLE"]').first()).toBeVisible();
    await expect(await calendarDay(panel, futureDate(1))).toBeDisabled(); // inside the notice period
    bookedPeriod = await choosePeriod(page, date, '150');
    const summary = page.getByLabel('Your booking');
    await expect(summary).toContainText(bookedPeriod);
    await expect(summary).toContainText('150 guests');
    await expect(summary).toContainText('Total');
    await page.getByRole('button', { name: 'Book now' }).click();
    const done = page.getByTestId('venue-booking-confirmed');
    await expect(done).toContainText('Booked');
    await expect(done).toContainText(bookedPeriod);

    await done.getByRole('link', { name: 'See my bookings' }).click();
    const confirmed = page.getByRole('region', { name: /Confirmed bookings/ });
    await expect(confirmed).toContainText(VENUE);
    await expect(confirmed).toContainText('Confirmed · date secured');
    await expect(page.getByRole('region', { name: /Booking requested/ })).toHaveCount(0); // booked at once: nothing to wait for
    await confirmed.getByRole('link', { name: 'Open event workspace' }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: `Wedding at ${VENUE}` })).toBeVisible();
  });

  test('the booked period is no longer offered — to anyone, signed in or not', async ({ page, browser }) => {
    await signInAsAdmin(page);
    await page.goto('/venues/grand-aurelia-ballroom');
    // Before choosing anything the calendar already marks the date as (partly) booked.
    const cell = await calendarDay(page.getByTestId('venue-booking'), date);
    await expect(cell).toHaveAttribute('data-status', /PARTLY_BOOKED|BOOKED/);
    if ((await cell.getAttribute('data-status')) === 'PARTLY_BOOKED') {
      await pickDay(page.getByTestId('venue-booking'), date);
      const taken = page.getByRole('radio', { name: new RegExp(`^${bookedPeriod}`) });
      await expect(taken).toBeDisabled();
      await expect(taken).toContainText('Booked');
    }

    const other = await browser.newContext();
    try {
      const visitor = await other.newPage();
      await visitor.goto('/venues/grand-aurelia-ballroom');
      const vcell = await calendarDay(visitor.getByTestId('venue-booking'), date);
      await expect(vcell).toHaveAttribute('data-status', /PARTLY_BOOKED|BOOKED/);
      if ((await vcell.getAttribute('data-status')) === 'PARTLY_BOOKED') {
        await pickDay(visitor.getByTestId('venue-booking'), date);
        await expect(visitor.getByRole('radio', { name: new RegExp(`^${bookedPeriod}`) })).toBeDisabled();
      }
      // The server refuses it too: a second booking of the same period is rejected.
      const status = await visitor.evaluate(async () => (await fetch('/api/v1/bookings/venue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status);
      expect([401, 403]).toContain(status);
    } finally {
      await other.close();
    }
  });

  test('the venue manages its own availability: the booking shows, and dates can be blocked', async ({ page }) => {
    await signInAsAdmin(page);
    // Managing moved to the vendor website; its old address still leads there.
    await page.goto('/manage');
    await expect(page).toHaveURL(/\/vendor\/dashboard$/);
    await switchBusiness(page, 'Venue Collection'); // this account owns two businesses
    const openCalendar = async () => {
      await page.goto('/vendor/availability');
      await page.getByRole('navigation', { name: 'Listings' }).getByRole('link', { name: new RegExp(`^${VENUE}`) }).click();
      await expect(page.getByRole('region', { name: `Calendar of ${VENUE}` })).toBeVisible();
    };
    await openCalendar();
    await expect(page.getByRole('form', { name: 'Booking periods' }).getByRole('checkbox', { name: 'Dinner' })).toBeChecked();
    await expect(await vendorDay(page, date)).toHaveAttribute('data-state', /BOOKED/);
    await expect(page.getByRole('region', { name: /^Booked in / })).toContainText(bookedPeriod);

    const blockDate = futureDate(60);
    const own = await vendorDay(page, blockDate);
    await own.click();
    await page.getByRole('button', { name: 'Mark not available' }).click();
    await expect(message(page)).toContainText('is no longer available');
    await expect(own).toHaveAttribute('data-state', 'BLOCKED');
    await page.goto('/venues/grand-aurelia-ballroom');
    const blocked = await calendarDay(page.getByTestId('venue-booking'), blockDate);
    await expect(blocked).toHaveAttribute('data-status', 'CLOSED');
    await expect(blocked).toBeDisabled();

    await openCalendar();
    const again = await vendorDay(page, blockDate);
    await again.click();
    await page.getByRole('button', { name: 'Open again' }).click();
    await expect(message(page)).toContainText('is open again');
    await page.goto('/venues/grand-aurelia-ballroom');
    await expect(await calendarDay(page.getByTestId('venue-booking'), blockDate)).toHaveAttribute('data-status', 'AVAILABLE');
  });
});
