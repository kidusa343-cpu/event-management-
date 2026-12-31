import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './test';
import { calendarDay, pickDay } from './calendar';

/**
 * Vendor marketplace journeys (Explore hub, category pages, vendor pages) against the real API and
 * the e2e database, seeded with the vendor collection. Browsing needs no
 * account, event or venue, so every test here runs signed out.
 */

/** Prices keep a no-break space after the currency code. */
const etb = (amount: string) => new RegExp(`^ETB\\s${amount}$`);

const isoDay = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Two consecutive open days in the month of `from`, from that date on. */
async function twoOpenDays(scope: Locator, from: string): Promise<[string, string]> {
  await calendarDay(scope, from);
  const open = new Set(await scope.locator('.avail-cal__day:not([disabled])').evaluateAll((els) => els.map((e) => e.getAttribute('data-date') ?? '')));
  const first = [...open].sort().find((d) => d >= from && open.has(nextDay(d)));
  if (!first) throw new Error(`No two open days in a row from ${from}`);
  return [first, nextDay(first)];
}

async function everyImageLoads(page: Page) {
  await page.evaluate(() => { for (const img of document.images) img.loading = 'eager'; });
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 60_000 });
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.naturalWidth === 0).map((i) => i.currentSrc || i.src));
  expect(broken).toEqual([]);
}

