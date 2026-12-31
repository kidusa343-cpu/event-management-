import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HEADERS, SAMPLE_FLIGHT_NOTE, type FlightOffer, type PlanItem } from '@event-platform/shared';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { NOW, WS_ID, itemFixture, ok, renderInWorkspace, workspaceFixture } from '../workspace-fixtures';

const server = vi.hoisted(() => ({ getFlightService: vi.fn(), searchFlights: vi.fn() }));
vi.mock('@/lib/server-api', () => server);
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => nav,
  usePathname: () => '/my-events',
  useSearchParams: () => new URLSearchParams(),
}));

import { FlightOfferActions } from '@/components/booking/FlightOfferActions';
import { FlightsEntry } from '@/components/market/FlightsEntry';
import { FlightsView } from '@/components/market/FlightsView';
import { PlanningProvider } from '@/components/planning/PlanningContext';
import { SampleNote } from '@/components/workspace/PlanBits';
import { PlanItemCard } from '@/components/workspace/PlanItemCard';
import { inWorkspaceHref } from '@/lib/market-links';
import { plannedListings, type PlanningEvent } from '@/lib/planning';
import { itemBadges } from '@/lib/workspace-format';

const BASE = `/my-events/${WS_ID}/explore`;
const MOCK = { available: true, airline: 'Ethiopian Airlines' as const, sample: true, discountPercent: 10 };
const OFFER: FlightOffer = {
  id: 'ADD.MXP.2027-03-19.2027-03-21.2.ECONOMY.0',
  airline: 'Ethiopian Airlines',
  sample: true,
  cabin: 'ECONOMY',
  passengers: 2,
  outbound: { from: 'ADD', to: 'MXP', departsAt: '2027-03-19T06:30:00.000Z', arrivesAt: '2027-03-19T13:30:00.000Z', segments: [{ flightNumber: 'ET TEST 101', from: 'ADD', to: 'MXP', departsAt: '2027-03-19T06:30:00.000Z', arrivesAt: '2027-03-19T13:30:00.000Z' }] },
  inbound: {
    from: 'MXP', to: 'ADD', departsAt: '2027-03-21T21:45:00.000Z', arrivesAt: '2027-03-22T04:45:00.000Z',
    segments: [
      { flightNumber: 'ET TEST 211', from: 'MXP', to: 'FCO', departsAt: '2027-03-21T21:45:00.000Z', arrivesAt: '2027-03-21T22:45:00.000Z' },
      { flightNumber: 'ET TEST 212', from: 'FCO', to: 'ADD', departsAt: '2027-03-21T23:45:00.000Z', arrivesAt: '2027-03-22T04:45:00.000Z' },
    ],
  },
  price: { currency: 'USD', fareMinor: 100_000, discountPercent: 10, discountMinor: 10_000, taxesMinor: 20_000, totalMinor: 110_000 },
};
const HREF = '/flights?from=ADD&to=MXP&departOn=2027-03-19&returnOn=2027-03-21&passengers=2';
const flightItem = (o: Partial<PlanItem> = {}) =>
  itemFixture({
    source: 'FLIGHT', title: 'Sample flight: Addis Ababa to Milan and back', subtitle: 'Fri 19 Mar 2027 – Sun 21 Mar 2027 · Economy · 2 passengers', providerName: 'Ethiopian Airlines',
    image: null, vendor: null, location: null, href: HREF, details: [SAMPLE_FLIGHT_NOTE, 'Out: 19 Mar, 09:30 Addis Ababa'], flight: { offerId: OFFER.id, sample: true },
    price: { status: 'LISTED', currency: 'USD', lines: [], totalMinor: 110_000, pricedAt: NOW, note: SAMPLE_FLIGHT_NOTE },
    ...o,
  });
const BOOKING: PlanItem['booking'] = { id: '66666666-6666-4666-8666-666666666666', kind: 'FLIGHT', status: 'CONFIRMED', totalMinor: 110_000, currency: 'USD', label: 'Fri 19 Mar 2027 – Sun 21 Mar 2027', period: null };
const bookedItem = () => flightItem({ status: 'SELECTED', booking: BOOKING, price: { ...flightItem().price, status: 'BOOKED' } });

const event = workspaceFixture('OWNER', { startDate: '2027-03-20', endDate: null });
const venueIn = (location: string) => itemFixture({ source: 'VENUE', category: 'VENUES', status: 'SELECTED', location });
const view = async (params: Record<string, string> = {}, o: { items?: PlanItem[]; event?: typeof event } = {}) =>
  render(<PlanningProvider plan={planOf(o.items ?? [])}>{await FlightsView({ base: BASE, event: o.event ?? event, items: o.items ?? [], params })}</PlanningProvider>);
