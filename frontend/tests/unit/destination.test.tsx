import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleUser, vendorSummary, venueSummary } from '../helpers';

/** Choosing where to go: one optional filter on every marketplace page, and the country on every card. */
const api = vi.hoisted(() => ({ getVendorCategories: vi.fn(), searchVendors: vi.fn(), searchVenues: vi.fn(), getDestinations: vi.fn(), getFlightService: vi.fn(async () => null), getCurrentUser: vi.fn(), getSelections: vi.fn() }));
const nav = vi.hoisted(() => ({ pathname: '/explore' }));
vi.mock('@/lib/server-api', () => api);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));

import { DestinationFilter } from '@/components/DestinationFilter';
import { SiteHeader } from '@/components/SiteHeader';
import { ShowcaseCarousel } from '@/components/ShowcaseCarousel';
import { VendorCard } from '@/components/VendorCard';
import { VenueCard } from '@/components/VenueCard';
import { VenueCarousel } from '@/components/VenueCarousel';
import { ExploreHome } from '@/components/market/ExploreHome';
import { VendorCategoryView } from '@/components/market/VendorCategoryView';
import { VenuesView } from '@/components/market/VenuesView';
import { destinationLabel, readDestination, withDestination } from '@/lib/destination';
import { vendorShowcaseItem } from '@/lib/vendor-items';

const PLACES = [
  { country: 'Ethiopia', cities: ['Addis Ababa'] },
  { country: 'France', cities: ['Paris'] },
  { country: 'Italy', cities: ['Milan', 'Rome'] },
];
const page = <T,>(data: T[]) => ({ data, page: { nextCursor: null, limit: 50 } });
const BASE = '/my-events/7c9e6679-7425-40de-944b-e07fc1f90ae7/explore';
const options = (label: string) => within(screen.getByLabelText(label)).getAllByRole('option').map((o) => o.textContent);
const hrefs = (el: HTMLElement) => within(el).getAllByRole('link').map((a) => a.getAttribute('href'));

beforeEach(() => {
  vi.clearAllMocks();
  nav.pathname = '/explore';
  api.getDestinations.mockResolvedValue(PLACES);
  api.getVendorCategories.mockImplementation((d?: { country?: string }) => Promise.resolve([
    { category: 'FOOD_CATERING', vendorCount: d?.country ? 2 : 9, coverImage: { url: '/vendors/a/1.jpg', alt: '', credit: null } },
    { category: 'TRANSPORTATION', vendorCount: d?.country ? 0 : 5, coverImage: d?.country ? null : { url: '/vendors/b/1.jpg', alt: '', credit: null } },
  ]));
  api.searchVendors.mockResolvedValue(page([vendorSummary(1), vendorSummary(2, { featured: false })]));
  api.searchVenues.mockResolvedValue(page([venueSummary(1), { ...venueSummary(2), category: 'GARDEN' }]));
});

describe('DST-LIB reading and carrying a destination', () => {
  it('is optional, written one way, and drops a city that belongs to another country', () => {
    expect(readDestination({}, PLACES)).toEqual({});
    expect(readDestination({ country: '', city: ' ' }, PLACES)).toEqual({});
    expect(readDestination({ country: 'italy', city: 'milano' }, PLACES)).toEqual({ country: 'Italy', city: 'Milan' });
    expect(readDestination({ country: 'France', city: 'Milan' }, PLACES)).toEqual({ country: 'France' });
    // A vendor may serve a city nobody is based in.
    expect(readDestination({ country: 'Italy', city: 'Como' }, PLACES)).toEqual({ country: 'Italy', city: 'Como' });
    expect(readDestination({ country: ['Italy', 'France'], city: 'x'.repeat(200) }, PLACES)).toEqual({});
  });

  it('names it and puts it on links', () => {
    expect(destinationLabel({})).toBeNull();
    expect(destinationLabel({ country: 'Italy' })).toBe('Italy');
    expect(destinationLabel({ country: 'Italy', city: 'Milan' })).toBe('Milan, Italy');
    expect(withDestination('/venues', {})).toBe('/venues');
    expect(withDestination('/venues?category=LOFT', { country: 'United Kingdom' })).toBe('/venues?category=LOFT&country=United+Kingdom');
  });
});

