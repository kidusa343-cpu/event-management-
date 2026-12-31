import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { vendorSummary, venueSummary } from '../helpers';

/** The marketplace views are server components: render what they resolve to, with the API stubbed. */
const api = vi.hoisted(() => ({
  getVendorCategories: vi.fn(),
  getDestinations: vi.fn(),
  searchVendors: vi.fn(),
  searchVenues: vi.fn(),
  getCurrentUser: vi.fn(),
  getSelections: vi.fn(),
  getFlightService: vi.fn(),
}));
vi.mock('@/lib/server-api', () => api);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/explore',
  useSearchParams: () => new URLSearchParams(),
}));

import { ExploreHome } from '@/components/market/ExploreHome';
import { VendorCategoryView } from '@/components/market/VendorCategoryView';
import { VenuesView } from '@/components/market/VenuesView';

const page = <T,>(data: T[]) => ({ data, meta: { total: data.length } });
const BASE = '/my-events/7c9e6679-7425-40de-944b-e07fc1f90ae7/explore';

beforeEach(() => {
  vi.clearAllMocks();
  api.getVendorCategories.mockResolvedValue([
    { category: 'FOOD_CATERING', vendorCount: 3, coverImage: { url: '/vendors/a/1.jpg', alt: '', credit: null } },
    { category: 'TRANSPORTATION', vendorCount: 1, coverImage: null },
  ]);
  api.getDestinations.mockResolvedValue([{ country: 'Austria', cities: ['Vienna'] }, { country: 'Ethiopia', cities: ['Addis Ababa'] }]);
  api.getFlightService.mockResolvedValue({ available: true, airline: 'Ethiopian Airlines', sample: true, discountPercent: 10 });
  api.searchVendors.mockResolvedValue(page([vendorSummary(1), vendorSummary(2, { featured: false })]));
  api.searchVenues.mockResolvedValue(page([venueSummary(1), { ...venueSummary(2), category: 'GARDEN' }]));
});

/** The live website: the airline is not connected there. Or its service does not answer at all. */
const NO_FLIGHTS = [{ available: false, airline: 'Ethiopian Airlines', sample: false, discountPercent: 0 }, null];

const hrefs = (el: HTMLElement) => within(el).getAllByRole('link').map((a) => a.getAttribute('href'));

