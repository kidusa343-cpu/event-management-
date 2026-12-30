import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import type { PlanItem, WorkspaceOverview } from '@event-platform/shared';
import { WS_ID, itemFixture, renderInWorkspace, workspaceFixture } from '../workspace-fixtures';

/** The pages that add an event up, as server components with the API stubbed. */
const api = vi.hoisted(() => ({ getPlan: vi.fn(), getWorkspace: vi.fn(), getWorkspaceBookings: vi.fn(), getTasks: vi.fn(), getWorkspaceOverview: vi.fn(), getFlightService: vi.fn() }));
vi.mock('@/lib/server-api', () => ({ ...api, ServerApiError: class extends Error {} }));
vi.mock('@/components/planning/OutsideEvents', () => ({ OutsideEvents: () => null }));
vi.mock('@/components/planning/SupplierContacts', () => ({ SupplierContacts: () => null }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/my-events',
  useSearchParams: () => new URLSearchParams(),
  notFound: vi.fn(),
  redirect: vi.fn(),
}));

import BudgetPage from '@/app/my-events/[id]/budget/page';
import OverviewPage from '@/app/my-events/[id]/overview/page';
import MyPlanningPage from '@/app/planning/[id]/page';

const params = Promise.resolve({ id: WS_ID });
const NOTE = 'Includes a sample flight price for testing, not a real one.';
const booking = (kind: 'VENDOR' | 'FLIGHT'): PlanItem['booking'] => ({ id: '66666666-6666-4666-8666-666666666666', kind, status: 'CONFIRMED', totalMinor: 1, currency: 'USD', label: 'Fri 19 Mar 2027', period: null });
const flight = (o: Partial<PlanItem> = {}) => itemFixture({ id: '88888888-8888-4888-8888-888888888888', source: 'FLIGHT', status: 'SELECTED', title: 'Sample flight: Addis Ababa to Milan', providerName: 'Ethiopian Airlines', image: null, vendor: null, href: '/flights?from=ADD&to=MXP', flight: { offerId: 'ADD.MXP', sample: true }, ...o });
const car = (o: Partial<PlanItem> = {}) => itemFixture({ status: 'SELECTED', ...o });
const plan = (items: PlanItem[]) => ({ items, budget: { selected: [], awaitingCount: 0, unavailableCount: 0, saved: { count: 0, totals: [] }, budget: null } });
const show = async (page: Promise<ReactElement>) => renderInWorkspace(await page);
const booked = (i: PlanItem, kind: 'VENDOR' | 'FLIGHT') => ({ ...i, booking: booking(kind), price: { ...i.price, status: 'BOOKED' as const } });

beforeEach(() => {
  api.getWorkspace.mockResolvedValue(workspaceFixture());
  api.getWorkspaceBookings.mockResolvedValue([]);
  api.getTasks.mockResolvedValue([]);
  api.getFlightService.mockResolvedValue({ available: true, airline: 'Ethiopian Airlines', sample: true, discountPercent: 10 });
});

describe('TOT-UI totals of an event', () => {
  it('TOT-UI-01 the budget names what is booked, a test booking as such, and a sample price in the total', async () => {
    api.getPlan.mockResolvedValue(plan([booked(car(), 'VENDOR'), booked(flight(), 'FLIGHT')]));
    await show(BudgetPage({ params }));
    const row = (name: RegExp) => within(screen.getByRole('row', { name }));
    expect(row(/Mercedes/).getByText('Booked')).toBeInTheDocument();
    expect(row(/Sample flight/).getByText('Test booking')).toBeInTheDocument();
    expect(row(/Sample flight/).getByText('Sample price')).toBeInTheDocument();
    expect(screen.queryByText('Not booked')).toBeNull();
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it('TOT-UI-02 without a flight there is no such note, and what is not booked says so', async () => {
    api.getPlan.mockResolvedValue(plan([car()]));
    await show(BudgetPage({ params }));
    expect(screen.getByText('Not booked')).toBeInTheDocument();
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('TOT-UI-03 My Planning lists the flight under Transportation and marks the total', async () => {
    api.getPlan.mockResolvedValue(plan([flight()]));
    await show(MyPlanningPage({ params }));
    expect(within(screen.getByTestId('planning-total')).getByText(NOTE)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sample flight: Addis Ababa to Milan' })).toHaveAttribute('href', `/my-events/${WS_ID}/explore/flights?from=ADD&to=MXP`);
  });

  it('TOT-UI-04 the overview leads to the flights where there are any, and marks its total', async () => {
    const overview: Partial<WorkspaceOverview> = {
      selected: [booked(flight(), 'FLIGHT')], budget: plan([]).budget, nextSteps: [], progress: { done: 0, total: 6, steps: [] }, priceAlerts: 0,
      upcoming: [], dueTasks: [], pendingSuggestions: [], recentActivity: [], checklist: { done: 0, total: 0, next: [] } as unknown as WorkspaceOverview['checklist'],
    };
    api.getWorkspaceOverview.mockResolvedValue(overview);
    const { unmount } = await show(OverviewPage({ params }));
    expect(screen.getByRole('link', { name: 'Find flights' })).toHaveAttribute('href', `/my-events/${WS_ID}/explore/flights`);
    expect(screen.getByText(/Test booking/)).toBeInTheDocument();
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    unmount();
    api.getFlightService.mockResolvedValue(null);
    await show(OverviewPage({ params }));
    expect(screen.queryByRole('link', { name: 'Find flights' })).toBeNull();
  });
});
