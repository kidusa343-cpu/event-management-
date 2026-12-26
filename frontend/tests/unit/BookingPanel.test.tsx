import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingPanel, type BookingPanelVenue } from '@/components/BookingPanel';
import { PlanningProvider } from '@/components/planning/PlanningContext';
import type { PlanningEvent } from '@/lib/planning';
import { sampleQuote } from '../helpers';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh }),
  usePathname: () => '/venues/grand-aurelia-ballroom',
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  nav.push.mockReset();
  nav.refresh.mockReset();
  nav.search = '';
  window.sessionStorage.clear();
});

const WS = '33333333-3333-4333-8333-333333333333';
const ITEM = '44444444-4444-4444-8444-444444444444';
const venue: BookingPanelVenue = {
  id: '3b9f3f7e-8a8e-4c55-9d0c-0d6f2f8f1a01',
  slug: 'grand-aurelia-ballroom',
  name: 'Grand Aurelia Ballroom',
  timezone: 'UTC',
  currency: 'USD',
  eventTypes: ['WEDDING', 'GALA'],
  policy: { slotStepMinutes: 30, minDurationMinutes: 120, maxDurationMinutes: 720, leadTimeMinutes: 2880, horizonDays: 540, bufferBeforeMinutes: 60, bufferAfterMinutes: 60, maxGuests: 200 },
  bookingConditions: ['No confetti'],
  cancellationPolicy: 'Full refund up to 30 days before.',
};

const period = (p: string, label: string, start: string, end: string, available: boolean, issues: string[] = []) => ({
  period: p, label, startsAt: `2027-02-06T${start}:00.000Z`, endsAt: `2027-02-06T${end}:00.000Z`, available, issues, quote: available ? sampleQuote : null,
});
const periodsResponse = (dinnerFree = true) => ({
  status: 200,
  body: {
    data: {
      date: '2027-02-06',
      timezone: 'UTC',
      periods: [
        period('MORNING', 'Morning', '08:00', '12:00', true),
        period('LUNCH', 'Lunch', '12:00', '16:00', false, ['CONFLICT']),
        period('DINNER', 'Dinner', '17:00', '23:00', dinnerFree, dinnerFree ? [] : ['CONFLICT']),
        period('FULL_DAY', 'Full Day', '08:00', '23:00', false, ['CONFLICT']),
      ],
    },
  },
});
const bookedResponse = (planItemId: string | null = null) => ({
  status: 201,
  body: { data: { bookingId: '55555555-5555-4555-8555-555555555555', venue: { id: venue.id, slug: venue.slug, name: venue.name }, date: '2027-02-06', period: 'DINNER', startsAt: '2027-02-06T17:00:00.000Z', endsAt: '2027-02-06T23:00:00.000Z', timezone: 'UTC', currency: 'USD', totalMinor: 212_750, depositMinor: 63_825, workspaceId: planItemId ? WS : null, planItemId } },
});

const day = (date: string, status = 'AVAILABLE', freePeriods = ['MORNING', 'LUNCH', 'DINNER', 'FULL_DAY']) => ({ date, status, freePeriods: status === 'AVAILABLE' || status === 'PARTLY_BOOKED' ? freePeriods : [] });
const calendar = (sixth: ReturnType<typeof day> = day('2027-02-06', 'PARTLY_BOOKED', ['MORNING', 'DINNER'])) => ({
  status: 200,
  body: { data: { today: '2027-02-01', timezone: 'UTC', periods: ['MORNING', 'LUNCH', 'DINNER', 'FULL_DAY'], days: [
    day('2027-02-01', 'TOO_SOON'), day('2027-02-02', 'TOO_SOON'), day('2027-02-03'), day('2027-02-04', 'BOOKED'), day('2027-02-05', 'CLOSED'), sixth,
  ] } },
});