describe('DST-UI the destination filter', () => {
  it('starts with everywhere; the cities follow the country', async () => {
    const user = userEvent.setup();
    render(<DestinationFilter destinations={PLACES} value={{}} action="/venues" />);
    const form = screen.getByRole('search', { name: 'Choose a destination' });
    expect(form).toHaveAttribute('action', '/venues');
    expect(options('Country')).toEqual(['Anywhere', 'Ethiopia', 'France', 'Italy']);
    expect(screen.getByLabelText('City')).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Show everywhere' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Country'), 'Italy');
    expect(options('City')).toEqual(['All cities', 'Milan', 'Rome']);
    await user.selectOptions(screen.getByLabelText('City'), 'Milan');
    expect(Object.fromEntries(new FormData(form as HTMLFormElement))).toEqual({ country: 'Italy', city: 'Milan' });
    // Another country never keeps the first one's city.
    await user.selectOptions(screen.getByLabelText('Country'), 'France');
    expect(options('City')).toEqual(['All cities', 'Paris']);
    expect(screen.getByLabelText('City')).toHaveValue('');
  });

  it('keeps the other filters, shows what is chosen, and leads back to everywhere', () => {
    render(<DestinationFilter destinations={PLACES} value={{ country: 'Italy', city: 'Milan' }} action="/explore/food-catering" keep={[['date', '2027-05-01'], ['tag', 'cuisine:italian'], ['tag', 'service:buffet']]} />);
    const form = screen.getByRole('search', { name: 'Choose a destination' });
    expect([...new FormData(form as HTMLFormElement)]).toEqual([['date', '2027-05-01'], ['tag', 'cuisine:italian'], ['tag', 'service:buffet'], ['country', 'Italy'], ['city', 'Milan']]);
    expect(screen.getByText('Milan, Italy')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show everywhere' })).toHaveAttribute('href', '/explore/food-catering?date=2027-05-01&tag=cuisine%3Aitalian&tag=service%3Abuffet');
  });

  it('works without JavaScript, also for a place that is not on the list', () => {
    const html = renderToStaticMarkup(<DestinationFilter destinations={PLACES} value={{ country: 'Iceland', city: 'Vik' }} action="/venues" />);
    expect(html).toContain('<option value="Iceland" selected="">Iceland</option>');
    expect(html).toContain('<option value="Vik" selected="">Vik</option>');
  });
});

