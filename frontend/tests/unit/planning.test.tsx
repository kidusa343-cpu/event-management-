import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowseBar } from '@/components/planning/BrowseBar';
import { PlanningProvider } from '@/components/planning/PlanningContext';
import { VendorBookingPanel } from '@/components/booking/VendorBookingPanel';
import { SupplierAvailability } from '@/components/SupplierAvailability';
import { inWorkspaceHref, marketLinks, workspaceMarketBase } from '@/lib/market-links';
import {
  EXPLORE_ORDER,
  planningExploreHref,
  plannedListings,
  previousBrowsePage,
  rememberScroll,
  requestRestore,
  savedScroll,
  takeRestore,
  visitBrowsePage,
  type PlanningEvent,
} from '@/lib/planning';
import { itemFixture as planItem } from '../workspace-fixtures';
import { requestInit, requestUrl, stubFetch } from '../helpers';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), pathname: '/explore/transportation', search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const WS = '33333333-3333-4333-8333-333333333333';
const BASE = `/my-events/${WS}/explore`;

beforeEach(() => {
  nav.push.mockReset();
  nav.refresh.mockReset();
  nav.pathname = `${BASE}/transportation`;
  nav.search = '';
  window.sessionStorage.clear();
});

const plan: PlanningEvent = {
  id: WS, name: 'Our wedding', base: BASE, canDecide: true, canSave: true, canSuggest: true,
  planned: [], choices: 2, maybe: 1, totals: [{ currency: 'ETB', totalMinor: 450_000 }],
};
const ok = (data: unknown, status = 200) => ({ status, body: { data } });
const body = (mock: ReturnType<typeof stubFetch>, call = 0) => JSON.parse(String(requestInit(mock, call).body)) as Record<string, unknown>;