describe('MKT-UI market views', () => {
  it('MKT-UI-01 Explore inside an event starts with the ten category cards and the airline, every link staying in the event', async () => {
    render(await ExploreHome({ base: BASE, eventName: 'Our wedding' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('What would you like to plan?');
    expect(screen.getByText('Explore for Our wedding')).toBeInTheDocument();
    const tiles = screen.getByTestId('explore-categories');
    expect(within(tiles).getAllByRole('link')).toHaveLength(11);
    expect(hrefs(tiles).every((h) => h!.startsWith(BASE))).toBe(true);
    expect(within(tiles).getByText('3 vendors')).toBeInTheDocument();
    expect(within(tiles).getByText('2 vendors')).toBeInTheDocument(); // one and the airline: MKT-UI-08
    expect(screen.queryByText('Everything your event needs, in one place')).not.toBeInTheDocument();
  });

  it('MKT-UI-02 the public Explore keeps its hero and public links', async () => {
    render(await ExploreHome({}));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Everything your event needs, in one place');
    expect(screen.getByText(/5 vendors across nine categories/)).toBeInTheDocument();
    expect(hrefs(screen.getByTestId('explore-categories'))).toContain('/venues');
  });

  it('MKT-UI-03 a vendor category inside an event drops the category rail and links within the event', async () => {
    render(await VendorCategoryView({ category: 'FOOD_CATERING', params: {}, base: BASE }));
    expect(screen.queryByRole('navigation', { name: 'Explore categories' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /2 food & catering vendors/i })).toBeInTheDocument();
    const vendorLinks = screen.getAllByRole('link').map((a) => a.getAttribute('href')).filter((h) => h?.includes('vendor-1'));
    expect(vendorLinks.length).toBeGreaterThan(0);
    expect(vendorLinks.every((h) => h!.startsWith(`${BASE}/vendor/vendor-1`))).toBe(true);
  });

  it('MKT-UI-04 category filters search, report results and invalid filters', async () => {
    api.searchVendors.mockResolvedValueOnce(page([vendorSummary(1)])).mockResolvedValueOnce(page([]));
    render(await VendorCategoryView({ category: 'FOOD_CATERING', params: { location: 'Adama', tag: 'cuisine:ethiopian', date: '2027-03-01' } }));
    expect(api.searchVendors).toHaveBeenLastCalledWith(expect.objectContaining({ location: 'Adama', date: '2027-03-01' }));
    expect(screen.getByRole('heading', { name: /0 vendors serving “Adama”/ })).toBeInTheDocument();
    for (const clear of screen.getAllByRole('link', { name: 'Clear filters' })) expect(clear).toHaveAttribute('href', '/explore/food-catering');
    expect(screen.getByRole('navigation', { name: 'Explore categories' })).toBeInTheDocument();

    render(await VendorCategoryView({ category: 'FOOD_CATERING', params: { tag: 'nonsense:yes' } }));
    expect(screen.getByRole('alert')).toHaveTextContent('Some filters were not valid and were ignored.');
  });

  it('MKT-UI-05 the venue collection: settings tiles, collection and search inside an event', async () => {
    render(await VenuesView({ params: {}, base: BASE }));
    expect(screen.getByRole('heading', { name: '2 remarkable spaces' })).toBeInTheDocument();
    const settings = screen.getByRole('heading', { name: /Every kind of occasion/ }).closest('section')!;
    expect(hrefs(settings).every((h) => h!.startsWith(`${BASE}/venues?category=`))).toBe(true);
    expect(screen.getByRole('link', { name: 'Venue 1' })).toHaveAttribute('href', `${BASE}/venues/venue-1`);
  });

  it('MKT-UI-06 venue search shows results or an empty state, and flags invalid filters', async () => {
    api.searchVenues.mockResolvedValueOnce(page([venueSummary(1)])).mockResolvedValueOnce(page([venueSummary(1)])).mockResolvedValueOnce(page([]));
    const { unmount } = render(await VenuesView({ params: { location: 'Vienna', eventType: 'WEDDING' } }));
    expect(screen.getByRole('heading', { name: /0 venues for a wedding in “Vienna”/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Clear filters' })).toHaveAttribute('href', '/venues');
    unmount();
    render(await VenuesView({ params: { guests: 'lots' } }));
    expect(screen.getByRole('alert')).toHaveTextContent('Some search filters were not valid');
  });

  it('MKT-UI-08 Ethiopian Airlines has its own tile in the Explore grid, beside the venues, like every category', async () => {
    for (const [props, href] of [[{}, '/flights'], [{ base: BASE, eventName: 'Our wedding' }, `${BASE}/flights`]] as const) {
      const { unmount } = render(await ExploreHome(props));
      const tiles = within(screen.getByTestId('explore-categories')).getAllByRole('link');
      expect(tiles).toHaveLength(11);
      expect(tiles[0]).toHaveTextContent(/^Venues/);
      expect(tiles[1]).toHaveTextContent(/^Ethiopian Airlines.*1 vendor$/);
      expect(tiles[3]).toHaveTextContent(/^Transportation.*2 vendors$/); // it counts among them, as on their page
      expect(tiles[1]).toHaveAttribute('href', href);
      expect(tiles[1]!.querySelector('img')!.getAttribute('src')).toContain('ethiopian-airlines');
      // It is one of the vendors in the moving showcase too, and not a strip of its own kind any more.
      expect(within(screen.getByRole('region', { name: 'Featured vendors' })).getAllByText('Ethiopian Airlines').length).toBeGreaterThan(0);
      expect(screen.queryByRole('complementary', { name: 'Flights' })).toBeNull();
      unmount();
    }
  });

  it('MKT-UI-08b the tile is there on the live website too, where its flights cannot be booked yet', async () => {
    for (const service of NO_FLIGHTS) {
      api.getFlightService.mockResolvedValue(service);
      const { container, unmount } = render(await ExploreHome({}));
      const tiles = within(screen.getByTestId('explore-categories')).getAllByRole('link');
      expect(tiles).toHaveLength(11);
      expect(tiles[1]).toHaveTextContent(/^Ethiopian Airlines.*1 vendor$/);
      expect(tiles[1]).toHaveAttribute('href', '/flights');
      expect(tiles[3]).toHaveTextContent(/^Transportation.*2 vendors$/);
      expect(screen.getByText('Eleven ways to plan')).toBeInTheDocument();
      expect(within(screen.getByRole('region', { name: 'Featured vendors' })).getAllByText('Ethiopian Airlines').length).toBeGreaterThan(0);
      expect(container.textContent).not.toMatch(/sample|search flights|fares by/i); // nothing it cannot do
      unmount();
    }
  });

  const everyVendor = (heading: string) => within(screen.getByRole('heading', { name: heading }).closest('section')!).getAllByRole('article');

  it('MKT-UI-09 Ethiopian Airlines has a card among the transportation vendors, made like theirs, and it is the only airline', async () => {
    for (const [base, href] of [['', '/flights'], [BASE, `${BASE}/flights`]] as const) {
      const { unmount } = render(await VendorCategoryView({ category: 'TRANSPORTATION', params: {}, base }));
      const [airline, vendor, ...more] = everyVendor('3 transportation vendors');
      expect(more).toHaveLength(1);
      expect(airline).toHaveTextContent('Ethiopian Airlines');
      expect(within(airline!).getByRole('link')).toHaveAttribute('href', href);
      // The same parts in the same places as on the card of any vendor.
      for (const part of ['.venue-card__image', '.venue-card__country', '.venue-card__price', '.venue-card__title', '.verification-badge', '.venue-card__tagline', '.venue-card__meta', '.venue-card__rating', '.venue-card__cta']) {
        expect(vendor!.querySelector(part), part).not.toBeNull();
        expect(airline!.querySelector(part), part).not.toBeNull();
      }
      expect(airline!.querySelector('.venue-card__country')).toHaveTextContent('Ethiopia');
      expect(airline!.querySelector('.venue-card__cta')).toHaveTextContent('View vendor');
      expect(airline!.querySelector('.venue-card__price')).toHaveTextContent('Sample flights for testing'); // no made-up price is advertised
      expect(airline).toHaveTextContent('Not yet verified'); // what is true of it, and nothing more
      expect(airline).toHaveTextContent('No reviews yet');
      expect(airline!.textContent).not.toMatch(/\$|USD|from \d/i);
      expect(within(screen.getByRole('region', { name: 'Transportation vendors' })).getAllByText('Ethiopian Airlines').length).toBeGreaterThan(0);
      expect(screen.queryByRole('complementary', { name: 'Flights' })).toBeNull();
      unmount();
    }
    render(await VendorCategoryView({ category: 'FOOD_CATERING', params: {} }));
    expect(screen.queryByRole('heading', { name: 'Ethiopian Airlines' })).toBeNull(); // no card there, only the way to it in the bar
  });

  it('MKT-UI-09b the card is there on the live website too, and says that its flights cannot be booked yet', async () => {
    for (const service of NO_FLIGHTS) {
      api.getFlightService.mockResolvedValue(service);
      const { container, unmount } = render(await VendorCategoryView({ category: 'TRANSPORTATION', params: {} }));
      const [airline, ...others] = everyVendor('3 transportation vendors');
      expect(others).toHaveLength(2);
      expect(airline).toHaveTextContent('Ethiopian Airlines');
      expect(within(airline!).getByRole('link')).toHaveAttribute('href', '/flights');
      expect(airline!.querySelector('.venue-card__price')).toHaveTextContent('Booking not available yet');
      expect(within(screen.getByRole('region', { name: 'Transportation vendors' })).getAllByText('Ethiopian Airlines').length).toBeGreaterThan(0);
      expect(container.textContent).not.toMatch(/sample|search flights|fares by/i);
      unmount();
      // In a search where it is at home as well; elsewhere there is no flight to offer, so no strip promises one.
      const { unmount: close } = render(await VendorCategoryView({ category: 'TRANSPORTATION', params: { country: 'Ethiopia' } }));
      expect(everyVendor('3 vendors in Ethiopia')[0]).toHaveTextContent('Ethiopian Airlines');
      close();
      const { unmount: leave } = render(await VendorCategoryView({ category: 'TRANSPORTATION', params: { country: 'Austria' } }));
      expect(screen.queryByRole('complementary', { name: 'Flights' })).toBeNull();
      leave();
    }
  });

  it('MKT-UI-10 a search finds the airline where it is at home; elsewhere a strip offers the flight there', async () => {
    const strip = () => screen.queryByRole('complementary', { name: 'Flights' });
    for (const [params, heading] of [
      [{ country: 'Ethiopia' }, '3 vendors in Ethiopia'],
      [{ country: 'Ethiopia', city: 'Addis Ababa' }, '3 vendors in Addis Ababa, Ethiopia'],
      [{ sort: 'rating' }, '3 vendors'],
    ] as const) {
      const { unmount } = render(await VendorCategoryView({ category: 'TRANSPORTATION', params }));
      expect(everyVendor(heading)[0]).toHaveTextContent('Ethiopian Airlines');
      expect(strip()).toBeNull();
      unmount();
    }
    for (const [params, heading] of [[{ country: 'Austria' }, '2 vendors in Austria'], [{ country: 'Ethiopia', guests: '4' }, '2 vendors in Ethiopia']] as const) {
      const { unmount } = render(await VendorCategoryView({ category: 'TRANSPORTATION', params }));
      expect(everyVendor(heading)).toHaveLength(2);
      expect(within(strip()!).getByRole('link', { name: 'Search flights' })).toHaveAttribute('href', '/flights');
      unmount();
    }
  });

  it('MKT-UI-11 the airline is there even before any other transportation vendor is', async () => {
    api.searchVendors.mockResolvedValue(page([]));
    render(await VendorCategoryView({ category: 'TRANSPORTATION', params: {} }));
    expect(everyVendor('1 transportation vendor')).toHaveLength(1);
  });

  it('MKT-UI-12 the bar of categories leads to the airline from every category, whether or not it can be booked yet', async () => {
    const bar = () => within(screen.getByRole('navigation', { name: 'Explore categories' })).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')]);
    for (const service of [{ available: true, airline: 'Ethiopian Airlines', sample: true, discountPercent: 10 }, ...NO_FLIGHTS]) {
      api.getFlightService.mockResolvedValue(service);
      for (const category of ['FOOD_CATERING', 'TRANSPORTATION'] as const) {
        const { unmount } = render(await VendorCategoryView({ category, params: {} }));
        expect(bar()).toHaveLength(11);
        expect(bar().slice(0, 2)).toEqual([['Venues', '/venues'], ['Ethiopian Airlines', '/flights']]);
        unmount();
      }
    }
  });

  it('MKT-UI-07 empty collections say so', async () => {
    api.searchVenues.mockResolvedValue(page([]));
    api.searchVendors.mockResolvedValue(page([]));
    const { unmount } = render(await VenuesView({ params: {} }));
    expect(screen.getByText('No venues are published yet.')).toBeInTheDocument();
    unmount();
    render(await VendorCategoryView({ category: 'FOOD_CATERING', params: {} })); // Transportation has the airline: MKT-UI-11
    expect(screen.getByText(/^No food & catering vendors are listed yet\.$/)).toBeInTheDocument();
  });
});
