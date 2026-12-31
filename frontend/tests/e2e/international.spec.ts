import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import { test } from './test';
import { newMember } from './vendor';

/**
 * Planning abroad: the marketplace with an optional country and city, and flights with Ethiopian Airlines
 * inside an event. The flights are the sample provider's: made up, and labelled so on every page here.
 */
const SAMPLE = 'Sample flight for testing. Not a real offer: no real price, seat or ticket.';
const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function signInAsSomebodyNew(page: Page, browser: Browser, name: string) {
  const { context, email, password } = await newMember(browser, name);
  await context.close();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/venues$/);
}

async function createEvent(page: Page, name: string): Promise<string> {
  await page.goto('/my-events/new');
  await page.getByRole('radio', { name: /Wedding/ }).check();
  await page.getByLabel('Name your event').fill(name);
  await page.getByRole('button', { name: 'Skip the rest and create' }).click();
  await expect(page).toHaveURL(/\/my-events\/[0-9a-f-]{36}\/overview$/);
  return page.url().split('/')[4]!;
}

/** Uses the destination strip as a customer does, and waits for the page it opens. */
async function choose(page: Page, country: string, city = '') {
  const strip = page.getByRole('search', { name: 'Choose a destination' });
  await strip.getByLabel('Country').selectOption(country);
  if (city) await strip.getByLabel('City').selectOption(city);
  await strip.getByRole('button', { name: 'Show', exact: true }).click();
  await page.waitForURL((u) => u.searchParams.get('country') === country && (u.searchParams.get('city') ?? '') === city);
  await expect(strip.getByRole('paragraph').filter({ hasText: city ? `${city}, ${country}` : country })).toBeVisible();
}

const cardCountries = async (page: Page, results: string) => {
  const section = page.locator('section', { has: page.locator(`#${results}`) });
  await expect(section.locator('.venue-card__country').first()).toBeVisible();
  return section.locator('.venue-card__country').allTextContents();
};

