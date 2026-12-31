import { expect, type Browser, type Page } from '@playwright/test';
import { test } from './test';
import { calendarDay, firstOpenDay, pickDay } from './calendar';
import { callApi, newMember } from './vendor';

/**
 * My Event Workspace journeys against the real API and e2e database: the marketplace → workspace
 * connection with exact listed prices, the one-shell navigation, and owner-only decisions on
 * suggestions from an invited collaborator.
 */
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? '';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? '';
const etb = (amount: string) => new RegExp(`ETB\\s${amount}`);
const futureDate = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const CATEGORIES = ['Venues', 'Food & Catering', 'Transportation', 'Decoration & Setup', 'Photography & Media',
  'Rentals & Equipment', 'Accommodation', 'Entertainment', 'Activities & Experiences', 'Other Services'];

async function signIn(page: Page, email: string, password: string, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function signInAsOwner(page: Page) {
  test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD are not configured (.env)');
  await signIn(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await expect(page).toHaveURL(/\/venues$/);
}

/** Somebody new. A journey with many pages needs an account of its own: the limit on requests counts per person. */
async function signInAsSomebodyNew(page: Page, browser: Browser, name: string) {
  const { context, email, password } = await newMember(browser, name);
  await context.close();
  await signIn(page, email, password);
  await expect(page).toHaveURL(/\/venues$/);
}

async function createEvent(page: Page, name: string, type: RegExp): Promise<string> {
  await page.goto('/my-events/new');
  await page.getByRole('radio', { name: type }).check();
  await page.getByLabel('Name your event').fill(name);
  await page.getByRole('button', { name: 'Skip the rest and create' }).click();
  await expect(page).toHaveURL(/\/my-events\/[0-9a-f-]{36}\/overview$/);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  return page.url().split('/')[4]!;
}

/** My Planning, from the main navigation (behind the Menu button on a phone). */
async function openMyPlanning(page: Page) {
  const link = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'My Planning' });
  if (!(await link.isVisible())) await page.getByRole('button', { name: 'Menu' }).click();
  await link.click();
}

async function noHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

async function newPerson(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const email = `ws-${Date.now()}-${Math.round(Math.random() * 1e6)}@example.com`;
  const password = 'a very strong passphrase';
  await page.goto('/register');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/venues$/);
  await context.clearCookies(); // they come back later, by the link
  return { context, page, email, password };
}

