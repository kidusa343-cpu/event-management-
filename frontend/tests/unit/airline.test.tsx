import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WS_ID } from '../workspace-fixtures';

const api = vi.hoisted(() => ({ getFlightService: vi.fn(), getCurrentUser: vi.fn(), getWorkspaces: vi.fn() }));
vi.mock('@/lib/server-api', () => api);

import { AirlineView } from '@/components/market/AirlineView';

const SERVICE = { available: true, airline: 'Ethiopian Airlines', sample: true, discountPercent: 10 };
const SEARCH = { from: 'ADD', to: 'MXP', departOn: '2027-03-19' };
const event = (id: string, name: string) => ({ id, name, startDate: '2027-03-20', endDate: null });
const view = async (params: Record<string, string | string[]> = {}) => render(await AirlineView({ params }));

beforeEach(() => {
  vi.clearAllMocks();
  api.getFlightService.mockResolvedValue(SERVICE);
  api.getCurrentUser.mockResolvedValue({ id: 'u1' });
  api.getWorkspaces.mockResolvedValue([event(WS_ID, 'Our wedding'), event('99999999-9999-4999-8999-999999999999', 'Team trip')]);
});

describe('AIR-UI Ethiopian Airlines on the marketplace', () => {
  it('AIR-UI-01 introduces the one airline like a vendor, says where it flies and that its flights are samples', async () => {
    const { container } = await view();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ethiopian Airlines');
    expect(within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/explore', '/explore/transportation']);
    expect(container).toHaveTextContent('Sample flight for testing. Not a real offer: no real price, seat or ticket.');
    const places = screen.getByRole('heading', { name: 'Where you can fly' }).closest('section')!;
    for (const [country, city] of [['Italy', 'Milan'], ['France', 'Paris'], ['Norway', 'Oslo']]) {
      const row = within(places).getByText(country!, { selector: 'dt' }).parentElement!;
      expect(row).toHaveTextContent(city!);
    }
    expect(within(places).queryByText('Iceland', { selector: 'dt' })).toBeNull();
    expect(container.textContent).not.toMatch(/\$|USD/);
  });

  it('AIR-UI-02 leads into the event somebody is flying for, and keeps the search they came with', async () => {
    await view({ ...SEARCH, other: 'x', passengers: ['1', '2'] });
    const query = 'from=ADD&to=MXP&departOn=2027-03-19';
    expect(screen.getByRole('link', { name: /Our wedding/ })).toHaveAttribute('href', `/my-events/${WS_ID}/explore/flights?${query}`);
    expect(screen.getByRole('link', { name: /Team trip/ })).toBeInTheDocument();
  });

  it('AIR-UI-03 without an event it starts with one; a visitor signs in first and comes back here', async () => {
    api.getWorkspaces.mockResolvedValue([]);
    const { unmount } = await view();
    expect(screen.getByRole('link', { name: 'Start planning an event' })).toHaveAttribute('href', '/my-events/new');
    unmount();
    api.getCurrentUser.mockResolvedValue(null);
    api.getWorkspaces.mockClear();
    await view();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login?next=%2Fflights');
    expect(api.getWorkspaces).not.toHaveBeenCalled();
  });

  it('AIR-UI-04 is a full vendor page while the airline is not connected, and promises nothing it cannot do', async () => {
    for (const service of [null, { ...SERVICE, available: false, sample: false, discountPercent: 0 }]) {
      api.getFlightService.mockResolvedValueOnce(service);
      const { container, unmount } = await view();
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ethiopian Airlines');
      for (const name of ['About Ethiopian Airlines', 'Where you can fly', 'Reviews']) expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
      expect(screen.getByText(/Milan/)).toBeInTheDocument();
      expect(screen.getByText(/Flight booking is not available yet/)).toBeInTheDocument();
      // No way to a search, no terms of a booking, no tickets to compare and no prices.
      expect(screen.queryByRole('link', { name: /Our wedding|Search flights|Sign in/ })).toBeNull();
      expect(screen.queryByRole('heading', { name: /Booking terms|Which event/ })).toBeNull();
      expect(container.textContent).not.toMatch(/sample|compare the tickets|taxes included|\$|USD/i);
      expect(within(screen.getByRole('complementary')).getByRole('link', { name: 'More transportation' })).toHaveAttribute('href', '/explore/transportation');
      expect(api.getWorkspaces).not.toHaveBeenCalled();
      unmount();
    }
  });

  it('AIR-UI-06 its page has the parts of every vendor page, and claims nothing it has not', async () => {
    const { container } = await view();
    const hero = container.querySelector('.vendor-hero')!;
    expect(hero.querySelector('.verification-badge')).toHaveTextContent('Not yet verified');
    expect(hero).toHaveTextContent('No reviews yet');
    for (const name of ['About Ethiopian Airlines', 'Where you can fly', 'Booking terms', 'Reviews']) expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    const aside = screen.getByRole('complementary', { name: 'About Ethiopian Airlines’s prices' });
    expect(aside).toHaveTextContent('Fares by trip');
    expect(within(aside).getByRole('link', { name: 'More transportation' })).toHaveAttribute('href', '/explore/transportation');
    expect(container.querySelector('.vendor-profile__layout .venue__content')).not.toBeNull();
  });

  it('AIR-UI-05 a connected airline carries no sample label', async () => {
    api.getFlightService.mockResolvedValue({ ...SERVICE, sample: false });
    const { container } = await view();
    expect(container.textContent).not.toMatch(/sample/i);
  });
});