async function noHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test.describe('INT-E2E planning abroad', () => {
  test.slow(); // each journey crosses many server-rendered pages, like the event journeys

  test('INT-E2E-01 a country, then a city, narrows venues and every category; none keeps the usual pages', async ({ page }) => {
    await page.goto('/explore');
    await expect(page.getByRole('search', { name: 'Choose a destination' }).getByText('Anywhere in the world')).toBeVisible();
    await choose(page, 'Italy');
    // The tiles lead on with the destination: venues first.
    await page.getByTestId('explore-categories').getByRole('link', { name: /^Venues/ }).click();
    await expect(page).toHaveURL(/\/venues\?country=Italy$/);
    const italy = await cardCountries(page, 'results-heading');
    expect(italy.length).toBeGreaterThanOrEqual(2);
    expect(new Set(italy)).toEqual(new Set(['Italy']));
    await choose(page, 'Italy', 'Milan');
    expect((await cardCountries(page, 'results-heading')).length).toBeLessThan(italy.length);
    await expect(page.getByRole('heading', { name: '1 venue in Milan, Italy' })).toBeVisible();
    await noHorizontalOverflow(page);

    for (const [slug, country] of [['food-catering', 'France'], ['photography-media', 'Norway'], ['other-services', 'Iceland']] as const) {
      await page.goto(`/explore/${slug}`);
      await choose(page, country);
      expect(new Set(await cardCountries(page, 'results-heading')), slug).toEqual(new Set([country]));
    }
    // Changing the mind gives the whole collection back.
    await page.getByRole('link', { name: 'Show everywhere' }).click();
    await expect(page).toHaveURL(/\/explore\/other-services$/);
    expect(new Set(await cardCountries(page, 'all-heading')).size).toBeGreaterThan(1);
  });

  test('INT-E2E-02 a flight is found, saved, test-booked and cancelled inside the event, and is never passed off as real', async ({ page, browser }) => {
    await signInAsSomebodyNew(page, browser, 'Flight planner');
    const id = await createEvent(page, 'A wedding in Milan');
    await page.getByRole('link', { name: 'Find flights' }).click();
    await expect(page).toHaveURL(new RegExp(`/my-events/${id}/explore/flights$`));
    await expect(page.getByText(SAMPLE)).toBeVisible();

    const form = page.getByRole('search', { name: 'Search flights' });
    await form.getByLabel('From').selectOption('ADD');
    await form.getByLabel('To').selectOption('MXP');
    await form.getByLabel('Departure').fill(day(60));
    await form.getByLabel(/Return/).fill(day(64));
    await form.getByLabel('Passengers').selectOption('2');
    await form.getByRole('button', { name: 'Search flights' }).click();
    await expect(page.getByRole('heading', { name: 'Addis Ababa to Milan' })).toBeVisible();
    const offers = page.getByTestId('flight-offer');
    await expect(offers).toHaveCount(4);
    await expect(offers.getByText('Sample, not a real offer')).toHaveCount(4);
    await expect(offers.first()).toContainText('Partner discount (10 %)');
    await expect(offers.first()).toContainText('For 2 passengers, taxes included.');
    await noHorizontalOverflow(page);

    const total = (await offers.first().locator('.flight__total dd').textContent())!;
    await offers.first().getByRole('button', { name: 'Add to Maybe' }).click();
    await expect(offers.first().getByTestId('planning-status')).toContainText('In Maybe');
    await offers.first().getByRole('button', { name: 'Make a test booking' }).click();
    await expect(offers.first().getByTestId('flight-booked')).toContainText(/Test booking made ✓ Reference TEST-[0-9A-F]{6}/);
    await offers.first().getByRole('link', { name: 'See it in My Planning' }).click();

    await expect(page).toHaveURL(new RegExp(`/planning/${id}$`));
    const choices = page.locator('[data-list="choices"]');
    await expect(choices.getByRole('link', { name: 'Sample flight: Addis Ababa to Milan and back' })).toBeVisible();
    await expect(choices.getByText(SAMPLE)).toBeVisible();
    await expect(choices.getByText('Booked', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('planning-total')).toContainText(total);
    await expect(page.getByTestId('planning-total')).toContainText('Includes a sample flight price for testing, not a real one.');
    await noHorizontalOverflow(page);

    page.once('dialog', (d) => void d.accept());
    await choices.getByRole('button', { name: 'Cancel booking' }).click();
    await expect(choices.getByRole('link', { name: 'Book', exact: true })).toBeVisible();
    await expect(choices.getByText('Test booking', { exact: true })).toHaveCount(0);
    // It leads back to the same search, where the saved flight is recognised.
    await choices.getByRole('link', { name: 'Book', exact: true }).click();
    await expect(page).toHaveURL(/\/explore\/flights\?from=ADD&to=MXP/);
    await expect(page.getByTestId('flight-offer').first().getByTestId('planning-status')).toContainText('In My Choices');
  });

  test('INT-E2E-03 on a phone: the destination strip, the cards’ country and the flights fit', async ({ page, browser }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/venues?country=Iceland');
    expect(new Set(await cardCountries(page, 'results-heading'))).toEqual(new Set(['Iceland']));
    await noHorizontalOverflow(page);
    await signInAsSomebodyNew(page, browser, 'Phone traveller');
    const id = await createEvent(page, 'A holiday in Norway');
    await page.goto(`/my-events/${id}/explore/flights?from=BJR&to=OSL&departOn=${day(30)}&passengers=1`);
    await expect(page.getByRole('heading', { name: 'Bahir Dar to Oslo' })).toBeVisible();
    await expect(page.getByTestId('flight-offer').first()).toContainText('1 stop in Addis Ababa');
    await noHorizontalOverflow(page);
  });

  test('INT-E2E-05 the airline, the categories and the vendors can be seen even if the page’s scripts do not arrive', async ({ page }) => {
    await page.route(/\/_next\/static\/.*\.js/, (route) => route.fulfill({ status: 404, body: '' }));
    const seen = async (link: Locator) => {
      await link.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect.poll(() => link.evaluate((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))).toBe(true);
    };
    await page.goto('/explore');
    const tiles = page.getByTestId('explore-categories').getByRole('link');
    await expect(tiles).toHaveCount(11);
    for (const tile of await tiles.all()) await seen(tile);
    await expect(tiles.nth(1)).toContainText('Ethiopian Airlines');
    await page.goto('/explore/transportation');
    const cards = page.locator('section', { has: page.locator('#all-heading') }).locator('.venue-card__link');
    await expect(cards.first()).toContainText('Ethiopian Airlines');
    for (const card of await cards.all()) await seen(card);
  });

  test('INT-E2E-04 the airline is found like a vendor by anybody, and leads into the event of the person who signs in', async ({ page, browser }) => {
    const { context, email, password } = await newMember(browser, 'Airline finder');
    await context.close();
    await page.goto('/explore');
    await expect(page.getByTestId('explore-categories').getByRole('link', { name: /^Ethiopian Airlines/ })).toHaveAttribute('href', '/flights');
    await page.getByTestId('explore-categories').getByRole('link', { name: /^Transportation/ }).click();
    await expect(page).toHaveURL(/\/explore\/transportation$/);
    const cards = page.locator('section', { has: page.locator('#all-heading') }).locator('.venue-card');
    await expect(cards.first()).toContainText('Ethiopian Airlines');
    await expect(cards.first()).toContainText('Sample flights for testing');
    await expect(cards.filter({ hasText: 'Flights ·' })).toHaveCount(1); // the only airline
    await cards.first().getByRole('link').click();

    await expect(page).toHaveURL(/\/flights$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Ethiopian Airlines' })).toBeVisible();
    await expect(page.getByText(SAMPLE)).toBeVisible();
    await noHorizontalOverflow(page);
    await page.locator('#fly').getByRole('link', { name: 'Sign in' }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/flights$/);
    await expect(page.getByRole('link', { name: 'Start planning an event' })).toBeVisible();

    const id = await createEvent(page, 'A birthday in Paris');
    await page.goto('/flights');
    await page.getByRole('link', { name: 'Search flights for A birthday in Paris' }).click();
    await expect(page).toHaveURL(new RegExp(`/my-events/${id}/explore/flights$`));
    await expect(page.getByRole('search', { name: 'Search flights' })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/flights');
    await noHorizontalOverflow(page);
  });
});
