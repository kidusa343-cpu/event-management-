import { deflateSync, crc32 } from 'node:zlib';
import { expect, type Browser, type Page } from '@playwright/test';
import { WORKSPACE_EVENT_TYPES, designsFor, type Guest, type GuestInvitation } from '@event-platform/shared';
import { watchProblems } from './problems';
import { test } from './test';
import { callApi, fillSignIn, newMember } from './vendor';

/**
 * INV-E2E: the invitation on My Event → Guests, from the design to the answers, in a production build: the strict
 * security policy is on, so a cover, font or picture that it blocks shows up here as a reported problem.
 */
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function signInAsSomebodyNew(page: Page, browser: Browser, name: string) {
  const { context, email, password } = await newMember(browser, name);
  await context.close();
  await page.goto('/login');
  await fillSignIn(page, email, password);
  await expect(page).toHaveURL(/\/venues$/);
}

async function call<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  const answer = await callApi(page, method, path, body);
  expect(answer.status, `${method} ${path} ${JSON.stringify(answer.body)}`).toBeLessThan(300);
  return (answer.body as { data: T }).data;
}

/** A plain picture, big enough to be accepted as an event photo. */
function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [size, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, check]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0xb9)]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row) as Buffer[]))), chunk('IEND', Buffer.alloc(0))]);
}

/** Somebody at home with the link: another browser, no account. */
async function guestAt(browser: Browser, path: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const page = await context.newPage();
  const problems = watchProblems(page, { refusals: true });
  await page.goto(path);
  return { context, page, problems };
}

async function openInvitation(page: Page) {
  await page.getByRole('button', { name: /Open the invitation/ }).click();
  await expect(page.getByRole('button', { name: /Open the invitation/ })).toHaveCount(0);
}

/** The words that start on one line and end on another. */
function brokenWords(title: Element): string[] {
  const text = title.firstChild as Text;
  return [...text.data.matchAll(/\S+/g)].filter((word) => {
    const range = document.createRange();
    range.setStart(text, word.index);
    range.setEnd(text, word.index + word[0].length);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1;
  }).map(([word]) => word);
}

const row = (page: Page, name: string) => page.getByRole('row').filter({ has: page.getByRole('rowheader', { name }) });
const count = (page: Page, label: string) => page.getByRole('group', { name: 'Answers' }).getByRole('button', { name: new RegExp(`^\\d+\\s*${label}`) }).locator('strong');

