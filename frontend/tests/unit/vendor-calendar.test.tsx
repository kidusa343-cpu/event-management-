import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarBoard } from '@/components/vendor/CalendarBoard';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { BOOKING, LISTING, OPTION, ORG, STAFF, calendarFixture, inBusiness } from '../vendor-fixtures';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => nav }));

beforeEach(() => {
  nav.push.mockReset();
  nav.refresh.mockReset();
});

const API = `/api/v1/organizations/${ORG}`;
const body = (mock: ReturnType<typeof stubFetch>, call = 0) => JSON.parse(String(requestInit(mock, call).body)) as Record<string, unknown>;
const ok = (data: unknown) => ({ status: 200, body: { data } });
const day = (name: RegExp) => screen.getByRole('button', { name });
const board = (calendar = calendarFixture(), canEdit = true) => render(inBusiness(<CalendarBoard calendar={calendar} canEdit={canEdit} />, canEdit ? undefined : STAFF));

const BUSY = calendarFixture({}, {
  '2027-02-01': { state: 'BLOCKED', reason: 'Maintenance' },
  '2027-02-06': { state: 'BOOKED', bookings: [{ id: BOOKING, source: 'VENUE', label: 'Sat 6 Feb 2027 · Dinner', customer: 'Hana Bekele' }] },
  '2027-02-07': { state: 'CLOSED' },
});

