import { VENDOR_CATEGORY_INFO, isVendorCategory, type PlanCategory } from '@event-platform/shared';

/**
 * Where marketplace links point. The same pages are shown on the public marketplace (base '') and
 * inside one event's workspace (base `/my-events/<id>/explore`), so browsing, choosing and booking
 * from My Events never leaves the workspace. A base is a plain string so it can be passed to client
 * components.
 */
export type MarketBase = string;

export const workspaceMarketBase = (workspaceId: string): MarketBase => `/my-events/${workspaceId}/explore`;

const enc = encodeURIComponent;

export function marketLinks(base: MarketBase = '') {
  const inWorkspace = base !== '';
  const explore = inWorkspace ? base : '/explore';
  const venues = inWorkspace ? `${base}/venues` : '/venues';
  return {
    inWorkspace,
    explore,
    venues,
    /** Flights are searched inside an event, because one is booked for it; the public page introduces the airline and leads there. */
    flights: inWorkspace ? `${base}/flights` : '/flights',
    venue: (slug: string) => `${venues}/${enc(slug)}`,
    category: (c: PlanCategory) => (isVendorCategory(c) ? `${explore}/${VENDOR_CATEGORY_INFO[c].slug}` : venues),
    vendor: (slug: string) => (inWorkspace ? `${base}/vendor/${enc(slug)}` : `/vendors/${enc(slug)}`),
    option: (vendorSlug: string, optionSlug: string) =>
      inWorkspace ? `${base}/vendor/${enc(vendorSlug)}/${enc(optionSlug)}` : `/vendors/${enc(vendorSlug)}/${enc(optionSlug)}`,
  };
}

export type MarketLinks = ReturnType<typeof marketLinks>;

/**
 * A listing link stored with a plan item (`/venues/<slug>`, `/vendors/<slug>[/<option>]`, or a flight search) as the same
 * page inside the workspace. Anything else is returned unchanged.
 */
export function inWorkspaceHref(href: string, base: MarketBase): string {
  const links = marketLinks(base);
  if (!/^\/(?![/\\])/.test(href)) return links.explore; // only same-site paths are ever linked
  const venue = /^\/venues\/([a-z0-9-]+)$/i.exec(href);
  if (venue) return links.venue(venue[1]!);
  const vendor = /^\/vendors\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/i.exec(href);
  if (vendor) return vendor[2] ? links.option(vendor[1]!, vendor[2]) : links.vendor(vendor[1]!);
  if (href.startsWith('/flights?')) return `${links.flights}${href.slice('/flights'.length)}`;
  return href;
}