test.describe('INV-E2E invitations and answers', () => {
  test.slow();

  test('INV-E2E-01 design it, invite from contacts, and the answers arrive on the guest list', async ({ page, browser }) => {
    const problems = watchProblems(page, { refusals: true });
    await signInAsSomebodyNew(page, browser, 'Hanna Girma');
    const { id } = await call<{ id: string }>(page, 'POST', '/workspaces', { name: 'Hanna and Dawit', eventType: 'WEDDING', startDate: inDays(90), endDate: inDays(90) });
    await page.goto(`/my-events/${id}/guests`);

    // The invitation: a design for weddings, own words, a picture.
    await page.getByRole('button', { name: 'Design the invitation' }).click();
    const editor = page.getByRole('dialog', { name: 'Your invitation' });
    await editor.getByRole('radio', { name: /Moonlit waltz/ }).check();
    await editor.getByLabel('Title', { exact: true }).fill('Hanna & Dawit');
    await editor.getByLabel('Message').fill('Come and dance with us.');
    await editor.getByLabel('Place').fill('The garden in Bole');
    await editor.getByLabel('Guests may bring').selectOption('2');
    await editor.getByLabel('Add a picture').setInputFiles({ name: 'us.png', mimeType: 'image/png', buffer: png(1200, 900) });
    const chosen = editor.getByAltText('The picture on your invitation');
    await expect.poll(() => chosen.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await editor.getByRole('button', { name: 'Save invitation' }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Your invitation' })).toBeVisible();

    // Guests from a contacts file (this browser cannot open a contact list): only the two who are ticked.
    await page.getByRole('button', { name: 'Choose from your contacts' }).click();
    const contacts = page.getByRole('dialog', { name: 'Guests from your contacts' });
    await expect(contacts.getByText('This browser cannot open your contact list.')).toBeVisible();
    const cards = [['Mum', '+251911000001'], ['Abel Tesfaye', '+251911000002'], ['The plumber', '+251911000003']];
    await contacts.locator('input[type=file]').setInputFiles({ name: 'contacts.vcf', mimeType: 'text/vcard', buffer: Buffer.from(cards.map(([name, tel]) => `BEGIN:VCARD\nVERSION:3.0\nFN:${name}\nTEL;TYPE=CELL:${tel}\nEND:VCARD`).join('\n')) });
    await contacts.getByRole('checkbox', { name: /Mum/ }).check();
    await contacts.getByRole('checkbox', { name: /Abel/ }).check();
    await contacts.getByRole('button', { name: 'Continue' }).click();
    const mum = contacts.getByRole('group', { name: 'Mum' });
    await mum.getByLabel('Name on the invitation').fill('Almaz Bekele');
    await mum.getByRole('radio', { name: 'Family' }).check();
    await contacts.getByRole('button', { name: 'Add 2 guests' }).click();
    await expect(contacts).toHaveCount(0);
    await expect(count(page, 'Awaiting response')).toHaveText('2');
    await expect(page.getByText('The plumber')).toHaveCount(0);

    const { guests } = await call<{ guests: Guest[] }>(page, 'GET', `/workspaces/${id}/guests`);
    const almaz = guests.find((g) => g.name === 'Almaz Bekele')!;
    expect(guests.map((g) => [g.name, g.group]).sort()).toEqual([['Abel Tesfaye', 'Other'], ['Almaz Bekele', 'Family']]);

    // Almaz opens their own link: their name, the picture, and nobody else's.
    const own = await guestAt(browser, `/rsvp/${almaz.inviteToken}`);
    await openInvitation(own.page);
    await expect(own.page.getByRole('heading', { level: 1, name: 'Hanna & Dawit' })).toBeVisible();
    await expect(own.page.getByText(/Almaz Bekele/).first()).toBeVisible();
    await expect(own.page.getByText('Come and dance with us.')).toBeVisible();
    const picture = own.page.locator('.inv-room__card img').first();
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    for (const other of guests.filter((g) => g !== almaz)) expect(await own.page.content()).not.toContain(other.name);
    await own.page.getByRole('radio', { name: /^Accept/ }).check();
    await own.page.getByLabel('Who is coming with you?').selectOption('2');
    await own.page.getByLabel(/^Dietary needs/).fill('Fasting food');
    await own.page.getByRole('button', { name: 'Send my answer' }).click();
    await expect(own.page.getByRole('heading', { name: 'You are coming' })).toBeVisible();

    // The planner's page is still open and learns it by itself.
    await expect(count(page, 'Coming')).toHaveText('1', { timeout: 45_000 });
    await expect(row(page, 'Almaz Bekele')).toContainText('Fasting food');
    await expect(row(page, 'Almaz Bekele').getByLabel('Attendance of Almaz Bekele')).toHaveValue('ATTENDING');

    // Plans change: the same link, opened again.
    await own.page.reload();
    await openInvitation(own.page);
    await own.page.getByRole('button', { name: 'Change my answer' }).click();
    await own.page.getByRole('radio', { name: /^Decline/ }).check();
    await own.page.getByRole('button', { name: 'Send my answer' }).click();
    await expect(own.page.getByRole('heading', { name: 'You cannot come' })).toBeVisible();
    await page.reload();
    await expect(count(page, 'Coming')).toHaveText('0');
    await expect(count(page, 'Not coming')).toHaveText('1');

    // One link for a group chat: whoever answers is added, and has a link of their own from then on.
    await page.getByRole('button', { name: 'Make a shared link' }).click();
    const shared = new URL(await page.getByLabel('Shared invitation link').inputValue()).pathname;
    const friend = await guestAt(browser, shared);
    await openInvitation(friend.page);
    await friend.page.getByRole('radio', { name: /^Maybe/ }).check();
    await friend.page.getByLabel('Your name').fill('Liya Solomon');
    await friend.page.getByRole('button', { name: 'Send my answer' }).click();
    await expect(friend.page.getByRole('heading', { name: 'You are not sure yet' })).toBeVisible();
    expect(new URL(friend.page.url()).pathname).not.toBe(shared);
    await page.reload();
    await expect(count(page, 'Not sure')).toHaveText('1');
    await expect(row(page, 'Liya Solomon')).toContainText('Joined through the shared link');

    expect([...(await problems.found()), ...(await own.problems.found()), ...(await friend.problems.found())]).toEqual([]);
    await own.context.close();
    await friend.context.close();
  });

  test('INV-E2E-02 every design opens without a fault and fits a phone, with no word of the title broken', async ({ page, browser }) => {
    await signInAsSomebodyNew(page, browser, 'Dawit Mekonnen');
    const name = 'Gebremariam’s day to remember';
    const kinds = new Set<string>();
    const guest = await guestAt(browser, '/');
    for (const eventType of WORKSPACE_EVENT_TYPES) {
      const { id } = await call<{ id: string }>(page, 'POST', '/workspaces', { name, eventType, startDate: inDays(60), endDate: inDays(60) });
      let invitation = await call<GuestInvitation>(page, 'PUT', `/workspaces/${id}/guest-invitation/link`, { on: true, version: 0 });
      kinds.add(invitation.kind);
      for (const [n, { key }] of designsFor(invitation.kind).entries()) {
        if (n > 0) invitation = await call<GuestInvitation>(page, 'PUT', `/workspaces/${id}/guest-invitation`, { ...invitation.own, design: key, pictureId: null, maxPlusOnes: 1, askDietary: true, version: invitation.version });
        // The cover belongs to the kind: seen opening once, it may simply give way afterwards.
        await guest.page.emulateMedia({ reducedMotion: n > 0 ? 'reduce' : 'no-preference' });
        await guest.page.goto(`/rsvp/${invitation.openToken}`);
        await openInvitation(guest.page);
        await expect(guest.page.locator('.inv')).toHaveAttribute('data-design', key);
        const title = guest.page.getByRole('heading', { level: 1, name });
        await expect(title, key).toBeVisible();
        await expect(guest.page.getByRole('button', { name: 'Send my answer' }), key).toBeVisible();
        await guest.page.evaluate(() => document.fonts.ready);
        expect(await title.evaluate(brokenWords), key).toEqual([]);
        expect(await guest.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), key).toBeLessThanOrEqual(0);
      }
    }
    expect(kinds.size).toBe(WORKSPACE_EVENT_TYPES.length);
    expect(await guest.problems.found()).toEqual([]);

    // A link that was never given out says so, and nothing more.
    const answer = await guest.page.goto(`/rsvp/${'0'.repeat(32)}`);
    expect(answer!.status()).toBe(404);
    await guest.context.close();
  });
});