describe('PLN-LIB browsing inside an event', () => {
  it('PLN-01 lists the ten categories in the customer’s order, all inside the event', () => {
    expect(EXPLORE_ORDER).toEqual([
      'VENUES', 'FOOD_CATERING', 'TRANSPORTATION', 'DECORATION_SETUP', 'PHOTOGRAPHY_MEDIA',
      'RENTALS_EQUIPMENT', 'ACCOMMODATION', 'ENTERTAINMENT', 'ACTIVITIES_EXPERIENCES', 'OTHER_SERVICES',
    ]);
    expect(planningExploreHref(WS)).toBe(BASE);
    expect(planningExploreHref(WS, 'FOOD_CATERING')).toBe(`${BASE}/food-catering`);
    expect(planningExploreHref(WS, 'VENUES')).toBe(`${BASE}/venues`);
  });

  it('PLN-02 the same pages link publicly or inside the event', () => {
    const pub = marketLinks();
    expect([pub.explore, pub.venues, pub.venue('garden-hall'), pub.category('TRANSPORTATION'), pub.vendor('meridian'), pub.option('meridian', 's-class')])
      .toEqual(['/explore', '/venues', '/venues/garden-hall', '/explore/transportation', '/vendors/meridian', '/vendors/meridian/s-class']);
    const inside = marketLinks(workspaceMarketBase(WS));
    expect(inside.inWorkspace).toBe(true);
    expect([inside.explore, inside.venues, inside.venue('garden-hall'), inside.category('TRANSPORTATION'), inside.vendor('meridian'), inside.option('meridian', 's-class')])
      .toEqual([BASE, `${BASE}/venues`, `${BASE}/venues/garden-hall`, `${BASE}/transportation`, `${BASE}/vendor/meridian`, `${BASE}/vendor/meridian/s-class`]);
  });

  it('PLN-03 a plan item’s listing opens inside the event; foreign links never do', () => {
    expect(inWorkspaceHref('/venues/garden-hall', BASE)).toBe(`${BASE}/venues/garden-hall`);
    expect(inWorkspaceHref('/vendors/meridian/s-class', BASE)).toBe(`${BASE}/vendor/meridian/s-class`);
    expect(inWorkspaceHref('/vendors/meridian', BASE)).toBe(`${BASE}/vendor/meridian`);
    for (const bad of ['//evil.example', 'https://evil.example/venues/x', '/\\evil']) expect(inWorkspaceHref(bad, BASE)).toBe(BASE);
  });

  it('PLN-04 the browse trail knows the previous view, and coming back pops it', () => {
    expect(visitBrowsePage(BASE, BASE)).toBeNull();
    expect(visitBrowsePage(`${BASE}/transportation?sort=price`, BASE)).toBe(BASE);
    expect(visitBrowsePage(`${BASE}/vendor/meridian`, BASE)).toBe(`${BASE}/transportation?sort=price`);
    expect(previousBrowsePage(`${BASE}/vendor/meridian`, BASE)).toBe(`${BASE}/transportation?sort=price`);
    // Back (ours or the browser's) lands on the previous view: the trail pops.
    expect(visitBrowsePage(`${BASE}/transportation?sort=price`, BASE)).toBe(BASE);
    expect(previousBrowsePage(`${BASE}/vendor/meridian`, BASE)).toBeNull();
    // Another event's pages or foreign paths are never part of this trail.
    window.sessionStorage.setItem('ep_trail', JSON.stringify(['//evil.example', '/my-events/other/explore']));
    expect(visitBrowsePage(BASE, BASE)).toBeNull();
  });

  it('PLN-05 remembers each view’s scroll position and restores it once, after Back', () => {
    rememberScroll(`${BASE}/transportation`, 900.4);
    expect(savedScroll(`${BASE}/transportation`)).toBe(900);
    expect(takeRestore(`${BASE}/transportation`, false)).toBeNull(); // a fresh visit starts at the top
    requestRestore(`${BASE}/transportation`);
    expect(takeRestore(`${BASE}/transportation`, false)).toBe(900);
    expect(takeRestore(`${BASE}/transportation`, false)).toBeNull();
    expect(takeRestore(`${BASE}/transportation`, true)).toBe(900); // the browser's Back button
    window.sessionStorage.setItem('ep_scroll', 'not json');
    expect(savedScroll(`${BASE}/transportation`)).toBeNull();
  });

  it('PLN-06 planned listings carry their status, booking and package', () => {
    const items = [
      planItem({ id: 'a', href: '/venues/garden-hall', status: 'SELECTED', booking: { id: WS, kind: 'VENUE', status: 'CONFIRMED', totalMinor: 1, currency: 'USD', label: 'Sat 6 Feb 2027 · Dinner', period: 'DINNER' } }),
      planItem({ id: 'b', href: null }),
    ];
    expect(plannedListings(items)).toEqual([{ id: 'a', href: '/venues/garden-hall', status: 'SELECTED', version: items[0]!.version, booked: true, bookingLabel: 'Sat 6 Feb 2027 · Dinner', packageId: items[0]!.vendor?.packageId ?? null }]);
  });
});

