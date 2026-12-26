import { test, expect } from '@playwright/test';
test('shots', async ({ page }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login');
  await page.getByLabel('Email').fill(process.env.SEED_ADMIN_EMAIL!);
  await page.getByLabel('Password', { exact: true }).fill(process.env.SEED_ADMIN_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/venues$/);
  await page.goto('/planning');
  const ev = page.url();
  for (const [n, w, h] of [['d', 1280, 900], ['m', 390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(ev); await page.waitForTimeout(1500);
    await page.evaluate(() => { for (const i of document.images) i.loading = 'eager'; }); await page.waitForTimeout(1500);
    await page.screenshot({ path: `${process.env.SHOTS}/${n}-plan.png`, fullPage: true });
    await page.goto(ev.replace('/planning/', '/my-events/') + '/explore/food-catering'); await page.waitForTimeout(1000);
    await page.screenshot({ path: `${process.env.SHOTS}/${n}-browse.png` });
  }
});
