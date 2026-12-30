import { readFileSync } from 'node:fs';
import { expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { test } from './test';

/** Helpers for the vendor website (/vendor/…) and for people who sign up during a run. */

const VENDOR_EMAIL = process.env.SEED_VENDOR_EMAIL ?? '';
const VENDOR_PASSWORD = process.env.SEED_VENDOR_PASSWORD ?? '';
const PASSWORD = 'a very strong passphrase';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export async function fillSignIn(page: Page, email: string, password: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** Signs in with the seeded vendor test account; it owns "Signature Events". */
export async function signInAsVendor(page: Page) {
  test.skip(!VENDOR_EMAIL || !VENDOR_PASSWORD, 'SEED_VENDOR_EMAIL / SEED_VENDOR_PASSWORD are not set');
  await page.goto('/vendor/login');
  await fillSignIn(page, VENDOR_EMAIL, VENDOR_PASSWORD);
  await expect(page).toHaveURL(/\/vendor\/dashboard$/);
}

/** One of the five sections, from the bar at the top (or at the bottom, on a phone). */
export async function openSection(page: Page, name: 'Overview' | 'Listings' | 'Availability' | 'Bookings' | 'Profile') {
  const link = page.getByRole('navigation', { name: 'Vendor' }).getByRole('link', { name });
  await link.click();
  await expect(link).toHaveAttribute('aria-current', 'page');
}

/** Opens another business of the same person from the account menu. */
export async function switchBusiness(page: Page, name: string) {
  await page.getByRole('button', { name: /^Account menu/ }).click();
  await page.getByRole('list', { name: 'Your businesses' }).getByRole('button', { name }).click();
  await expect(page.getByRole('button', { name: `Account menu, ${name}` })).toBeVisible();
}

/** A date on the vendor's own calendar, after turning to its month. */
export async function vendorDay(page: Page, date: string): Promise<Locator> {
  const wanted = `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
  const month = page.locator('.vd-board__month');
  await expect(month).toBeVisible();
  for (let i = 0; i < 24; i++) {
    const shown = ((await month.textContent()) ?? '').trim();
    if (shown === wanted) break;
    await page.getByRole('button', { name: 'Next month' }).click();
    await expect(month).not.toHaveText(shown);
  }
  await expect(month).toHaveText(wanted);
  return page.locator(`.vd-day[data-date="${date}"]`);
}

/** The message shown after saving, publishing, cancelling… */
export const message = (page: Page) => page.locator('.vd-note');

/** The link in the last mail sent to `to`. The e2e API writes every mail to this file instead of sending it. */
export async function mailedLink(to: string): Promise<string> {
  const file = process.env.E2E_MAIL_FILE;
  if (!file) throw new Error('E2E_MAIL_FILE is not set (see playwright.config.ts)');
  let link = '';
  await expect
    .poll(() => {
      const mails = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as { to: string; devLink?: string });
      return (link = mails.findLast((m) => m.to === to)?.devLink ?? '');
    })
    .not.toBe('');
  return link;
}

let people = 0;

/** Fills in a sign-up form, in a browser of its own. */
async function signUp(browser: Browser, name: string, from: string, options: BrowserContextOptions) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const email = `member-${Date.now()}-${(people += 1)}@example.com`;
  await page.goto(from);
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  return { context, page, email, password: PASSWORD };
}

/** A customer with a new account whose address is confirmed. */
export async function newMember(browser: Browser, name: string, options: BrowserContextOptions = {}) {
  const member = await signUp(browser, name, '/register', options);
  await expect(member.page.getByRole('status')).toContainText('If the details are valid');
  await member.page.goto(await mailedLink(member.email));
  await expect(member.page.getByRole('status')).toHaveText('Your email address is verified.');
  return member;
}

/** A vendor who has just signed up: no email to confirm, straight on to naming the business. */
export async function newVendor(browser: Browser, name: string, options: BrowserContextOptions = {}) {
  const vendor = await signUp(browser, name, '/vendor/register', options);
  await expect(vendor.page).toHaveURL(/\/vendor\/setup$/);
  await expect(vendor.page.getByRole('heading', { level: 1 })).toHaveText('Name your business');
  return vendor;
}

/** Whether any mail went to `to` so far. */
export const wasMailed = (to: string) => readFileSync(process.env.E2E_MAIL_FILE!, 'utf8').includes(JSON.stringify(to));

/** Reads or changes something through the API with the page's own session, as a script on the page could. */
export async function callApi(page: Page, method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown }> {
  return page.evaluate(
    async ([m, p, b]) => {
      const csrf = document.cookie.split('; ').find((c) => c.startsWith('csrf_token='))?.split('=')[1] ?? '';
      const res = await fetch(`/api/v1${p}`, m === 'GET' ? {} : { method: m!, headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf, 'Idempotency-Key': crypto.randomUUID() }, body: b ?? '{}' });
      const text = await res.text();
      return { status: res.status, body: text ? (JSON.parse(text) as unknown) : null };
    },
    [method, path, body === undefined ? null : JSON.stringify(body)] as const,
  );
}
