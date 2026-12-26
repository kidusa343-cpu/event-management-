import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { workspaceActionsFor, type SuggestionDetail, type Task } from '@event-platform/shared';
import { PlanningProvider } from '@/components/planning/PlanningContext';
import { AddToWorkspace } from '@/components/workspace/AddToWorkspace';
import { CreateWorkspaceWizard } from '@/components/workspace/CreateWorkspaceWizard';
import { PlanItemCard } from '@/components/workspace/PlanItemCard';
import { SuggestionThread } from '@/components/workspace/SuggestionThread';
import { TaskBoard } from '@/components/workspace/TaskBoard';
import { SaveIndicator } from '@/components/workspace/WorkspaceContext';
import { WorkspaceShell } from '@/components/workspace/WorkspaceShell';
import type { PlanningEvent } from '@/lib/planning';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { EDITOR_ID, NOW, OWNER_ID, WS_ID, itemFixture, ok, renderInWorkspace, workspaceFixture } from '../workspace-fixtures';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), segment: 'schedule' as string | null, search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh }),
  usePathname: () => '/vendors/meridian-chauffeurs/mercedes-s-class',
  useSelectedLayoutSegment: () => nav.segment,
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  nav.push.mockReset();
  nav.refresh.mockReset();
  nav.search = '';
});

const body = (mock: ReturnType<typeof stubFetch>, call = 0) => JSON.parse(String(requestInit(mock, call).body)) as Record<string, unknown>;

