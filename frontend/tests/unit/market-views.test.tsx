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

const hrefs = (el: HTMLElement) => within(el).getAllByRole('link').map((a) => a.getAttribute('href'));

describe('MKT-UI market views', () => {
  it('MKT-UI-01 Explore inside an event starts with the ten category cards, every link staying in the event', async () => {
    render(await ExploreHome({ base: BASE, eventName: 'Our wedding' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('What would you like to plan?');
    expect(screen.getByText('Explore for Our wedding')).toBeInTheDocument();
    const tiles = screen.getByTestId('explore-categories');
    expect(within(tiles).getAllByRole('link')).toHaveLength(10);
    expect(hrefs(tiles).every((h) => h!.startsWith(BASE))).toBe(true);
    expect(within(tiles).getByText('3 vendors')).toBeInTheDocument();
    expect(within(tiles).getByText('1 vendor')).toBeInTheDocument();
    expect(screen.queryByText('Everything your event needs, in one place')).not.toBeInTheDocument();
  });

  it('MKT-UI-02 the public Explore keeps its hero and public links', async () => {
    render(await ExploreHome({}));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Everything your event needs, in one place');
    expect(screen.getByText(/4 vendors across nine categories/)).toBeInTheDocument();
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

  it('MKT-UI-08 flights are found from Explore and the cars, on the marketplace and inside an event', async () => {
    const link = () => screen.queryByRole('link', { name: 'Search flights' });
    const pages = [
      [() => ExploreHome({ base: BASE, eventName: 'Our wedding' }), `${BASE}/flights`],
      [() => VendorCategoryView({ category: 'TRANSPORTATION', params: {}, base: BASE }), `${BASE}/flights`],
      [() => VendorCategoryView({ category: 'FOOD_CATERING', params: {}, base: BASE }), null],
      [() => ExploreHome({}), '/flights'],
      [() => VendorCategoryView({ category: 'TRANSPORTATION', params: {} }), '/flights'],
      [() => VendorCategoryView({ category: 'FOOD_CATERING', params: {} }), null],
    ] as const;
    for (const [view, href] of pages) {
      const { unmount } = render(await view());
      if (href) expect(link()).toHaveAttribute('href', href);
      else expect(link()).toBeNull();
      unmount();
    }
  });

  it('MKT-UI-09 Ethiopian Airlines has a card among the transportation vendors, the one airline there is', async () => {
    const card = () => screen.queryByRole('link', { name: /Ethiopian Airlines/ });
    for (const [base, href] of [['', '/flights'], [BASE, `${BASE}/flights`]] as const) {
      const { unmount } = render(await VendorCategoryView({ category: 'TRANSPORTATION', params: {}, base }));
      const section = screen.getByRole('heading', { name: '2 transportation vendors and Ethiopian Airlines' }).closest('section')!;
      const cards = within(section).getAllByRole('article');
      expect(cards).toHaveLength(3);
      expect(cards[0]).toHaveTextContent('Ethiopian Airlines');
      expect(within(cards[0]!).getByRole('link')).toHaveAttribute('href', href);
      expect(cards[0]!.querySelector('.venue-card__country')).toHaveTextContent('Ethiopia');
      expect(cards[0]).toHaveTextContent('Sample flights for testing');
      expect(cards[0]!.textContent).not.toMatch(/\$|USD|from \d/i); // a made-up price is never advertised
      unmount();
    }
    const { unmount } = render(await VendorCategoryView({ category: 'FOOD_CATERING', params: {} }));
    expect(card()).toBeNull();
    unmount();
    api.getFlightService.mockResolvedValue({ available: false, airline: 'Ethiopian Airlines', sample: false, discountPercent: 0 });
    render(await VendorCategoryView({ category: 'TRANSPORTATION', params: {} }));
    expect(card()).toBeNull();
    expect(screen.getByRole('heading', { name: '2 transportation vendors' })).toBeInTheDocument();
  });

  it('MKT-UI-07 empty collections say so', async () => {
    api.searchVenues.mockResolvedValue(page([]));
    api.searchVendors.mockResolvedValue(page([]));
    const { unmount } = render(await VenuesView({ params: {} }));
    expect(screen.getByText('No venues are published yet.')).toBeInTheDocument();
    unmount();
    render(await VendorCategoryView({ category: 'TRANSPORTATION', params: {} }));
    expect(screen.getByText('No transportation vendors are listed yet.')).toBeInTheDocument();
  });
});
