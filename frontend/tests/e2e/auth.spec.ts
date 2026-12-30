import { expect } from '@playwright/test';
import { firstOpenDay, pickDay } from './calendar';
import { test } from './test';

test('AUTH-E2E register → sign out → sign in → account → sign out', async ({ page, context }) => {
  const email = `e2e-${Date.now()}@example.com`;
  const password = 'a very strong passphrase';

  await page.goto('/register');
  await page.getByLabel('Name').fill('E2E User');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  // No email is sent, so there is nothing to confirm: they are signed in and at the venues.
  await expect(page).toHaveURL(/\/venues$/);
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Signed in as E2E User' })).toBeVisible();
  await expect(page.getByText(/[Vv]erif/)).toHaveCount(0);
  await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText(/You are not signed in/)).toBeVisible();

  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('wrong password here');
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Scoped to the form: Next.js also renders a route-announcer element with role="alert".
  await expect(page.getByRole('form', { name: 'Sign in' }).getByRole('alert')).toHaveText('Email or password is incorrect.');

  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // After sign-in the venue marketplace is the first page.
  await expect(page).toHaveURL(/\/venues$/);
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Signed in as E2E User' })).toBeVisible();

  const cookies = await context.cookies();
  const sid = cookies.find((c) => c.name === 'sid');
  expect(sid?.httpOnly).toBe(true);
  expect(sid?.sameSite).toBe('Lax');
  expect(await page.evaluate(() => document.cookie)).not.toContain('sid=');

  await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText(/You are not signed in/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/You are not signed in/)).toBeVisible();
});

test('AUTH-E2E-02 a new customer books a venue straight after signing up; a forgotten password leads to people, not to a mail', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Name').fill('Straight On');
  await page.getByLabel('Email').fill(`straight-on-${Date.now()}@example.com`);
  await page.getByLabel(/^Password/).fill('a very strong passphrase');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/venues$/);

  await page.goto('/venues/blue-hour-pavilion');
  const panel = page.getByTestId('venue-booking');
  await pickDay(panel, await firstOpenDay(panel, new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10)));
  await panel.locator('.period-card:not([disabled])').first().click();
  await panel.getByRole('button', { name: 'Book now' }).click();
  await expect(page.getByTestId('venue-booking-confirmed')).toBeVisible();

  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Forgot password' })).toBeVisible();
  await expect(page.getByText('We don’t send emails')).toBeVisible();
  await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0);
});
