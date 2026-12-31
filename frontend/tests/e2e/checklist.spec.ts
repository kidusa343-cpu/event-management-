import { expect, type Page } from '@playwright/test';
import { RECOMMENDATIONS, WORKSPACE_EVENT_TYPES, WORKSPACE_EVENT_TYPE_LABELS } from '@event-platform/shared';
import { test } from './test';
import { firstOpenDay, pickDay } from './calendar';
import { keepWaiting } from './database';
import { watchProblems } from './problems';
import { callApi, fillSignIn, newMember } from './vendor';

/**
 * CHK-E2E: the event checklist against the real API. Creating an event puts what its kind commonly needs
 * on its own list; items tick themselves off when the thing is chosen or booked, and by hand at any time.
 */
const WEDDING = RECOMMENDATIONS.WEDDING.map((r) => r.title);
const futureDate = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const titles = (page: Page) => page.locator('.ws-checklist > .ws-checks > .ws-check .ws-check__title');
const row = (page: Page, title: string) => page.locator('.ws-check').filter({ has: page.getByRole('checkbox', { name: title, exact: true }) });
const tick = (page: Page, title: string) => page.getByRole('checkbox', { name: title, exact: true });
const summary = (page: Page) => page.getByRole('region', { name: 'Summary' });
const saved = (page: Page) => expect(page.locator('.ws-save')).toHaveText('Saved');

async function create(page: Page, name: string, type: string): Promise<string> {
  await page.goto('/my-events/new');
  await page.getByRole('radio', { name: new RegExp(`^${type}`) }).check();
  await page.getByLabel('Name your event').fill(name);
  if (type.startsWith('Custom')) await page.getByLabel(/What kind of event|Call it/).fill('Baby shower');
  await page.getByRole('button', { name: 'Skip the rest and create' }).click();
  await expect(page).toHaveURL(/\/my-events\/[0-9a-f-]{36}\/overview$/);
  return page.url().split('/')[4]!;
}