const planOf = (items: PlanItem[], o: Partial<PlanningEvent> = {}): PlanningEvent => ({
  id: WS_ID, name: 'Our wedding', base: BASE, canDecide: true, canSave: true, canSuggest: true, planned: plannedListings(items), choices: 0, maybe: 0, totals: [], ...o,
});
const SEARCH = { from: 'ADD', to: 'MXP', departOn: '2027-03-19', returnOn: '2027-03-21', passengers: '2' };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T10:00:00Z') });
  vi.clearAllMocks();
  server.getFlightService.mockResolvedValue(MOCK);
  server.searchFlights.mockResolvedValue({ found: { sample: true, searchedAt: NOW, offers: [OFFER] } });
});
afterEach(() => vi.useRealTimers());

describe('FLT-UI searching', () => {
  it('FLT-UI-01 starts from the event: the day before, the day after, and the city of its venue', async () => {
    await view({}, { items: [venueIn('Via Manzoni 4, Milan')] });
    const form = screen.getByRole('search', { name: 'Search flights' });
    expect(form).toHaveAttribute('action', `${BASE}/flights`);
    expect(within(form).getByLabelText('From')).toHaveValue('ADD');
    expect(within(form).getByLabelText('To')).toHaveValue('MXP');
    expect(within(form).getByLabelText('Departure')).toHaveValue('2027-03-19');
    expect(within(form).getByLabelText(/Return/)).toHaveValue('2027-03-21');
    expect(within(form).getByLabelText('Passengers')).toHaveValue('1');
    expect(screen.getByText(SAMPLE_FLIGHT_NOTE)).toBeInTheDocument();
    expect(server.searchFlights).not.toHaveBeenCalled(); // nothing was asked for yet
    // One airline, and it is named; places it does not reach are not on the list.
    expect(screen.getAllByText(/Ethiopian Airlines/).length).toBeGreaterThan(0);
    expect(within(form).queryByRole('option', { name: /Reykjavik/ })).toBeNull();
    expect(screen.getByText(/such as Iceland/)).toBeInTheDocument();
  });

  it('FLT-UI-02 suggests no date that has passed, and no destination it cannot know', async () => {
    await view({}, { event: workspaceFixture('OWNER', { startDate: '2027-01-02' }) });
    expect(screen.getByLabelText('Departure')).toHaveValue('');
    expect(screen.getByLabelText(/Return/)).toHaveValue('');
    expect(screen.getByLabelText('To')).toHaveValue('');
  });

  it('FLT-UI-03 shows each ticket option in local time, with the discount and every part of the price, labelled as a sample', async () => {
    await view(SEARCH);
    expect(server.searchFlights).toHaveBeenCalledWith({ ...SEARCH, passengers: 2 });
    expect(screen.getByRole('heading', { name: 'Addis Ababa to Milan' })).toBeInTheDocument();
    const card = screen.getByTestId('flight-offer');
    expect(within(card).getByText('Sample, not a real offer')).toBeInTheDocument();
    expect(card).toHaveTextContent('Economy');
    expect(card).toHaveTextContent(/09:30.*Addis Ababa.*14:30.*Milan/); // each airport's own clock
    expect(card).toHaveTextContent('Direct · 7 h · ET TEST 101');
    expect(card).toHaveTextContent(/22:45.*Milan.*07:45.*\+1 day.*Addis Ababa/);
    expect(card).toHaveTextContent('1 stop in Rome · 7 h · ET TEST 211, ET TEST 212');
    for (const [label, amount] of [['Fare', '$1,000'], ['Partner discount (10 %)', '-$100'], ['Taxes and charges', '$200'], ['Total', '$1,100']]) {
      expect(within(card).getByText(label!).closest('div')).toHaveTextContent(amount!);
    }
  });

  it('FLT-UI-04 says what is wrong next to the field, and asks the airline nothing', async () => {
    await view({ ...SEARCH, to: 'ADD', returnOn: '2027-03-01' });
    expect(server.searchFlights).not.toHaveBeenCalled();
    expect(screen.getByLabelText('To')).toHaveAccessibleDescription('Choose a destination other than the departure airport.');
    expect(screen.getByLabelText(/Return/)).toHaveAccessibleDescription('The return must be on or after the departure.');
    expect(screen.getByLabelText('Departure')).toHaveValue('2027-03-19'); // what was entered stays
  });

  it('FLT-UI-05 passes on what the server says about a search, and when the airline does not answer', async () => {
    server.searchFlights.mockResolvedValueOnce({ problem: { path: 'departOn', message: 'That date has passed.' } });
    const { unmount } = await view(SEARCH);
    expect(screen.getByLabelText('Departure')).toHaveAccessibleDescription('That date has passed.');
    unmount();
    server.searchFlights.mockResolvedValueOnce({ problem: { path: null, message: 'Ethiopian Airlines did not answer. Try again in a moment.' } });
    await view(SEARCH);
    expect(screen.getByRole('alert')).toHaveTextContent('Ethiopian Airlines did not answer. Try again in a moment.');
    expect(screen.queryByTestId('flight-offer')).toBeNull();
  });

  it('FLT-UI-06 a one-way search with nothing found says so', async () => {
    server.searchFlights.mockResolvedValueOnce({ found: { sample: true, searchedAt: NOW, offers: [] } });
    await view({ from: 'ADD', to: 'OSL', departOn: '2027-03-19', returnOn: '', passengers: '1' });
    expect(server.searchFlights).toHaveBeenCalledWith({ from: 'ADD', to: 'OSL', departOn: '2027-03-19', passengers: 1 });
    expect(screen.getByText(/No flights/)).toBeInTheDocument();
  });

  it('FLT-UI-07 without a connected airline there is no form and no promise, only the truth', async () => {
    server.getFlightService.mockResolvedValue({ ...MOCK, available: false, sample: false, discountPercent: 0 });
    const { container } = await view(SEARCH);
    expect(screen.queryByRole('search')).toBeNull();
    expect(server.searchFlights).not.toHaveBeenCalled();
    expect(screen.getByText(/not available yet/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/save an option/i); // there is none to save
    // It is still worth opening: who the airline is and where it flies, without leaving the event.
    for (const name of ['About Ethiopian Airlines', 'Where you can fly']) expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'More transportation' })).toHaveAttribute('href', `${BASE}/transportation`);
  });

  it('FLT-UI-08 a real offer carries no sample label', async () => {
    server.getFlightService.mockResolvedValue({ ...MOCK, sample: false });
    server.searchFlights.mockResolvedValue({ found: { sample: false, searchedAt: NOW, offers: [{ ...OFFER, sample: false }] } });
    const { container } = await view(SEARCH);
    expect(container.textContent).not.toMatch(/sample|test booking/i);
    expect(screen.getByRole('button', { name: 'Book for $1,100' })).toBeInTheDocument();
  });

  it('FLT-UI-09 the way in is only shown where flights can be searched', async () => {
    const { container, unmount } = render(<FlightsEntry service={MOCK} base={BASE} />);
    expect(screen.getByRole('link', { name: 'Search flights' })).toHaveAttribute('href', `${BASE}/flights`);
    expect(container).toHaveTextContent('Sample flights for testing');
    unmount();
    for (const service of [null, { ...MOCK, available: false }]) {
      const { container: none } = render(<FlightsEntry service={service} base={BASE} />);
      expect(none).toBeEmptyDOMElement();
    }
  });
});