describe('DST-UI marketplace pages with a destination', () => {
  it('without one, everything is asked for exactly as before', async () => {
    render(await VenuesView({ params: {} }));
    expect(api.searchVenues.mock.calls).toEqual([[{ featured: 'true', limit: '12' }], [{ limit: '50' }]]);
    expect(screen.getByRole('heading', { name: '2 remarkable spaces' })).toBeInTheDocument();
    expect(screen.getByRole('search', { name: 'Choose a destination' })).toBeInTheDocument();
  });

  it('venues: the whole page is about the destination, and it survives a category or a search', async () => {
    const { container } = render(await VenuesView({ params: { country: 'Italy', city: 'Milan', guests: '80' } }));
    expect(api.searchVenues).toHaveBeenCalledWith({ country: 'Italy', city: 'Milan', guests: '80', limit: '50' });
    expect(api.searchVenues).toHaveBeenCalledWith({ country: 'Italy', city: 'Milan', limit: '50' });
    expect(screen.getByRole('heading', { name: '2 venues in Milan, Italy' })).toBeInTheDocument();
    expect(hrefs(screen.getByRole('navigation', { name: 'Browse by category' }))).toContain('/venues?category=LOFT&country=Italy&city=Milan');
    const search = screen.getByRole('search', { name: 'Search venues' });
    expect(Object.fromEntries(new FormData(search as HTMLFormElement))).toMatchObject({ country: 'Italy', city: 'Milan', guests: '80' });
    expect(container.querySelector('form.destination input[name="guests"]')).toHaveValue('80');
  });

  it('venues: an empty destination says so and still opens with the platform’s own photos', async () => {
    api.searchVenues.mockImplementation((q: { country?: string }) => Promise.resolve(page(q.country ? [] : [venueSummary(1)])));
    render(await VenuesView({ params: { country: 'France' } }));
    expect(screen.getByRole('heading', { name: '0 venues in France' })).toBeInTheDocument();
    expect(screen.getByText(/No venues in France match yet/)).toBeInTheDocument();
    expect(screen.queryByText('No venues are published yet.')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Venue 1' })).toBeInTheDocument();
  });

  it('vendors: every category takes the destination the same way', async () => {
    render(await VendorCategoryView({ category: 'PHOTOGRAPHY_MEDIA', params: { country: 'Italy' }, base: BASE }));
    expect(api.searchVendors).toHaveBeenCalledWith(expect.objectContaining({ category: 'PHOTOGRAPHY_MEDIA', country: 'Italy', limit: '50' }));
    expect(screen.getByRole('heading', { name: '2 vendors in Italy' })).toBeInTheDocument();
    expect(screen.getByRole('search', { name: 'Choose a destination' })).toHaveAttribute('action', `${BASE}/photography-media`);
    const filters = screen.getByRole('search', { name: /^Filter/ });
    expect(new FormData(filters as HTMLFormElement).get('country')).toBe('Italy');
  });

  it('vendors: the rail keeps the destination, and an empty category says so', async () => {
    api.searchVendors.mockImplementation((q: { country?: string }) => Promise.resolve(page(q.country ? [] : [vendorSummary(1)])));
    render(await VendorCategoryView({ category: 'FOOD_CATERING', params: { country: 'France', city: 'Paris' } }));
    expect(hrefs(screen.getByRole('navigation', { name: 'Explore categories' }))).toEqual(expect.arrayContaining(['/venues?country=France&city=Paris', '/explore/transportation?country=France&city=Paris']));
    expect(screen.getByText(/No vendors in Paris, France match yet/)).toBeInTheDocument();
    expect(screen.queryByText(/vendors are listed yet/)).not.toBeInTheDocument();
  });

  it('Explore: tiles count and open what the destination has; without one nothing changes', async () => {
    const { unmount } = render(await ExploreHome({}));
    expect(api.getVendorCategories.mock.calls).toEqual([[]]);
    expect(hrefs(screen.getByTestId('explore-categories'))).toContain('/explore/food-catering');
    expect(screen.getByText('15 vendors across nine categories, plus the venue collection.')).toBeInTheDocument(); // 9, 5 and the airline
    unmount();

    render(await ExploreHome({ params: { country: 'Italy' } }));
    const tiles = screen.getByTestId('explore-categories');
    expect(hrefs(tiles)).toEqual(expect.arrayContaining(['/venues?country=Italy', '/explore/food-catering?country=Italy']));
    expect(within(tiles).getByText('2 vendors')).toBeInTheDocument();
    expect(within(tiles).getByText('0 vendors')).toBeInTheDocument();
    expect(screen.getByText('2 vendors in Italy across nine categories, plus the venue collection.')).toBeInTheDocument();
    // A category without vendors there keeps its usual photo; the fourth is the airline's plane.
    expect(tiles.querySelectorAll('img')).toHaveLength(4);
    expect(api.searchVendors).toHaveBeenLastCalledWith({ country: 'Italy', limit: '24' });
  });

  it('says that the cheapest-first order holds within each currency, when there are several', async () => {
    api.searchVendors.mockResolvedValue(page([vendorSummary(1, { currency: 'ETB' }), vendorSummary(2, { currency: 'EUR' }), vendorSummary(3, { currency: 'EUR' })]));
    const { unmount } = render(await VendorCategoryView({ category: 'FOOD_CATERING', params: { sort: 'price' } }));
    expect(screen.getByText('Lowest price first within each currency: ETB, EUR')).toBeInTheDocument();
    unmount();
    api.searchVendors.mockResolvedValue(page([vendorSummary(1, { currency: 'EUR' })]));
    render(await VendorCategoryView({ category: 'FOOD_CATERING', params: { sort: 'price' } }));
    expect(screen.queryByText(/within each currency/)).toBeNull();
  });

  it('Explore inside an event stays in the event', async () => {
    render(await ExploreHome({ base: BASE, eventName: 'Our wedding', params: { country: 'Italy' } }));
    expect(screen.getByRole('search', { name: 'Choose a destination' })).toHaveAttribute('action', BASE);
    const [venues, airline, ...others] = hrefs(screen.getByTestId('explore-categories'));
    expect(airline).toBe(`${BASE}/flights`); // it is at home in one country, and flies to all of them
    expect([venues, ...others].every((h) => h!.startsWith(BASE) && h!.endsWith('?country=Italy'))).toBe(true);
  });
});

describe('DST-UI the country on every card', () => {
  it('opens venue and vendor cards; the city stays beside the category', () => {
    const { container } = render(<><VenueCard venue={venueSummary(1)} /><VendorCard vendor={vendorSummary(1, { country: 'Italy', city: 'Milan' })} /></>);
    const cards = [...container.querySelectorAll('.venue-card')];
    expect(cards.map((c) => c.querySelector('.venue-card__media .venue-card__country')?.textContent)).toEqual(['Austria', 'Italy']);
    expect(cards.map((c) => c.querySelector('.eyebrow')?.textContent)).toEqual(['Ballrooms · Vienna', 'Food & Catering · Milan']);
  });

  it('and both 3D carousels', () => {
    const { container } = render(<><VenueCarousel venues={[venueSummary(1), venueSummary(2)]} /><ShowcaseCarousel label="Vendors" items={[vendorShowcaseItem(vendorSummary(1, { country: 'Norway', city: 'Oslo' }))]} /></>);
    const [venues, vendors] = [...container.querySelectorAll('.carousel')];
    expect(venues!.querySelector('.carousel__country')).toHaveTextContent('Austria');
    expect(vendors!.querySelector('.carousel__country')).toHaveTextContent('Norway');
  });
});

describe('NAV-UI one way into the marketplace', () => {
  it('Explore is the only marketplace link and stays marked on venue and vendor pages', () => {
    for (const pathname of ['/explore', '/venues', '/venues/lumiere-hotel', '/vendors/saba-table-catering', '/flights']) {
      nav.pathname = pathname;
      const { unmount } = render(<SiteHeader user={{ ...sampleUser }} theme="classic" />);
      const links = within(screen.getByRole('navigation', { name: 'Main' }));
      expect(links.queryByRole('link', { name: 'Venues' })).not.toBeInTheDocument();
      expect([pathname, links.getByRole('link', { name: 'Explore' }).getAttribute('aria-current')]).toEqual([pathname, 'page']);
      unmount();
    }
    nav.pathname = '/vendor/dashboard';
    render(<SiteHeader user={{ ...sampleUser }} theme="classic" />);
    expect(screen.getByRole('link', { name: 'Explore' })).not.toHaveAttribute('aria-current');
  });
});