type Reply = { status: number; body?: unknown };
/** Answers by endpoint (calendar, periods, booking), each with its own queue; records every call. */
function route(replies: { calendar: Reply[]; periods?: Reply[]; book?: Reply[] }) {
  const calls: { url: string; init: RequestInit & { headers: Record<string, string> } }[] = [];
  const queues = { calendar: [...replies.calendar], periods: [...(replies.periods ?? [])], book: [...(replies.book ?? [])] };
  const take = (q: Reply[]) => (q.length > 1 ? q.shift()! : q[0]);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit & { headers: Record<string, string> }) => {
    calls.push({ url, init });
    const reply = url.includes('/calendar') ? take(queues.calendar) : url.includes('/periods') ? take(queues.periods) : take(queues.book);
    if (!reply) throw new Error(`Unexpected fetch ${url}`);
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } });
  }));
  return calls;
}

const cell = (label: RegExp) => screen.getByRole('gridcell', { name: label });
async function chooseDate(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('gridcell', { name: /Sat 6 Feb 2027/ }));
}
const plan: PlanningEvent = { id: WS, name: 'Our wedding', base: `/my-events/${WS}/explore`, canDecide: true, canSave: true, canSuggest: true, planned: [], choices: 0, maybe: 0, totals: [] };

describe('BKP-UI venue booking by calendar and period', () => {
  it('BKP-UI-01 shows the month’s availability before a date is chosen; unavailable dates cannot be picked', async () => {
    const calls = route({ calendar: [calendar()] });
    render(<BookingPanel venue={venue} viewer="verified" />);
    expect(await screen.findByText('February 2027')).toBeInTheDocument();
    expect(calls[0]!.url).toBe(`/api/v1/venues/${venue.id}/calendar`);
    expect(cell(/Wed 3 Feb 2027 — Available/)).toBeEnabled();
    expect(cell(/Sat 6 Feb 2027 — Partly booked/)).toBeEnabled();
    expect(cell(/Thu 4 Feb 2027 — Fully booked/)).toBeDisabled();
    expect(cell(/Fri 5 Feb 2027 — Closed/)).toBeDisabled();
    expect(cell(/Mon 1 Feb 2027 — Not bookable yet/)).toBeDisabled();
    // No start/end times or slots to fill in.
    expect(screen.queryByLabelText(/start|end time/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Book now/ })).toBeNull();
  });

  it('BKP-UI-02 period cards show only offered periods, booked ones disabled; the summary states date, period and price', async () => {
    const calls = route({ calendar: [calendar()], periods: [periodsResponse()], book: [bookedResponse()] });
    const user = userEvent.setup();
    render(<BookingPanel venue={venue} viewer="verified" />);
    await chooseDate(user);
    expect(cell(/Sat 6 Feb 2027/)).toHaveAttribute('aria-selected', 'true');
    const group = await screen.findByRole('radiogroup', { name: /Periods on Sat 6 Feb 2027/ });
    expect(calls[1]!.url).toBe(`/api/v1/venues/${venue.id}/periods?date=2027-02-06&guests=50`);
    expect(within(group).getAllByRole('radio')).toHaveLength(4);
    expect(within(group).getByRole('radio', { name: /Lunch/ })).toBeDisabled();
    expect(within(group).getByRole('radio', { name: /Lunch/ })).toHaveTextContent('Booked');
    expect(within(group).getByRole('radio', { name: /Dinner/ })).toHaveTextContent('17:00 – 23:00');
    await user.click(within(group).getByRole('radio', { name: /Dinner/ }));
    expect(within(group).getByRole('radio', { name: /Dinner/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('Your booking')).toHaveTextContent('Sat 6 Feb 2027 · Dinner · 17:00 – 23:00 · 50 guests');
    expect(screen.getByTestId('venue-total')).toHaveTextContent('2,127.50');
    // Event type and notes are tucked away with a sensible default; no extra checkbox step.
    await user.click(screen.getByText(/Event type \(Wedding\) and notes/));
    await user.selectOptions(screen.getByLabelText('Event type'), 'GALA');
    await user.click(screen.getByRole('button', { name: 'Book now' }));
    const book = calls.find((c) => c.url === '/api/v1/bookings/venue')!;
    expect(JSON.parse(String(book.init.body))).toEqual({ venueId: venue.id, date: '2027-02-06', period: 'DINNER', guestCount: 50, eventType: 'GALA', expectedTotalMinor: 212_750 });
    expect(book.init.headers['idempotency-key']).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
    expect(await screen.findByTestId('venue-booking-confirmed')).toHaveTextContent('Grand Aurelia Ballroom is booked for you on Sat 6 Feb 2027 · Dinner');
    await waitFor(() => expect(calls.filter((c) => c.url.includes('/calendar'))).toHaveLength(2)); // the calendar updates at once
  });

  it('BKP-UI-03 inside an event: books into My Choices (confirming a Maybe item in place) and refreshes My Planning', async () => {
    nav.search = `plan_item=${ITEM}`;
    const calls = route({ calendar: [calendar()], periods: [periodsResponse()], book: [bookedResponse(ITEM)] });
    const user = userEvent.setup();
    render(<PlanningProvider plan={plan}><BookingPanel venue={venue} viewer="verified" /></PlanningProvider>);
    await chooseDate(user);
    await user.click(await screen.findByRole('radio', { name: /Dinner/ }));
    expect(screen.getByText(/adds it to My Choices for Our wedding/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Book now' }));
    const book = calls.find((c) => c.url === '/api/v1/bookings/venue')!;
    expect(JSON.parse(String(book.init.body))).toMatchObject({ workspaceId: WS, planItemId: ITEM });
    const done = await screen.findByTestId('venue-booking-confirmed');
    expect(done).toHaveTextContent('It is in My Choices for Our wedding');
    expect(screen.getByRole('link', { name: 'See it in My Planning' })).toHaveAttribute('href', `/planning/${WS}`);
    expect(nav.refresh).toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('BKP-UI-04 someone else booked it first: explains, reloads the calendar and periods, and blocks the taken one', async () => {
    const calls = route({
      calendar: [calendar(), calendar(day('2027-02-06', 'PARTLY_BOOKED', ['MORNING']))],
      periods: [periodsResponse(), periodsResponse(false)],
      book: [{ status: 409, body: { error: { code: 'SLOT_UNAVAILABLE', message: 'x', requestId: 'r' } } }],
    });
    const user = userEvent.setup();
    render(<BookingPanel venue={venue} viewer="verified" />);
    await chooseDate(user);
    await user.click(await screen.findByRole('radio', { name: /Dinner/ }));
    await user.click(screen.getByRole('button', { name: 'Book now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone has just booked that');
    await waitFor(() => expect(screen.getByRole('radio', { name: /Dinner/ })).toBeDisabled());
    expect(calls.filter((c) => c.url.includes('/calendar'))).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Book now' })).toBeNull();
  });

  it('BKP-UI-05 guests outside the venue’s capacity are refused before any period is shown', async () => {
    route({ calendar: [calendar()], periods: [periodsResponse()] });
    const user = userEvent.setup();
    render(<BookingPanel venue={venue} viewer="verified" />);
    await chooseDate(user);
    await screen.findByRole('radiogroup');
    const guests = screen.getByLabelText('Guests');
    await user.clear(guests);
    await user.type(guests, '500');
    expect(screen.getByText('Enter 1 to 200 guests.')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('BKP-UI-06 a signed-out visitor sees prices and is asked to sign in to book', async () => {
    route({ calendar: [calendar()], periods: [periodsResponse()] });
    const user = userEvent.setup();
    render(<BookingPanel venue={venue} viewer="anonymous" />);
    await chooseDate(user);
    await user.click(await screen.findByRole('radio', { name: /Morning/ }));
    expect(screen.getByRole('link', { name: 'Sign in to book' })).toHaveAttribute('href', expect.stringContaining('/login?next='));
    expect(screen.queryByRole('button', { name: 'Book now' })).toBeNull();
  });
});