describe('PLN-BAR the small browse bar', () => {
  const renderBar = () => render(<PlanningProvider plan={plan}><BrowseBar /></PlanningProvider>);

  it('PLN-07 shows the back arrow, all categories, the event and what is in My Choices, without a My Planning button', () => {
    renderBar();
    const bar = screen.getByRole('navigation', { name: 'Planning Our wedding' });
    expect(within(bar).getByRole('button', { name: 'Back to all categories' })).toBeInTheDocument();
    expect(within(bar).getByRole('link', { name: 'All categories' })).toHaveAttribute('href', BASE);
    const planning = within(bar).getByTestId('browse-planning');
    // Information, not a second My Planning button.
    expect(within(bar).queryByRole('link', { name: /my planning/i })).toBeNull();
    expect(planning).toHaveTextContent('My Choices');
    expect(planning).toHaveTextContent('2');
    expect(planning).toHaveTextContent('ETB 4,500');
    // No big category bar any more.
    expect(within(bar).queryByRole('list')).toBeNull();
  });

  it('PLN-08 Back returns to the exact previous view (its filters) and asks for its scroll position', async () => {
    visitBrowsePage(`${BASE}/transportation?sort=price&tag=type:sedan`, BASE);
    nav.pathname = `${BASE}/vendor/meridian`;
    renderBar();
    const back = await screen.findByRole('button', { name: 'Back' });
    await userEvent.setup().click(back);
    expect(nav.push).toHaveBeenCalledWith(`${BASE}/transportation?sort=price&tag=type:sedan`, { scroll: false });
    expect(window.sessionStorage.getItem('ep_restore')).toBe(`${BASE}/transportation?sort=price&tag=type:sedan`);
  });

  it('PLN-09 with nothing before it, Back opens the category overview; on the overview it returns to the event', async () => {
    const user = userEvent.setup();
    const { unmount } = renderBar();
    await user.click(screen.getByRole('button', { name: 'Back to all categories' }));
    expect(nav.push).toHaveBeenLastCalledWith(BASE);
    unmount();
    window.sessionStorage.clear();
    nav.pathname = BASE;
    renderBar();
    expect(screen.queryByRole('link', { name: 'All categories' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back to Our wedding' }));
    expect(nav.push).toHaveBeenLastCalledWith(`/my-events/${WS}/overview`);
  });
});

const day = (date: string, status = 'AVAILABLE', freePeriods: string[] = []) => ({ date, status, freePeriods });
const transportCalendar = {
  today: '2027-01-10', category: 'TRANSPORTATION', mode: 'DAYS', periods: [], maxDays: 30,
  days: [day('2027-01-10', 'TOO_SOON'), day('2027-01-11', 'CLOSED'), day('2027-01-12'), day('2027-01-13'), day('2027-01-14', 'BOOKED'), day('2027-01-15')],
};
const cateringCalendar = {
  today: '2027-01-10', category: 'FOOD_CATERING', mode: 'PERIOD', periods: ['MORNING', 'LUNCH', 'DINNER', 'FULL_PACKAGE'], maxDays: null,
  days: [day('2027-01-12', 'PARTLY_BOOKED', ['MORNING', 'DINNER']), day('2027-01-13', 'BOOKED')],
};
const selection = { packageId: '88888888-8888-4888-8888-888888888888', quantities: { days: 2 }, extras: [] };
const vendorBooked = (o: Record<string, unknown> = {}) => ({
  id: '55555555-5555-4555-8555-555555555555', status: 'CONFIRMED', category: 'TRANSPORTATION',
  vendor: { slug: 'meridian-chauffeurs', name: 'Meridian Chauffeurs' }, option: { slug: 'mercedes-s-class', name: 'Mercedes S-Class', subtitle: 'Sedan' },
  packageName: 'Full day', period: null, startDate: '2027-01-12', endDate: '2027-01-13', currency: 'ETB', lines: [], totalMinor: 2_400_000,
  confirmedAt: '2027-01-10T10:00:00.000Z', workspaceId: null, planItemId: null, ...o,
});
const cell = (label: RegExp | string) => screen.getByRole('gridcell', { name: label });

describe('VND-UI vendor booking with the availability calendar', () => {
  const panel = (props: Partial<Parameters<typeof VendorBookingPanel>[0]> = {}) => (
    <VendorBookingPanel vendorSlug="meridian-chauffeurs" optionSlug="mercedes-s-class" optionName="Mercedes S-Class" packageName="Full day" category="TRANSPORTATION"
      currency="ETB" selection={selection} totalMinor={2_400_000} onDays={vi.fn()} {...props} />
  );

  it('VND-UI-00 opens on the first month with an open date, not on a month nothing can be booked in', async () => {
    stubFetch(ok({ ...transportCalendar, today: '2027-01-28', days: [day('2027-01-28', 'TOO_SOON'), day('2027-01-31', 'BOOKED'), day('2027-02-03', 'AVAILABLE')] }));
    render(panel());
    expect(await screen.findByText('February 2027')).toBeInTheDocument();
    expect(cell(/Wed 3 Feb 2027 — Available/)).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeEnabled();
  });

  it('VND-UI-01 shows every date’s availability before one is chosen; unavailable dates cannot be picked', async () => {
    const fetchMock = stubFetch(ok(transportCalendar));
    render(panel());
    expect(await screen.findByText('January 2027')).toBeInTheDocument();
    expect(requestUrl(fetchMock)).toBe('/api/v1/vendors/meridian-chauffeurs/options/mercedes-s-class/availability');
    expect(cell(/Tue 12 Jan 2027 — Available/)).toBeEnabled();
    expect(cell(/Tue 12 Jan 2027/)).toHaveAttribute('data-status', 'AVAILABLE');
    expect(cell(/Thu 14 Jan 2027 — Fully booked/)).toBeDisabled();
    expect(cell(/Mon 11 Jan 2027 — Closed/)).toBeDisabled();
    expect(cell(/Sun 10 Jan 2027 — Not bookable yet/)).toBeDisabled();
    expect(cell(/Fri 1 Jan 2027 — Past/)).toBeDisabled();
    expect(screen.getByRole('list', { name: 'Calendar key' })).toHaveTextContent(/Available.*Partly booked.*Booked.*Closed.*Not bookable.*Your choice/);
    expect(screen.queryByLabelText(/time/i)).toBeNull();
  });

  it('VND-UI-02 a vehicle is hired by whole days picked on the calendar; a run cannot cross a booked day', async () => {
    stubFetch(ok(transportCalendar));
    const onDays = vi.fn();
    const user = userEvent.setup();
    render(panel({ onDays }));
    await user.click(await screen.findByRole('gridcell', { name: /Tue 12 Jan 2027/ }));
    expect(cell(/Tue 12 Jan 2027/)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('vendor-booking-when')).toHaveTextContent('Tue 12 Jan 2027 (1 day)'); // one day at least
    expect(cell(/Fri 15 Jan 2027/)).toBeDisabled(); // would include the booked 14th
    await user.click(cell(/Wed 13 Jan 2027/));
    expect(onDays).toHaveBeenLastCalledWith(2);
    expect(screen.getByTestId('vendor-booking-when')).toHaveTextContent('Tue 12 Jan 2027 – Wed 13 Jan 2027 (2 days)');
    expect(screen.getByTestId('vendor-booking-total')).toHaveTextContent('ETB 24,000');
    expect(screen.getByRole('button', { name: 'Book now' })).toBeEnabled();
  });

  it('VND-UI-03 books at once into the event, refreshes My Planning and confirms in place', async () => {
    nav.pathname = `${BASE}/vendor/meridian-chauffeurs/mercedes-s-class`;
    const fetchMock = stubFetch(ok(transportCalendar), ok(vendorBooked({ workspaceId: WS, planItemId: WS }), 201), ok(transportCalendar));
    const user = userEvent.setup();
    render(<PlanningProvider plan={plan}>{panel()}</PlanningProvider>);
    await user.click(await screen.findByRole('gridcell', { name: /Tue 12 Jan 2027/ }));
    await user.click(cell(/Wed 13 Jan 2027/));
    expect(screen.getByText(/added to My Choices for Our wedding/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Book now' }));
    expect(requestUrl(fetchMock, 1)).toBe('/api/v1/bookings/vendor');
    expect(body(fetchMock, 1)).toEqual({
      vendorSlug: 'meridian-chauffeurs', optionSlug: 'mercedes-s-class', packageId: selection.packageId, quantities: { days: 2 }, extras: [],
      date: '2027-01-12', endDate: '2027-01-13', expectedTotalMinor: 2_400_000, workspaceId: WS,
    });
    expect(requestInit(fetchMock, 1).headers['idempotency-key']).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
    const done = await screen.findByTestId('vendor-booking-confirmed');
    expect(done).toHaveTextContent('Mercedes S-Class is booked for Tue 12 Jan 2027 – Wed 13 Jan 2027');
    expect(done).toHaveTextContent('It is in My Choices for Our wedding');
    expect(nav.refresh).toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalled(); // no forced navigation
    expect(screen.getByRole('link', { name: 'See it in My Planning' })).toHaveAttribute('href', `/planning/${WS}`);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3)); // the calendar reloads
  });

  it('VND-UI-04 catering is booked by period cards; booked periods are shown but cannot be chosen', async () => {
    const fetchMock = stubFetch(ok(cateringCalendar), ok(vendorBooked({ category: 'FOOD_CATERING', period: 'DINNER', startDate: '2027-01-12', endDate: '2027-01-12' }), 201), ok(cateringCalendar));
    const user = userEvent.setup();
    render(panel({ category: 'FOOD_CATERING', selection: { ...selection, quantities: { guests: 80 } } }));
    expect(await screen.findByRole('gridcell', { name: /Tue 12 Jan 2027 — Partly booked/ })).toBeEnabled();
    expect(cell(/Wed 13 Jan 2027/)).toBeDisabled();
    await user.click(cell(/Tue 12 Jan 2027/));
    const group = screen.getByRole('radiogroup', { name: /Periods on Tue 12 Jan 2027/ });
    expect(within(group).getAllByRole('radio').map((r) => r.querySelector('.period-card__name')?.textContent)).toEqual(['Morning', 'Lunch', 'Dinner', 'Full Package']);
    expect(within(group).getByRole('radio', { name: /Lunch/ })).toBeDisabled();
    expect(within(group).getByRole('radio', { name: /Full Package/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Book now' })).toBeDisabled();
    await user.click(within(group).getByRole('radio', { name: /Dinner/ }));
    expect(within(group).getByRole('radio', { name: /Dinner/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('vendor-booking-when')).toHaveTextContent('Tue 12 Jan 2027 · Dinner');
    await user.click(screen.getByRole('button', { name: 'Book now' }));
    expect(body(fetchMock, 1)).toMatchObject({ date: '2027-01-12', period: 'DINNER', quantities: { guests: 80 } });
    expect(body(fetchMock, 1)).not.toHaveProperty('workspaceId');
    expect(await screen.findByTestId('vendor-booking-confirmed')).toHaveTextContent('Tue 12 Jan 2027 · Dinner');
  });

  it('VND-UI-05 someone else booked it first: says so, reloads the calendar and blocks the date', async () => {
    const fetchMock = stubFetch(ok(transportCalendar), { status: 409, body: { error: { code: 'SLOT_UNAVAILABLE', message: 'x', requestId: 'r' } } }, ok({ ...transportCalendar, days: [day('2027-01-12', 'BOOKED')] }));
    const user = userEvent.setup();
    render(panel());
    await user.click(await screen.findByRole('gridcell', { name: /Tue 12 Jan 2027/ }));
    await user.click(screen.getByRole('button', { name: 'Book now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone has just booked that');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(await screen.findByRole('gridcell', { name: /Tue 12 Jan 2027 — Fully booked/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Book now' })).toBeDisabled();
  });

  it('VND-UI-06 moves between months, loading later ones from their first day', async () => {
    const fetchMock = stubFetch(ok(transportCalendar), ok({ ...transportCalendar, days: [day('2027-02-01'), day('2027-02-02', 'BOOKED')] }));
    const user = userEvent.setup();
    render(panel());
    expect(await screen.findByText('January 2027')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(await screen.findByText('February 2027')).toBeInTheDocument();
    expect(requestUrl(fetchMock, 1)).toBe('/api/v1/vendors/meridian-chauffeurs/options/mercedes-s-class/availability?from=2027-02-01');
    expect(await screen.findByRole('gridcell', { name: /Mon 1 Feb 2027 — Available/ })).toBeEnabled();
    expect(cell(/Tue 2 Feb 2027 — Fully booked/)).toBeDisabled();
  });

  it('VND-UI-07 asks a signed-out visitor to sign in', async () => {
    nav.pathname = '/vendors/meridian-chauffeurs/mercedes-s-class';
    stubFetch(ok(transportCalendar), { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' } } });
    const user = userEvent.setup();
    render(panel());
    await user.click(await screen.findByRole('gridcell', { name: /Tue 12 Jan 2027/ }));
    await user.click(screen.getByRole('button', { name: 'Book now' }));
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login?next=%2Fvendors%2Fmeridian-chauffeurs%2Fmercedes-s-class');
  });
});

describe('SUP-UI supplier availability', () => {
  const ORG = '66666666-6666-4666-8666-666666666666';
  const VENUE = '77777777-7777-4777-8777-777777777777';
  const venueListing = {
    kind: 'VENUE' as const, id: VENUE, name: 'Garden Hall', category: 'VENUES' as const,
    periods: [
      { period: 'MORNING' as const, window: [480, 720] as [number, number], offered: true },
      { period: 'LUNCH' as const, window: [720, 960] as [number, number], offered: true },
      { period: 'DINNER' as const, window: [1080, 1380] as [number, number], offered: true },
      { period: 'FULL_DAY' as const, window: null, offered: false },
    ],
    blockedDates: [{ date: '2027-02-01', reason: 'Maintenance' }],
    bookedDates: [{ date: '2027-02-06', label: 'Sat 6 Feb 2027 · Dinner' }],
  };

  it('SUP-UI-01 shows periods with hours, blocked and booked dates', () => {
    render(<ul><SupplierAvailability orgId={ORG} listing={venueListing} canEdit /></ul>);
    expect(screen.getByRole('checkbox', { name: 'Morning' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Full Day' })).not.toBeChecked();
    expect(screen.getByLabelText('Dinner starts')).toHaveValue('18:00');
    expect(screen.getByLabelText('Dinner ends')).toHaveValue('23:00');
    expect(screen.getByText(/Mon 1 Feb 2027 · Maintenance/)).toBeInTheDocument();
    expect(screen.getByText('Sat 6 Feb 2027 · Dinner')).toBeInTheDocument();
  });

  it('SUP-UI-02 saves the periods (closing one) and blocks or reopens a date', async () => {
    const fetchMock = stubFetch({ status: 204 }, { status: 204 }, { status: 204 });
    const user = userEvent.setup();
    render(<ul><SupplierAvailability orgId={ORG} listing={venueListing} canEdit /></ul>);
    await user.click(screen.getByRole('checkbox', { name: 'Lunch' }));
    await user.click(screen.getByRole('button', { name: 'Save periods' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/organizations/${ORG}/venues/${VENUE}/periods`);
    expect(requestInit(fetchMock).method).toBe('PUT');
    expect(body(fetchMock)).toEqual({ MORNING: [480, 720], LUNCH: null, DINNER: [1080, 1380], FULL_DAY: null });
    expect(await screen.findByText('Periods saved')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Date to block'), '2027-03-01');
    await user.click(screen.getByRole('button', { name: 'Block date' }));
    expect(body(fetchMock, 1)).toEqual({ date: '2027-03-01' });
    await user.click(screen.getByRole('button', { name: 'Open again' }));
    expect(requestUrl(fetchMock, 2)).toBe(`/api/v1/organizations/${ORG}/venues/${VENUE}/blocked-dates/2027-02-01`);
    expect(requestInit(fetchMock, 2).method).toBe('DELETE');
    expect(nav.refresh).toHaveBeenCalledTimes(3);
  });

  it('SUP-UI-03 an option chooses its offered periods; a read-only member cannot change anything', async () => {
    const OPTION = '88888888-8888-4888-8888-888888888888';
    const option = { ...venueListing, kind: 'VENDOR_OPTION' as const, id: OPTION, name: 'Wedding feast', category: 'FOOD_CATERING' as const,
      periods: [{ period: 'MORNING' as const, window: null, offered: true }, { period: 'DINNER' as const, window: null, offered: true }], blockedDates: [], bookedDates: [] };
    const fetchMock = stubFetch({ status: 422, body: { error: { code: 'VALIDATION_ERROR', message: 'Offer at least one period.', requestId: 'r' } } });
    const user = userEvent.setup();
    const { unmount } = render(<ul><SupplierAvailability orgId={ORG} listing={option} canEdit /></ul>);
    expect(screen.queryByLabelText('Morning starts')).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Morning' }));
    await user.click(screen.getByRole('button', { name: 'Save periods' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/organizations/${ORG}/options/${OPTION}/periods`);
    expect(body(fetchMock)).toEqual({ periods: ['DINNER'] });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    unmount();
    await act(async () => { render(<ul><SupplierAvailability orgId={ORG} listing={option} canEdit={false} /></ul>); });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Morning' })).toBeDisabled();
  });
});