test.describe('EXP-E2E vendor marketplace', () => {
  test('the Explore hub leads to every category, venues first, with real photos that load', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Explore' }).click();
    await expect(page).toHaveURL(/\/explore$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Everything your event needs, in one place');
    const tiles = page.locator('.explore-tile__name');
    await expect(tiles).toHaveText(['Venues', 'Ethiopian Airlines', 'Food & Catering', 'Transportation', 'Decoration & Setup', 'Photography & Media',
      'Rentals & Equipment', 'Accommodation', 'Entertainment', 'Activities & Experiences', 'Other Services']);
    await everyImageLoads(page);
    await expect(page.getByRole('region', { name: 'Featured vendors' })).toBeVisible();

    await page.locator('.explore-tiles').getByRole('link', { name: /^Venues/ }).click();
    await expect(page).toHaveURL(/\/venues$/); // the venue marketplace is unchanged and still its own page
    await page.goto('/explore');
    await page.locator('.explore-tiles').getByRole('link', { name: /^Transportation/ }).click();
    await expect(page).toHaveURL(/\/explore\/transportation$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Arrive the way you imagined');
    await expect(page.getByRole('heading', { name: 'Vehicles ready for the day' })).toBeVisible();
    await everyImageLoads(page);

    expect((await page.goto('/explore/venues'))!.url()).toMatch(/\/venues$/);
    expect((await page.goto('/explore/spaceships'))!.status()).toBe(404);
    expect((await page.goto('/vendors/no-such-vendor'))!.status()).toBe(404);
  });

  test('category filters narrow the vendors and can be cleared', async ({ page }) => {
    await page.goto('/explore/food-catering');
    const all = page.getByRole('heading', { name: /food & catering vendors$/ });
    await expect(all).toHaveText(/^7 /); // three in Ethiopia, one each in Italy, France, Norway and Iceland
    const form = page.getByRole('search', { name: 'Filter Food & Catering' });
    await form.getByRole('checkbox', { name: 'Cakes & pastry' }).click(); // laid over the whole chip
    await expect(form.getByRole('checkbox', { name: 'Cakes & pastry' })).toBeChecked();
    await form.getByRole('button', { name: 'Show vendors' }).click();
    await expect(page).toHaveURL(/tag=cuisine%3Apastry/);
    await expect(page.getByRole('heading', { name: '2 vendors', exact: true })).toBeVisible();
    await expect(page.locator('.venue-grid').first().getByRole('heading', { level: 3 })).toHaveText(['Maison Meringueraie', 'Petal & Crumb Patisserie']); // Paris and Addis Ababa
    await expect(form.getByRole('checkbox', { name: 'Cakes & pastry' })).toBeChecked(); // the form remembers

    await form.getByLabel('Guests').fill('5000');
    await form.getByRole('button', { name: 'Show vendors' }).click();
    await expect(page.getByText('No vendors match these filters yet.')).toBeVisible();
    await form.getByRole('link', { name: 'Clear filters' }).click();
    await expect(page).toHaveURL(/\/explore\/food-catering$/);
    await expect(all).toHaveText(/^7 /);

    await page.goto('/explore/food-catering?tag=nonsense:yes');
    await expect(page.getByRole('alert').filter({ hasText: 'Some filters were not valid and were ignored.' })).toBeVisible();
  });

  test('a customer compares catering tiers and extras and sees exactly what is included', async ({ page }) => {
    await page.goto('/vendors/saba-table-catering');
    await expect(page.getByRole('heading', { level: 1, name: 'Saba Table Catering' })).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/demo/i); // no “Demo” wording anywhere customers look
    await expect(page.locator('.vendor-hero').getByText('Not yet verified')).toBeVisible();
    await page.getByRole('region', { name: 'Choose a menu' }).getByRole('link', { name: /Wedding & celebration feast/ }).click();
    await expect(page).toHaveURL(/\/vendors\/saba-table-catering\/wedding-celebration-feast$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Wedding & celebration feast' })).toBeVisible();
    const total = page.getByTestId('estimate-total');
    await expect(page.getByRole('group', { name: 'Choose your guest count' })).toBeVisible();
    await expect(total).toHaveText(etb('35,000'));
    await page.getByRole('radio', { name: /^100 guests/ }).check();
    await expect(total).toHaveText(etb('65,000'));
    await expect(page.getByRole('list', { name: 'Included in 100 guests' })).toBeVisible();
    await page.getByRole('checkbox', { name: /Traditional coffee ceremony/ }).check();
    await expect(total).toHaveText(etb('71,500'));
    await expect(page.getByRole('list', { name: 'Estimate breakdown' }).getByRole('listitem')).toHaveCount(2);
    await expect(page.getByText(/The vendor’s listed prices/)).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/demo/i);
    await everyImageLoads(page);
  });

  test('rentals are priced per item per day, hired over dates picked on the availability calendar', async ({ page }) => {
    await page.goto('/vendors/hearth-and-haven-furniture-hire');
    await page.getByRole('link', { name: 'Choose Chairs & bar seating' }).click(); // from the comparison table
    await expect(page.getByRole('heading', { level: 1, name: 'Chairs & bar seating' })).toBeVisible();
    const total = page.getByTestId('estimate-total');
    await expect(total).toHaveText(etb('3,000')); // 20 chairs (the minimum) × 1 day × ETB 150
    await page.getByRole('spinbutton', { name: 'Items', exact: true }).fill('100');
    // Rentals are hired by whole days: the days come from the dates chosen to book, not a stepper.
    await expect(page.getByRole('button', { name: 'More days' })).toHaveCount(0);
    await expect(total).toHaveText(etb('15,000'));
    await page.getByRole('checkbox', { name: /Chair cover with sash/ }).check();
    await expect(page.getByRole('spinbutton', { name: 'Chair cover with sash: items' })).toHaveValue('100');
    await expect(total).toHaveText(etb('21,000'));
    const book = page.getByRole('region', { name: 'Book Chairs & bar seating' });
    // The calendar shows every day's availability before anything is chosen.
    const tomorrow = isoDay(1);
    const soon = await calendarDay(book, tomorrow);
    await expect(soon).toHaveAttribute('data-status', 'TOO_SOON');
    await expect(soon).toBeDisabled();
    await expect(book.getByRole('list', { name: 'Calendar key' })).toBeVisible();
    const [first, second] = await twoOpenDays(book, isoDay(30));
    await pickDay(book, first);
    await expect(book.getByText('Now tap the last day — or keep just one day')).toBeVisible();
    await expect(total).toHaveText(etb('21,000')); // one day alone is a valid hire
    await (await calendarDay(book, second)).click();
    await expect(book.locator(`.avail-cal__day[data-date="${second}"]`)).toHaveAttribute('data-selected', 'true');
    await expect(book.getByTestId('vendor-booking-when')).toContainText('(2 days)');
    await expect(total).toHaveText(etb('36,000')); // 100 chairs × 2 days × ETB 150 + 100 covers × ETB 60
    await expect(book.getByTestId('vendor-booking-total')).toHaveText(etb('36,000'));
    await page.getByRole('spinbutton', { name: 'Items', exact: true }).fill('900');
    await expect(page.getByRole('alert').filter({ hasText: 'Choose at most 500 items.' })).toBeVisible();
  });

  test('a car-hire vendor: profile first, then every vehicle with its photos, seats and luggage, compared side by side', async ({ page }) => {
    await page.goto('/explore/transportation');
    await page.locator('a[href="/vendors/meridian-chauffeurs"]').first().click();
    await expect(page).toHaveURL(/\/vendors\/meridian-chauffeurs$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Meridian Chauffeurs' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('radio')).toHaveCount(0); // nothing to price until a vehicle is chosen
    await page.getByRole('link', { name: 'See 3 vehicles' }).click();
    const options = page.getByRole('region', { name: 'Choose a vehicle' });
    await expect(options).toBeInViewport();
    const cards = options.getByRole('link', { name: /View vehicle/ });
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(2)).toContainText('7 passengers');
    await expect(cards.nth(2)).toContainText('5 large suitcases');

    const table = page.getByRole('table', { name: 'Compare vehicles' });
    await expect(table.getByRole('columnheader')).toHaveText(['Rolls-Royce Wraith', 'Mercedes-Benz S-Class', 'Mercedes-Benz V-Class']);
    await expect(table.getByRole('row', { name: /^Passengers/ }).getByRole('cell')).toHaveText(['3 plus chauffeur', '3 plus chauffeur', '7 plus chauffeur']);
    await everyImageLoads(page);

    await cards.nth(2).click();
    await expect(page).toHaveURL(/\/vendors\/meridian-chauffeurs\/mercedes-benz-v-class$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Mercedes-Benz V-Class' })).toBeVisible();
    await expect(page.getByText('Seven-seat luxury people carrier')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Key facts' })).toContainText('7 passengers');
    await expect(page.getByRole('main').getByText(/^Photo: .+, CC BY[^,]*, via Wikimedia Commons$/)).toBeVisible();
    const thumbs = page.getByRole('button', { name: /^Show photo/ });
    await expect(thumbs).toHaveCount(3);
    await thumbs.nth(2).click();
    await expect(thumbs.nth(2)).toHaveAttribute('aria-current', 'true');

    const total = page.getByTestId('estimate-total');
    await expect(page.getByRole('radio', { name: /^Wedding|^Ceremony/ })).toHaveCount(0); // only this vehicle's prices
    // Vehicles are hired by the day (or the transfer), never by the hour.
    await expect(page.getByRole('radio', { name: /^By the hour/ })).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText(/per hour/);
    await expect(total).toHaveText(etb('4,500'));
    await page.getByRole('radio', { name: /^Full day/ }).check();
    await expect(total).toHaveText(etb('30,000'));
    const book = page.getByRole('region', { name: 'Book Mercedes-Benz V-Class' });
    await expect(book.getByText('1 · Tap the first hire day, then the last hire day')).toBeVisible();
    await expect(book.getByText(/Hired by the whole day/)).toBeVisible();
    await expect(book.getByRole('radio')).toHaveCount(0); // no periods or time pickers for a vehicle
    await everyImageLoads(page);

    await page.getByRole('region', { name: 'Other vehicles' }).getByRole('link', { name: /Rolls-Royce Wraith/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Rolls-Royce Wraith' })).toBeVisible();
    // The Wraith is out on simulated jobs: its own calendar shows dates the vendor still has free.
    const busy = await page.evaluate(async () => {
      const res = await fetch('/api/v1/vendors/meridian-chauffeurs');
      const { data } = await res.json();
      return data.services[0].unavailableDates as string[];
    });
    expect(busy.length).toBeGreaterThan(0);
    // Those jobs show on the calendar as booked before anything is chosen, and cannot be picked.
    const taken = await calendarDay(page.getByRole('region', { name: 'Book Rolls-Royce Wraith' }), busy[busy.length - 1]!);
    await expect(taken).toHaveAttribute('data-status', /BOOKED|CLOSED/);
    await expect(taken).toBeDisabled();
  });

  test('a vendor with a single option shows it directly, with no selection page', async ({ page }) => {
    await page.goto('/vendors/pulse-dj-collective');
    await expect(page.getByRole('heading', { level: 1, name: 'Pulse DJ Collective' })).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /View performance/ })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'DJ sets' })).toBeVisible();
    await expect(page.getByTestId('estimate-total')).toBeVisible();
    await everyImageLoads(page);
    // The option's own address leads back to the profile.
    await page.goto('/vendors/pulse-dj-collective/dj-sets');
    await expect(page).toHaveURL(/\/vendors\/pulse-dj-collective$/);
    expect((await page.goto('/vendors/meridian-chauffeurs/no-such-car'))!.status()).toBe(404);
  });

  test('the vendor carousel glides like the venue one; a drag stays on the page, a click opens the vendor', async ({ page }) => {
    await page.goto('/explore/photography-media');
    const carousel = page.getByRole('region', { name: 'Photography & Media vendors', exact: true });
    const stage = carousel.getByTestId('carousel-stage');
    await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(carousel).toHaveAttribute('aria-roledescription', 'carousel');
    const clock = () => stage.evaluate((el) => Number(el.firstElementChild!.getAnimations()[0]!.currentTime));
    const before = await clock();
    await page.waitForTimeout(600);
    expect(await clock()).toBeGreaterThan(before); // moving by itself
    const box = (await stage.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await expect(carousel).toHaveAttribute('data-playing', 'false'); // hover holds it
    await page.mouse.down();
    for (let d = 10; d <= 200; d += 10) await page.mouse.move(x - d, y);
    await page.mouse.up();
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/\/explore\/photography-media$/);
    await page.mouse.move(0, 0);
    await page.mouse.move(x, y);
    await page.waitForTimeout(400); // comes to rest on a whole card
    await page.mouse.click(x, y);
    await expect(page).toHaveURL(/\/vendors\/[a-z-]+$/);
  });

  test('on a phone the pages fit the screen and filters work by touch', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    for (const path of ['/explore', '/explore/rentals-equipment', '/vendors/stagecraft-av-rentals', '/vendors/meridian-chauffeurs', '/vendors/meridian-chauffeurs/rolls-royce-wraith']) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
    }
    await page.goto('/explore/rentals-equipment');
    const form = page.getByRole('search', { name: 'Filter Rentals & Equipment' });
    await form.getByRole('checkbox', { name: 'Sound' }).tap(); // laid over the whole chip
    await expect(form.getByRole('checkbox', { name: 'Sound' })).toBeChecked();
    await form.getByRole('button', { name: 'Show vendors' }).tap();
    await expect(page).toHaveURL(/tag=equipment%3Asound/);
    await expect(page.getByRole('heading', { name: /^\d+ vendors?/ })).toBeVisible();
    await context.close();
  });

  test('no CSP violations or inline style attributes on vendor pages', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /Content[- ]Security[- ]Policy|Refused to apply/i.test(msg.text())) violations.push(`${page.url()}: ${msg.text()}`);
    });
    for (const path of ['/explore', '/explore/food-catering?tag=cuisine:ethiopian', '/vendors/saba-table-catering', '/vendors/meridian-chauffeurs', '/vendors/meridian-chauffeurs/rolls-royce-wraith', '/vendors/pulse-dj-collective']) {
      const response = await page.goto(path);
      expect(response!.headers()['content-security-policy']).toContain("style-src-attr 'none'");
      expect((await response!.text()).match(/<[a-z][^>]*\sstyle=["']/gi), path).toBeNull();
      const styled = await page.evaluate(() =>
        [...document.querySelectorAll('[style]')].filter((el) => el.tagName !== 'NEXT-ROUTE-ANNOUNCER').map((el) => el.outerHTML.slice(0, 80)),
      );
      expect(styled, path).toEqual([]);
    }
    expect(violations).toEqual([]);
  });
});
