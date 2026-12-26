import { expect, type Locator, type Page } from '@playwright/test';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Shows the month of `date` on an availability calendar (inside `scope`) and returns that date's cell. */
export async function calendarDay(scope: Page | Locator, date: string): Promise<Locator> {
  const wanted = `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
  const month = scope.locator('.avail-cal__month').first();
  await expect(month).toBeVisible();
  // The calendar opens on the first bookable month, so the wanted one can be on either side.
  const index = (text: string) => Number(text.slice(-4)) * 12 + MONTHS.indexOf(text.slice(0, -5));
  for (let i = 0; i < 24; i++) {
    const shown = ((await month.textContent()) ?? '').trim();
    if (shown === wanted) break;
    await scope.getByRole('button', { name: index(shown) < index(wanted) ? 'Next month' : 'Previous month' }).first().click();
  }
  await expect(month).toHaveText(wanted);
  const cell = scope.locator(`.avail-cal__day[data-date="${date}"]`).first();
  // The month's availability has loaded (the cell has a known status).
  await expect(cell).not.toHaveAttribute('data-status', 'UNKNOWN');
  return cell;
}

/** Picks a date on the calendar. */
export async function pickDay(scope: Page | Locator, date: string): Promise<void> {
  const cell = await calendarDay(scope, date);
  await expect(cell).toBeEnabled();
  await cell.click();
  await expect(cell).toHaveAttribute('aria-selected', 'true');
}

/** The first date from `from` (inclusive) that is open on the calendar. */
export async function firstOpenDay(scope: Page | Locator, from: string): Promise<string> {
  await calendarDay(scope, from);
  const open = scope.locator('.avail-cal__day:not([disabled])');
  const dates = await open.evaluateAll((els) => els.map((e) => e.getAttribute('data-date') ?? ''));
  const found = dates.find((d) => d >= from);
  if (!found) throw new Error(`No open day from ${from}`);
  return found;
}
