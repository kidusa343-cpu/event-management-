import { expect, type Page } from '@playwright/test';
import { test } from './test';
import { callApi, fillSignIn, newMember, signInAsVendor } from './vendor';

/**
 * CTRL-E2E: every control a person can see does something. On each page every visible link leads to a page
 * that exists and can be reached by a click, every field has a name, and every button, tab, switch and calendar
 * control visibly changes something, without an error in the console or a failed request. The same goes for
 * what a press brings up: menus, forms and dialogs.
 * (What the controls do is the subject of the other specs; the file runs after them, on the same data.)
 */
/** Ends what the audit is looking at; the journeys cover these. That they can be reached is still checked. */
const ENDS_IT = /^(Sign out|Delete|Archive|Leave)/;
const CONTROLS = 'a[href], button, summary, select, textarea, input:not([type=hidden])';

interface Control {
  index: number;
  kind: 'link' | 'field' | 'choice' | 'button';
  name: string;
  /** Same place and same words apart from numbers: one of a kind, like the days of a calendar. */
  sort: string;
  href: string | null;
  /** Already on, like the open tab or the photo on show: there is nothing left to change. */
  chosen: boolean;
}

/** What is visible and usable right now, in the order of the page. */
function controls(page: Page): Promise<Control[]> {
  return page.evaluate((selector) => {
    const nameOf = (el: Element): string => {
      const by = el.getAttribute('aria-labelledby')?.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
      const labels = 'labels' in el ? [...((el as HTMLInputElement).labels ?? [])].map((l) => l.textContent ?? '').join(' ') : '';
      const inside = [...el.querySelectorAll('img[alt]')].map((i) => i.getAttribute('alt')).join(' ');
      return (el.getAttribute('aria-label') || by || labels || el.textContent?.trim() || inside || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
    };
    return [...document.querySelectorAll<HTMLElement>(selector)].flatMap((el, index) => {
      const box = el.getBoundingClientRect();
      const label = el instanceof HTMLInputElement && ['checkbox', 'radio', 'file'].includes(el.type) ? el.labels?.[0] : undefined;
      const usable = el.checkVisibility({ opacityProperty: label === undefined, visibilityProperty: true }) && (box.width > 1 || !!label) && !(el as HTMLButtonElement).disabled && el.getAttribute('aria-disabled') !== 'true' && !el.closest('[inert]') && !el.closest('.skip-link');
      if (!usable) return [];
      const type = el instanceof HTMLInputElement ? el.type : '';
      const kind = el.tagName === 'A' ? 'link' : ['checkbox', 'radio', 'file'].includes(type) ? 'choice' : ['BUTTON', 'SUMMARY'].includes(el.tagName) ? 'button' : 'field';
      const name = nameOf(el);
      const chosen = ['aria-pressed', 'aria-selected', 'aria-current'].some((a) => el.getAttribute(a) === 'true') || (type === 'radio' && (el as HTMLInputElement).checked);
      const state = [...el.attributes].filter((a) => /^data-(state|status)$/.test(a.name)).map((a) => a.value).join();
      return [{ index, kind, name, sort: `${kind}|${el.className}|${state}|${/\bday\b|__day/.test(el.className) ? '' : name.replace(/\d+/g, '#')}`, href: el.getAttribute('href'), chosen } as const];
    });
  }, CONTROLS);
}

/** Counts whatever a press changes on the page. Leaning towards the pointer (inline style) is no answer to a press. */
async function observe(page: Page) {
  await page.evaluate(() => {
    const seen = { changes: 0 };
    Object.assign(window, { seen });
    const quiet = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest('.nav-progress, [data-autoplay], next-route-announcer') !== null;
    new MutationObserver((list) => { seen.changes += list.filter((m) => m.attributeName !== 'style' && !quiet(m.target)).length; })
      .observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
    for (const type of ['change', 'toggle', 'scroll']) window.addEventListener(type, () => { seen.changes += 1; }, true);
  });
}

class Audit {
  readonly problems: string[] = [];
  readonly dead: string[] = [];
  readonly unnamed: string[] = [];
  tried = 0;
  links = 0;
  private readonly done = new Set<string>();
  private readonly statuses = new Map<string, number>();
  private where = '';
  private readonly loading = new Set<unknown>();
  /** What came up after a press: the presses that lead there, itself last. */
  private revealed: Control[][] = [];
  /** A booking the API refused because nobody is signed in; the page has to ask for that (see `asksToSignIn`). */
  private refused: string | null = null;

  constructor(private readonly page: Page, private readonly origin: string) {
    page.on('request', (r) => this.loading.add(r));
    page.on('requestfinished', (r) => this.loading.delete(r));
    page.on('requestfailed', (r) => this.loading.delete(r));
    page.on('dialog', (d) => void d.accept()); // "leave without saving?" on the way to the next page
    // The browser logs every refused answer as well; those are judged below, by what was asked.
    page.on('console', (m) => { if (m.type() === 'error' && !/responded with a status of 401\b/.test(m.text())) this.problems.push(`${this.where}: console: ${m.text()}`); });
    page.on('pageerror', (e) => this.problems.push(`${this.where}: script: ${e.message}`));
    page.on('response', (r) => {
      if (r.status() < 400) return;
      const what = `${this.where}: ${r.status()} ${r.request().method()} ${r.url().replace(this.origin, '')}`;
      if (r.status() === 401 && r.request().method() === 'POST' && /\/api\/v1\/bookings\/vendor$/.test(r.url())) this.refused = what;
      else this.problems.push(what);
    });
  }

  /** Visitors may look at everything and choose their dates. Booking is refused, and the page says so with a way to sign in and come back. */
  private async asksToSignIn() {
    if (!this.refused) return;
    const back = `/login?next=${encodeURIComponent(new URL(this.page.url()).pathname)}`;
    const link = this.page.getByRole('main').getByRole('alert').filter({ hasText: 'Sign in to book' }).locator(`a[href="${back}"]`);
    if (!(await link.isVisible())) this.problems.push(`${this.refused}, without asking to sign in`);
    this.refused = null;
  }

  /**
   * Nobody presses this much in a minute, and the limit on requests per person (security.md §4) stays as it is:
   * the API says how many are left, and when they run out the audit waits for the next minute.
   */
  private async pace() {
    const left = (await this.page.request.get('/api/v1/auth/me')).headers()['ratelimit'] ?? '';
    const [, remaining, reset] = /remaining=(\d+), reset=(\d+)/.exec(left) ?? [];
    if (!remaining) throw new Error(`The API does not say how many requests are left: "${left}"`);
    if (Number(remaining) < 40) await this.page.waitForTimeout((Number(reset) + 1) * 1000);
  }

  /** The page answers to presses (React has taken over) and nothing has been loading for a moment. */
  private async settle() {
    await this.page.waitForFunction(() => [...document.querySelectorAll('main a, main button, main input')].slice(0, 1).every((el) => Object.keys(el).some((k) => k.startsWith('__react'))), null, { timeout: 10_000 }).catch(() => undefined);
    let quiet = 0;
    for (const end = Date.now() + 5000; quiet < 3 && Date.now() < end; ) {
      await this.page.waitForTimeout(60);
      quiet = this.loading.size === 0 ? quiet + 1 : 0;
    }
    this.loading.clear();
  }

  private async open(path: string) {
    this.where = path;
    this.loading.clear();
    await this.pace();
    await this.page.goto(path);
    await expect(this.page.locator('h1, [role=dialog]').first(), path).toBeVisible();
    await this.settle();
  }

  private async link(path: string, c: Control) {
    const url = new URL(c.href!, new URL(path, this.origin));
    this.links += 1;
    if (url.origin !== this.origin || !/^https?:$/.test(url.protocol)) return; // another site, mail or telephone
    if (url.hash && url.pathname === new URL(path, this.origin).pathname) {
      if ((await this.page.locator(`[id="${url.hash.slice(1)}"]`).count()) === 0) this.dead.push(`${path}: "${c.name}" points to ${url.hash}, which is not on the page`);
    } else {
      const to = url.pathname + url.search;
      if (!this.statuses.has(to)) {
        await this.pace();
        this.statuses.set(to, (await this.page.request.get(to)).status());
      }
      if (this.statuses.get(to)! >= 400) this.dead.push(`${path}: "${c.name}" leads to ${to} (${this.statuses.get(to)})`);
    }
  }

  /** The part of a control people click: the words around a checkbox, radio or file input, which may be hidden itself. */
  private target(c: Control) {
    const el = this.page.locator(CONTROLS).nth(c.index);
    return c.kind === 'choice' ? el.locator('xpath=ancestor-or-self::*[self::label or self::input][last()]') : el;
  }

  /** Whether a real click would reach the control: nothing lies over it, and it can be scrolled to. */
  private async reachable(path: string, c: Control): Promise<boolean> {
    try {
      await this.target(c).click({ trial: true, timeout: 5000 });
      return true;
    } catch (error) {
      const log = String(error);
      const why = /<[^\n]* (from|intercepts)[^\n]*/.exec(log)?.[0] ?? log.split('\n').filter((line) => line.includes(' - ')).slice(-4).map((line) => line.trim()).join(' ');
      this.dead.push(`${path}: "${c.name}" (${c.kind}) cannot be clicked ${why}`);
      return false;
    }
  }

  /** Checks a control that is on the page now; whether it is to be pressed as well. */
  private async check(path: string, c: Control): Promise<boolean> {
    if (!c.name) this.unnamed.push(`${path}: ${c.sort}`);
    if (c.kind === 'link') await this.link(path, c);
    if (this.done.has(c.sort)) return false;
    this.done.add(c.sort);
    if (!(await this.reachable(path, c))) return false;
    return (c.kind === 'button' || c.kind === 'choice') && !c.chosen && !ENDS_IT.test(c.name);
  }

  private async press(path: string, c: Control, way: Control[] = []) {
    const { page } = this;
    this.where = `${path} › ${c.name}`;
    await observe(page);
    const before = { url: page.url(), focus: await page.evaluate(() => document.activeElement?.outerHTML ?? '') };
    let opened = false;
    const note = () => { opened = true; };
    page.once('filechooser', note);
    page.context().once('page', note);
    await this.target(c).click();
    this.tried += 1;
    const answered = async () => opened || page.url() !== before.url || (await page.evaluate(() => (window as unknown as { seen?: { changes: number } }).seen?.changes ?? 1).catch(() => 1)) > 0;
    const until = Date.now() + 2000;
    while (!(await answered()) && Date.now() < until) await page.waitForTimeout(50);
    if (!(await answered())) this.dead.push(`${path}: "${c.name}" does nothing`);
    page.off('filechooser', note);
    page.context().off('page', note);
    await this.settle();
    await this.asksToSignIn();
    if (page.url() === before.url) {
      for (const shown of await controls(page)) {
        if (!this.done.has(shown.sort) && (await this.check(`${path} › ${c.name}`, shown))) this.revealed.push([...way, c, shown]);
      }
    }
    // A dialog can be left again with the Escape key.
    if ((await page.locator('dialog[open]').count()) > 0) {
      await page.keyboard.press('Escape');
      if (await page.locator('dialog[open]').isVisible().catch(() => false)) this.dead.push(`${path}: the dialog of "${c.name}" stays open on Escape`);
    }
  }

  private readonly now = async (c: Control) => (await controls(this.page)).find((x) => x.sort === c.sort && !x.chosen);

  async run(path: string) {
    await this.open(path);
    const found = await controls(this.page);
    expect(found.length, path).toBeGreaterThan(0);
    const presses: Control[] = [];
    for (const c of found) if (await this.check(path, c)) presses.push(c);
    this.revealed = [];
    for (const c of presses) {
      await this.open(path);
      const now = await this.now(c);
      if (now) await this.press(path, now); // else an earlier press changed the data, and with it what is offered here
    }
    // Then what those brought up, one step further each time until nothing new appears.
    for (let steps = this.revealed.shift(); steps; steps = this.revealed.shift()) {
      const way = steps.slice(0, -1);
      await this.open(path);
      for (const step of way) {
        const by = await this.now(step);
        if (by) await this.target(by).click();
        await this.settle();
      }
      const now = await this.now(steps.at(-1)!);
      if (now) await this.press(path, now, way);
    }
    if (process.env.CONTROLS_VERBOSE) console.log(`${path}: ${found.length} controls, ${this.tried} pressed so far`);
  }

  /** Everything found on the way is reported at the end, all of it at once. */
  finish() {
    console.log(`      ${this.tried} buttons and choices pressed, ${this.links} links followed`);
    expect.soft(this.dead, 'controls that do nothing').toEqual([]);
    expect.soft(this.unnamed, 'controls without a name').toEqual([]);
    expect(this.problems, 'errors').toEqual([]);
  }
}

/** A car that can be booked now: the vendor audit before this one presses "Hide" as well. */
async function carOnOffer(page: Page): Promise<string> {
  const res = await page.request.get('/api/v1/vendors/signature-motors');
  expect(res.status()).toBe(200);
  return ((await res.json()) as { data: { services: { slug: string }[] } }).data.services[0]!.slug;
}

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } as const;

