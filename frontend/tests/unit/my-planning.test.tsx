import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleVenueRef, bookingRequestDto } from '../helpers';
import { WS_ID, renderInWorkspace, workspaceFixture } from '../workspace-fixtures';

const nav = vi.hoisted(() => ({ pathname: '/', refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname, useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), refresh: nav.refresh }) }));
const api = vi.hoisted(() => ({ getSelections: vi.fn(), getBookingRequests: vi.fn(), getBookings: vi.fn(), getVendorBookings: vi.fn() }));
vi.mock('@/lib/server-api', () => api);

import { EventSwitcher } from '@/components/planning/EventSwitcher';
import { OutsideEvents } from '@/components/planning/OutsideEvents';
import { PlanningNavLink } from '@/components/planning/PlanningNavLink';
import { RefreshOnReturn } from '@/components/RefreshOnReturn';
import { eventIdInPath, lastPlannedEvent, myPlanningHref } from '@/lib/planning';

const OTHER = '44444444-4444-4444-8444-444444444444';

describe('MYP the single My Planning', () => {
  it('MYP-01 the main link opens the plan of the event being viewed, otherwise the last one', () => {
    nav.pathname = `/my-events/${WS_ID}/explore/venues`;
    const { rerender } = render(<PlanningNavLink />);
    const link = () => screen.getByRole('link', { name: 'My Planning' });
    expect(link()).toHaveAttribute('href', `/planning/${WS_ID}`);
    expect(link()).not.toHaveAttribute('aria-current');
    nav.pathname = '/venues';
    rerender(<PlanningNavLink />);
    expect(link()).toHaveAttribute('href', '/planning');
    nav.pathname = `/planning/${OTHER}/venues`;
    rerender(<PlanningNavLink />);
    expect(link()).toHaveAttribute('href', `/planning/${OTHER}`);
    expect(link()).toHaveAttribute('aria-current', 'page');
  });

  it('MYP-02 addresses carry the event; only real event ids are recognised', () => {
    expect(myPlanningHref(WS_ID)).toBe(`/planning/${WS_ID}`);
    expect(myPlanningHref(WS_ID, 'FOOD_CATERING')).toBe(`/planning/${WS_ID}/food-catering`);
    expect(eventIdInPath(`/my-events/${WS_ID}/overview`)).toBe(WS_ID);
    for (const p of ['/my-events/new', '/planning', `/events/${WS_ID}`, '/']) expect(eventIdInPath(p)).toBeNull();
  });

  it('MYP-03 the last planned event is the one last changed; an untouched event counts from its creation', () => {
    const a = { id: 'a', createdAt: '2027-01-01T00:00:00.000Z', lastPlannedAt: '2027-01-09T00:00:00.000Z' };
    const b = { id: 'b', createdAt: '2027-01-05T00:00:00.000Z', lastPlannedAt: null };
    expect(lastPlannedEvent([b, a])?.id).toBe('a');
    expect(lastPlannedEvent([a, { ...b, createdAt: '2027-01-10T00:00:00.000Z' }])?.id).toBe('b');
    expect(lastPlannedEvent([])).toBeNull();
  });

  it('MYP-04 the switcher lists the events, marks the current one, and is left out for a single event', () => {
    const events = [workspaceFixture(), workspaceFixture('OWNER', { id: OTHER, name: 'Dad turns 60', startDate: null, endDate: null })];
    const { rerender } = render(<EventSwitcher events={events} current={OTHER} />);
    const links = within(screen.getByRole('navigation', { name: 'Choose an event' })).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual([`/planning/${OTHER}`, `/planning/${WS_ID}`]);
    expect(links[0]).toHaveAttribute('aria-current', 'page');
    expect(links[0]).toHaveTextContent('Date not set');
    expect(links[1]).not.toHaveAttribute('aria-current');
    rerender(<EventSwitcher events={events.slice(0, 1)} current={WS_ID} />);
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('MYP-05 coming back to the tab reloads the plan and its total', () => {
    nav.pathname = `/planning/${WS_ID}`;
    const { unmount } = render(<RefreshOnReturn />);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    unmount();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('MYP-OUT saved or booked without an event', () => {
  const booking = (over: Record<string, unknown>) => ({
    id: 'b1', status: 'CONFIRMED', venue: sampleVenueRef, startsAt: '2027-02-06T16:00:00.000Z', endsAt: '2027-02-06T20:00:00.000Z', timezone: 'UTC', guestCount: 80,
    currency: 'USD', totalMinor: 212_750, depositMinor: 63_825, confirmedAt: '2027-01-01T00:00:00.000Z', eventId: OTHER, workspaceId: null, ...over,
  });
  const vendorBooking = (over: Record<string, unknown>) => ({
    id: 'v1', status: 'CONFIRMED', category: 'TRANSPORTATION', vendor: { slug: 'cars', name: 'City Cars' }, option: { slug: 'van', name: 'Seven-seat van', subtitle: '' },
    packageName: 'Full day', period: null, startDate: '2027-02-06', endDate: '2027-02-07', currency: 'ETB', lines: [], totalMinor: 900_000, confirmedAt: '2027-01-01T00:00:00.000Z', workspaceId: null, planItemId: null, ...over,
  });
  beforeEach(() => {
    for (const f of Object.values(api)) f.mockReset().mockResolvedValue([]);
  });

  it('MYP-06 shows only what belongs to no event, says cancelled when it is, and offers saved venues to this event', async () => {
    api.getSelections.mockResolvedValue([
      { list: 'MAYBE', venue: sampleVenueRef },
      { list: 'MY_CHOICES', venue: { ...sampleVenueRef, id: OTHER, slug: 'planned-hall', name: 'Planned Hall' } },
    ]);
    api.getBookings.mockResolvedValue([
      booking({}),
      booking({ id: 'b2', workspaceId: WS_ID, venue: { ...sampleVenueRef, name: 'In An Event' } }),
      booking({ id: 'b3', status: 'CANCELLED', venue: { ...sampleVenueRef, name: 'Called Off Hall' } }),
    ]);
    api.getVendorBookings.mockResolvedValue([vendorBooking({}), vendorBooking({ id: 'v2', planItemId: WS_ID, option: { slug: 'x', name: 'Event limousine', subtitle: '' } })]);
    api.getBookingRequests.mockResolvedValue([bookingRequestDto(), bookingRequestDto({ id: OTHER, status: 'DECLINED', declineReason: 'Closed' })]);
    renderInWorkspace((await OutsideEvents({ inEvent: true, plannedHrefs: ['/venues/planned-hall', null] }))!);

    const saved = screen.getByRole('region', { name: /Saved venues/ });
    expect(saved).toHaveTextContent('Maybe · no event yet · not reserved');
    expect(screen.queryByText('Planned Hall')).toBeNull(); // already in this plan
    expect(screen.getByRole('button', { name: 'Bring in my saved venues' })).toBeInTheDocument();
    const confirmed = screen.getByRole('region', { name: /Confirmed bookings/ });
    expect(within(confirmed).getAllByRole('listitem')).toHaveLength(2);
    expect(confirmed).toHaveTextContent('Seven-seat van');
    expect(screen.queryByText('In An Event')).toBeNull();
    expect(screen.queryByText('Event limousine')).toBeNull();
    const cancelled = screen.getByText('Called Off Hall').closest('li')!;
    expect(cancelled).toHaveTextContent('Cancelled · the date is free again');
    expect(cancelled).not.toHaveTextContent('date secured');
    expect(within(cancelled).queryByRole('link')).toBeNull();
    expect(screen.getByText(/Declined — Closed/)).toBeInTheDocument();
  });

  it('MYP-07 is left out entirely when there is nothing outside events', async () => {
    api.getBookings.mockResolvedValue([booking({ workspaceId: WS_ID })]);
    expect(await OutsideEvents({})).toBeNull();
  });
});
