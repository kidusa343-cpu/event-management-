import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { LISTING_FORMS, PLAN_CATEGORY_LABELS, VENDOR_CATEGORIES, VENDOR_CATEGORY_INFO, type VendorCategory } from '@event-platform/shared';
import { test } from './test';
import { calendarDay, pickDay } from './calendar';
import { callApi, fillSignIn, message, newMember, newVendor, openSection, signInAsVendor, vendorDay } from './vendor';

/**
 * MKT-E2E: the vendor website and the customer marketplace as one platform. Vendor and customer each have a
 * browser of their own, and the customer's pages stay open while the vendor works.
 */
const etb = (amount: string) => new RegExp(`ETB\\s${amount}`);
const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const PHOTO = resolve(import.meta.dirname, '../../public/vendors/golden-hour-studio/1.jpg');
const part = (page: Page) => page.getByRole('tabpanel');
/** Customers' pages stay open for minutes here: with still carousels, or the test recorder films nothing else. */
const STILL = { reducedMotion: 'reduce' } as const;

/** Leaves the page for another window and comes back, without touching the page itself. */
async function comeBackTo(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
  });
}

/** Marks the page, to tell later that it was brought up to date in place and never reloaded. */
const mark = (page: Page) => page.evaluate(() => Object.assign(window, { stillHere: true }));
const neverReloaded = (page: Page) => page.evaluate(() => 'stillHere' in window);

/** Everything that would show in the browser as an error: scripts, the console and failed requests. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console ${page.url()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`script ${page.url()}: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
  return problems;
}

/** On an option's page: saves a new price. "Save changes" rests again once the price is stored. */
async function setPrice(vendor: Page, amount: string) {
  await vendor.getByRole('listitem', { name: 'Two photographers' }).getByLabel('Price', { exact: true }).fill(amount);
  await vendor.getByRole('button', { name: 'Save changes' }).click();
  await expect(vendor.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await expect(message(vendor)).toHaveText('Saved. Customers see it now.');
}

async function setUpBusiness(page: Page, name: string): Promise<string> {
  await page.getByLabel('Business name').fill(name);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/vendor\/dashboard$/);
  const orgs = (await callApi(page, 'GET', '/organizations')).body as { data: { id: string; name: string }[] };
  return orgs.data.find((o) => o.name === name)!.id;
}

/** A finished draft, made through the API with the vendor's own session, as the listing editor makes it. */
async function draft(page: Page, orgId: string, category: VendorCategory | 'VENUES', name: string, priceMinor: number): Promise<{ id: string; slug: string }> {
  const api = async (method: string, path: string, body: unknown) => {
    const answer = await callApi(page, method, `/organizations/${orgId}${path}`, body);
    expect(answer.status, `${method} ${path} ${JSON.stringify(answer.body)}`).toBeLessThan(300);
    return (answer.body as { data: { id: string } }).data;
  };
  const listing = await api('POST', '/listings', { category, name, city: 'Addis Ababa', country: 'Ethiopia', timezone: 'Africa/Addis_Ababa', currency: 'ETB' });
  const url = await page.evaluate(async ([org, bytes]) => {
    const csrf = document.cookie.split('; ').find((c) => c.startsWith('csrf_token='))!.split('=')[1]!;
    const res = await fetch(`/api/v1/organizations/${org}/photos`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'x-csrf-token': csrf }, body: Uint8Array.from(atob(bytes!), (c) => c.charCodeAt(0)) });
    return ((await res.json()) as { data: { url: string } }).data.url;
  }, [orgId, readFileSync(PHOTO).toString('base64')] as const);
  const words = { tagline: 'Made with care', description: 'Something customers will remember long after the evening is over.', cancellationPolicy: 'Free up to 14 days before.' };
  await api('PATCH', `/listings/${listing.id}`, category === 'VENUES' ? { ...words, address: 'Entoto Road 1', venueCategory: 'GARDEN', setting: 'OUTDOOR', maxCapacity: 200, eventTypes: ['WEDDING'], hourlyRateMinor: priceMinor } : words);
  await api('PUT', `/listings/${listing.id}/photos`, { photos: [{ url, alt: `What ${name} looks like` }] });
  if (category !== 'VENUES') {
    const form = LISTING_FORMS[category];
    await api('POST', `/listings/${listing.id}/options`, {
      name: 'Signature choice', subtitle: 'The one people ask for', description: 'Everything our guests come back for.', capacity: form.option.capacity ? 40 : null,
      features: [], specs: [], photos: [], active: true, extras: [],
      packages: [{ name: 'Classic', description: '', priceMinor, unit: form.units[0], capacity: null, minQuantity: 1, maxQuantity: null, includes: ['Service'] }],
    });
  }
  return ((await callApi(page, 'GET', `/organizations/${orgId}/listings/${listing.id}`)).body as { data: { id: string; slug: string } }).data;
}