async function openChecklist(page: Page) {
  await page.getByRole('link', { name: 'Open checklist' }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Checklist', exact: true })).toBeVisible();
}

async function customer(browser: Parameters<typeof newMember>[0], name: string, options: Parameters<typeof newMember>[2] = {}) {
  const member = await newMember(browser, name, options);
  await member.page.goto('/login');
  await fillSignIn(member.page, member.email, member.password);
  await expect(member.page).toHaveURL(/\/venues$/);
  return member;
}

test.describe('CHK-E2E the event checklist', () => {
  test.slow(); // each journey crosses about ten server-rendered pages

  test('CHK-E2E-01 a wedding: recommended, kept, removed, added, ticked by hand, chosen and booked', async ({ browser }) => {
    const { page, context } = await customer(browser, 'Liya Planner');
    try {
      const problems = watchProblems(page);
      const id = await create(page, 'Hana & Dawit', 'Wedding');

      // Created with one press: the list is there, and the overview says how far it is.
      const card = page.getByRole('region', { name: 'Your checklist' });
      await expect(card).toContainText(`0 of ${WEDDING.length} done. Still to do: Venue, Food & drinks, Cake and 8 others`);
      await openChecklist(page);
      await expect(titles(page)).toHaveText(WEDDING);
      await expect(page.getByText('Suggested for your wedding.')).toBeVisible();
      await expect(summary(page).getByRole('heading', { level: 3 })).toHaveText(`0 of ${WEDDING.length} done`);
      await expect(summary(page).getByRole('list', { name: 'Still to do' }).getByRole('listitem')).toHaveText(WEDDING);

      // Remove what is not needed; Undo brings it back; removed later on, it can still be put back.
      await page.getByRole('button', { name: 'Remove Cake' }).click();
      await expect(tick(page, 'Cake')).toHaveCount(0);
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(titles(page)).toHaveText(WEDDING);
      for (const t of ['Cake', 'Make-up & hair']) {
        await page.getByRole('button', { name: `Remove ${t}` }).click();
        await expect(tick(page, t)).toHaveCount(0);
      }
      await page.getByText('Removed recommendations (2)').click();
      await page.getByRole('button', { name: 'Put back Make-up & hair' }).click();
      await expect(tick(page, 'Make-up & hair')).toBeVisible();
      await expect(tick(page, 'Cake')).toHaveCount(0);

      // Add things of one's own with Enter, one after the other, and tick one off.
      const add = page.getByRole('textbox', { name: 'Add something of your own' });
      for (const t of ['Order the rings', 'Book the choir']) {
        await add.fill(t);
        await add.press('Enter');
        await expect(tick(page, t)).toBeVisible();
        await expect(add).toHaveValue('');
        await expect(add).toBeFocused();
      }
      await tick(page, 'Order the rings').check();
      await expect(summary(page).getByRole('list', { name: 'Completed' }).getByRole('listitem')).toHaveText(['Order the rings']);
      await expect(summary(page).getByRole('heading', { level: 3 })).toHaveText('1 of 12 done');
      await saved(page);
      await page.reload(); // kept, not only shown
      await expect(tick(page, 'Order the rings')).toBeChecked();
      await expect(tick(page, 'Cake')).toHaveCount(0);

      // From the list to the photographers, inside the event; choosing one ticks the item by itself.
      await row(page, 'Photography & video').getByRole('link', { name: 'Browse photographers' }).click();
      await expect(page).toHaveURL(new RegExp(`/my-events/${id}/explore/photography-media$`));
      await page.goto(`/my-events/${id}/explore/vendor/golden-hour-studio/wedding-photography`);
      await page.getByTestId('planning-add').getByRole('button', { name: 'Add to My Choices' }).click();
      await expect(page.getByTestId('planning-status')).toContainText('In My Choices for Hana & Dawit');
      await page.goto(`/my-events/${id}/tasks`);
      await expect(tick(page, 'Photography & video')).toBeChecked();
      await expect(row(page, 'Photography & video')).toContainText('In My Choices, not booked yet: Golden Hour Studio');
      await expect(summary(page).getByRole('heading', { level: 3 })).toHaveText('2 of 12 done');

      // Booking the venue, from the list to the calendar: ticked as booked.
      await row(page, 'Venue').getByRole('link', { name: 'Browse venues' }).click();
      await expect(page).toHaveURL(new RegExp(`/my-events/${id}/explore/venues$`));
      await page.goto(`/my-events/${id}/explore/venues/grand-aurelia-ballroom`);
      const panel = page.getByTestId('venue-booking');
      await pickDay(panel, await firstOpenDay(panel, futureDate(170)));
      await panel.locator('.period-card:not([disabled])').first().click();
      await panel.getByRole('button', { name: 'Book now' }).click();
      await expect(page.getByTestId('venue-booking-confirmed')).toBeVisible();
      await page.goto(`/my-events/${id}/tasks`);
      await expect(tick(page, 'Venue')).toBeChecked();
      await expect(row(page, 'Venue')).toContainText('Booked: Grand Aurelia Ballroom');

      // My Planning shows the same progress and leads back to the same list.
      await row(page, 'Venue').getByRole('link', { name: 'See it in My Planning' }).click();
      await expect(page).toHaveURL(new RegExp(`/planning/${id}$`));
      await expect(page.getByRole('region', { name: 'Your checklist' })).toContainText('3 of 12 done');
      const items = page.locator('[data-list="choices"] .ws-item');
      await items.filter({ hasText: 'Wedding photography' }).getByRole('button', { name: 'Move to Maybe' }).click();
      await expect(page.getByRole('region', { name: 'Your checklist' })).toContainText('2 of 12 done'); // follows at once
      page.once('dialog', (d) => void d.accept());
      await items.filter({ hasText: 'Grand Aurelia Ballroom' }).getByRole('button', { name: 'Cancel booking' }).click();
      await expect(items.filter({ hasText: 'Grand Aurelia Ballroom' }).locator('.ws-item__flag')).toHaveCount(0);
      await openChecklist(page);
      await expect(tick(page, 'Photography & video')).not.toBeChecked();
      await expect(row(page, 'Venue')).toContainText('In My Choices, not booked yet: Grand Aurelia Ballroom');
      expect(await problems.found()).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('CHK-E2E-02 every kind of event starts with its own list, and no event touches another', async ({ browser }) => {
    const { page, context } = await customer(browser, 'Many Events');
    try {
      const ids = new Map<string, string>();
      for (const type of WORKSPACE_EVENT_TYPES) {
        ids.set(type, await create(page, `My ${type}`, WORKSPACE_EVENT_TYPE_LABELS[type]));
        await openChecklist(page);
        await expect(titles(page), type).toHaveText(RECOMMENDATIONS[type].map((r) => r.title));
      }
      const at = (type: string) => page.goto(`/my-events/${ids.get(type)!}/tasks`);
      await at('BIRTHDAY');
      await tick(page, 'Cake').check();
      await page.getByRole('button', { name: 'Remove Venue' }).click();
      await expect(tick(page, 'Venue')).toHaveCount(0);
      await saved(page);
      await expect(page.getByText('Removed recommendations (1)')).toBeVisible(); // the page has fetched itself afresh
      for (const other of ['GRADUATION', 'WEDDING']) {
        await at(other);
        await expect(tick(page, 'Cake')).not.toBeChecked();
        await expect(tick(page, 'Venue')).toBeVisible();
      }

      // Guests, a budget and a schedule count as well.
      await at('CORPORATE');
      await row(page, 'Guest list').getByRole('link', { name: 'Open guest list' }).click();
      await page.getByRole('button', { name: 'Add a guest' }).click();
      await page.getByLabel('Name', { exact: true }).fill('Abebe');
      await page.getByRole('form', { name: 'Add a guest' }).getByRole('button', { name: 'Add guest' }).click();
      await expect(page.getByText('Abebe').first()).toBeVisible();
      await at('CORPORATE');
      await row(page, 'Agenda').getByRole('link', { name: 'Open schedule' }).click();
      await page.getByRole('button', { name: 'Add to schedule' }).click();
      const entry = page.getByRole('form', { name: 'Add to the schedule' });
      await entry.getByLabel('What').fill('Welcome coffee');
      await entry.getByLabel('Date', { exact: true }).fill(futureDate(60));
      await entry.getByLabel('Starts').fill('09:00');
      await entry.getByRole('button', { name: 'Add to schedule' }).click();
      await expect(page.getByText('Welcome coffee').first()).toBeVisible();
      await at('CORPORATE');
      await expect(row(page, 'Guest list')).toContainText('You have started your guest list');
      await expect(row(page, 'Agenda')).toContainText('You have started your schedule');
      await expect(summary(page).getByRole('list', { name: 'Completed' }).getByRole('listitem')).toHaveText(['Agenda', 'Guest list']);
    } finally {
      await context.close();
    }
  });

  test('CHK-E2E-03 on a phone: everything fits, is large enough to touch, and a list left open catches up', async ({ browser }) => {
    const { page, context } = await customer(browser, 'Phone Planner', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    try {
      const id = await create(page, 'Sara’s graduation', 'Graduation');
      await page.getByRole('link', { name: 'Open checklist' }).tap();
      await expect(tick(page, 'Venue')).toBeVisible();
      // The bar of sections is wider than the phone: it has moved to where the customer is.
      const section = page.getByRole('navigation', { name: 'Workspace sections' }).getByRole('link', { name: 'Checklist' });
      await expect.poll(async () => { const box = (await section.boundingBox())!; return box.x >= 0 && box.x + box.width <= 390; }).toBe(true);
      for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 844 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width}px`).toBeLessThanOrEqual(0);
        const circle = (await tick(page, 'Venue').boundingBox())!;
        expect(Math.abs(circle.width - circle.height), `${width}px: the tick is a circle`).toBeLessThan(0.5);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      const food = row(page, 'Food & drinks');
      for (const target of [food.locator('label'), food.getByRole('link', { name: 'Browse catering' }), food.getByRole('button', { name: 'Details of Food & drinks' }), food.getByRole('button', { name: 'Remove Food & drinks' })]) {
        expect((await target.boundingBox())!.height, await target.innerText()).toBeGreaterThanOrEqual(40);
      }
      const [go, details] = [await food.getByRole('link').boundingBox(), await food.getByRole('button', { name: /^Details/ }).boundingBox()];
      expect(Math.abs(go!.y - details!.y)).toBeLessThan(6); // side by side, so the list stays short
      const photos = row(page, 'Photography & video');
      const [longest, beside] = [await photos.getByRole('link').boundingBox(), await photos.getByRole('button', { name: /^Details/ }).boundingBox()];
      expect(Math.abs(longest!.y - beside!.y)).toBeLessThan(6); // also with the longest words

      await tick(page, 'Food & drinks').tap();
      await expect(tick(page, 'Food & drinks')).toBeChecked();
      await page.getByRole('button', { name: 'Remove Cake' }).tap();
      await expect(tick(page, 'Cake')).toHaveCount(0);

      // A second tab chooses a make-up artist. Coming back, the list that stayed open knows.
      const other = await context.newPage();
      await other.goto(`/my-events/${id}/explore/vendor/glow-bridal-beauty`);
      await other.getByTestId('planning-add').getByRole('button', { name: 'Add to My Choices' }).tap();
      await expect(other.getByTestId('planning-status')).toBeVisible();
      await expect(tick(page, 'Make-up & hair')).not.toBeChecked();
      await other.close();
      await page.bringToFront();
      await page.evaluate(() => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); }); // a headless browser does not tell pages which tab is in front
      await expect(tick(page, 'Make-up & hair')).toBeChecked();
      await expect(row(page, 'Make-up & hair')).toContainText('Glow Bridal Beauty');
    } finally {
      await context.close();
    }
  });

  test('CHK-E2E-04 with others: a helper suggests and does what is theirs; the owner decides; an archived list is only read', async ({ browser }) => {
    const owner = await customer(browser, 'Olana Owner');
    const helper = await customer(browser, 'Hewan Helper');
    try {
      const { page } = owner;
      const id = await create(page, 'Family day', 'Family gathering');
      const invited = await callApi(page, 'POST', `/workspaces/${id}/invitations`, { channel: 'LINK', role: 'EDITOR' });
      expect(invited.status, JSON.stringify(invited.body)).toBe(201);
      const link = (invited.body as { data: { url?: string; link?: string } }).data;
      await helper.page.goto(new URL((link.url ?? link.link)!).pathname);
      await helper.page.getByRole('button', { name: 'Accept and open' }).click();
      await expect(helper.page).toHaveURL(new RegExp(`/my-events/${id}/overview$`));

      // The owner gives one item to the helper, with a date.
      await openChecklist(page);
      await page.getByRole('button', { name: 'Details of Activities' }).click();
      const details = page.getByRole('form', { name: 'Details of Activities' });
      await details.getByLabel(/Who’s doing it/).selectOption({ label: 'Hewan Helper' });
      await details.getByLabel(/^Due/).fill(futureDate(30));
      await details.getByRole('button', { name: 'Save' }).click();
      await expect(details).toHaveCount(0); // saved
      await expect(row(page, 'Activities').locator('.ws-check__notes')).toContainText('Hewan Helper');

      // The helper sees the whole list, ticks only what is theirs, and suggests something.
      await openChecklist(helper.page);
      await expect(tick(helper.page, 'Venue')).toBeDisabled();
      await expect(helper.page.getByRole('button', { name: /^Remove / })).toHaveCount(0);
      await helper.page.getByRole('button', { name: 'Mine' }).click();
      await expect(titles(helper.page)).toHaveText(['Activities']);
      await tick(helper.page, 'Activities').check();
      await saved(helper.page);
      const suggest = helper.page.getByRole('textbox', { name: 'Suggest something for the checklist' });
      await suggest.fill('Rent a bouncy castle');
      await suggest.press('Enter');
      await expect(helper.page.getByText('Suggestion sent to the owner')).toBeVisible();

      await page.goto(`/my-events/${id}/people`);
      await page.getByRole('link', { name: /Rent a bouncy castle/ }).click();
      await page.getByRole('button', { name: 'Approve' }).click();
      await expect(page.locator('.status-pill').filter({ hasText: 'Approved' })).toBeVisible();
      await page.goto(`/my-events/${id}/tasks`);
      await expect(tick(page, 'Activities')).toBeChecked();
      await expect(tick(page, 'Rent a bouncy castle')).toBeVisible();

      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('button', { name: 'Archive' }).click();
      await expect(page.getByText('Archived · read only')).toBeVisible();
      await page.goto(`/my-events/${id}/tasks`);
      await expect(tick(page, 'Activities')).toBeChecked();
      for (const box of await page.getByRole('checkbox').all()) await expect(box).toBeDisabled();
      await expect(page.getByRole('textbox', { name: 'Add something of your own' })).toHaveCount(0);
    } finally {
      await owner.context.close();
      await helper.context.close();
    }
  });

  test('CHK-E2E-05 opens at once for a new event with nothing in it, however slow the database is', async ({ browser }) => {
    const { page, context } = await customer(browser, 'Patient Planner');
    try {
      const problems = watchProblems(page);
      const id = await create(page, 'Quick start', 'Birthday');
      const waiting = page.getByRole('status').filter({ hasText: 'Opening your checklist…' });
      const heading = page.getByRole('heading', { level: 2, name: 'Checklist', exact: true });
      for (const [from, link] of [
        [`/my-events/${id}/overview`, page.getByRole('navigation', { name: 'Workspace sections' }).getByRole('link', { name: 'Checklist' })],
        [`/my-events/${id}/overview`, page.getByRole('link', { name: 'Open checklist' })],
      ] as const) {
        await page.goto(from);
        await expect(link).toBeVisible();
        const letThrough = await keepWaiting('workspace_tasks');
        try {
          await link.click();
          await expect(heading).toBeVisible({ timeout: 2_000 });
          await expect(waiting).toBeVisible({ timeout: 2_000 });
          await expect(page).toHaveURL(/\/tasks$/);
          await expect(page.getByRole('navigation', { name: 'Workspace sections' }).getByRole('link', { name: 'Checklist' })).toHaveAttribute('aria-current', 'page');
        } finally {
          await letThrough();
        }
        await expect(titles(page)).toHaveText(RECOMMENDATIONS.BIRTHDAY.map((r) => r.title));
        await expect(waiting).toHaveCount(0);
      }

      // From My Planning the event itself has to come first: the button says at once that it is on its way.
      await page.goto(`/planning/${id}`);
      const button = page.getByRole('region', { name: 'Your checklist' }).getByRole('link');
      await expect(button).toHaveText('Open checklist');
      const letThrough = await keepWaiting('workspaces');
      try {
        await button.click();
        await expect(button).toHaveText('Opening…', { timeout: 1_000 });
      } finally {
        await letThrough();
      }
      await expect(page).toHaveURL(new RegExp(`/my-events/${id}/tasks$`));
      await expect(titles(page)).toHaveText(RECOMMENDATIONS.BIRTHDAY.map((r) => r.title));
      expect(await problems.found()).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('CHK-E2E-06 every arrow leads to a page of the marketplace, or the section, that is right for the item', async ({ browser }) => {
    const { page, context } = await customer(browser, 'Arrow Planner');
    try {
      const problems = watchProblems(page);
      const id = await create(page, 'All the arrows', 'Wedding');
      await openChecklist(page);
      await expect(titles(page)).toHaveText(WEDDING);
      for (const r of RECOMMENDATIONS.WEDDING) {
        const arrow = row(page, r.title).getByRole('link', { name: r.cta! });
        await expect(arrow.locator('.ws-check__arrow')).toBeVisible();
        await arrow.click();
        await expect(page).toHaveURL(new RegExp(`/my-events/${id}/${r.section ?? 'explore/[a-z-]+'}(\\?tag=.+)?$`));
        // Inside the event, with something to choose from.
        if (r.category) await expect(page.locator(`#main a[href*="/my-events/${id}/explore/${r.category === 'VENUES' ? 'venues' : 'vendor'}/"]`).first(), r.title).toBeVisible();
        else await expect(page.getByRole('navigation', { name: 'Workspace sections' }).locator('[aria-current=page]'), r.title).toBeVisible();
        await page.goBack();
        await expect(titles(page)).toHaveText(WEDDING);
      }
      expect(await problems.found()).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