for (const [device, options] of [['desktop', {}], ['phone', PHONE]] as const) {
  test.describe(`CTRL-E2E every visible control, ${device}`, () => {
    // Still pictures: what moves by itself would look like an answer to a press.
    test.use({ ...options, contextOptions: { reducedMotion: 'reduce' } });
    test.describe.configure({ timeout: 1_800_000 });

    test(`CTRL-E2E-01 the vendor website (${device})`, async ({ page, baseURL }) => {
      const audit = new Audit(page, baseURL!);
      for (const path of ['/vendor', '/vendor/login', '/vendor/register']) await audit.run(path);
      await signInAsVendor(page);
      const orgId = ((await callApi(page, 'GET', '/organizations')).body as { data: { id: string }[] }).data[0]!.id;
      const listings = ((await callApi(page, 'GET', `/organizations/${orgId}/listings`)).body as { data: { id: string; name: string; kind: string }[] }).data;
      const motors = listings.find((l) => l.name === 'Signature Motors')!.id;
      const venue = listings.find((l) => l.kind === 'VENUE')!.id;
      const options = ((await callApi(page, 'GET', `/organizations/${orgId}/listings/${motors}`)).body as { data: { options: { id: string }[] } }).data.options;
      for (const path of ['/vendor/dashboard', '/vendor/listings', '/vendor/listings/new', '/vendor/listings/new?category=accommodation', '/vendor/availability', `/vendor/availability?listing=${motors}`, '/vendor/profile']) await audit.run(path);
      for (const show of ['new', 'confirmed', 'upcoming', 'completed', 'cancelled']) await audit.run(`/vendor/bookings?show=${show}`);
      await page.goto('/vendor/bookings?show=confirmed');
      await audit.run((await page.getByTestId(/^booking-/).first().getByRole('link').getAttribute('href'))!);
      for (const id of [motors, venue]) for (const section of ['details', 'photos', 'pricing', 'availability', 'terms']) await audit.run(`/vendor/listings/${id}?section=${section}`);
      await audit.run(`/vendor/listings/${motors}/options/new`);
      await audit.run(`/vendor/listings/${motors}/options/${options[0]!.id}`);
      audit.finish();
    });

    test(`CTRL-E2E-02 the customer’s marketplace (${device})`, async ({ page, baseURL }) => {
      const audit = new Audit(page, baseURL!);
      const car = await carOnOffer(page);
      for (const path of ['/', '/explore', '/explore/transportation', '/explore/food-catering?guests=50', '/vendors/signature-motors', `/vendors/signature-motors/${car}`, '/venues', '/venues/blue-hour-pavilion', '/login', '/register', '/forgot-password']) await audit.run(path);
      audit.finish();
    });

    test(`CTRL-E2E-03 a customer’s events and plans (${device})`, async ({ browser, baseURL }) => {
      const { page, context, email, password } = await newMember(browser, 'Every Control', { ...options, reducedMotion: 'reduce' });
      try {
        await page.goto('/login');
        await fillSignIn(page, email, password);
        await expect(page).toHaveURL(/\/venues$/);
        const made = await callApi(page, 'POST', '/workspaces', { name: 'Every control', eventType: 'WEDDING', startDate: '2027-09-10', currency: 'ETB' });
        expect(made.status, JSON.stringify(made.body)).toBe(201);
        const { id } = (made.body as { data: { id: string } }).data;
        const car = await carOnOffer(page);
        const audit = new Audit(page, baseURL!);
        for (const path of ['/my-events', '/my-events/new', '/account', '/notifications', `/my-events/${id}/explore`, `/my-events/${id}/explore/transportation`, `/my-events/${id}/explore/vendor/signature-motors/${car}`, `/planning/${id}`, ...['overview', 'ideas', 'studio', 'tasks', 'schedule', 'guests', 'people', 'budget', 'records'].map((s) => `/my-events/${id}/${s}`)]) await audit.run(path);
        audit.finish();
      } finally {
        await context.close();
      }
    });
  });
}