test.describe('MKT-E2E one platform for vendors and customers', () => {
  test.slow();
  test.use({ contextOptions: STILL });

  test('MKT-E2E-01 from signing up to a booking: the customer’s open pages follow everything the vendor does', async ({ browser }) => {
    const name = `Tsehay Studio ${Date.now()}`;
    const customerName = `Liya ${Date.now()}`;
    const { page: customer, context: theirs, email, password } = await newMember(browser, customerName, STILL);
    const { page: vendor, context: ours } = await newVendor(browser, 'Tsehay Vendor');
    try {
      await customer.goto('/login');
      await fillSignIn(customer, email, password);
      await expect(customer).toHaveURL(/\/venues$/);
      const problems = [watch(customer), watch(vendor)];
      // The customer is looking at the category before the listing exists, and leaves the page open.
      await customer.goto('/explore/photography-media');
      await mark(customer);
      const card = customer.locator('a[href^="/vendors/"]').filter({ hasText: name });
      await expect(card).toHaveCount(0);

      await setUpBusiness(vendor, `Tsehay ${Date.now()}`);
      await openSection(vendor, 'Listings');
      await vendor.getByRole('link', { name: 'Add your first listing' }).click();
      await vendor.getByRole('link', { name: /^Photography/ }).click();
      const start = vendor.getByRole('form', { name: 'New listing' });
      await start.getByLabel('Listing name').fill(name);
      await start.getByLabel('City').fill('Addis Ababa');
      await start.getByLabel('Country').selectOption('Ethiopia');
      await start.getByRole('button', { name: 'Create my draft' }).click();
      await part(vendor).getByLabel('In one line').fill('Quiet photographers, honest pictures');
      await part(vendor).getByLabel('Description').fill('Two photographers who work by daylight and stay out of the way, from the first coffee to the last dance.');
      await part(vendor).getByRole('button', { name: 'Save and continue' }).click();
      await part(vendor).getByLabel('Add photos').setInputFiles(PHOTO);
      await expect(part(vendor).locator('.vd-photos__item')).toHaveCount(1);
      await part(vendor).getByLabel('What photo 1 shows').fill('Two rings in evening light');
      await part(vendor).getByLabel('What photo 1 shows').press('Enter');
      await part(vendor).getByRole('button', { name: 'Continue' }).click();
      await part(vendor).getByRole('link', { name: 'Add a package' }).click();
      const option = vendor.getByRole('form', { name: 'New package' });
      await option.getByLabel('Coverage or package').fill('Full-day story');
      await option.getByLabel('Description').fill('From getting ready to the last dance, with an online gallery a month later.');
      await option.getByLabel('Package name').fill('Two photographers');
      await option.getByLabel('Price', { exact: true }).fill('42,350.50');
      await option.getByRole('button', { name: 'Online gallery' }).click();
      await option.getByRole('button', { name: 'Add this package' }).click();
      await expect(vendor).toHaveURL(/\?section=pricing$/);

      // A finished draft is still the vendor's own business.
      await comeBackTo(customer);
      await expect(card).toHaveCount(0);

      await part(vendor).getByRole('button', { name: 'Continue' }).click();
      await part(vendor).getByRole('button', { name: /^(Save and continue|Continue)$/ }).click();
      await part(vendor).getByLabel('Cancellation terms').fill('Free cancellation up to 21 days before.');
      await part(vendor).getByRole('button', { name: 'Save and finish' }).click();
      await vendor.getByRole('button', { name: 'Publish', exact: true }).click();
      await expect(vendor.getByRole('heading', { name: 'Live on the marketplace' })).toBeVisible();

      // Published: the customer comes back to the open page and there it is, with its own photo and price.
      await comeBackTo(customer);
      await expect(card.first()).toBeVisible();
      expect(await neverReloaded(customer)).toBe(true);
      await expect(customer.getByRole('img', { name: 'Two rings in evening light' }).first()).toBeAttached();
      await expect(card.filter({ hasText: etb('42,350.50') }).first()).toBeAttached();
      await card.first().click();
      await expect(customer.getByRole('heading', { level: 1, name })).toBeVisible();
      const main = customer.getByRole('main');
      for (const words of ['Two photographers who work by daylight', 'Two photographers', 'Online gallery', 'Free cancellation up to 21 days before.']) await expect(main).toContainText(words);
      await expect(customer.getByTestId('estimate-total')).toHaveText(etb('42,350.50'));

      // The price goes up while the customer is choosing a date: they are told, see the new one, and pay that.
      const wanted = day(45);
      const book = customer.getByTestId('vendor-booking');
      await pickDay(book, wanted);
      for (const period of await book.getByRole('radio').all()) if (await period.isEnabled()) { await period.click(); break; }
      await vendor.getByRole('tab', { name: /^Packages & prices/ }).click();
      await part(vendor).getByRole('link', { name: 'Edit', exact: true }).click();
      await setPrice(vendor, '45000');
      expect(problems.flat()).toEqual([]);
      await book.getByRole('button', { name: 'Book now' }).click();
      await expect(book.getByRole('alert')).toContainText('The price has changed');
      await expect(customer.getByTestId('estimate-total')).toHaveText(etb('45,000'));
      problems[0]!.length = 0; // the refusal (409) is what was asked for
      for (const period of await book.getByRole('radio').all()) if (await period.isEnabled()) { await period.click(); break; }
      await expect(book.getByTestId('vendor-booking-total')).toHaveText(etb('45,000'));

      // The vendor has the bookings open; the new one is there on coming back, on the calendar too.
      await openSection(vendor, 'Bookings');
      await mark(vendor);
      await expect(vendor.getByTestId(/^booking-/)).toHaveCount(0);
      await book.getByRole('button', { name: 'Book now' }).click();
      await expect(customer.getByTestId('vendor-booking-confirmed')).toContainText(etb('45,000'));
      await comeBackTo(vendor);
      const theirBooking = vendor.getByTestId(/^booking-/).filter({ hasText: customerName });
      await expect(theirBooking).toContainText(etb('45,000'));
      expect(await neverReloaded(vendor)).toBe(true);
      await openSection(vendor, 'Availability');
      await expect(await vendorDay(vendor, wanted)).toHaveAccessibleName(new RegExp(customerName));

      // One more price change is for others only: both sides keep the price that was agreed.
      await openSection(vendor, 'Listings');
      await vendor.getByRole('link', { name: `Edit ${name}` }).click();
      await vendor.getByRole('tab', { name: /^Packages & prices/ }).click();
      await part(vendor).getByRole('link', { name: 'Edit', exact: true }).click();
      await setPrice(vendor, '51000');
      await comeBackTo(customer);
      await expect(customer.getByTestId('estimate-total')).toHaveText(etb('51,000'));
      await customer.goto('/planning');
      const mine = customer.getByRole('region', { name: /^Confirmed bookings/ });
      await expect(mine).toContainText('Full-day story');
      await expect(mine).toContainText(etb('45,000'));
      await openSection(vendor, 'Bookings');
      await expect(theirBooking).toContainText(etb('45,000'));
      expect(problems.flat()).toEqual([]);

      // Taken down: gone from the open category page, and the page of someone who had it open cannot book it.
      await customer.goto('/explore/photography-media');
      await expect(card.first()).toBeVisible();
      const address = (await card.first().getAttribute('href'))!;
      const late = await theirs.newPage();
      await late.goto(address);
      const lateBook = late.getByTestId('vendor-booking');
      await pickDay(lateBook, day(47));
      for (const period of await lateBook.getByRole('radio').all()) if (await period.isEnabled()) { await period.click(); break; }
      await openSection(vendor, 'Listings');
      const listing = vendor.getByTestId(/^listing-/).filter({ hasText: name });
      await listing.getByRole('button', { name: `More for ${name}` }).click();
      await listing.getByRole('button', { name: 'Unpublish' }).click();
      await vendor.getByRole('dialog').getByRole('button', { name: 'Unpublish' }).click();
      await expect(message(vendor)).toHaveText(`${name} is no longer shown to customers.`);
      await comeBackTo(customer);
      await expect(card).toHaveCount(0);
      await lateBook.getByRole('button', { name: 'Book now' }).click();
      await expect(late.getByRole('heading', { level: 1 })).toHaveText(/isn’t here|not found|could not be found/i);
      await expect(late.getByTestId('vendor-booking-confirmed')).toHaveCount(0);
      // What was booked stays booked, on both sides.
      await customer.goto('/planning');
      await expect(mine).toContainText('Full-day story');
      await openSection(vendor, 'Bookings');
      await expect(theirBooking).toBeVisible();
    } finally {
      await theirs.close();
      await ours.close();
    }
  });

  test('MKT-E2E-02 every category: published is there at once, unpublished is gone at once', async ({ page: visitor, browser }) => {
    test.setTimeout(420_000);
    const { page: vendor, context } = await newVendor(browser, 'Ten Categories');
    try {
      const orgId = await setUpBusiness(vendor, `Ten ${Date.now()}`);
      const problems = watch(vendor);
      for (const [i, category] of ([...VENDOR_CATEGORIES, 'VENUES'] as const).entries()) {
        const name = `${PLAN_CATEGORY_LABELS[category]} by Ten ${Date.now()}`;
        const { slug } = await draft(vendor, orgId, category, name, 150_000 + i * 100);
        const where = category === 'VENUES' ? '/venues' : `/explore/${VENDOR_CATEGORY_INFO[category].slug}`;
        const card = visitor.locator(`a[href="${category === 'VENUES' ? '/venues' : '/vendors'}/${slug}"]`);
        await visitor.goto(where);
        await mark(visitor);
        await expect(card, `${category}: a draft is private`).toHaveCount(0);

        await openSection(vendor, 'Listings');
        await vendor.reload();
        const listing = vendor.getByTestId(/^listing-/).filter({ hasText: name });
        const more = listing.getByRole('button', { name: `More for ${name}` });
        await expect(listing).toContainText('Draft');
        await more.click();
        await listing.getByRole('button', { name: 'Publish', exact: true }).click();
        await expect(message(vendor)).toHaveText(`${name} is live on the marketplace.`);
        await expect(listing).toContainText('Live');
        await comeBackTo(visitor);
        await expect(card.first(), `${category}: published`).toBeAttached();
        await expect(card.filter({ hasText: name }).first()).toBeAttached();

        await more.click();
        await listing.getByRole('button', { name: 'Unpublish' }).click();
        await vendor.getByRole('dialog').getByRole('button', { name: 'Unpublish' }).click();
        await expect(message(vendor)).toHaveText(`${name} is no longer shown to customers.`);
        await visitor.waitForTimeout(1000); // coming back twice within a second counts once
        await comeBackTo(visitor);
        await expect(card, `${category}: unpublished`).toHaveCount(0);
        expect(await neverReloaded(visitor), category).toBe(true);
      }
      expect(problems).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('MKT-E2E-03 a request that is declined: the customer reads why, and the hours stay free', async ({ page: vendor, browser }) => {
    const customerName = `Dawit ${Date.now()}`;
    const { page: customer, context, email, password } = await newMember(browser, customerName);
    try {
      await customer.goto('/login');
      await fillSignIn(customer, email, password);
      await expect(customer).toHaveURL(/\/venues$/);
      const venue = ((await callApi(customer, 'GET', '/venues/blue-hour-pavilion')).body as { data: { id: string } }).data;
      const date = day(52);
      const asked = { date, startTime: '18:00', endTime: '22:00', guestCount: 60 };
      const quote = (await callApi(customer, 'POST', `/venues/${venue.id}/quote`, asked)).body as { data: { quote: { totalMinor: number } } };
      const sent = await customer.evaluate(async (body) => {
        const csrf = document.cookie.split('; ').find((c) => c.startsWith('csrf_token='))!.split('=')[1]!;
        const res = await fetch('/api/v1/booking-requests', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf, 'Idempotency-Key': crypto.randomUUID() }, body });
        return { status: res.status, body: await res.text() };
      }, JSON.stringify({ venueId: venue.id, ...asked, eventType: 'BIRTHDAY', notes: 'A surprise party.', expectedTotalMinor: quote.data.quote.totalMinor }));
      expect(sent.status, sent.body).toBe(201);
      await customer.goto('/planning');
      const waiting = customer.getByTestId(/^request-/).filter({ hasText: 'Blue Hour Pavilion' }).or(customer.getByRole('listitem').filter({ hasText: 'Blue Hour Pavilion' })).first();
      await expect(waiting).toBeVisible();

      await signInAsVendor(vendor);
      await vendor.goto('/vendor/bookings?show=new');
      await vendor.getByTestId(/^booking-/).filter({ hasText: customerName }).getByRole('link').first().click();
      await expect(vendor.getByRole('main')).toContainText('A surprise party.');
      await vendor.getByRole('button', { name: 'Decline', exact: true }).click();
      const dialog = vendor.getByRole('dialog', { name: 'Decline this request?' });
      await dialog.getByLabel('A few words for the customer').fill('We are closed for a family day.');
      await dialog.getByRole('button', { name: 'Decline request' }).click();
      await expect(message(vendor)).toHaveText(`Request declined. ${customerName} was told.`);
      await expect(vendor.getByRole('main')).toContainText('Declined');

      await comeBackTo(customer);
      await customer.getByText(/^Past requests and cancelled bookings/).click();
      await expect(customer.getByText('Declined — We are closed for a family day.')).toBeVisible();
      await customer.goto('/venues/blue-hour-pavilion');
      await expect(await calendarDay(customer.getByTestId('venue-booking'), date)).toHaveAttribute('data-status', 'AVAILABLE');
    } finally {
      await context.close();
    }
  });
});

test('MKT-E2E-04 looking through a category loads no vendor before it is opened', async ({ browser }) => {
  const context = await browser.newContext(STILL);
  const page = await context.newPage();
  const early: string[] = [];
  page.on('request', (r) => {
    const { pathname } = new URL(r.url());
    if (r.headers()['next-router-prefetch'] && /^\/vendors\//.test(pathname)) early.push(pathname);
  });
  for (const path of ['/explore/transportation', '/vendors/signature-motors']) {
    await page.goto(path);
    const last = page.locator('main a[href^="/vendors/"]').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await page.waitForTimeout(1500); // preloading starts a moment after a card comes into view
    expect(early, path).toEqual([]);
  }
  await page.locator('main a[href="/vendors/signature-motors/bmw-m5"]').last().click();
  await expect(page.getByRole('heading', { level: 1, name: /M5/ })).toBeVisible();
  await context.close();
});
