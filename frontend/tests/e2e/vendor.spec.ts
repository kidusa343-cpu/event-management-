import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { test } from './test';
import { calendarDay, pickDay } from './calendar';
import { watchProblems } from './problems';
import { callApi, fillSignIn, message, newMember, newVendor, openSection, signInAsVendor, vendorDay, wasMailed } from './vendor';

/**
 * VW-E2E: the vendor website, used the way a vendor uses it, against the real API and the e2e database.
 * Whatever the vendor changes is checked where it counts: on the customer's side of the marketplace.
 */
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? '';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? '';
const etb = (amount: string) => new RegExp(`ETB\\s${amount}`);
const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const photo = (path: string) => resolve(import.meta.dirname, '../../public', path);

/** The part of the listing editor that is open. */
const part = (page: Page) => page.getByRole('tabpanel');
const openPart = (page: Page, name: RegExp) => expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');

async function photosLoad(page: Page) {
  await page.waitForFunction(() => [...document.images].filter((i) => i.checkVisibility() && i.loading !== 'lazy').every((i) => i.complete));
  expect(await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src))).toEqual([]);
}

async function noHorizontalOverflow(page: Page, where: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), where).toBeLessThanOrEqual(0);
}

test.describe('VW-E2E vendor website', () => {
  // Each journey crosses ten or more server-rendered pages; the assertions keep their usual time limits.
  test.slow();

  test('VW-E2E-01 a listing: drafted, photographed, priced, published, changed, taken down and deleted', async ({ page, browser }) => {
    // A private page asks a signed-out visitor to sign in, then opens where they wanted to go.
    await page.goto('/vendor/listings');
    await expect(page).toHaveURL(/\/vendor\/login\?next=%2Fvendor%2Flistings$/);
    await fillSignIn(page, process.env.SEED_VENDOR_EMAIL ?? '', 'not the right password');
    await expect(page.getByRole('alert').filter({ hasText: 'Email or password is incorrect.' })).toBeVisible();
    await fillSignIn(page, process.env.SEED_VENDOR_EMAIL ?? '', process.env.SEED_VENDOR_PASSWORD ?? '');
    await expect(page).toHaveURL(/\/vendor\/listings$/);

    await page.getByRole('link', { name: 'Add a listing' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('What would you like to list?');
    await expect(page.locator('.vd-category__name')).toHaveCount(10);
    await page.getByRole('link', { name: /^Transportation/ }).click();
    const name = `Harbour Cars ${Date.now()}`;
    const start = page.getByRole('form', { name: 'New listing' });
    await start.getByLabel('Listing name').fill(name);
    await start.getByLabel('City').fill('Addis Ababa');
    await start.getByLabel('Country').selectOption('Ethiopia');
    await start.getByRole('button', { name: 'Create my draft' }).click();
    await expect(page).toHaveURL(/\/vendor\/listings\/[0-9a-f-]{36}$/);

    // The checklist says what customers still need to see; publishing waits for it.
    await expect(page.getByRole('heading', { name: '5 things left before you can publish' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled();
    await part(page).getByLabel('In one line').fill('Quiet cars and careful drivers');
    await part(page).getByLabel('Description').fill('Two well-kept cars with drivers who know the city, for weddings, airport trips and long evenings out.');
    const places = part(page).getByRole('textbox', { name: 'Places you serve' });
    await places.fill('Bishoftu');
    await places.press('Enter');
    // The preview follows what is typed; leaving now would lose it, so the page asks first.
    await expect(page.getByRole('region', { name: 'How customers see it' })).toContainText('Quiet cars and careful drivers');
    await page.getByRole('navigation', { name: 'Vendor' }).getByRole('link', { name: 'Overview' }).click();
    await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Stay here' }).click();
    await expect(part(page).getByLabel('In one line')).toHaveValue('Quiet cars and careful drivers');
    await part(page).getByRole('button', { name: 'Save and continue' }).click();

    // Photos: a file that is not a photo is refused in words; real ones are prepared, uploaded and shown.
    await openPart(page, /^Photos/);
    await part(page).getByLabel('Add photos').setInputFiles({ name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') });
    await expect(message(page)).toContainText('notes.jpg could not be opened');
    await part(page).getByLabel('Add photos').setInputFiles([photo('vendors/signature-motors/1.jpg'), photo('vendors/signature-motors/2.jpg')]);
    await expect(part(page).locator('.vd-photos__item')).toHaveCount(2);
    await part(page).getByLabel('What photo 1 shows').fill('Black estate car at dusk');
    await part(page).getByLabel('What photo 1 shows').press('Enter');
    await expect(part(page).locator('.vd-photos__item img').first()).toHaveAttribute('alt', 'Black estate car at dusk');
    await photosLoad(page);
    await part(page).getByRole('button', { name: 'Continue' }).click();

    // A vehicle with its own price; the form asks for seats, not for menus or rooms.
    await openPart(page, /^Vehicles & prices/);
    await part(page).getByRole('link', { name: 'Add a vehicle' }).click();
    const vehicle = page.getByRole('form', { name: 'New vehicle' });
    await vehicle.getByRole('button', { name: 'Add this vehicle' }).click();
    await expect(vehicle.getByLabel('Vehicle', { exact: true })).toBeFocused(); // the first thing that is missing
    await vehicle.getByLabel('Vehicle', { exact: true }).fill('Audi A8 L');
    await vehicle.getByLabel('Model or trim').fill('Long wheelbase');
    await vehicle.getByLabel('Passenger seats').fill('3');
    await vehicle.getByLabel('Description').fill('A quiet limousine with plenty of room in the back.');
    await vehicle.getByLabel('Package name').fill('Full day with driver');
    await vehicle.getByLabel('Price', { exact: true }).fill('9,500');
    await vehicle.getByLabel('Charged').selectOption({ label: 'Per day' });
    for (const included of ['Professional driver', 'Fuel']) await vehicle.getByRole('list', { name: 'What the price includes: suggestions' }).getByRole('button', { name: included }).click();
    await vehicle.getByRole('button', { name: 'Child seat' }).click();
    await vehicle.getByRole('listitem', { name: 'Child seat' }).getByLabel('Price', { exact: true }).fill('500');
    await vehicle.getByRole('button', { name: 'Add this vehicle' }).click();
    await expect(page).toHaveURL(/\?section=pricing$/);
    const prices = part(page).getByRole('list', { name: 'Prices of Audi A8 L' });
    await expect(prices).toContainText(etb('9,500'));
    await expect(prices).toContainText('1 additional service');
    await part(page).getByRole('button', { name: 'Continue' }).click();

    await openPart(page, /^Availability/);
    await part(page).getByLabel('Notice you need').fill('2');
    await part(page).getByRole('button', { name: 'Save and continue' }).click();
    await openPart(page, /^Terms/);
    await part(page).getByLabel('Cancellation terms').fill('Free cancellation up to 7 days before.');
    await part(page).getByRole('button', { name: 'Save and finish' }).click();
    await expect(page.getByRole('heading', { name: 'Ready to publish' })).toBeVisible();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Live on the marketplace' })).toBeVisible();

    // Customers, signed out and in another browser, find exactly what the vendor wrote.
    const other = await browser.newContext();
    try {
      const visitor = await other.newPage();
      const address = (await page.getByRole('link', { name: 'View as a customer' }).getAttribute('href'))!;
      await visitor.goto('/explore/transportation');
      await expect(visitor.locator(`a[href="${address}"]`).filter({ hasText: name }).first()).toBeAttached();
      await visitor.goto(address);
      await expect(visitor.getByRole('heading', { level: 1, name })).toBeVisible();
      await expect(visitor.getByRole('main')).toContainText('Quiet cars and careful drivers');
      await expect(visitor.getByRole('main')).toContainText('Bishoftu');
      await expect(visitor.getByRole('main')).toContainText('Free cancellation up to 7 days before.');
      await expect(visitor.getByRole('main')).toContainText('Professional driver');
      await expect(visitor.getByRole('main')).toContainText('We answer every message ourselves'); // the business behind it
      await expect(visitor.getByTestId('estimate-total')).toHaveText(etb('9,500'));
      await visitor.getByRole('checkbox', { name: /Child seat/ }).check();
      await expect(visitor.getByTestId('estimate-total')).toHaveText(etb('10,000'));
      await photosLoad(visitor);

      // A new price is live at once.
      await page.getByRole('tab', { name: /^Vehicles & prices/ }).click();
      await part(page).getByRole('link', { name: 'Edit', exact: true }).click();
      const edit = page.getByRole('form', { name: 'Edit Audi A8 L' });
      await edit.getByRole('listitem', { name: 'Full day with driver' }).getByLabel('Price', { exact: true }).fill('11000');
      await edit.getByRole('button', { name: 'Save changes' }).click();
      await expect(message(page)).toHaveText('Saved. Customers see it now.');
      await visitor.reload();
      await expect(visitor.getByTestId('estimate-total')).toHaveText(etb('11,000'));

      // Taken down, put back and finally deleted, from its card.
      await openSection(page, 'Listings');
      const card = page.getByTestId(/^listing-/).filter({ hasText: name });
      const more = card.getByRole('button', { name: `More for ${name}` });
      await more.click();
      await card.getByRole('button', { name: 'Unpublish' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Unpublish' }).click();
      await expect(message(page)).toHaveText(`${name} is no longer shown to customers.`);
      expect((await visitor.goto(address))!.status()).toBe(404);
      await more.click();
      await card.getByRole('button', { name: 'Publish', exact: true }).click();
      await expect(message(page)).toHaveText(`${name} is live on the marketplace.`);
      expect((await visitor.goto(address))!.status()).toBe(200);
      await more.click();
      await card.getByRole('button', { name: 'Delete' }).click();
      await page.getByRole('dialog', { name: `Delete ${name}?` }).getByRole('button', { name: 'Delete listing' }).click();
      await expect(card).toHaveCount(0);
      expect((await visitor.goto(address))!.status()).toBe(404);
    } finally {
      await other.close();
    }
  });

  test('VW-E2E-02 one car is off for a day, another is not; a booking keeps its price and is cancelled with a reason', async ({ page, browser }) => {
    const [off, wanted] = [day(75), day(76)];
    await signInAsVendor(page);
    await openSection(page, 'Availability');
    await page.getByRole('navigation', { name: 'Listings' }).getByRole('link', { name: /^Signature Motors/ }).click();
    await page.getByRole('navigation', { name: 'Calendars of Signature Motors' }).getByRole('link', { name: 'Audi RS 6 Avant' }).click();
    await expect(page.getByText('Dates you switch off here only affect Audi RS 6 Avant.')).toBeVisible();
    const cell = await vendorDay(page, off);
    await cell.click();
    const selection = page.getByRole('region', { name: 'Selected dates' });
    await selection.getByRole('button', { name: 'Maintenance' }).click();
    await selection.getByRole('button', { name: 'Mark not available' }).click();
    await expect(cell).toHaveAttribute('data-state', 'BLOCKED');
    await expect(cell).toHaveAccessibleName(/Not available, Maintenance$/);

    const customerName = `Hana ${Date.now()}`;
    const { page: customer, context, email, password } = await newMember(browser, customerName);
    try {
      await customer.goto('/login');
      await fillSignIn(customer, email, password);
      await expect(customer).toHaveURL(/\/venues$/);
      const answers: string[] = [];
      customer.on('response', (r) => {
        if (r.url().includes('/api/v1/vendors/')) void r.text().then((t) => answers.push(t), () => undefined);
      });

      // The customer's calendar follows at once, for that car only, and never says why.
      await customer.goto('/vendors/signature-motors/bmw-m5');
      await expect(await calendarDay(customer.getByRole('region', { name: 'Book BMW M5' }), off)).toHaveAttribute('data-status', 'AVAILABLE');
      await customer.goto('/vendors/signature-motors/audi-rs-6-avant');
      const book = customer.getByRole('region', { name: 'Book Audi RS 6 Avant' });
      const closed = await calendarDay(book, off);
      await expect(closed).toHaveAttribute('data-status', 'CLOSED');
      await expect(closed).toBeDisabled();
      expect(answers.length).toBeGreaterThan(0);
      expect([await customer.content(), ...answers].join('\n')).not.toContain('Maintenance');

      await customer.getByRole('radio', { name: /^Full day with driver/ }).check();
      await pickDay(book, wanted);
      await expect(book.getByTestId('vendor-booking-total')).toHaveText(etb('14,000'));
      await book.getByRole('button', { name: 'Book now' }).click();
      await expect(customer.getByTestId('vendor-booking-confirmed')).toContainText(etb('14,000'));

      // The vendor sees the booking on the calendar and in the list, with everything that was chosen.
      await page.reload();
      const taken = await vendorDay(page, wanted);
      await expect(taken).toHaveAttribute('data-state', 'BOOKED');
      await expect(taken).toHaveAccessibleName(new RegExp(customerName));
      await openSection(page, 'Bookings');
      const card = page.getByTestId(/^booking-/).filter({ hasText: customerName });
      await expect(card).toContainText(etb('14,000'));
      await card.getByRole('link').click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Audi RS 6 Avant');
      await expect(page.getByRole('region', { name: 'What was booked' })).toContainText('Full day with driver');
      await expect(page.getByRole('region', { name: customerName })).toContainText(email);
      const agreed = page.getByRole('region', { name: 'Price' });
      await expect(agreed.locator('.vd-lines__total')).toHaveText(etb('14,000'));
      await expect(agreed.getByRole('listitem').filter({ hasText: 'Fuel' })).toBeVisible();
      const booking = page.url();

      // A new price and fewer inclusions are for new customers only.
      await page.getByRole('link', { name: 'Open the listing' }).click();
      await page.getByRole('tab', { name: /^Vehicles & prices/ }).click();
      await part(page).getByTestId(/^option-/).filter({ hasText: 'Audi RS 6 Avant' }).getByRole('link', { name: 'Edit', exact: true }).click();
      const packageCard = page.getByRole('listitem', { name: 'Full day with driver' });
      await packageCard.getByLabel('Price', { exact: true }).fill('15500');
      await packageCard.getByRole('button', { name: 'Remove Fuel' }).click();
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(message(page)).toHaveText('Saved. Customers see it now.');
      await customer.reload();
      await expect(customer.getByRole('radio', { name: /^Full day with driver/ })).toBeVisible();
      await customer.getByRole('radio', { name: /^Full day with driver/ }).check();
      await expect(customer.getByTestId('estimate-total')).toHaveText(etb('15,500'));
      await page.goto(booking);
      await expect(agreed.locator('.vd-lines__total')).toHaveText(etb('14,000'));
      await expect(agreed.getByRole('listitem').filter({ hasText: 'Fuel' })).toBeVisible();
      await customer.goto('/planning');
      const mine = customer.getByRole('region', { name: /^Confirmed bookings/ });
      await expect(mine).toContainText('Audi RS 6 Avant');
      await expect(mine).toContainText(etb('14,000'));
      await expect(mine).toContainText('Reach Signature Events'); // how to reach the business, once booked

      // Cancelling needs a reason; the customer reads it and the date is free again.
      await page.getByRole('button', { name: 'Cancel this booking' }).click();
      const dialog = page.getByRole('dialog', { name: 'Cancel Audi RS 6 Avant?' });
      await dialog.getByRole('button', { name: 'Cancel booking' }).click();
      await expect(dialog.getByText('Tell the customer why, in a few words.')).toBeVisible();
      await dialog.getByLabel('Tell the customer why').fill('The car needs a new gearbox that week.');
      await dialog.getByRole('button', { name: 'Cancel booking' }).click();
      await expect(message(page)).toContainText(`${customerName} was told`);
      await expect(page.getByRole('main')).toContainText('Your business cancelled this booking');
      await customer.reload();
      await customer.getByText(/^Past requests and cancelled bookings/).click();
      await expect(customer.getByText('Cancelled by the business: The car needs a new gearbox that week.')).toBeVisible();
      await customer.goto('/vendors/signature-motors/audi-rs-6-avant');
      await expect(await calendarDay(book, wanted)).toHaveAttribute('data-status', 'AVAILABLE');

      // The day that was switched off opens again the same way.
      await openSection(page, 'Availability');
      await page.getByRole('navigation', { name: 'Listings' }).getByRole('link', { name: /^Signature Motors/ }).click();
      await page.getByRole('navigation', { name: 'Calendars of Signature Motors' }).getByRole('link', { name: 'Audi RS 6 Avant' }).click();
      const again = await vendorDay(page, off);
      await again.click();
      await selection.getByRole('button', { name: 'Open again' }).click();
      await expect(again).toHaveAttribute('data-state', 'OPEN');
      await customer.reload();
      await expect(await calendarDay(book, off)).toHaveAttribute('data-status', 'AVAILABLE');
    } finally {
      await context.close();
    }
  });

  test('VW-E2E-03 the dashboard leads to a waiting request; confirming it books the date', async ({ page, browser }) => {
    await signInAsVendor(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Signature Events' })).toBeVisible();
    const glance = page.getByRole('list', { name: 'At a glance' });
    await expect(glance.getByRole('link')).toHaveCount(4);
    await expect(glance.getByRole('link', { name: /^New requests 1/ })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Recent activity' }).getByRole('listitem')).not.toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Booked value' })).toContainText('ETB');
    await photosLoad(page);

    await glance.getByRole('link', { name: /^New requests/ }).click();
    await expect(page).toHaveURL(/\/vendor\/bookings\?show=new$/);
    await page.getByTestId(/^booking-/).getByRole('link', { name: /Blue Hour Pavilion/ }).click();
    await expect(page.getByRole('main')).toContainText('We would like to start in the afternoon, by the pool.');
    await page.getByRole('button', { name: 'Confirm booking' }).click();
    await expect(message(page)).toHaveText('Booking confirmed. Sample Customer was told.');
    // The page is now the booking itself, so it can still be cancelled here if something changes.
    await expect(page.getByRole('button', { name: 'Cancel this booking' })).toBeVisible();
    await page.getByRole('link', { name: 'See it on the calendar' }).click();
    const booked = page.locator('.vd-day[data-booked]').filter({ hasText: 'Sample Customer' }).last();
    await expect(booked).toHaveAttribute('data-state', /BOOKED/);
    const date = (await booked.getAttribute('data-date'))!;

    await page.goto('/vendor/bookings?show=new');
    await expect(page.getByText('No requests are waiting for you.')).toBeVisible();
    await page.getByRole('navigation', { name: 'Bookings by status' }).getByRole('link', { name: /^Confirmed/ }).click();
    await expect(page.getByTestId(/^booking-/).filter({ hasText: 'Blue Hour Pavilion' })).not.toHaveCount(0);

    // Customers no longer find those hours free.
    const other = await browser.newContext();
    try {
      const visitor = await other.newPage();
      await visitor.goto('/venues/blue-hour-pavilion');
      await expect(await calendarDay(visitor.getByTestId('venue-booking'), date)).toHaveAttribute('data-status', /BOOKED/);
    } finally {
      await other.close();
    }
  });

  test('VW-E2E-04 a vendor cannot see or change another business: its pages are not found and the API refuses', async ({ page, browser }) => {
    test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD are not configured (.env)');
    const other = await browser.newContext();
    let theirs = { orgId: '', listing: '', title: '' };
    try {
      const admin = await other.newPage();
      await admin.goto('/vendor/login');
      await fillSignIn(admin, ADMIN_EMAIL, ADMIN_PASSWORD);
      await expect(admin).toHaveURL(/\/vendor\/dashboard$/);
      await openSection(admin, 'Listings');
      const link = admin.getByTestId(/^listing-/).first().getByRole('link', { name: /^Edit / });
      theirs = { orgId: '', listing: (await link.getAttribute('href'))!.split('/').pop()!, title: (await link.getAttribute('aria-label'))!.replace('Edit ', '') };
      const orgs = (await callApi(admin, 'GET', '/organizations')).body as { data: { id: string; name: string }[] };
      const open = (await admin.getByRole('button', { name: /^Account menu/ }).getAttribute('aria-label'))!.replace('Account menu, ', '');
      theirs.orgId = orgs.data.find((o) => o.name === open)!.id;
    } finally {
      await other.close();
    }

    await signInAsVendor(page);
    for (const path of [`/vendor/listings/${theirs.listing}`, `/vendor/listings/${theirs.listing}/options/new`, '/vendor/bookings/vendor/00000000-0000-4000-8000-000000000000']) {
      const response = await page.goto(path);
      expect(response!.status(), path).toBe(404);
      await expect(page.getByRole('heading', { level: 1 }), path).toHaveText('This page isn’t here');
      await expect(page.getByRole('main'), path).not.toContainText(theirs.title);
    }
    // The calendar falls back to the vendor's own listings instead of showing someone else's.
    await page.goto(`/vendor/availability?listing=${theirs.listing}`);
    await expect(page.getByRole('main')).not.toContainText(theirs.title);

    const own = ((await callApi(page, 'GET', '/organizations')).body as { data: { id: string }[] }).data;
    expect(own.map((o) => o.id)).not.toContain(theirs.orgId);
    for (const org of [theirs.orgId, own[0]!.id]) {
      for (const [method, path, body] of [
        ['GET', `/organizations/${org}/listings/${theirs.listing}`],
        ['PATCH', `/organizations/${org}/listings/${theirs.listing}`, { tagline: 'Mine now' }],
        ['POST', `/organizations/${org}/listings/${theirs.listing}/unpublish`],
        ['DELETE', `/organizations/${org}/listings/${theirs.listing}`],
      ] as const) {
        expect((await callApi(page, method, path, body)).status, `${method} ${path}`).toBe(404);
      }
    }
    expect((await callApi(page, 'GET', `/organizations/${theirs.orgId}/bookings`)).status).toBe(404);
    expect((await callApi(page, 'GET', `/organizations/${theirs.orgId}/dashboard`)).status).toBe(404);
  });

  test('VW-E2E-05 on a phone: from signing up to a published venue with a day off', async ({ browser }) => {
    // Signed up, signed in and naming the business in one go: nothing to confirm, nobody to wait for.
    const { page, context, email, password } = await newVendor(browser, 'Selam Vendor', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    try {
      expect(wasMailed(email)).toBe(false);
      await page.getByLabel('Business name').fill('Selam Gardens');
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(page).toHaveURL(/\/vendor\/dashboard$/);
      await expect(page.getByRole('heading', { name: 'Three steps to your first booking' })).toBeVisible();
      await noHorizontalOverflow(page, 'first dashboard');

      await page.getByRole('link', { name: 'Complete your profile' }).click();
      const profile = page.getByRole('form', { name: 'Business profile' });
      await profile.getByLabel('About your business').fill('A family garden above the city. We look after one celebration a day.');
      await profile.getByLabel('City').fill('Addis Ababa');
      await profile.getByLabel('Country').selectOption('Ethiopia');
      await profile.getByLabel('Contact email').fill('hello@selam-gardens.example');
      await profile.getByRole('button', { name: 'Save profile' }).click();
      await expect(message(page)).toHaveText('Your profile is saved.');

      await openSection(page, 'Listings');
      await page.getByRole('link', { name: 'Add your first listing' }).click();
      await page.getByRole('link', { name: /^Venues/ }).click();
      const venue = `Selam Garden ${Date.now()}`;
      await page.getByLabel('Listing name').fill(venue);
      await expect(page.getByLabel('City')).toHaveValue('Addis Ababa'); // from the profile
      await page.getByRole('button', { name: 'Create my draft' }).click();
      await expect(page).toHaveURL(/\/vendor\/listings\/[0-9a-f-]{36}$/);
      await part(page).getByLabel('In one line').fill('Lawns, lanterns and long tables');
      await part(page).getByLabel('Description').fill('A walled garden with old trees, a covered terrace for the rain, and room for long tables under the lanterns.');
      await part(page).getByLabel('Kind of venue').selectOption({ label: 'Garden' });
      await part(page).getByLabel('Setting').selectOption({ label: 'Outdoors' });
      await part(page).getByLabel('Most guests it holds').fill('220');
      await part(page).getByLabel('Address').fill('Entoto Road 12');
      await part(page).getByRole('group', { name: 'Events' }).getByText('Wedding', { exact: true }).tap();
      await noHorizontalOverflow(page, 'venue details');
      await part(page).getByRole('button', { name: 'Save and continue' }).tap();
      await openPart(page, /^Photos/);
      await part(page).getByLabel('Add photos').setInputFiles(photo('venues/blue-hour-pavilion/1.jpg'));
      await expect(part(page).locator('.vd-photos__item')).toHaveCount(1);
      await part(page).getByRole('button', { name: 'Continue' }).tap();
      await openPart(page, /^Prices/);
      await part(page).getByLabel('Price per hour').fill('8000');
      await part(page).getByRole('button', { name: 'Save and continue' }).tap();
      await openPart(page, /^Availability/);
      await noHorizontalOverflow(page, 'opening hours');
      await part(page).getByRole('button', { name: 'Continue' }).tap();
      await openPart(page, /^Terms/);
      await part(page).getByLabel('Cancellation terms').fill('Full refund up to 30 days before.');
      await part(page).getByRole('button', { name: 'Save and finish' }).tap();
      await page.getByRole('button', { name: 'Publish', exact: true }).tap();
      await expect(page.getByRole('heading', { name: 'Live on the marketplace' })).toBeVisible();
      const address = (await page.getByRole('link', { name: 'View as a customer' }).getAttribute('href'))!;

      // A day off, chosen by touch.
      await openSection(page, 'Availability');
      const off = day(60);
      const cell = await vendorDay(page, off);
      await cell.tap();
      await page.getByRole('button', { name: 'Mark not available' }).tap();
      await expect(message(page)).toContainText('is no longer available');
      await expect(cell).toHaveAttribute('data-state', 'BLOCKED');
      await noHorizontalOverflow(page, 'calendar');

      await page.goto(address);
      await expect(page.getByRole('heading', { level: 1, name: venue })).toBeVisible();
      await expect(page.getByRole('main')).toContainText('Entoto Road 12');
      await expect(await calendarDay(page.getByTestId('venue-booking'), off)).toHaveAttribute('data-status', 'CLOSED');
      await expect(await calendarDay(page.getByTestId('venue-booking'), day(61))).toHaveAttribute('data-status', 'AVAILABLE');

      // Deleted from its own page, which leads back to the (now empty) list; then signed out.
      await page.goto('/vendor/listings');
      await page.getByRole('link', { name: `Edit ${venue}` }).tap();
      await page.getByRole('button', { name: 'Delete listing' }).tap();
      await page.getByRole('dialog', { name: `Delete ${venue}?` }).getByRole('button', { name: 'Delete listing' }).tap();
      await expect(page).toHaveURL(/\/vendor\/listings$/);
      await expect(page.getByText('Nothing listed yet')).toBeVisible();
      await page.getByRole('button', { name: 'Account menu, Selam Gardens' }).tap();
      await page.getByRole('button', { name: 'Sign out' }).tap();
      await expect(page).toHaveURL(/\/vendor\/login$/);
      await page.goto('/vendor/dashboard');
      await expect(page).toHaveURL(/\/vendor\/login\?next=%2Fvendor%2Fdashboard$/);
      await fillSignIn(page, email, password); // and back in, just as directly
      await expect(page).toHaveURL(/\/vendor\/dashboard$/);
      await expect(page.getByRole('button', { name: 'Account menu, Selam Gardens' })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('VW-E2E-07 a page opened from far down starts at its top at once, without gliding there', async ({ page }) => {
    type Recorded = Window & { positions: number[] };
    await signInAsVendor(page);
    await openSection(page, 'Listings');
    const from = await page.evaluate(() => {
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
      const positions: number[] = [];
      Object.assign(window, { positions });
      const here = window.location.pathname;
      window.addEventListener('scroll', () => { if (window.location.pathname !== here) positions.push(Math.round(window.scrollY)); });
      return Math.round(window.scrollY);
    });
    expect(from).toBeGreaterThan(300);
    await page.getByRole('link', { name: 'Finish Signature Dining' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Signature Dining' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    const between = (await page.evaluate(() => (window as unknown as Recorded).positions)).filter((y) => y > 0 && y < from);
    expect(between).toEqual([]); // while it glides, the page takes no notice of the wheel
  });

  test('VW-E2E-08 a session that ended while a form was open is renewed in a new tab, and nothing typed is lost', async ({ page, context }) => {
    await signInAsVendor(page);
    await openSection(page, 'Profile');
    const phone = page.getByRole('textbox', { name: 'Phone' });
    const save = page.getByRole('button', { name: 'Save profile' });
    const before = await phone.inputValue();
    await phone.fill('+251 911 555 010');

    const elsewhere = await context.newPage();
    await elsewhere.goto('/vendor/dashboard');
    await elsewhere.getByRole('button', { name: /^Account menu/ }).click();
    await elsewhere.getByRole('button', { name: 'Sign out' }).click();
    await expect(elsewhere).toHaveURL(/\/vendor\/login$/);
    await elsewhere.close();

    await save.click();
    await expect(message(page)).toContainText('You have been signed out. What you entered is still here');
    const opened = context.waitForEvent('page');
    await message(page).getByRole('link', { name: 'Sign in (opens in a new tab)' }).click();
    const tab = await opened;
    await fillSignIn(tab, process.env.SEED_VENDOR_EMAIL ?? '', process.env.SEED_VENDOR_PASSWORD ?? '');
    await expect(tab).toHaveURL(/\/vendor\/dashboard$/);
    await tab.close();

    await expect(phone).toHaveValue('+251 911 555 010');
    await save.click();
    await expect(message(page)).toContainText('Your profile is saved.');
    await page.reload();
    await expect(phone).toHaveValue('+251 911 555 010');
    await phone.fill(before);
    await save.click();
    await expect(message(page)).toContainText('Your profile is saved.');
  });

  test('VW-E2E-09 the appearance chosen in the account menu holds on the marketplace and back, and is marked there', async ({ page }) => {
    const html = page.locator('html');
    const marked = (name: string) => expect(page.getByRole('radio', { name })).toBeChecked();
    await signInAsVendor(page);
    await page.getByRole('button', { name: /^Account menu/ }).click();
    await marked('Classic');
    await page.getByRole('radiogroup', { name: 'Appearance' }).getByTitle('Dark').click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await marked('Dark');
    await page.getByRole('link', { name: 'Visit the marketplace' }).click();
    await expect(page).toHaveURL(/\/venues$/);
    await marked('Dark');
    await page.getByRole('radiogroup', { name: 'Appearance' }).getByTitle('Light').click();
    await page.getByRole('link', { name: 'Manage' }).click();
    await expect(page).toHaveURL(/\/vendor\/dashboard$/);
    await expect(html).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: /^Account menu/ }).click();
    await marked('Light');
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'light');
  });

  test('VW-E2E-06 a strict content policy holds on every vendor page', async ({ page }) => {
    const problems = watchProblems(page);
    const check = async (path: string) => {
      const response = await page.goto(path);
      expect(response!.headers()['content-security-policy'], path).toContain("style-src-attr 'none'");
      expect((await response!.text()).match(/<[a-z][^>]*\sstyle=["']/gi), path).toBeNull();
      await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
    };
    for (const path of ['/vendor', '/vendor/login', '/vendor/register']) await check(path);
    await signInAsVendor(page);
    // The bar over the page is frosted glass in the built stylesheet too, so what scrolls below never reads through it.
    expect(await page.locator('.vd-top').evaluate((bar) => getComputedStyle(bar, '::before').backdropFilter)).toContain('blur');
    const href = async (link: { getAttribute: (name: string) => Promise<string | null> }) => (await link.getAttribute('href'))!;
    await check('/vendor/dashboard');
    await check('/vendor/bookings?show=completed');
    await check(await href(page.getByTestId(/^booking-/).first().getByRole('link')));
    await check('/vendor/profile');
    await check('/vendor/availability');
    await check('/vendor/listings/new');
    await check('/vendor/listings/new?category=venues');
    await check('/vendor/listings');
    const motors = await href(page.getByRole('link', { name: 'Edit Signature Motors' }));
    for (const section of ['details', 'photos', 'pricing', 'availability', 'terms']) await check(`${motors}?section=${section}`);
    await check(`${motors}/options/new`);
    expect(await problems.found()).toEqual([]);
  });
});