describe('WS-UI-NEW creation wizard', () => {
  it('WS-UI-01 requires only a type and a name; everything else is optional', async () => {
    const fetchMock = stubFetch(ok(workspaceFixture()));
    const user = userEvent.setup();
    render(<CreateWorkspaceWizard />);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose the kind of event');
    await user.click(screen.getByRole('radio', { name: /Wedding/ }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give your event a name');
    await user.type(screen.getByLabelText('Name your event'), 'Our wedding');
    await user.click(screen.getByRole('button', { name: 'Skip the rest and create' }));
    expect(requestUrl(fetchMock)).toBe('/api/v1/workspaces');
    expect(body(fetchMock)).toEqual({ name: 'Our wedding', eventType: 'WEDDING', locationKind: 'UNDECIDED', currency: 'ETB' });
    expect(nav.push).toHaveBeenCalledWith(`/my-events/${WS_ID}/overview`);
  });

  it('WS-UI-02 offers the five location choices (no destination) and never requires naming "Other place"', async () => {
    const fetchMock = stubFetch(ok(workspaceFixture()));
    const user = userEvent.setup();
    render(<CreateWorkspaceWizard />);
    await user.click(screen.getByRole('radio', { name: /Birthday/ }));
    await user.type(screen.getByLabelText('Name your event'), 'Sara turns 30');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    const radios = screen.getAllByRole('radio').map((r) => r.closest('label')!.textContent);
    expect(radios.map((t) => t!.split(/(?=[A-Z][a-z]+ [a-z])/)[0])).toHaveLength(5);
    expect(screen.queryByText(/Destination/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Other place/i }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.type(screen.getByLabelText('Budget'), '25000');
    await user.click(screen.getByRole('button', { name: 'Create my event' }));
    expect(body(fetchMock)).toEqual({ name: 'Sara turns 30', eventType: 'BIRTHDAY', locationKind: 'OTHER', budgetMinor: 2_500_000, currency: 'ETB' });
  });
});

describe('WS-UI-ITEM plan item permissions and pricing', () => {
  it('WS-UI-03 the owner chooses a saved item and can undo', async () => {
    const chosen = itemFixture({ status: 'SELECTED', version: 4 });
    const fetchMock = stubFetch(ok(chosen), ok({ ...chosen, status: 'SAVED', version: 5 }));
    const user = userEvent.setup();
    renderInWorkspace(<ul><PlanItemCard item={itemFixture()} chosenInCategory={[]} /></ul>);
    expect(screen.getByText('Maybe')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Move to My Choices' }));
    expect(body(fetchMock)).toEqual({ version: 3, status: 'SELECTED' });
    expect(await screen.findByText('Mercedes S-Class moved to My Choices')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(body(fetchMock, 1)).toEqual({ version: 4, status: 'SAVED' });
    expect(nav.refresh).toHaveBeenCalled();
  });

  it('WS-UI-04 an editor cannot choose: it suggests the exact item to the owner instead', async () => {
    const fetchMock = stubFetch(ok({}));
    const user = userEvent.setup();
    renderInWorkspace(<ul><PlanItemCard item={itemFixture()} chosenInCategory={[]} /></ul>, 'EDITOR');
    expect(screen.queryByRole('button', { name: 'Move to My Choices' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Suggest for My Choices' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/workspaces/${WS_ID}/suggestions`);
    expect(body(fetchMock)).toEqual({ kind: 'TRANSPORT', title: 'Choose Mercedes S-Class', proposal: { type: 'SELECT_ITEM', itemId: itemFixture().id } });
  });

  it('WS-UI-05 a viewer sees the plan without any action', () => {
    const { container } = renderInWorkspace(<ul><PlanItemCard item={itemFixture()} chosenInCategory={[]} /></ul>, 'VIEWER');
    expect(within(container.querySelector<HTMLElement>('li.ws-item')!).queryAllByRole('button')).toHaveLength(0);
  });

  it('WS-UI-06 shows "Awaiting confirmation" for unknown prices and itemises listed ones', async () => {
    const awaiting = itemFixture({ id: '55555555-5555-4555-8555-555555555555', price: { status: 'AWAITING', currency: null, lines: [], totalMinor: null, pricedAt: null, note: 'Set the date to price this venue.' } });
    const { container } = renderInWorkspace(<ul><PlanItemCard item={awaiting} chosenInCategory={[]} /><PlanItemCard item={itemFixture()} chosenInCategory={[]} /></ul>);
    expect(screen.getAllByText('Awaiting confirmation').length).toBeGreaterThan(0);
    expect(screen.getByText('Set the date to price this venue.')).toBeInTheDocument();
    const listed = container.querySelectorAll<HTMLElement>('li.ws-item')[1]!;
    expect(within(listed).getByText('Half day')).toBeInTheDocument();
    expect(within(listed).getByText('Decorated car')).toBeInTheDocument();
  });

  it('WS-UI-07 a changed listing price is only shown for review; only the owner can accept it', async () => {
    const changed = itemFixture({ listingState: 'CHANGED', pendingPrice: { ...itemFixture().price, totalMinor: 1_500_000 } });
    const fetchMock = stubFetch(ok({ ...changed, listingState: 'AVAILABLE', pendingPrice: null }));
    const user = userEvent.setup();
    const { unmount } = renderInWorkspace(<ul><PlanItemCard item={changed} chosenInCategory={[]} /></ul>, 'ADMIN', EDITOR_ID);
    expect(screen.getByText(/the owner accepts the new one/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept new price' })).not.toBeInTheDocument();
    unmount();
    renderInWorkspace(<ul><PlanItemCard item={changed} chosenInCategory={[]} /></ul>);
    await user.click(screen.getByRole('button', { name: 'Accept new price' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/workspaces/${WS_ID}/items/${changed.id}/accept-price`);
    expect(body(fetchMock)).toEqual({ version: 3 });
  });

  it('WS-UI-08 removing offers undo, which restores the item', async () => {
    const fetchMock = stubFetch({ status: 204 }, ok(itemFixture()));
    const user = userEvent.setup();
    renderInWorkspace(<ul><PlanItemCard item={itemFixture()} chosenInCategory={[]} /></ul>);
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(requestInit(fetchMock).method).toBe('DELETE');
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(requestUrl(fetchMock, 1)).toBe(`/api/v1/workspaces/${WS_ID}/items/${itemFixture().id}/restore`);
  });

  it('WS-UI-09 a failed save is reported and the indicator says it was not saved', async () => {
    stubFetch({ status: 409, body: { error: { code: 'VERSION_CONFLICT', message: 'x', requestId: 'r' } } });
    const user = userEvent.setup();
    renderInWorkspace(<><SaveIndicator /><ul><PlanItemCard item={itemFixture()} chosenInCategory={[]} /></ul></>);
    expect(screen.getByRole('status')).toHaveTextContent('All changes saved');
    await user.click(screen.getByRole('button', { name: 'Move to My Choices' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else just changed this');
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Not saved');
  });
});

const suggestion = (overrides: Partial<SuggestionDetail> = {}): SuggestionDetail => ({
  id: '66666666-6666-4666-8666-666666666666',
  kind: 'TRANSPORT',
  title: 'Consider Mercedes S-Class',
  description: 'For the couple',
  reason: 'Comfortable',
  proposal: { type: 'SELECT_ITEM', itemId: itemFixture().id },
  subject: { title: 'Mercedes S-Class', subtitle: null, image: null, href: null, category: 'TRANSPORTATION' },
  price: itemFixture().price,
  status: 'PENDING',
  author: { id: EDITOR_ID, displayName: 'Edna Editor' },
  decidedBy: null,
  decidedAt: null,
  decisionNote: null,
  appliedRef: null,
  attachments: [],
  commentCount: 0,
  version: 2,
  createdAt: NOW,
  updatedAt: NOW,
  comments: [],
  history: [{ id: '77777777-7777-4777-8777-777777777777', kind: 'CREATED', actor: { id: EDITOR_ID, displayName: 'Edna Editor' }, note: null, createdAt: NOW }],
  ...overrides,
});

describe('WS-UI-SUG suggestions', () => {
  it('WS-UI-10 only the owner gets the decision; approving sends the version and never books', async () => {
    const fetchMock = stubFetch(ok({ ...suggestion(), status: 'APPROVED' }));
    const user = userEvent.setup();
    renderInWorkspace(<SuggestionThread suggestion={suggestion()} />);
    expect(screen.getByText(/Approving never books or pays for anything/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Note/), 'Lovely');
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/workspaces/${WS_ID}/suggestions/${suggestion().id}/decision`);
    expect(body(fetchMock)).toEqual({ decision: 'APPROVE', version: 2, note: 'Lovely' });
  });

  it('WS-UI-11 the author (an editor) can revise or withdraw but not approve', () => {
    renderInWorkspace(<SuggestionThread suggestion={suggestion({ status: 'CHANGES_REQUESTED' })} />, 'EDITOR');
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.getByText(/Waiting for Olivia Owner to decide/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revise' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeInTheDocument();
  });
});

const card = (role: 'OWNER' | 'EDITOR' | 'VIEWER') => ({ ...workspaceFixture(role), actions: workspaceActionsFor(role), progress: { steps: [], done: 0, total: 6 }, preview: [], selectedCount: 0, memberCount: 2 });
const selection = { packageId: '88888888-8888-4888-8888-888888888888', quantities: { days: 2 }, extras: [{ id: '99999999-9999-4999-8999-999999999999', quantity: 1 }] };
const vendorTarget = (sel: typeof selection | null) => ({ source: 'VENDOR_OPTION' as const, vendorSlug: 'meridian-chauffeurs', optionSlug: 'mercedes-s-class', selection: sel });
const addProps = { name: 'Mercedes S-Class', category: 'TRANSPORTATION' as const, photo: { url: '/vendors/meridian-chauffeurs/1.jpg', alt: 'Car' }, href: '/vendors/meridian-chauffeurs/mercedes-s-class' };
const planning = (o: Partial<PlanningEvent> = {}): PlanningEvent => ({
  id: WS_ID, name: 'Hana & Dawit’s wedding', base: `/my-events/${WS_ID}/explore`, canDecide: true, canSave: true, canSuggest: true,
  planned: [], choices: 0, maybe: 0, totals: [], ...o,
});

describe('WS-UI-ADD add to my event from a vendor option', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('WS-UI-12 asks a signed-out visitor to sign in and come back', async () => {
    stubFetch({ status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' } } });
    render(<AddToWorkspace {...addProps} target={vendorTarget(selection)} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add to my event' }));
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login?next=%2Fvendors%2Fmeridian-chauffeurs%2Fmercedes-s-class');
  });

  it('WS-UI-13 the owner adds the exact package, quantities and extras to My Choices — never a price', async () => {
    const fetchMock = stubFetch(ok([card('OWNER'), card('VIEWER')]), ok(itemFixture({ status: 'SELECTED' })));
    const user = userEvent.setup();
    render(<AddToWorkspace {...addProps} target={vendorTarget(selection)} />);
    await user.click(screen.getByRole('button', { name: 'Add to my event' }));
    await user.click(await screen.findByRole('button', { name: 'Add to My Choices' }));
    expect(requestUrl(fetchMock, 1)).toBe(`/api/v1/workspaces/${WS_ID}/items`);
    expect(body(fetchMock, 1)).toEqual({ source: 'VENDOR_OPTION', vendorSlug: 'meridian-chauffeurs', optionSlug: 'mercedes-s-class', ...selection, status: 'SELECTED' });
    expect(await screen.findByRole('status')).toHaveTextContent('Added to My Choices');
    expect(screen.getByRole('link', { name: 'Open in My Planning' })).toHaveAttribute('href', `/planning/${WS_ID}`);
  });

  it('WS-UI-14 an editor suggests it to the owner; an invalid configuration cannot be added', async () => {
    const fetchMock = stubFetch(ok([card('EDITOR')]), ok({}));
    const user = userEvent.setup();
    const { rerender } = render(<AddToWorkspace {...addProps} target={vendorTarget(null)} />);
    await user.click(screen.getByRole('button', { name: 'Add to my event' }));
    const suggest = await screen.findByRole('button', { name: 'Suggest to Olivia Owner' });
    expect(suggest).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Add to My Choices' })).not.toBeInTheDocument();
    rerender(<AddToWorkspace {...addProps} target={vendorTarget(selection)} />);
    await user.click(screen.getByRole('button', { name: 'Suggest to Olivia Owner' }));
    expect(body(fetchMock, 1)).toMatchObject({ kind: 'TRANSPORT', proposal: { type: 'ADD_ITEM', item: { source: 'VENDOR_OPTION', status: 'SAVED' } } });
  });

  it('WS-UI-14a inside an event it adds straight to that event, stays on the page and refreshes My Planning', async () => {
    const fetchMock = stubFetch(ok(itemFixture({ status: 'SELECTED' })));
    const user = userEvent.setup();
    render(<PlanningProvider plan={planning()}><AddToWorkspace {...addProps} target={vendorTarget(selection)} /></PlanningProvider>);
    expect(screen.queryByRole('button', { name: 'Add to my event' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add to My Choices' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/workspaces/${WS_ID}/items`);
    expect(body(fetchMock)).toMatchObject({ source: 'VENDOR_OPTION', status: 'SELECTED' });
    expect(await screen.findByTestId('planning-notice')).toHaveTextContent('Mercedes S-Class added to My Choices.');
    expect(screen.getByRole('link', { name: 'See My Planning' })).toHaveAttribute('href', `/planning/${WS_ID}`);
    expect(nav.refresh).toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('WS-UI-14b Maybe for an admin, a suggestion for an editor', async () => {
    const fetchMock = stubFetch(ok(itemFixture()), ok({}));
    const user = userEvent.setup();
    const { unmount } = render(<PlanningProvider plan={planning({ canDecide: false })}><AddToWorkspace {...addProps} target={{ source: 'VENUE', venueId: WS_ID }} category="VENUES" href="/venues/garden-hall" /></PlanningProvider>);
    expect(screen.queryByRole('button', { name: 'Add to My Choices' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add to Maybe' }));
    expect(body(fetchMock)).toEqual({ source: 'VENUE', venueId: WS_ID, status: 'SAVED' });
    unmount();
    render(<PlanningProvider plan={planning({ canDecide: false, canSave: false })}><AddToWorkspace {...addProps} target={vendorTarget(selection)} /></PlanningProvider>);
    await user.click(screen.getByRole('button', { name: 'Suggest to the owner' }));
    expect(body(fetchMock, 1)).toMatchObject({ kind: 'TRANSPORT', proposal: { type: 'ADD_ITEM', item: { status: 'SAVED' } } });
  });

  it('WS-UI-14c a listing already in the plan says so and can be moved or removed; a booked one cannot', async () => {
    const ITEM = '44444444-4444-4444-8444-444444444444';
    const planned = { id: ITEM, href: addProps.href, status: 'SELECTED' as const, version: 3, booked: false, bookingLabel: null, packageId: selection.packageId };
    const fetchMock = stubFetch(ok(itemFixture({ status: 'SAVED' })), { status: 204 });
    const user = userEvent.setup();
    const { unmount } = render(<PlanningProvider plan={planning({ planned: [planned] })}><AddToWorkspace {...addProps} target={vendorTarget(selection)} /></PlanningProvider>);
    expect(screen.getByTestId('planning-status')).toHaveTextContent('In My Choices for Hana & Dawit’s wedding');
    expect(screen.queryByRole('button', { name: 'Add to My Choices' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Move to Maybe' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/workspaces/${WS_ID}/items/${ITEM}`);
    expect(requestInit(fetchMock).method).toBe('PATCH');
    expect(body(fetchMock)).toEqual({ version: 3, status: 'SAVED' });
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(requestInit(fetchMock, 1).method).toBe('DELETE');
    expect(nav.refresh).toHaveBeenCalledTimes(2);
    unmount();
    render(<PlanningProvider plan={planning({ planned: [{ ...planned, booked: true, bookingLabel: 'Tue 12 Jan 2027' }] })}><AddToWorkspace {...addProps} target={vendorTarget(selection)} /></PlanningProvider>);
    expect(screen.getByTestId('planning-status')).toHaveTextContent('Booked · Tue 12 Jan 2027');
    expect(screen.queryByRole('button', { name: /Move|Remove/ })).toBeNull();
  });
});

const task = (overrides: Partial<Task>): Task => ({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', parentId: null, title: 'Book the cake', notes: null, status: 'TODO', priority: 'NORMAL', dueDate: null, remindAt: null,
  assignee: null, category: null, suggestedKey: null, completedAt: null, version: 1, createdAt: NOW, ...overrides,
});

describe('WS-UI-TASK tasks', () => {
  it('WS-UI-15 an editor updates only tasks assigned to them, and nothing is forced', () => {
    const mine = task({ assignee: { id: EDITOR_ID, displayName: 'Edna Editor' } });
    const theirs = task({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', title: 'Send invitations', assignee: { id: OWNER_ID, displayName: 'Olivia Owner' } });
    renderInWorkspace(<TaskBoard tasks={[mine, theirs]} suggestions={[{ key: 'cake', title: 'Order the cake', daysBefore: 14, dueDate: null }]} assignees={[]} />, 'EDITOR');
    expect(screen.getByLabelText('Status of Book the cake')).toBeInTheDocument();
    expect(screen.queryByLabelText('Status of Send invitations')).not.toBeInTheDocument();
    expect(screen.queryByText(/Ideas for tasks/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suggest a task' })).toBeInTheDocument();
  });

  it('WS-UI-16 the owner adds only the suggested tasks they pick', async () => {
    const fetchMock = stubFetch(ok([task({ suggestedKey: 'cake' })]));
    const user = userEvent.setup();
    renderInWorkspace(<TaskBoard tasks={[]} suggestions={[{ key: 'cake', title: 'Order the cake', daysBefore: 14, dueDate: '2027-03-06' }, { key: 'dj', title: 'Book a DJ', daysBefore: 30, dueDate: null }]} assignees={[]} />);
    expect(screen.getByText('No tasks — and that’s fine')).toBeInTheDocument();
    await user.click(screen.getByText(/Ideas for tasks/));
    await user.click(screen.getByLabelText(/Order the cake/));
    await user.click(screen.getByRole('button', { name: 'Add selected' }));
    expect(body(fetchMock)).toEqual({ keys: ['cake'] });
  });
});

describe('WS-UI-TASK2 task changes', () => {
  const assignees = [{ id: EDITOR_ID, displayName: 'Edna Editor' }];

  it('WS-UI-19a the owner adds a task with priority, due date and assignee', async () => {
    const fetchMock = stubFetch(ok(task({})));
    const user = userEvent.setup();
    renderInWorkspace(<TaskBoard tasks={[]} suggestions={[]} assignees={assignees} />);
    await user.click(screen.getByRole('button', { name: 'Add a task' }));
    await user.type(screen.getByLabelText('Task'), 'Book the photographer');
    await user.selectOptions(screen.getByLabelText('Priority'), 'HIGH');
    await user.type(screen.getByLabelText(/^Due/), '2027-02-01');
    await user.selectOptions(screen.getByLabelText(/Who’s doing it/), EDITOR_ID);
    await user.click(screen.getByRole('button', { name: 'Add task' }));
    expect(body(fetchMock)).toEqual({ title: 'Book the photographer', notes: null, dueDate: '2027-02-01', priority: 'HIGH', assigneeId: EDITOR_ID, remindAt: null });
  });

  it('WS-UI-19b completing a task can be undone; statuses include “not needed”; removal is undoable', async () => {
    const t = task({});
    const fetchMock = stubFetch(ok({ ...t, status: 'DONE', version: 2 }), ok(t), { status: 204 }, { status: 204 });
    const user = userEvent.setup();
    renderInWorkspace(<TaskBoard tasks={[t]} suggestions={[]} assignees={assignees} />);
    const status = screen.getByLabelText('Status of Book the cake');
    expect([...status.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['To do', 'In progress', 'Completed', 'Not needed']);
    await user.selectOptions(status, 'DONE');
    expect(body(fetchMock)).toEqual({ status: 'DONE', version: 1 });
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(body(fetchMock, 1)).toEqual({ status: 'TODO', version: 2 });
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(requestUrl(fetchMock, 3)).toBe(`/api/v1/workspaces/${WS_ID}/tasks/${t.id}/restore`);
  });

  it('WS-UI-19c an assigned editor breaks their task into subtasks for themselves', async () => {
    const mine = task({ assignee: { id: EDITOR_ID, displayName: 'Edna Editor' } });
    const sub = task({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', parentId: mine.id, title: 'Taste samples', status: 'DONE' });
    const fetchMock = stubFetch(ok(task({ parentId: mine.id })));
    const user = userEvent.setup();
    renderInWorkspace(<TaskBoard tasks={[mine, sub]} suggestions={[]} assignees={assignees} />, 'EDITOR');
    expect(screen.getByRole('list', { name: 'Subtasks of Book the cake' })).toHaveTextContent('Taste samples');
    await user.click(screen.getByRole('button', { name: 'Add subtask' }));
    await user.type(screen.getByLabelText('Task'), 'Call the bakery');
    await user.click(screen.getByRole('button', { name: 'Add task' }));
    expect(body(fetchMock)).toMatchObject({ title: 'Call the bakery', parentId: mine.id, assigneeId: EDITOR_ID });
    await user.click(screen.getByRole('button', { name: 'Done & not needed' }));
    expect(screen.getByText('Nothing here.')).toBeInTheDocument();
  });

  it('WS-UI-19d editing a task keeps its version', async () => {
    const fetchMock = stubFetch(ok(task({ title: 'Order the cake' })));
    const user = userEvent.setup();
    renderInWorkspace(<TaskBoard tasks={[task({ version: 4 })]} suggestions={[]} assignees={assignees} />);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.clear(screen.getByLabelText('Task'));
    await user.type(screen.getByLabelText('Task'), 'Order the cake');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(body(fetchMock)).toMatchObject({ title: 'Order the cake', version: 4 });
  });
});

describe('WS-UI-SHELL one workspace shell', () => {
  it('WS-UI-17 shows identity, role and all sections with the current one marked', () => {
    nav.segment = 'budget';
    render(<WorkspaceShell workspace={workspaceFixture('EDITOR')} userId={EDITOR_ID}><p>Section</p></WorkspaceShell>);
    expect(screen.getByRole('heading', { level: 1, name: 'Hana & Dawit’s wedding' })).toBeInTheDocument();
    expect(screen.getByText(/Editor · planned by Olivia Owner/)).toBeInTheDocument();
    const nav$ = screen.getByRole('navigation', { name: 'Workspace sections' });
    expect(within(nav$).getAllByRole('link')).toHaveLength(9);
    expect(within(nav$).queryByRole('link', { name: 'My Planning' })).toBeNull(); // only in the main navigation
    expect(within(nav$).getByRole('link', { name: 'Explore' })).toHaveAttribute('href', `/my-events/${WS_ID}/explore`);
    expect(within(nav$).getByRole('link', { name: 'Budget' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('button', { name: 'Edit details' })).not.toBeInTheDocument();
  });

  it('WS-UI-18 the owner can edit details; “?edit=details” opens the editor', () => {
    nav.search = 'edit=details';
    render(<WorkspaceShell workspace={workspaceFixture('OWNER')} userId={OWNER_ID}><p>Section</p></WorkspaceShell>);
    expect(screen.getByRole('form', { name: 'Event details' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close details' })).toBeInTheDocument();
  });
});
