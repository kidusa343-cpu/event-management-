import { PLAN_CATEGORIES, PLAN_CATEGORY_LABELS, type BudgetSummaryDto, type PlanCategory, type PlanItem, type Recommendation } from '@event-platform/shared';
import { CATEGORY_SLUGS } from './workspace-format';
import { marketLinks, workspaceMarketBase, type MarketBase } from './market-links';

/**
 * Planning inside one event (My Events → Explore). The marketplace pages are shown inside the event's
 * workspace, under `/my-events/<id>/explore/…`, so browsing, choosing, booking and My Planning are
 * one place: nothing redirects to the public marketplace and no cookie carries the event around.
 */

/** A listing already in the event's plan, so the marketplace can show it as chosen. */
export interface PlannedListing {
  id: string;
  /** The listing's public path (`/venues/<slug>`, `/vendors/<slug>/<option>`). */
  href: string;
  status: PlanItem['status'];
  version: number;
  booked: boolean;
  bookingLabel: string | null;
  /** Vendor options: the package chosen, to tell "this package" from another one. */
  packageId: string | null;
  /** Flights: the airline's offer it was saved from, and whether it is a sample. */
  offerId?: string;
  sample?: boolean;
}

/** What the marketplace needs to know about the event being planned. */
export interface PlanningEvent {
  id: string;
  name: string;
  /** Prefix of every marketplace link inside this event. */
  base: MarketBase;
  /** May book and choose (the owner) — otherwise items go to Maybe or become suggestions. */
  canDecide: boolean;
  canSave: boolean;
  canSuggest: boolean;
  planned: PlannedListing[];
  choices: number;
  maybe: number;
  /** Totals of My Choices per currency, e.g. ["ETB 4,500.00"]. */
  totals: { currency: string; totalMinor: number }[];
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Categories in the order customers browse them. */
export const EXPLORE_ORDER: readonly PlanCategory[] = PLAN_CATEGORIES;
export const exploreLabel = (c: PlanCategory) => PLAN_CATEGORY_LABELS[c];

/** Browsing inside the event: the category overview, or one category's listings. */
export const planningExploreHref = (workspaceId: string, category?: PlanCategory) => {
  const links = marketLinks(workspaceMarketBase(workspaceId));
  return category ? links.category(category) : links.explore;
};

/** My Planning (main navigation) for one event, or one category of it to compare. */
export const myPlanningHref = (workspaceId: string, category?: PlanCategory) => `/planning/${workspaceId}${category ? `/${CATEGORY_SLUGS[category]}` : ''}`;

/** Where a recommendation of the checklist is arranged inside its event; null when it is not on the platform. */
export function recommendationHref(workspaceId: string, r: Recommendation): string | null {
  if (r.section) return `/my-events/${workspaceId}/${r.section}`;
  if (!r.category) return null;
  return `${planningExploreHref(workspaceId, r.category)}${r.tag ? `?${new URLSearchParams({ tag: r.tag }).toString()}` : ''}`;
}

/** The event a page belongs to (`/my-events/<id>/…`, `/planning/<id>/…`), or null elsewhere. */
export function eventIdInPath(pathname: string): string | null {
  const [, area, id = ''] = pathname.split('/');
  return (area === 'my-events' || area === 'planning') && UUID_RE.test(id) ? id : null;
}

/** The event the signed-in person last changed something in; a new, untouched event counts from its creation. */
export function lastPlannedEvent<T extends { createdAt: string; lastPlannedAt?: string | null | undefined }>(events: readonly T[]): T | null {
  const at = (e: T) => Date.parse(e.lastPlannedAt ?? e.createdAt);
  return events.reduce<T | null>((best, e) => (best === null || at(e) > at(best) ? e : best), null);
}

export function plannedListings(items: readonly PlanItem[]): PlannedListing[] {
  return items
    .filter((i): i is PlanItem & { href: string } => i.href !== null)
    .map((i) => ({
      id: i.id,
      href: i.href,
      status: i.status,
      version: i.version,
      booked: i.booking?.status === 'CONFIRMED',
      bookingLabel: i.booking?.status === 'CONFIRMED' ? i.booking.label : null,
      packageId: i.vendor?.packageId ?? null,
      ...i.flight,
    }));
}

export function planningTotals(budget: BudgetSummaryDto) {
  return budget.selected.filter((t) => t.totalMinor > 0).map((t) => ({ currency: t.currency, totalMinor: t.totalMinor }));
}

// ── Back navigation (sessionStorage: per tab, never sent anywhere) ────────────────────────────

const TRAIL_KEY = 'ep_trail';
const SCROLL_KEY = 'ep_scroll';
const RESTORE_KEY = 'ep_restore';
const MAX_TRAIL = 40;
const MAX_SCROLLS = 60;

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function readJson<T>(key: string, fallback: T, valid: (v: unknown) => v is T): T {
  try {
    const v: unknown = JSON.parse(storage()?.getItem(key) ?? 'null');
    return valid(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isScrollMap = (v: unknown): v is Record<string, number> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'number');

/** Only same-site paths inside this event's browsing are ever kept (never an open redirect). */
export const isBrowsePath = (url: string, base: MarketBase) => url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`);

/**
 * Records a page in this tab's browsing trail and returns the page "Back" should open: the one
 * before it, or null at the start of the trail. Coming back to the previous page pops the trail, so
 * the browser's own Back button and ours agree.
 */
export function visitBrowsePage(url: string, base: MarketBase): string | null {
  const trail = readJson(TRAIL_KEY, [], isStringArray).filter((u) => isBrowsePath(u, base));
  if (trail.at(-1) !== url) {
    if (trail.at(-2) === url) trail.pop();
    else trail.push(url);
  }
  while (trail.length > MAX_TRAIL) trail.shift();
  storage()?.setItem(TRAIL_KEY, JSON.stringify(trail));
  return trail.at(-2) ?? null;
}

export function previousBrowsePage(url: string, base: MarketBase): string | null {
  const trail = readJson(TRAIL_KEY, [], isStringArray).filter((u) => isBrowsePath(u, base));
  const at = trail.lastIndexOf(url);
  return at > 0 ? trail[at - 1]! : null;
}

export function rememberScroll(url: string, y: number): void {
  const map = readJson(SCROLL_KEY, {}, isScrollMap);
  delete map[url];
  map[url] = Math.max(0, Math.round(y));
  const keys = Object.keys(map);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_SCROLLS))) delete map[k];
  storage()?.setItem(SCROLL_KEY, JSON.stringify(map));
}

export const savedScroll = (url: string): number | null => readJson(SCROLL_KEY, {}, isScrollMap)[url] ?? null;

/** Marks a page to be shown at its remembered scroll position when it next opens. */
export function requestRestore(url: string): void {
  storage()?.setItem(RESTORE_KEY, url);
}

/** The scroll position to restore on this page, once (after our Back or the browser's). */
export function takeRestore(url: string, popped: boolean): number | null {
  const s = storage();
  const wanted = s?.getItem(RESTORE_KEY) === url;
  if (wanted) s?.removeItem(RESTORE_KEY);
  return wanted || popped ? savedScroll(url) : null;
}