describe('SUP-UI availability of a venue, a listing or one option', () => {
  it('SUP-UI-01 shows periods with hours, blocked and booked dates', () => {
    board(BUSY);
    expect(screen.getByRole('checkbox', { name: 'Morning' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Full Day' })).not.toBeChecked();
    expect(screen.getByLabelText('Dinner starts')).toHaveValue('18:00');
    expect(screen.getByLabelText('Dinner ends')).toHaveValue('23:00');
    expect(day(/^Monday 1 February 2027, Not available, Maintenance$/)).toHaveAttribute('data-state', 'BLOCKED');
    expect(day(/^Saturday 6 February 2027, Booked, Hana Bekele$/)).toHaveAttribute('data-state', 'BOOKED');
    expect(day(/^Sunday 7 February 2027, Closed that day$/)).toBeEnabled();
    const booked = screen.getByRole('region', { name: 'Booked in February 2027' });
    expect(within(booked).getByRole('link', { name: /Hana Bekele.*Sat 6 Feb 2027 · Dinner/ })).toHaveAttribute('href', `/vendor/bookings/venue/${BOOKING}`);
  });

  it('SUP-UI-02 saves the periods (closing one) and blocks or reopens a date', async () => {
    const reopened = calendarFixture({}, { '2027-02-10': { state: 'BLOCKED', reason: 'Private event' } });
    const fetchMock = stubFetch({ status: 204 }, ok(BUSY), { status: 204 }, ok(BUSY), { status: 204 }, ok(reopened));
    const user = userEvent.setup();
    board(BUSY);
    const save = screen.getByRole('button', { name: 'Save periods' });
    expect(save).toBeDisabled(); // nothing to save yet
    await user.click(screen.getByRole('checkbox', { name: 'Lunch' }));
    await user.click(save);
    expect(requestUrl(fetchMock)).toBe(`${API}/venues/${LISTING}/periods`);
    expect(requestInit(fetchMock).method).toBe('PUT');
    expect(body(fetchMock)).toEqual({ MORNING: [480, 720], LUNCH: null, DINNER: [1080, 1380], FULL_DAY: null });
    expect(await screen.findByText('Booking periods saved')).toBeInTheDocument();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2)); // the month is read again

    await user.click(day(/^Wednesday 10 February 2027/));
    await user.click(screen.getByRole('button', { name: 'Private event' }));
    await user.click(screen.getByRole('button', { name: 'Mark not available' }));
    expect(requestUrl(fetchMock, 2)).toBe(`${API}/calendar/venue/${LISTING}/dates`);
    expect(requestInit(fetchMock, 2).method).toBe('PUT');
    expect(body(fetchMock, 2)).toEqual({ dates: ['2027-02-10'], available: false, reason: 'Private event' });
    expect(await screen.findByText('Wed 10 Feb 2027 is no longer available')).toBeInTheDocument();

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    await user.click(day(/^Monday 1 February 2027/));
    expect(screen.queryByRole('button', { name: 'Mark not available' })).toBeNull(); // it already is
    await user.click(screen.getByRole('button', { name: 'Open again' }));
    expect(body(fetchMock, 4)).toEqual({ dates: ['2027-02-01'], available: true });
    expect(await screen.findByText('Mon 1 Feb 2027 is open again')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /^Monday 1 February 2027, Available$/ })).toBeInTheDocument();
    expect(day(/^Wednesday 10 February 2027, Not available, Private event$/)).toBeInTheDocument();
  });

  it('SUP-UI-03 an option chooses its offered periods; a read-only member cannot change anything', async () => {
    const option = calendarFixture({
      target: 'option', id: OPTION, name: 'Wedding feast', category: 'FOOD_CATERING',
      periods: [{ period: 'MORNING', window: null, offered: true }, { period: 'DINNER', window: null, offered: true }],
    });
    const fetchMock = stubFetch({ status: 422, body: { error: { code: 'VALIDATION_ERROR', message: 'Offer at least one period.', requestId: 'r' } } });
    const user = userEvent.setup();
    const { unmount } = board(option);
    expect(screen.queryByLabelText('Morning starts')).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Morning' }));
    await user.click(screen.getByRole('button', { name: 'Save periods' }));
    expect(requestUrl(fetchMock)).toBe(`${API}/options/${OPTION}/periods`);
    expect(body(fetchMock)).toEqual({ periods: ['DINNER'] });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save periods' })).toBeEnabled(); // still unsaved, still editable
    unmount();

    board(option, false);
    expect(screen.queryByRole('button', { name: 'Save periods' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Select every/ })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Morning' })).toBeDisabled();
    await user.click(day(/^Wednesday 10 February 2027/));
    expect(screen.queryByRole('button', { name: 'Mark not available' })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('SUP-UI-04 a range with Shift and a whole weekday close together', async () => {
    const fetchMock = stubFetch({ status: 204 }, ok(BUSY));
    const user = userEvent.setup();
    board(BUSY);
    await user.click(day(/^Tuesday 2 February 2027/));
    fireEvent.click(day(/^Friday 5 February 2027/), { shiftKey: true });
    expect(screen.getByRole('heading', { name: '4 dates selected' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Select every Monday' }));
    expect(screen.getByRole('heading', { name: '8 dates selected' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Select every Monday' }));
    expect(screen.getByRole('heading', { name: '4 dates selected' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mark not available' }));
    expect(body(fetchMock)).toEqual({ dates: ['2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05'], available: false });
    expect(await screen.findByText('4 dates are no longer available')).toBeInTheDocument();
  });

  it('SUP-UI-05 a booked date opens its booking and is never offered for closing', async () => {
    const user = userEvent.setup();
    board(BUSY);
    await user.click(day(/^Saturday 6 February 2027/));
    const panel = screen.getByRole('region', { name: 'Selected dates' });
    expect(within(panel).getByRole('link', { name: /Hana Bekele/ })).toHaveAttribute('href', `/vendor/bookings/venue/${BOOKING}`);
    expect(within(panel).queryByRole('button', { name: 'Mark not available' })).toBeNull();
    await user.click(within(panel).getByRole('button', { name: 'Clear' }));
    await user.click(day(/^Sunday 7 February 2027/));
    expect(within(panel).getByRole('link', { name: 'Change your week' })).toHaveAttribute('href', `/vendor/listings/${LISTING}?section=availability`);
  });

  it('SUP-UI-06 an option cannot reopen a date the whole listing is off', async () => {
    const user = userEvent.setup();
    board(calendarFixture({ target: 'option', id: OPTION, name: 'Audi', category: 'TRANSPORTATION', periods: [] }, { '2027-02-03': { state: 'BLOCKED', blockedByListing: true } }));
    await user.click(day(/^Wednesday 3 February 2027/));
    expect(screen.getByText(/The whole listing is off that day/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open again' })).toBeNull();
    expect(screen.queryByRole('form', { name: 'Booking periods' })).toBeNull(); // cars are booked by the day
  });

  it('SUP-UI-07 moves between months with the buttons and between days with the arrow keys', async () => {
    const march = calendarFixture({ month: '2027-03' });
    const fetchMock = stubFetch(ok(march), { status: 500, body: { error: { code: 'INTERNAL', message: 'x', requestId: 'r' } } });
    const user = userEvent.setup();
    board();
    const first = day(/^Monday 1 February 2027/);
    first.focus();
    await user.keyboard('{ArrowRight}{ArrowDown}');
    expect(day(/^Tuesday 9 February 2027/)).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}'); // there is no earlier week in this month
    expect(day(/^Tuesday 2 February 2027/)).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(requestUrl(fetchMock)).toBe(`${API}/calendar/venue/${LISTING}?month=2027-03`);
    expect(await screen.findByRole('heading', { name: 'March 2027' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument(); // it says so, and keeps the month it has
    expect(screen.getByRole('heading', { name: 'March 2027' })).toBeInTheDocument();
  });

  it('SUP-UI-07b coming back to the calendar shows what customers booked meanwhile and keeps the chosen dates', async () => {
    const offline = { status: 503, body: { error: { code: 'UNAVAILABLE', message: 'x', requestId: 'r' } } };
    const fetchMock = stubFetch(ok(BUSY), offline);
    const user = userEvent.setup();
    const comeBack = () => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); };
    board();
    await user.click(day(/^Monday 8 February 2027/));
    comeBack();
    expect(await screen.findByRole('button', { name: /^Saturday 6 February 2027.*Hana Bekele/ })).toBeInTheDocument();
    expect(requestUrl(fetchMock)).toBe(`${API}/calendar/venue/${LISTING}?month=2027-02`);
    expect(day(/^Monday 8 February 2027/)).toHaveAttribute('aria-pressed', 'true');
    await new Promise((later) => setTimeout(later, 1100)); // coming back twice within a second counts once
    comeBack(); // the server cannot be reached: the calendar stays, without a message nobody asked for
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(day(/^Saturday 6 February 2027.*Hana Bekele/)).toBeInTheDocument();
  });

  it('SUP-UI-08 refuses missing hours, or no period at all, before sending anything', async () => {
    const fetchMock = stubFetch({ status: 204 }, ok(BUSY));
    const user = userEvent.setup();
    board();
    fireEvent.change(screen.getByLabelText('Lunch starts'), { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: 'Save periods' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter the hours of Lunch');
    for (const name of ['Morning', 'Lunch', 'Dinner']) await user.click(screen.getByRole('checkbox', { name }));
    await user.click(screen.getByRole('button', { name: 'Save periods' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Offer at least one period');
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('checkbox', { name: 'Dinner' }));
    fireEvent.change(screen.getByLabelText('Dinner ends'), { target: { value: '01:00' } }); // the next morning
    await user.click(screen.getByRole('button', { name: 'Save periods' }));
    expect(body(fetchMock)).toEqual({ MORNING: null, LUNCH: null, DINNER: [1080, 1500], FULL_DAY: null });
  });
});
