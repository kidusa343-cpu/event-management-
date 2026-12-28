import { expect } from '@playwright/test';
import { test } from './test';

test('AUTH-E2E register → sign in → account → sign out', async ({ page, context }) => {
  const email = `e2e-${Date.now()}@example.com`;
  const password = 'a very strong passphrase';

  await page.goto('/register');
  await page.getByLabel('Name').fill('E2E User');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('status')).toContainText('If the details are valid');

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
