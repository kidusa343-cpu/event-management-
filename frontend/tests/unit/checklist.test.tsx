import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKSPACE_EVENT_TYPES, recommendationFor, type Task, type Workspace, type WorkspaceRole } from '@event-platform/shared';
import ChecklistLoading from '@/app/my-events/[id]/tasks/loading';
import { Checklist } from '@/components/workspace/Checklist';
import { ChecklistCard } from '@/components/workspace/ChecklistCard';
import { WorkspaceProvider } from '@/components/workspace/WorkspaceContext';
import { recommendationHref } from '@/lib/planning';
import { EVENT_TYPE_BLURBS, EVENT_TYPE_PHOTOS } from '@/lib/workspace-format';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { EDITOR_ID, NOW, OWNER_ID, WS_ID, ok, renderInWorkspace, workspaceFixture } from '../workspace-fixtures';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => nav }));
beforeEach(() => nav.refresh.mockReset());

const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa${String(n).padStart(2, '0')}`;
const task = (n: number, title: string, over: Partial<Task> = {}): Task => ({
  id: id(n), parentId: null, title, notes: null, status: 'TODO', priority: 'NORMAL', dueDate: null, remindAt: null,
  assignee: null, category: null, suggestedKey: null, completedBy: null, completedAt: null, version: 1, createdAt: NOW, ...over,
});
const venue = (over: Partial<Task> = {}) => task(1, 'Venue', { suggestedKey: 'venue', category: 'VENUES', ...over });
const makeup = (over: Partial<Task> = {}) => task(2, 'Make-up & hair', { suggestedKey: 'makeup', category: 'OTHER_SERVICES', ...over });
const own = (over: Partial<Task> = {}) => task(3, 'Order the rings', over);
const body = (mock: ReturnType<typeof stubFetch>, call = 0) => JSON.parse(String(requestInit(mock, call).body)) as Record<string, unknown>;
const show = (tasks: Task[], props: Partial<Parameters<typeof Checklist>[0]> = {}, role: WorkspaceRole = 'OWNER', overrides: Partial<Workspace> = {}) =>
  renderInWorkspace(<Checklist tasks={tasks} removed={[]} assignees={[]} {...props} />, role, undefined, overrides);
const row = (title: string) => screen.getByRole('checkbox', { name: title }).closest('li')!;
const summary = () => screen.getByRole('region', { name: 'Summary' });

describe('CHK-UI the checklist', () => {
  it('CHK-UI-00 while the list is on its way its place is already there', () => {
    render(<ChecklistLoading />);
    expect(screen.getByRole('heading', { level: 2, name: 'Checklist' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Opening your checklist…');
    expect(screen.queryByRole('checkbox')).toBeNull(); // nothing that looks usable and is not
  });

  it('CHK-UI-01 each recommendation says what it is for and leads to where it is arranged', () => {
    show([venue(), makeup(), task(4, 'Guest list', { suggestedKey: 'guest-list' }), task(5, 'Travel documents', { suggestedKey: 'documents' }), own()]);
    expect(screen.getAllByRole('checkbox').map((b) => (b as HTMLInputElement).checked)).toEqual([false, false, false, false, false]);
    expect(row('Venue')).toHaveTextContent('The place where it all happens');
    expect(within(row('Venue')).getByRole('link', { name: 'Browse venues' })).toHaveAttribute('href', `/my-events/${WS_ID}/explore/venues`);
    expect(within(row('Make-up & hair')).getByRole('link', { name: 'Browse artists' })).toHaveAttribute('href', `/my-events/${WS_ID}/explore/other-services?tag=service%3Amakeup`);
    expect(within(row('Guest list')).getByRole('link', { name: 'Open guest list' })).toHaveAttribute('href', `/my-events/${WS_ID}/guests`);
    expect(within(row('Travel documents')).queryByRole('link')).toBeNull();
    expect(within(row('Order the rings')).queryByRole('link')).toBeNull();
  });

  it('CHK-UI-01b a small arrow marks the link of what is still open; what is done, or has no place to go, has none', () => {
    show([venue(), task(4, 'Guest list', { suggestedKey: 'guest-list' }), task(5, 'Travel documents', { suggestedKey: 'documents' }), own(), makeup({ status: 'DONE' })]);
    const arrows = (title: string) => row(title).querySelectorAll('a .ws-check__arrow[aria-hidden="true"]');
    expect(arrows('Venue')).toHaveLength(1);
    expect(arrows('Guest list')).toHaveLength(1);
    for (const title of ['Travel documents', 'Order the rings', 'Make-up & hair']) expect(arrows(title)).toHaveLength(0);
    expect(within(row('Venue')).getAllByRole('link')).toHaveLength(1); // one way there, not two
  });

  it('CHK-UI-01c the check icon says what pressing it does', () => {
    show([venue(), own({ status: 'DONE' })]);
    expect(screen.getByRole('checkbox', { name: 'Venue' })).toHaveAccessibleDescription('Mark as done');
    expect(screen.getByRole('checkbox', { name: 'Order the rings' })).toHaveAccessibleDescription('Mark as not done');
  });

  it('CHK-UI-02 a tick shows at once, here and in the summary, and can be undone', async () => {
    const fetchMock = stubFetch(ok(own({ status: 'DONE', version: 2 })), ok(own({ version: 3 })));
    const user = userEvent.setup();
    show([venue(), own()]);
    await user.click(screen.getByRole('checkbox', { name: 'Order the rings' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/workspaces/${WS_ID}/tasks/${id(3)}`);
    expect(body(fetchMock)).toEqual({ status: 'DONE', version: 1 });
    expect(screen.getByRole('checkbox', { name: 'Order the rings' })).toBeChecked(); // before the page has been refreshed
    expect(within(summary()).getByRole('heading', { level: 3 })).toHaveTextContent('1 of 2 done');
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(body(fetchMock, 1)).toEqual({ status: 'TODO', version: 2 });
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Order the rings' })).not.toBeChecked());
  });

  it('CHK-UI-03 a tick that could not be saved is taken back, with the reason', async () => {
    stubFetch({ status: 409, body: { error: { code: 'VERSION_CONFLICT', message: 'x', requestId: 'r' } } });
    const user = userEvent.setup();
    show([own()]);
    await user.click(screen.getByRole('checkbox', { name: 'Order the rings' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Order the rings' })).not.toBeChecked();
  });

  it('CHK-UI-04 what is arranged is ticked and says why; it can be opened again by hand', async () => {
    const booked = venue({ status: 'DONE', completedBy: { kind: 'BOOKED', names: ['Azure Cove'] }, version: 4 });
    const fetchMock = stubFetch(ok(venue({ version: 5 })));
    const user = userEvent.setup();
    show([
      booked,
      makeup({ status: 'DONE', completedBy: { kind: 'CHOSEN', names: ['Glow', 'Sara', 'Hana'] } }),
      task(4, 'Guest list', { suggestedKey: 'guest-list', status: 'DONE', completedBy: { kind: 'GUESTS', names: [] } }),
      task(5, 'Budget', { suggestedKey: 'set-budget', status: 'DONE', completedBy: { kind: 'BUDGET', names: [] } }),
      task(6, 'Agenda', { suggestedKey: 'agenda', status: 'DONE', completedBy: { kind: 'SCHEDULE', names: [] } }),
    ]);
    expect(row('Venue')).toHaveTextContent('Booked: Azure Cove');
    expect(row('Make-up & hair')).toHaveTextContent('In My Choices, not booked yet: Glow, Sara and 1 other');
    expect(row('Guest list')).toHaveTextContent('You have started your guest list');
    expect(row('Agenda')).toHaveTextContent('You have started your schedule');
    expect(row('Budget')).toHaveTextContent('Your budget is set');
    expect(within(row('Venue')).getByRole('link', { name: 'See it in My Planning' })).toHaveAttribute('href', `/planning/${WS_ID}`);
    await user.click(screen.getByRole('checkbox', { name: 'Venue' }));
    expect(body(fetchMock)).toEqual({ status: 'TODO', version: 4 });
    expect(screen.getByRole('checkbox', { name: 'Venue' })).not.toBeChecked();
  });

  it('CHK-UI-05 what is not needed is removed, with Undo; a removed recommendation can be put back later', async () => {
    const fetchMock = stubFetch({ status: 204 }, { status: 204 }, ok([makeup()]));
    const user = userEvent.setup();
    show([venue()], { removed: [{ key: 'makeup', title: 'Make-up & hair' }] });
    await user.click(screen.getByRole('button', { name: 'Remove Venue' }));
    expect(requestInit(fetchMock).method).toBe('DELETE');
    expect(screen.queryByRole('checkbox', { name: 'Venue' })).toBeNull(); // gone at once
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(requestUrl(fetchMock, 1)).toBe(`/api/v1/workspaces/${WS_ID}/tasks/${id(1)}/restore`);
    expect(await screen.findByRole('checkbox', { name: 'Venue' })).toBeInTheDocument();
    await user.click(screen.getByText('Removed recommendations (1)'));
    await user.click(screen.getByRole('button', { name: 'Put back Make-up & hair' }));
    expect(body(fetchMock, 2)).toEqual({ keys: ['makeup'] });
  });

  it('CHK-UI-06 anything missing is added with a word and Enter', async () => {
    const fetchMock = stubFetch(ok(own()));
    const user = userEvent.setup();
    show([venue()]);
    const field = screen.getByRole('textbox', { name: 'Add something of your own' });
    await user.type(field, '   {Enter}');
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(field, 'Order the rings{Enter}');
    expect(body(fetchMock)).toEqual({ title: 'Order the rings' });
    await waitFor(() => expect(field).toHaveValue(''));
    expect(field).toHaveFocus(); // ready for the next one
  });

  it('CHK-UI-07 the summary at the end lists what is done and what is left', () => {
    const { unmount } = show([venue({ status: 'DONE' }), makeup(), own({ status: 'IN_PROGRESS' }), task(6, 'Cars', { status: 'NOT_NEEDED' }), task(7, 'Ask Sara', { parentId: id(3) })]);
    expect(within(summary()).getByRole('heading', { level: 3 })).toHaveTextContent('1 of 3 done');
    expect(within(summary()).getByRole('progressbar', { name: '1 of 3 done' })).toHaveAttribute('value', '1');
    expect(within(summary()).getByRole('list', { name: 'Completed' })).toHaveTextContent(/^Venue$/);
    expect(within(within(summary()).getByRole('list', { name: 'Still to do' })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Make-up & hair', 'Order the rings']);
    expect(row('Cars')).toHaveTextContent('Not needed');
    unmount();
    const all = show([venue({ status: 'DONE' })]);
    expect(within(summary()).getByRole('heading', { level: 3 })).toHaveTextContent('Everything is taken care of');
    expect(within(summary()).queryByRole('list', { name: 'Still to do' })).toBeNull();
    all.unmount();
    show([]);
    expect(screen.queryByRole('region', { name: 'Summary' })).toBeNull();
    expect(screen.getByText('Your checklist is empty')).toBeInTheDocument();
  });

  it('CHK-UI-08 the tick follows the page when it brings something newer', async () => {
    stubFetch(ok(venue({ status: 'DONE', version: 2 })));
    const user = userEvent.setup();
    const page = (t: Task) => <WorkspaceProvider workspace={workspaceFixture()} userId={OWNER_ID}><Checklist tasks={[t]} removed={[]} assignees={[]} /></WorkspaceProvider>;
    const { rerender } = render(page(venue()));
    await user.click(screen.getByRole('checkbox', { name: 'Venue' }));
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(screen.getByRole('checkbox', { name: 'Venue' })).toBeChecked();
    rerender(page(venue({ status: 'TODO', version: 3 }))); // somebody else opened it again meanwhile
    expect(screen.getByRole('checkbox', { name: 'Venue' })).not.toBeChecked();
  });
});

describe('CHK-UI details and the team', () => {
  const assignees = [{ id: EDITOR_ID, displayName: 'Edna Editor' }];

  it('CHK-UI-09 details hold a date, somebody to do it, notes, a reminder and the finer states', async () => {
    const fetchMock = stubFetch(ok(own({ version: 5 })), ok(own({ version: 6 })));
    const user = userEvent.setup();
    show([own({ version: 4 })], { assignees });
    await user.click(screen.getByRole('button', { name: 'Details of Order the rings' }));
    const form = screen.getByRole('form', { name: 'Details of Order the rings' });
    await user.clear(within(form).getByLabelText('Task'));
    await user.type(within(form).getByLabelText('Task'), 'Collect the rings');
    await user.type(within(form).getByLabelText(/^Due/), '2027-02-01');
    await user.selectOptions(within(form).getByLabelText('Priority'), 'HIGH');
    await user.selectOptions(within(form).getByLabelText(/Who’s doing it/), EDITOR_ID);
    await user.type(within(form).getByLabelText(/^Notes/), 'Size 52');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    // Only what was changed is sent: not the state, nor a reminder nobody asked for.
    expect(body(fetchMock)).toEqual({ title: 'Collect the rings', notes: 'Size 52', dueDate: '2027-02-01', priority: 'HIGH', assigneeId: EDITOR_ID, version: 4 });

    await user.click(await screen.findByRole('button', { name: 'Details of Order the rings' }));
    const status = screen.getByLabelText('Status');
    expect([...status.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['To do', 'In progress', 'Completed', 'Not needed']);
    await user.selectOptions(status, 'NOT_NEEDED');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(body(fetchMock, 1)).toMatchObject({ status: 'NOT_NEEDED' });
  });

  describe('while the details are open', () => {
    const page = (t: Task) => <WorkspaceProvider workspace={workspaceFixture()} userId={OWNER_ID}><Checklist tasks={[t]} removed={[]} assignees={assignees} /></WorkspaceProvider>;
    const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const notes = () => screen.getByLabelText(/^Notes/);
    async function openDetails(t: Task) {
      const view = render(page(t));
      await userEvent.click(screen.getByRole('button', { name: `Details of ${t.title}` }));
      return view;
    }

    it('CHK-UI-15 an item that ticks itself off meanwhile stays ticked when the details are saved', async () => {
      const fetchMock = stubFetch(ok(venue({ version: 2 })));
      const { rerender } = await openDetails(venue());
      await userEvent.type(notes(), 'Ask about parking');
      rerender(page(venue({ status: 'DONE', completedBy: { kind: 'BOOKED', names: ['Azure Cove'] } }))); // booked in another tab
      expect(screen.getByLabelText('Status')).toHaveValue('DONE');
      await save();
      expect(body(fetchMock)).toEqual({ notes: 'Ask about parking', version: 1 });
    });

    it('CHK-UI-16 ticking the box beside the open details does not stand in the way of saving them', async () => {
      const fetchMock = stubFetch(ok(own({ status: 'DONE', version: 2 })), ok(own({ status: 'DONE', notes: 'Size 52', version: 3 })));
      await openDetails(own());
      await userEvent.type(notes(), 'Size 52');
      await userEvent.click(screen.getByRole('checkbox', { name: 'Order the rings' }));
      await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
      await save(); // the refreshed page has not arrived yet
      expect(body(fetchMock, 1)).toEqual({ notes: 'Size 52', version: 2 });
      await waitFor(() => expect(screen.queryByRole('form', { name: /^Details/ })).not.toBeInTheDocument());
    });

    it('CHK-UI-17 a teammate changed something else: the text stays, saving again works and leaves theirs alone', async () => {
      const fetchMock = stubFetch({ status: 409, body: { error: { code: 'VERSION_CONFLICT', message: 'x', requestId: 'r' } } }, ok(own({ version: 3 })));
      const { rerender } = await openDetails(own());
      await userEvent.type(notes(), 'Size 52');
      await save();
      expect(await screen.findByRole('alert')).toHaveTextContent('Someone else just changed this');
      rerender(page(own({ dueDate: '2027-02-01', version: 2 }))); // the reloaded page
      expect(notes()).toHaveValue('Size 52');
      await save();
      expect(body(fetchMock, 1)).toEqual({ notes: 'Size 52', version: 2 });
    });

    it('CHK-UI-18 a teammate changed the same thing: it is said before anything of theirs is replaced', async () => {
      const fetchMock = stubFetch(ok(own({ version: 3 })));
      const { rerender } = await openDetails(own());
      await userEvent.type(notes(), 'Size 52');
      rerender(page(own({ notes: 'Size 54, I asked her', version: 2 })));
      await save();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent('Someone else changed the notes meanwhile. Save again to use yours instead.');
      expect(row('Order the rings')).toHaveTextContent('Size 54, I asked her');
      await save();
      expect(body(fetchMock)).toEqual({ notes: 'Size 52', version: 2 });
    });

    it('CHK-UI-19 saving without a change closes the details and changes nothing', async () => {
      const fetchMock = stubFetch(ok(own()));
      await openDetails(own({ remindAt: '2027-01-30T08:00:00.000Z' }));
      await save();
      expect(screen.queryByRole('form', { name: /^Details/ })).not.toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it('CHK-UI-10 a task has steps; a helper adds steps to their own task', async () => {
    const mine = own({ assignee: { id: EDITOR_ID, displayName: 'Edna Editor' }, dueDate: '2027-02-01', notes: 'Size 52', priority: 'HIGH' });
    const step = task(8, 'Measure the finger', { parentId: mine.id, status: 'DONE' });
    const fetchMock = stubFetch(ok(task(9, 'Call the jeweller', { parentId: mine.id })));
    const user = userEvent.setup();
    show([mine, step], { assignees }, 'EDITOR');
    expect(row('Order the rings')).toHaveTextContent('Due 1 Feb · You');
    expect(row('Order the rings')).toHaveTextContent('Size 52');
    expect(row('Order the rings')).toHaveTextContent('High');
    expect(within(screen.getByRole('list', { name: 'Steps of Order the rings' })).getByRole('checkbox', { name: 'Measure the finger' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Add a step to Order the rings' }));
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give the task a title.');
    await user.type(screen.getByLabelText('Task'), 'Call the jeweller');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(body(fetchMock)).toMatchObject({ title: 'Call the jeweller', parentId: mine.id, assigneeId: EDITOR_ID });
  });

  it('CHK-UI-11 a helper ticks only what is theirs and suggests the rest; a viewer only looks', async () => {
    const mine = own({ assignee: { id: EDITOR_ID, displayName: 'Edna Editor' } });
    const theirs = task(4, 'Send invitations', { assignee: { id: OWNER_ID, displayName: 'Olivia Owner' } });
    const fetchMock = stubFetch({ status: 500, body: {} });
    const user = userEvent.setup();
    const { unmount } = show([venue(), mine, theirs], { removed: [{ key: 'cake', title: 'Cake' }] }, 'EDITOR');
    expect(['Venue', 'Order the rings', 'Send invitations'].map((t) => screen.getByRole<HTMLInputElement>('checkbox', { name: t }).disabled)).toEqual([true, false, true]);
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(screen.queryByText(/Removed recommendations/)).toBeNull();
    // With several people on it, one tap shows one's own.
    await user.click(screen.getByRole('button', { name: 'Mine' }));
    expect(screen.getAllByRole('checkbox').map((c) => c.closest('li')!.textContent)).toEqual([expect.stringContaining('Order the rings')]);
    await user.click(screen.getByRole('button', { name: 'Everything' }));
    await user.type(screen.getByRole('textbox', { name: 'Suggest something for the checklist' }), 'Rent a tent{Enter}');
    expect(body(fetchMock)).toEqual({ kind: 'TASK', title: 'Add the task “Rent a tent”', proposal: { type: 'TASK', task: { title: 'Rent a tent' } } });
    unmount();
    show([venue(), mine], {}, 'VIEWER');
    for (const box of screen.getAllByRole('checkbox')) expect(box).toBeDisabled();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Everything' })).toBeNull();
  });

  it('CHK-UI-12 an archived event is read only', () => {
    show([venue(), own({ status: 'DONE' })], { removed: [{ key: 'cake', title: 'Cake' }] }, 'OWNER', { status: 'ARCHIVED' });
    for (const box of screen.getAllByRole('checkbox')) expect(box).toBeDisabled();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(within(summary()).getByRole('heading', { level: 3 })).toHaveTextContent('1 of 2 done');
  });
});

describe('CHK-UI around the event', () => {
  it('CHK-UI-13 Overview and My Planning say in one line how far it is, and lead there', () => {
    const { rerender } = render(<ChecklistCard workspaceId={WS_ID} summary={{ total: 6, done: ['Venue'], left: ['Food & drinks', 'Cake', 'Decoration & flowers', 'Invitations', 'Budget'] }} />);
    expect(screen.getByRole('region', { name: 'Your checklist' })).toHaveTextContent('1 of 6 done. Still to do: Food & drinks, Cake, Decoration & flowers and 2 others');
    expect(screen.getByRole('link', { name: 'Open checklist' })).toHaveAttribute('href', `/my-events/${WS_ID}/tasks`);
    rerender(<ChecklistCard workspaceId={WS_ID} summary={{ total: 2, done: ['Venue', 'Cake'], left: [] }} />);
    expect(screen.getByRole('region')).toHaveTextContent('Everything on it is taken care of.');
    rerender(<ChecklistCard workspaceId={WS_ID} summary={{ total: 0, done: [], left: [] }} />);
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('CHK-UI-14 every kind of event has a photo and a line in the wizard, and every recommendation a way in', () => {
    for (const t of WORKSPACE_EVENT_TYPES) {
      expect(EVENT_TYPE_PHOTOS[t].url).toMatch(/^\/(vendors|venues)\/.+\.jpg$/);
      expect(EVENT_TYPE_BLURBS[t].length).toBeGreaterThan(10);
    }
    expect(recommendationHref(WS_ID, recommendationFor('set-budget')!)).toBe(`/my-events/${WS_ID}/budget`);
    expect(recommendationHref(WS_ID, recommendationFor('documents')!)).toBeNull();
  });
});
