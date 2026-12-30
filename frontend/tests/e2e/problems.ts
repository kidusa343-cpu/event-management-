import type { ConsoleMessage, Page } from '@playwright/test';

/** What Firefox and Safari print about an answer that stopped arriving. Chrome prints nothing when it drops one itself. */
const CUT_OFF = /^(Failed to fetch RSC payload for \S+ Falling back to browser navigation\. )?(TypeError: )?(Error in input stream|Load failed)$/;
/** Firefox hands over the error itself, which can no longer be read once its page is gone. */
const PAGE_GONE = 'an error on a page that was being left';
const SOON = 2_000;

interface Problem { at: number; where: string; what: string }

async function wording(message: ConsoleMessage): Promise<string> {
  if (!message.text().startsWith('JSHandle@')) return message.text();
  const parts = message.args().map((arg) => arg.evaluate((value) => (value instanceof Error ? `${value.name}: ${value.message}` : JSON.stringify(value))));
  return (await Promise.all(parts).catch(() => [PAGE_GONE])).join(' ');
}

/**
 * Collects everything the browser reports as an error on this page: scripts, the console and, when asked,
 * refused requests. The one exception
 * is not the site's doing: a test that moves on while a page is still loading makes the browser drop that
 * request, and Firefox and Safari report the dropped answer as an error. It is left out only in those two, only in
 * those words, and only right where the browser says that it dropped a request.
 */
export function watchProblems(page: Page, { refusals = false } = {}): { found: () => Promise<string[]>; forget: () => void } {
  const reportsDropped = ['firefox', 'webkit'].includes(page.context().browser()?.browserType().name() ?? '');
  let seen: (Problem | Promise<Problem>)[] = [];
  const dropped: number[] = [];
  page.on('requestfailed', (request) => {
    if (/abort|cancel/i.test(request.failure()?.errorText ?? '')) dropped.push(Date.now());
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const [at, where] = [Date.now(), page.url()];
    seen.push(wording(message).then((what) => ({ at, where, what })));
  });
  page.on('pageerror', (error) => seen.push({ at: Date.now(), where: page.url(), what: error.message }));
  if (refusals) {
    page.on('response', (answer) => {
      if (answer.status() >= 400) seen.push({ at: Date.now(), where: page.url(), what: `${answer.status()} ${answer.request().method()} ${answer.url()}` });
    });
  }
  const found = async () => (await Promise.all(seen))
    .filter(({ at, what }) => !reportsDropped || !(CUT_OFF.test(what) || what === PAGE_GONE) || !dropped.some((time) => Math.abs(time - at) < SOON))
    .map(({ where, what }) => `${where}: ${what}`);
  return { found, forget: () => { seen = []; } };
}