test.describe('WS-E2E my event workspace', () => {
  // Each journey crosses about ten server-rendered pages (wizard, marketplace, studio, budget, people);
  // on the development laptop one alone takes ~50 s, so the 60 s default leaves no headroom. Assertions are unchanged.
  test.slow();

  test('WS-E2E-01 My Events: categories first, browsing inside the event, back where you were, My Planning, booking and cancelling', async ({ page }) => {
    await signInAsOwner(page);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'My events' }).click();
    await expect(page).toHaveURL(/\/my-events$/);
    const name = `Wedding ${Date.now()}`;
    const id = await createEvent(page, name, /Wedding/);
    const base = `/my-events/${id}/explore`;
    const at = (path: string) => new RegExp(`${base}${path}$`);
    const seen: string[] = [];
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) seen.push(new URL(f.url()).pathname); });

    // The workspace opens on the ten categories, as photo cards.
    const sections = page.getByRole('navigation', { name: 'Workspace sections' });
    await expect(sections.getByRole('link')).toHaveText(['Overview', 'Explore', 'Schedule', 'Budget', 'Checklist', 'Ideas', 'Guests', 'People & suggestions', 'My Records']);
    const cards = page.getByTestId('workspace-categories');
    await expect(cards.locator('.ws-catgrid__name')).toHaveText(['Venues', 'Ethiopian Airlines', ...CATEGORIES.slice(1)]);
    await expect(cards.locator('img')).toHaveCount(11);
    await cards.getByRole('link', { name: /Food & Catering/ }).click();

    // The category opens inside the event: the small browse bar, no separate Explore page.
    await expect(page).toHaveURL(at('/food-catering'));
    const bar = page.getByTestId('browse-bar');
    await expect(bar).toBeVisible();
    await expect(sections).toHaveCount(0); // no large navigation while browsing
    await expect(page.getByRole('navigation', { name: 'Explore categories' })).toHaveCount(0);
    const form = page.getByRole('search', { name: 'Filter Food & Catering' });
    await form.getByRole('checkbox', { name: 'Ethiopian' }).click();
    await form.getByRole('button', { name: 'Show vendors' }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/food-catering\\?.*tag=cuisine%3Aethiopian`));
    const listing = page.url();
    const saba = page.locator(`.venue-grid a[href="${base}/vendor/saba-table-catering"]`).last();
    await saba.scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => window.scrollY);
    expect(scrolled).toBeGreaterThan(200);
    await saba.click();
    await expect(page).toHaveURL(at('/vendor/saba-table-catering'));

    // A small back arrow stays in view while scrolling.
    const back = page.getByTestId('browse-back');
    await expect(back).toHaveAccessibleName('Back');
    await page.mouse.wheel(0, 2000);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
    await expect(back).toBeInViewport();
    await page.getByRole('region', { name: 'Choose a menu' }).getByRole('link', { name: /Wedding & celebration feast/ }).click();
    await expect(page).toHaveURL(at('/vendor/saba-table-catering/wedding-celebration-feast'));

    // Select the exact tier and extra: it is in My Choices at once, right here.
    await page.getByRole('radio', { name: /^100 guests/ }).check();
    await page.getByRole('checkbox', { name: /Traditional coffee ceremony/ }).check();
    await expect(page.getByTestId('estimate-total')).toHaveText(etb('71,500'));
    await page.getByTestId('planning-add').getByRole('button', { name: 'Add to My Choices' }).click();
    await expect(page.getByTestId('planning-status')).toContainText(`In My Choices for ${name}`);
    await expect(page.getByTestId('planning-notice')).toContainText('Wedding & celebration feast added to My Choices.');
    await expect(page.getByTestId('browse-planning').getByLabel('1 in My Choices')).toHaveText('1');
    await expect(page).toHaveURL(at('/vendor/saba-table-catering/wedding-celebration-feast')); // no forced navigation

    // Back, twice: the vendor, then the filtered listing at the same place.
    await back.click();
    await expect(page).toHaveURL(at('/vendor/saba-table-catering'));
    await back.click();
    await expect(page).toHaveURL(listing);
    await expect(form.getByRole('checkbox', { name: 'Ethiopian' })).toBeChecked();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrolled - 200);
    // The browse bar carries the running total of My Choices.
    await expect(page.getByTestId('browse-planning')).toContainText(etb('71,500'));

    // The categories icon is always one tap back to the overview.
    await page.getByTestId('browse-categories').click();
    await expect(page).toHaveURL(at(''));
    await expect(page.getByRole('heading', { level: 1, name: 'What would you like to plan?' })).toBeVisible();
    await expect(page.getByTestId('explore-categories').locator('.explore-tile__name')).toHaveText(['Venues', 'Ethiopian Airlines', ...CATEGORIES.slice(1)]);

    // A venue goes to Maybe; its calendar shows free and unavailable days before any date is chosen.
    await page.getByTestId('explore-categories').getByRole('link', { name: /^Venues/ }).click();
    await expect(page).toHaveURL(at('/venues'));
    await page.locator(`.venue-grid a[href="${base}/venues/grand-aurelia-ballroom"]`).first().click();
    await expect(page).toHaveURL(at('/venues/grand-aurelia-ballroom'));
    const panel = page.getByTestId('venue-booking');
    await expect(panel.locator('.avail-cal__day[data-status="AVAILABLE"]').first()).toBeVisible();
    await expect(await calendarDay(panel, futureDate(1))).toBeDisabled(); // inside the notice period
    await expect(panel.getByRole('radio')).toHaveCount(0); // periods come after the date
    await page.getByTestId('planning-add').getByRole('button', { name: 'Add to Maybe' }).click();
    await expect(page.getByTestId('planning-status')).toContainText(`In Maybe for ${name}`);

    // My Planning: real photos, names, suppliers and prices; only My Choices count.
    await expect(bar.getByRole('link', { name: /my planning/i })).toHaveCount(0); // only in the main navigation
    await openMyPlanning(page);
    await expect(page).toHaveURL(new RegExp(`/planning/${id}$`));
    const choices = page.locator('[data-list="choices"]');
    const maybe = page.locator('[data-list="maybe"]');
    const feast = choices.locator('.ws-item').filter({ hasText: 'Wedding & celebration feast' });
    await expect(feast).toContainText('Saba Table Catering');
    await expect(feast.locator('img')).toBeVisible();
    await expect(feast.locator('.ws-amount').first()).toHaveText(etb('71,500'));
    await expect(feast.getByRole('link', { name: 'Wedding & celebration feast' })).toHaveAttribute('href', new RegExp(`^${base}/vendor/saba-table-catering/wedding-celebration-feast`));
    await expect(maybe.locator('.ws-item').filter({ hasText: 'Grand Aurelia Ballroom' })).toBeVisible();
    const total = page.getByTestId('planning-total');
    await expect(total.locator('.ws-total__amount').first()).toHaveText(etb('71,500'));

    // Move the venue to My Choices: no date yet, so its price is awaited and never counted.
    await maybe.locator('.ws-item').filter({ hasText: 'Grand Aurelia Ballroom' }).getByRole('button', { name: 'Move to My Choices' }).click();
    const venue = choices.locator('.ws-item').filter({ hasText: 'Grand Aurelia Ballroom' });
    await expect(venue).toBeVisible();
    await expect(total.locator('.ws-total__amount').first()).toHaveText(etb('71,500'));
    await expect(total).toContainText('1 price is not confirmed yet and not counted');

    // Book it from My Planning: a date on the calendar, a period card, a clear summary, one click.
    await venue.getByRole('link', { name: 'Book' }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/venues/grand-aurelia-ballroom\\?plan_item=`));
    const date = await firstOpenDay(panel, futureDate(100));
    await pickDay(panel, date);
    const free = panel.locator('.period-card:not([disabled])').first();
    const period = (await free.locator('.period-card__name').textContent())!.trim();
    const periodId = (await free.getAttribute('data-testid'))!;
    await free.click();
    const summary = panel.getByLabel('Your booking');
    await expect(summary).toContainText(period);
    const price = (await summary.getByTestId('venue-total').textContent())!.trim();
    expect(price).toMatch(/^€[\d,]+/); // the venue's own currency, never converted
    await panel.getByRole('button', { name: 'Book now' }).click();
    const done = page.getByTestId('venue-booking-confirmed');
    await expect(done).toContainText(`It is in My Choices for ${name}`);
    await done.getByRole('link', { name: 'See it in My Planning' }).click();
    await expect(page).toHaveURL(new RegExp(`/planning/${id}$`));
    await expect(venue.locator('.ws-item__booking')).toContainText(new RegExp(`Booked for .+ · ${period}`));
    await expect(venue.locator('.ws-item__flag')).toHaveText('Booked');
    await expect(venue.locator('.ws-amount').first()).toHaveText(price); // exactly the price shown before booking
    await expect(total).toContainText(price);
    await expect(total).not.toContainText('not confirmed yet');

    // Cancel: the plan keeps it at its listed price, and the calendar frees the period at once.
    page.once('dialog', (d) => void d.accept());
    await venue.getByRole('button', { name: 'Cancel booking' }).click();
    await expect(venue.locator('.ws-item__flag')).toHaveCount(0);
    await expect(venue.locator('.ws-item__booking').filter({ hasText: 'Booked for' })).toHaveCount(0);
    await venue.getByRole('link', { name: 'Grand Aurelia Ballroom' }).click();
    await expect(page).toHaveURL(at('/venues/grand-aurelia-ballroom'));
    await pickDay(panel, date);
    await expect(panel.getByTestId(periodId)).toBeEnabled();

    // Browsing never left the event.
    const browsing = seen.filter((p) => !p.startsWith('/login') && !p.startsWith('/my-events/new') && p !== '/my-events' && p !== '/venues' && !p.startsWith('/planning/'));
    expect(browsing.every((p) => p.startsWith(`/my-events/${id}/`)), browsing.join(' ')).toBe(true);

    // Responsive without horizontal overflow on a phone.
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of [`/my-events/${id}/overview`, base, `${base}/food-catering`, `${base}/venues/grand-aurelia-ballroom`, `/planning/${id}`, `/planning/${id}/venues`]) {
      await page.goto(path);
      await noHorizontalOverflow(page);
    }
    await openMyPlanning(page);
    await expect(page.getByTestId('planning-total')).toBeVisible();
  });

  test('WS-E2E-02 a collaborator joins by link and suggests; only the owner can approve, and approval never books', async ({ page, browser }) => {
    await signInAsOwner(page);
    const name = `Party ${Date.now()}`;
    const id = await createEvent(page, name, /Private party/);
    await page.getByRole('navigation', { name: 'Workspace sections' }).getByRole('link', { name: 'People & suggestions' }).click();
    await page.getByRole('button', { name: 'Invitation link' }).click();
    await page.getByRole('button', { name: 'Create invitation' }).click();
    const link = await page.getByLabel('Invitation link').inputValue();
    expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{20,}$/);

    const editor = await newPerson(browser, 'Edna Editor');
    try {
      const invitePath = new URL(link).pathname;
      await editor.page.goto(invitePath);
      await expect(editor.page.getByRole('heading', { level: 1, name })).toBeVisible();
      await editor.page.getByRole('link', { name: 'Sign in to accept' }).click();
      await editor.page.getByLabel('Email').fill(editor.email);
      await editor.page.getByLabel('Password', { exact: true }).fill(editor.password);
      await editor.page.getByRole('button', { name: 'Sign in' }).click();
      await expect(editor.page).toHaveURL(new RegExp(`${invitePath}$`));
      await editor.page.getByRole('button', { name: 'Accept and open' }).click();
      await expect(editor.page).toHaveURL(new RegExp(`/my-events/${id}/overview$`));
      await expect(editor.page.getByText(/Editor · planned by/)).toBeVisible();

      // The editor suggests an exact vehicle and package from the marketplace.
      await editor.page.goto('/vendors/meridian-chauffeurs/mercedes-benz-v-class');
      await editor.page.getByRole('button', { name: 'Add to my event' }).click();
      await editor.page.getByLabel('Add to').selectOption({ label: name });
      await expect(editor.page.getByRole('button', { name: 'Add to My Choices' })).toHaveCount(0);
      await editor.page.getByRole('button', { name: /^Suggest to / }).click();
      await expect(editor.page.locator('.ws-add').getByRole('status')).toContainText('Suggested to');

      await editor.page.goto(`/my-events/${id}/people`);
      await editor.page.getByRole('link', { name: 'Consider Mercedes-Benz V-Class' }).click();
      await expect(editor.page.getByText(/Waiting for .+ to decide/)).toBeVisible();
      await expect(editor.page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
      // Authorization is enforced by the API, not only hidden in the UI.
      const sid = editor.page.url().split('/').pop()!;
      const status = await editor.page.evaluate(async ([ws, s]) => {
        const csrf = document.cookie.split('; ').find((c) => c.startsWith('csrf_token='))?.split('=')[1] ?? '';
        const res = await fetch(`/api/v1/workspaces/${ws}/suggestions/${s}/decision`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
          body: JSON.stringify({ decision: 'APPROVE', version: 1 }),
        });
        return res.status;
      }, [id, sid] as const);
      expect(status).toBe(403);

      // The owner sees it in the overview, approves it, and it lands in the plan as saved — not booked.
      await page.goto(`/my-events/${id}/overview`);
      await page.getByRole('region', { name: 'Suggestions waiting' }).getByRole('link', { name: 'Consider Mercedes-Benz V-Class' }).click();
      await expect(page.getByText(/Approving never books or pays for anything/)).toBeVisible();
      await page.getByRole('button', { name: 'Approve' }).click();
      await expect(page.locator('.status-pill').filter({ hasText: 'Approved' })).toBeVisible();
      await page.goto(`/planning/${id}/transportation`);
      const car = page.locator('.ws-item').filter({ hasText: 'Mercedes-Benz V-Class' });
      await expect(car.getByText('Maybe', { exact: true })).toBeVisible();
      await expect(car.locator('.ws-amount').first()).toHaveText(etb('4,500')); // the airport transfer: vehicles are never hired by the hour
      await expect(car.getByText(/added by Edna Editor/)).toBeVisible();
    } finally {
      await editor.context.close();
    }
  });

  test('WS-E2E-05 one My Planning: each event keeps its own selections and total, on desktop and phone', async ({ page, browser }) => {
    await signInAsSomebodyNew(page, browser, 'Mimi');
    const [aName, bName] = [`Mimi ${Date.now()}`, `Abel ${Date.now()}`];
    const a = await createEvent(page, aName, /Wedding/);
    const total = page.getByTestId('planning-total').locator('.ws-total__amount').first();
    const choices = page.locator('[data-list="choices"] .ws-item');
    const maybe = page.locator('[data-list="maybe"] .ws-item');
    const add = async (id: string, listing: string, button: string) => {
      await page.goto(`/my-events/${id}/explore/vendor/${listing}`);
      await page.getByTestId('planning-add').getByRole('button', { name: button }).click();
      await expect(page.getByTestId('planning-status')).toBeVisible();
    };

    await add(a, 'saba-table-catering/wedding-celebration-feast', 'Add to My Choices');
    await add(a, 'meridian-chauffeurs/mercedes-benz-v-class', 'Add to Maybe');
    const b = await createEvent(page, bName, /Birthday/);
    // No My Planning tab or button inside the event any more.
    await expect(page.getByRole('main').getByRole('link', { name: /my planning/i })).toHaveCount(0);
    await add(b, 'meridian-chauffeurs/mercedes-benz-v-class', 'Add to My Choices');

    // From inside an event, the main navigation opens that event's plan.
    await openMyPlanning(page);
    await expect(page).toHaveURL(new RegExp(`/planning/${b}$`));
    await expect(page.getByTestId('planning-event')).toHaveText(bName);
    await expect(choices).toHaveCount(1);
    await expect(choices).toContainText('Mercedes-Benz V-Class');
    await expect(choices).toContainText('Meridian Chauffeurs');
    await expect(choices.locator('img')).toBeVisible();
    await expect(maybe).toHaveCount(0);
    await expect(total).toHaveText(etb('4,500'));

    // Switching shows the other event, unmixed.
    const switcher = page.getByRole('navigation', { name: 'Choose an event' });
    await switcher.getByRole('link', { name: new RegExp(aName) }).click();
    await expect(page.getByTestId('planning-event')).toHaveText(aName);
    await expect(choices).toHaveCount(1);
    await expect(choices).toContainText('Wedding & celebration feast');
    await expect(maybe).toHaveCount(1);
    await expect(total).toHaveText(etb('35,000'));

    // The total follows every move, removal and undo at once, without reloading.
    await maybe.getByRole('button', { name: 'Move to My Choices' }).click();
    await expect(total).toHaveText(etb('39,500'));
    await choices.filter({ hasText: 'V-Class' }).getByRole('button', { name: 'Move to Maybe' }).click();
    await expect(total).toHaveText(etb('35,000'));
    await choices.getByRole('button', { name: 'Remove' }).click();
    await expect(choices).toHaveCount(0);
    await expect(total).toHaveText(etb('0'));
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(total).toHaveText(etb('35,000'));
    await switcher.getByRole('link', { name: new RegExp(bName) }).click();
    await expect(page.getByTestId('planning-event')).toHaveText(bName);
    await expect(total).toHaveText(etb('4,500')); // untouched by the changes to the other event

    // From outside any event: the event last worked on. Old addresses lead to the same page.
    await page.goto('/venues');
    await openMyPlanning(page);
    await expect(page).toHaveURL(new RegExp(`/planning/${a}$`));
    await page.goto(`/my-events/${b}/studio`);
    await expect(page).toHaveURL(new RegExp(`/planning/${b}$`));
    await page.goto(`/my-events/${a}/studio/transportation`);
    await expect(page).toHaveURL(new RegExp(`/planning/${a}/transportation$`));

    // Phone: the same page through the menu, with working switcher and no sideways scrolling.
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(`/my-events/${a}/overview`);
    await openMyPlanning(page);
    await expect(page).toHaveURL(new RegExp(`/planning/${a}$`));
    await noHorizontalOverflow(page);
    await switcher.getByRole('link', { name: new RegExp(bName) }).click();
    await expect(page.getByTestId('planning-event')).toHaveText(bName);
    await expect(total).toHaveText(etb('4,500'));
    await noHorizontalOverflow(page);
    expect((await page.goto('/planning/00000000-0000-4000-8000-000000000000'))!.status()).toBe(404);
  });

  test('WS-E2E-04 two people book the same period at the same moment: exactly one gets it, the other is told at once', async ({ browser }) => {
    test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD are not configured (.env)');
    const contexts = [await browser.newContext(), await browser.newContext()];
    try {
      const [a, b] = await Promise.all(contexts.map((c) => c.newPage()));
      for (const p of [a!, b!]) {
        await signIn(p, ADMIN_EMAIL, ADMIN_PASSWORD);
        await expect(p).toHaveURL(/\/venues$/);
        await p.goto('/venues/rosewood-garden-estate');
      }
      const [pa, pb] = [a!.getByTestId('venue-booking'), b!.getByTestId('venue-booking')];
      const date = await firstOpenDay(pa, futureDate(130));
      await pickDay(pa, date);
      const free = pa.locator('.period-card:not([disabled])').first();
      const periodId = (await free.getAttribute('data-testid'))!;
      await free.click();
      await pickDay(pb, date);
      await pb.getByTestId(periodId).click();
      await Promise.all([pa.getByRole('button', { name: 'Book now' }).click(), pb.getByRole('button', { name: 'Book now' }).click()]);

      const settled = async (p: Page) => {
        const ok = p.getByTestId('venue-booking-confirmed');
        await expect(ok.or(p.getByTestId('venue-booking').getByRole('alert'))).toBeVisible();
        return ok.isVisible();
      };
      const results = [await settled(a!), await settled(b!)];
      expect(results.filter(Boolean)).toHaveLength(1);
      const loser = results[0] ? pb : pa;
      await expect(loser.getByRole('alert')).toHaveText(/just booked|not available/);
      // The loser's calendar reloads: the period now shows as taken and cannot be chosen.
      await expect(loser.getByTestId(periodId)).toBeDisabled();
      await expect(loser.locator(`.avail-cal__day[data-date="${date}"]`)).toHaveAttribute('data-status', /PARTLY_BOOKED|BOOKED/);
    } finally {
      for (const c of contexts) await c.close();
    }
  });

  test('WS-E2E-06 a message shows at the foot of the screen wherever the page is, and what lies under it can be scrolled clear', async ({ page, browser }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAsSomebodyNew(page, browser, 'Selam');
    const id = await createEvent(page, `Selam ${Date.now()}`, /Wedding/);
    type Option = { slug: string; packages: { id: string; unit: string; priceMinor: number }[] };
    const vendor = ((await callApi(page, 'GET', '/vendors/meridian-chauffeurs')).body as { data: { services: Option[] } }).data;
    const day = vendor.services.find((o) => o.slug === 'mercedes-benz-v-class')!.packages.find((p) => p.unit === 'PER_EVENT')!;
    const booked = await callApi(page, 'POST', '/bookings/vendor', {
      vendorSlug: 'meridian-chauffeurs', optionSlug: 'mercedes-benz-v-class', packageId: day.id, date: futureDate(52), expectedTotalMinor: day.priceMinor, workspaceId: id,
    });
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);

    await page.goto(`/planning/${id}`);
    page.once('dialog', (d) => void d.accept());
    await page.locator('.ws-item').filter({ hasText: 'Mercedes-Benz V-Class' }).getByRole('button', { name: 'Cancel booking' }).click();
    const says = page.getByText(/It stays in your plan at its listed price/);
    await expect(says).toBeVisible();
    // It is fixed to the screen, not to the end of the page: someone at the top of a long plan sees it too.
    for (const y of [0, 600]) {
      await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
      const box = (await page.locator('.ws-toast').boundingBox())!;
      expect(box.y, `scrolled to ${y}`).toBeGreaterThan(844 * 0.7);
      expect(box.y + box.height, `scrolled to ${y}`).toBeLessThan(844);
    }
    // It stays for seven seconds; the last thing on the page opens meanwhile.
    await page.getByText(/^Past requests and cancelled bookings/).click({ timeout: 4000 });
    await expect(page.locator('details.ws-more[open]')).toHaveCount(1);
  });

  test('WS-E2E-03 browsing needs no workspace; someone else’s workspace is not found', async ({ page }) => {
    await page.goto('/vendors/saba-table-catering/wedding-celebration-feast');
    await page.getByRole('button', { name: 'Add to my event' }).click();
    await expect(page.getByRole('link', { name: 'Sign in' }).last()).toHaveAttribute('href', '/login?next=%2Fvendors%2Fsaba-table-catering%2Fwedding-celebration-feast');
    await page.goto('/my-events');
    await expect(page).toHaveURL(/\/login\?next=%2Fmy-events$/);

    await signInAsOwner(page);
    expect((await page.goto('/my-events/00000000-0000-4000-8000-000000000000/overview'))!.status()).toBe(404);
  });
});