describe('FLT-UI saving and booking an offer', () => {
  const actions = (items: PlanItem[] = [], o: Partial<PlanningEvent> = {}, offer = OFFER) =>
    render(<PlanningProvider plan={planOf(items, o)}><FlightOfferActions offer={offer} /></PlanningProvider>);

  it('FLT-UI-10 saves the offer by name only: the server knows its price', async () => {
    const fetchMock = stubFetch(ok(flightItem(), 201));
    actions();
    await userEvent.click(screen.getByRole('button', { name: 'Add to Maybe' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/workspaces/${WS_ID}/items`);
    expect(JSON.parse(String(requestInit(fetchMock).body))).toEqual({ source: 'FLIGHT', offerId: OFFER.id, status: 'SAVED' });
    expect(await screen.findByRole('status')).toHaveTextContent('Sample flight to Milan added to Maybe.');
  });

  it('FLT-UI-11 a test booking says that nothing was bought, with its reference', async () => {
    const fetchMock = stubFetch(ok({ ...OFFER, id: BOOKING!.id, status: 'CONFIRMED', reference: 'TEST-AB12CD', confirmedAt: NOW, workspaceId: WS_ID, planItemId: flightItem().id }, 201));
    actions();
    expect(screen.getByText(/no ticket is issued/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Make a test booking' }));
    expect(requestUrl(fetchMock)).toBe('/api/v1/bookings/flight');
    expect(JSON.parse(String(requestInit(fetchMock).body))).toEqual({ workspaceId: WS_ID, offerId: OFFER.id, expectedTotalMinor: 110_000 });
    expect(requestInit(fetchMock).headers[HEADERS.idempotencyKey]).toMatch(/^[A-Za-z0-9_-]{16,}$/);
    const done = await screen.findByTestId('flight-booked');
    expect(done).toHaveTextContent('Test booking made');
    expect(done).toHaveTextContent('TEST-AB12CD');
    expect(within(done).getByRole('link', { name: 'See it in My Planning' })).toHaveAttribute('href', `/planning/${WS_ID}`);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it('FLT-UI-12 a retry after a lost connection is the same booking; a changed price asks to look again', async () => {
    const fetchMock = stubFetch(
      { status: 503, body: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Ethiopian Airlines did not answer. Nothing was booked; try again in a moment.', requestId: 'r' } } },
      { status: 409, body: { error: { code: 'PRICE_CHANGED', message: 'x', requestId: 'r' } } },
      { status: 409, body: { error: { code: 'CONFLICT', message: 'That flight is already booked for this event.', requestId: 'r' } } },
    );
    actions();
    const press = () => userEvent.click(screen.getByRole('button', { name: 'Make a test booking' }));
    await press();
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was booked; try again in a moment.');
    await press();
    expect(await screen.findByText(/price has changed/i)).toBeInTheDocument();
    expect(nav.refresh).toHaveBeenCalled();
    await press();
    expect(await screen.findByText('That flight is already booked for this event.')).toBeInTheDocument();
    const keys = [0, 1, 2].map((i) => requestInit(fetchMock, i).headers[HEADERS.idempotencyKey]);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[1]);
  });

  it('FLT-UI-13 an offer that is in the plan says so; once booked it cannot be booked again', () => {
    const { unmount } = actions([flightItem()]);
    expect(screen.getByTestId('planning-status')).toHaveTextContent('In Maybe');
    expect(screen.getByRole('button', { name: 'Make a test booking' })).toBeInTheDocument();
    unmount();
    actions([bookedItem()]);
    expect(screen.getByTestId('planning-status')).toHaveTextContent('Test booking · Fri 19 Mar 2027 – Sun 21 Mar 2027');
    expect(screen.queryByRole('button', { name: /booking/ })).toBeNull();
  });

  it('FLT-UI-14 offers each person only what they may do', () => {
    const { unmount } = actions([], { canDecide: false });
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Add to Maybe']);
    unmount();
    actions([], { canDecide: false, canSave: false });
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getByText(/owner/)).toBeInTheDocument();
  });
});

describe('FLT-UI flights in My Planning', () => {
  const card = (item: PlanItem, chosen: PlanItem[] = []) => renderInWorkspace(<ul><PlanItemCard item={item} chosenInCategory={chosen} /></ul>);

  it('FLT-UI-15 opens the same search inside the event, where it can be booked', () => {
    expect(inWorkspaceHref(HREF, BASE)).toBe(`${BASE}${HREF}`);
    card(flightItem());
    expect(screen.getByRole('link', { name: 'Book' })).toHaveAttribute('href', `${BASE}${HREF}`);
    expect(screen.getByText(SAMPLE_FLIGHT_NOTE)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View listing' })).toBeNull();
  });

  it('FLT-UI-16 a test booking is never called a booking, and can be cancelled', async () => {
    expect(itemBadges(bookedItem()).map((b) => b.label)).toEqual(['Test booking']);
    const fetchMock = stubFetch(ok({ id: BOOKING!.id, status: 'CANCELLED', cancelledAt: NOW }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    card(bookedItem());
    expect(screen.queryByText('Booked')).toBeNull();
    expect(screen.queryByText('Agreed booking price')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
    expect(confirm.mock.calls[0]![0]).not.toMatch(/free for others/);
    expect(requestUrl(fetchMock)).toBe(`/api/v1/bookings/flight/${BOOKING!.id}/cancel`);
    confirm.mockRestore();
  });

  it('FLT-UI-17 a flight never takes the place of a car, nor a car of a flight', () => {
    const car = itemFixture({ id: '55555555-5555-4555-8555-555555555555', status: 'SELECTED' });
    const { unmount } = card(flightItem(), [car]);
    expect(screen.queryByRole('button', { name: /Use instead of/ })).toBeNull();
    unmount();
    card(flightItem(), [car, flightItem({ id: '77777777-7777-4777-8777-777777777777', status: 'SELECTED', title: 'Sample flight: Addis Ababa to Rome' })]);
    expect(screen.getByRole('button', { name: 'Use instead of Sample flight: Addis Ababa to Rome' })).toBeInTheDocument();
  });

  it('FLT-UI-18 a total with a sample price in it says so', () => {
    const { container, rerender } = render(<SampleNote items={[itemFixture({ status: 'SELECTED' }), flightItem()]} />);
    expect(container).toBeEmptyDOMElement(); // only saved, so not in the total
    rerender(<SampleNote items={[flightItem({ status: 'SELECTED' })]} />);
    expect(container).toHaveTextContent('Includes a sample flight price for testing, not a real one.');
  });
});
