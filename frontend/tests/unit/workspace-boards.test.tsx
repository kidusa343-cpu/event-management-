import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Guest, Idea, Notification, ScheduleEntry, Suggestion, WorkspaceRecord } from '@event-platform/shared';
import { AcceptInvitationButton } from '@/components/workspace/AcceptInvitationButton';
import { AcceptPriceButton, LinkBooking, SuggestBudget } from '@/components/workspace/BudgetActions';
import { CategoryBoard } from '@/components/workspace/CategoryBoard';
import { GuestBoard } from '@/components/workspace/GuestBoard';
import { IdeasBoard } from '@/components/workspace/IdeasBoard';
import { NotificationCenter } from '@/components/workspace/NotificationCenter';
import { PeopleBoard } from '@/components/workspace/PeopleBoard';
import { PlanItemCard } from '@/components/workspace/PlanItemCard';
import { RecordsBoard } from '@/components/workspace/RecordsBoard';
import { ScheduleBoard } from '@/components/workspace/ScheduleBoard';
import { ImportSelectionsButton } from '@/components/workspace/StudioActions';
import { SuggestionInbox } from '@/components/workspace/SuggestionInbox';
import { WorkspaceDetailsForm } from '@/components/workspace/WorkspaceDetailsForm';
import { ApiError } from '@/lib/api-client';
import { uploadFile, workspaceMessageFor } from '@/lib/workspace-api';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { EDITOR_ID, NOW, OWNER_ID, WS_ID, itemFixture, ok, renderInWorkspace, workspaceFixture } from '../workspace-fixtures';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh }),
  usePathname: () => '/my-events',
  useSelectedLayoutSegment: () => null,
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  nav.push.mockReset();
  nav.refresh.mockReset();
});

const body = (mock: ReturnType<typeof stubFetch>, call = 0) => JSON.parse(String(requestInit(mock, call).body)) as Record<string, unknown>;
const base = `/api/v1/workspaces/${WS_ID}`;
const uuid = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

describe('WS-UI-DETAILS event details', () => {
  it('WS-UI-20 saves optional details with the version; budget in minor units; place cleared when undecided', async () => {
    const fetchMock = stubFetch(ok(workspaceFixture()));
    const user = userEvent.setup();
    renderInWorkspace(<WorkspaceDetailsForm workspace={workspaceFixture('OWNER', { locationKind: 'HOME', locationNote: 'Garden' })} />);
    await user.selectOptions(screen.getByLabelText('Where'), 'UNDECIDED');
    expect(screen.queryByLabelText(/Place details/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/Budget \(optional\)/), '150000.5');
    await user.click(screen.getByRole('button', { name: 'Save details' }));
    expect(body(fetchMock)).toMatchObject({ version: 1, locationKind: 'UNDECIDED', locationNote: null, budgetMinor: 15_000_050, startDate: '2027-03-20', endDate: null, guestEstimate: 120 });
  });

  it('WS-UI-21 refuses an end date before the start and a non-numeric budget without calling the API', async () => {
    const fetchMock = stubFetch();
    const user = userEvent.setup();
    renderInWorkspace(<WorkspaceDetailsForm workspace={workspaceFixture()} />);
    await user.type(screen.getByLabelText(/Budget \(optional\)/), 'lots');
    await user.click(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the budget as a number');
    await user.clear(screen.getByLabelText(/Budget \(optional\)/));
    await user.type(screen.getByLabelText(/Ends/), '2027-03-01');
    await user.click(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByRole('alert')).toHaveTextContent('end date must be on or after');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('WS-UI-STUDIO planning studio', () => {
  it('WS-UI-22 compares saved and chosen items side by side', async () => {
    const user = userEvent.setup();
    const a = itemFixture({ status: 'SELECTED' });
    const b = itemFixture({ id: uuid(5), title: 'Range Rover', price: { status: 'AWAITING', currency: null, lines: [], totalMinor: null, pricedAt: null, note: null } });
    renderInWorkspace(<CategoryBoard category="TRANSPORTATION" items={[a, b]} />);
    expect(screen.getByRole('heading', { name: 'My Choices' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Compare side by side' }));
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByText('Awaiting confirmation')).toBeInTheDocument();
    // a saved alternative can replace the single chosen item
    expect(screen.getByRole('button', { name: 'Use instead of Mercedes S-Class' })).toBeInTheDocument();
  });

  it('WS-UI-23 adds a custom item; an unknown amount is sent as null (awaiting, never counted)', async () => {
    const fetchMock = stubFetch(ok(itemFixture({ source: 'CUSTOM' })));
    const user = userEvent.setup();
    renderInWorkspace(<CategoryBoard category="DECORATION_SETUP" items={[]} />);
    expect(screen.getByText('No decoration & setup yet')).toBeInTheDocument();
    await user.click(screen.getByText(/Arranged something yourself/));
    await user.type(screen.getByLabelText('What'), 'Flowers from aunt Meron');
    await user.click(screen.getByRole('button', { name: 'Add to plan' }));
    expect(body(fetchMock)).toEqual({ source: 'CUSTOM', category: 'DECORATION_SETUP', title: 'Flowers from aunt Meron', subtitle: null, amountMinor: null, currency: 'ETB', status: 'SAVED', notes: null });
  });

  it('WS-UI-24 an editor’s custom item becomes a suggestion', async () => {
    const fetchMock = stubFetch(ok({}));
    const user = userEvent.setup();
    renderInWorkspace(<CategoryBoard category="ENTERTAINMENT" items={[]} />, 'EDITOR');
    await user.click(screen.getByText(/Arranged something yourself/));
    await user.type(screen.getByLabelText('What'), 'Cousin’s band');
    await user.type(screen.getByLabelText(/Amount in ETB/), '5000');
    await user.click(screen.getByRole('button', { name: 'Suggest it' }));
    expect(requestUrl(fetchMock)).toBe(`${base}/suggestions`);
    expect(body(fetchMock)).toMatchObject({ kind: 'VENDOR', title: 'Add Cousin’s band', proposal: { type: 'ADD_ITEM', item: { amountMinor: 500_000 } } });
  });

  it('WS-UI-25 sets a venue’s date and period (no start/end times) so the server can price it from its listed rates', async () => {
    const venue = itemFixture({ source: 'VENUE', category: 'VENUES', title: 'Garden Hall', vendor: null, venue: { schedule: null }, price: { status: 'AWAITING', currency: null, lines: [], totalMinor: null, pricedAt: null, note: null } });
    const fetchMock = stubFetch(ok(venue));
    const user = userEvent.setup();
    renderInWorkspace(<ul><PlanItemCard item={venue} chosenInCategory={[]} /></ul>);
    await user.click(screen.getByRole('button', { name: 'Set date & period' }));
    expect(screen.queryByLabelText('From')).toBeNull();
    const period = screen.getByLabelText('Period');
    expect(within(period).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose', 'Morning', 'Lunch', 'Dinner', 'Full Day']);
    await user.selectOptions(period, 'DINNER');
    await user.click(screen.getByRole('button', { name: 'Get the listed price' }));
    expect(body(fetchMock)).toEqual({ version: 3, venue: { schedule: { date: '2027-03-20', period: 'DINNER', guestCount: 120 } } });
  });

  it('WS-UI-26 edits notes and a custom item’s own figure', async () => {
    const custom = itemFixture({ source: 'CUSTOM', title: 'DJ cousin', price: { status: 'CUSTOM', currency: 'ETB', lines: [], totalMinor: 100_000, pricedAt: NOW, note: null } });
    const fetchMock = stubFetch(ok(custom), ok(custom));
    const user = userEvent.setup();
    renderInWorkspace(<ul><PlanItemCard item={custom} chosenInCategory={[]} /></ul>);
    await user.click(screen.getByRole('button', { name: 'Add notes' }));
    await user.type(screen.getByLabelText('Notes'), 'Bring speakers');
    await user.click(screen.getByRole('button', { name: 'Save notes' }));
    expect(body(fetchMock)).toEqual({ version: 3, notes: 'Bring speakers' });
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.clear(screen.getByLabelText(/Your figure/));
    await user.type(screen.getByLabelText(/Your figure/), '1500');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(body(fetchMock, 1)).toMatchObject({ amountMinor: 150_000, title: 'DJ cousin', currency: 'ETB' });
  });

  it('WS-UI-26b saves a listing’s marketplace photo to the moodboard', async () => {
    const fetchMock = stubFetch(ok(idea({ kind: 'MARKETPLACE_PHOTO' })));
    renderInWorkspace(<ul><PlanItemCard item={itemFixture()} chosenInCategory={[]} /></ul>, 'EDITOR');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Save photo to ideas' }));
    expect(body(fetchMock)).toEqual({ kind: 'MARKETPLACE_PHOTO', imageUrl: '/vendors/meridian-chauffeurs/1.jpg', title: 'Mercedes S-Class', category: 'TRANSPORTATION', sourceHref: '/vendors/meridian-chauffeurs/mercedes-s-class' });
  });

  it('WS-UI-27 shows the real listing details, where it is and when it is booked', () => {
    const booked = itemFixture({
      status: 'SELECTED',
      price: { ...itemFixture().price, status: 'BOOKED' },
      booking: { id: uuid(6), kind: 'VENDOR', status: 'CONFIRMED', totalMinor: 1_350_000, currency: 'ETB', label: 'Sat 20 Mar 2027 – Mon 22 Mar 2027', period: null },
    });
    renderInWorkspace(<ul><PlanItemCard item={booked} chosenInCategory={[]} /></ul>);
    expect(screen.getByText('Addis Ababa')).toBeInTheDocument();
    expect(screen.getByText('4 hours with a chauffeur')).toBeInTheDocument();
    expect(screen.getByText(/Booked for Sat 20 Mar 2027 – Mon 22 Mar 2027/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mercedes S-Class' })).toHaveAttribute('href', `/my-events/${WS_ID}/explore/vendor/meridian-chauffeurs/mercedes-s-class`);
  });

  it('WS-UI-27b the owner cancels a booking from My Planning after confirming; the plan refreshes', async () => {
    const booked = itemFixture({
      status: 'SELECTED',
      price: { ...itemFixture().price, status: 'BOOKED' },
      booking: { id: uuid(6), kind: 'VENDOR', status: 'CONFIRMED', totalMinor: 1_350_000, currency: 'ETB', label: 'Sat 20 Mar 2027', period: null },
    });
    const fetchMock = stubFetch(ok({ id: uuid(6), status: 'CANCELLED', cancelledAt: NOW }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const user = userEvent.setup();
    renderInWorkspace(<ul><PlanItemCard item={booked} chosenInCategory={[]} /></ul>);
    expect(screen.getByText('Booked', { selector: '.ws-item__flag' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));
    expect(fetchMock).not.toHaveBeenCalled(); // declined
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/bookings/vendor/${uuid(6)}/cancel`);
    expect(requestInit(fetchMock).method).toBe('POST');
    await vi.waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    confirm.mockRestore();
  });

  it('WS-UI-27c an editor cannot cancel the owner’s booking; an unbooked item links to booking it inside the event', () => {
    const booked = itemFixture({ status: 'SELECTED', price: { ...itemFixture().price, status: 'BOOKED' }, booking: { id: uuid(6), kind: 'VENUE', status: 'CONFIRMED', totalMinor: 1, currency: 'USD', label: 'Sat 20 Mar 2027 · Dinner', period: 'DINNER' } });
    const { unmount } = renderInWorkspace(<ul><PlanItemCard item={booked} chosenInCategory={[]} /></ul>, 'EDITOR');
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull();
    unmount();
    const item = itemFixture({ status: 'SAVED' });
    renderInWorkspace(<ul><PlanItemCard item={item} chosenInCategory={[]} /></ul>);
    expect(screen.getByRole('link', { name: 'Book' })).toHaveAttribute('href', `/my-events/${WS_ID}/explore/vendor/meridian-chauffeurs/mercedes-s-class?plan_item=${item.id}`);
  });

  it('WS-UI-28 brings in venues saved on the marketplace', async () => {
    const fetchMock = stubFetch(ok({ added: 2 }));
    const user = userEvent.setup();
    renderInWorkspace(<ImportSelectionsButton />);
    await user.click(screen.getByRole('button', { name: 'Bring in my saved venues' }));
    expect(requestUrl(fetchMock)).toBe(`${base}/items/import-selections`);
    expect(await screen.findByText('Brought in 2 saved venues.')).toBeInTheDocument();
  });
});

describe('WS-UI-BUDGET budget actions', () => {
  it('WS-UI-29 links one of the owner’s confirmed bookings, or unlinks it — never creates one', async () => {
    const fetchMock = stubFetch(ok(itemFixture()), ok(itemFixture()));
    const user = userEvent.setup();
    const venue = itemFixture({ source: 'VENUE', status: 'SELECTED' });
    const { unmount } = renderInWorkspace(<LinkBooking item={venue} bookings={[{ id: uuid(6), venueName: 'Garden Hall', startsAt: '2027-02-06T16:00:00.000Z', totalMinor: 270_250, currency: 'USD' }]} />);
    await user.click(screen.getByRole('button', { name: 'Link my confirmed booking' }));
    expect(body(fetchMock)).toEqual({ version: 3, bookingId: uuid(6) });
    unmount();
    renderInWorkspace(<LinkBooking item={{ ...venue, booking: { id: uuid(6), kind: 'VENUE', status: 'CONFIRMED', totalMinor: 270_250, currency: 'USD', label: 'Sat 6 Feb 2027 · Dinner', period: 'DINNER' } }} bookings={[]} />);
    await user.click(screen.getByRole('button', { name: 'Unlink booking' }));
    expect(body(fetchMock, 1)).toEqual({ version: 3, bookingId: null });
  });

  it('WS-UI-30 collaborators suggest a budget; only the owner accepts price changes', async () => {
    const fetchMock = stubFetch(ok({}));
    const user = userEvent.setup();
    renderInWorkspace(<><SuggestBudget /><AcceptPriceButton item={itemFixture()} /></>, 'ADMIN');
    expect(screen.getByText('Waiting for the owner to review')).toBeInTheDocument();
    await user.click(screen.getByText('Suggest a budget'));
    await user.type(screen.getByLabelText(/Amount in ETB/), '400000');
    await user.click(screen.getByRole('button', { name: 'Send suggestion' }));
    expect(body(fetchMock)).toMatchObject({ kind: 'BUDGET', proposal: { type: 'BUDGET', budgetMinor: 40_000_000, currency: 'ETB' } });
  });
});

const entry = (o: Partial<ScheduleEntry> = {}): ScheduleEntry => ({
  id: uuid(7), title: 'Ceremony', kind: 'ACTIVITY', startsAt: '2027-03-20T15:00:00.000Z', endsAt: '2027-03-20T16:00:00.000Z', allDay: false,
  location: 'Garden', notes: null, itemId: null, remindAt: null, version: 1, ...o,
});

describe('WS-UI-SCHED schedule', () => {
  it('WS-UI-31 groups entries by day across a multi-day event and switches to a calendar', async () => {
    const user = userEvent.setup();
    renderInWorkspace(<ScheduleBoard entries={[entry({ id: uuid(8), title: 'Brunch', startsAt: '2027-03-21T10:00:00.000Z', endsAt: null }), entry()]} items={[]} />);
    const days = screen.getAllByRole('heading', { level: 3 });
    expect(days.map((d) => d.textContent)).toEqual(['Saturday, 20 March 2027', 'Sunday, 21 March 2027']);
    expect(screen.getByText('15:00')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Calendar' }));
    expect(screen.getByRole('grid')).toBeInTheDocument();
    expect(screen.getByLabelText(/Saturday, 20 March 2027, 1 planned/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('April 2027')).toBeInTheDocument();
  });

  it('WS-UI-32 the owner adds an entry with its own place; editors suggest one; removal can be undone', async () => {
    const fetchMock = stubFetch(ok(entry()), { status: 204 }, ok(entry()));
    const user = userEvent.setup();
    renderInWorkspace(<ScheduleBoard entries={[entry()]} items={[{ id: itemFixture().id, title: 'Mercedes S-Class' }]} />);
    await user.click(screen.getByRole('button', { name: 'Add to schedule' }));
    await user.type(screen.getByLabelText('What'), 'Car arrives');
    await user.selectOptions(screen.getByLabelText('Kind'), 'VENDOR_ARRIVAL');
    await user.type(screen.getByLabelText('Starts'), '14:30');
    await user.type(screen.getByLabelText(/^Where/), 'Hotel lobby');
    await user.selectOptions(screen.getByLabelText(/Linked to/), itemFixture().id);
    await user.click(screen.getByRole('button', { name: 'Add to schedule' }));
    expect(body(fetchMock)).toMatchObject({ title: 'Car arrives', kind: 'VENDOR_ARRIVAL', startsAt: '2027-03-20T14:30:00.000Z', location: 'Hotel lobby', itemId: itemFixture().id, allDay: false });
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(requestUrl(fetchMock, 2)).toBe(`${base}/schedule/${uuid(7)}/restore`);
  });

  it('WS-UI-33 an editor’s schedule entry is sent as a suggestion and cannot edit existing ones', async () => {
    const fetchMock = stubFetch(ok({}));
    const user = userEvent.setup();
    renderInWorkspace(<ScheduleBoard entries={[entry()]} items={[]} />, 'EDITOR');
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Suggest a schedule entry' }));
    await user.type(screen.getByLabelText('What'), 'First dance');
    await user.click(screen.getByLabelText('All day'));
    await user.click(screen.getByRole('button', { name: 'Suggest it' }));
    expect(body(fetchMock)).toMatchObject({ kind: 'SCHEDULE', proposal: { type: 'SCHEDULE_ENTRY', entry: { title: 'First dance', allDay: true, startsAt: '2027-03-20T00:00:00.000Z' } } });
  });
});

const guest = (o: Partial<Guest> = {}): Guest => ({
  id: uuid(9), name: 'Sara Bekele', email: 'sara@example.com', phone: null, group: 'Family', invitationStatus: 'NOT_INVITED', rsvp: 'PENDING', plusOnes: 1, dietary: 'Vegetarian', notes: null, inviteToken: null, respondedAt: null, joinedByLink: false, version: 2, ...o,
});
const guestList = (guests: Guest[]) => ({ guests, groups: ['Family'], summary: { invited: 0, attending: 0, declined: 0, maybe: 0, awaiting: guests.length, pending: guests.length, expectedAttendance: 0, total: guests.length } });

describe('WS-UI-GUEST guests', () => {
  it('WS-UI-34 adds a guest, updates attendance inline and links the CSV export', async () => {
    const fetchMock = stubFetch(ok(guest()), ok(guest({ rsvp: 'ATTENDING' })));
    const user = userEvent.setup();
    renderInWorkspace(<GuestBoard list={guestList([guest()])} />);
    expect(screen.getByRole('link', { name: 'Export CSV' })).toHaveAttribute('href', `${base}/guests/export.csv`);
    await user.click(screen.getByRole('button', { name: 'Add a guest' }));
    await user.type(screen.getByLabelText('Name'), 'Abel');
    await user.click(screen.getByRole('button', { name: 'Add guest' }));
    expect(body(fetchMock)).toMatchObject({ name: 'Abel', plusOnes: 0, email: null });
    await user.selectOptions(screen.getByLabelText('Attendance of Sara Bekele'), 'ATTENDING');
    expect(body(fetchMock, 1)).toEqual({ rsvp: 'ATTENDING', version: 2 });
  });

  it('WS-UI-35 imports pasted CSV rows and reports skipped lines', async () => {
    const fetchMock = stubFetch(ok({ added: 1, skipped: 1, errors: [{ line: 3, message: 'Name is missing' }] }));
    const user = userEvent.setup();
    renderInWorkspace(<GuestBoard list={guestList([])} />);
    await user.click(screen.getByText('Import from a spreadsheet'));
    await user.type(screen.getByLabelText('…or paste rows'), 'name{enter}Abel');
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(body(fetchMock)).toEqual({ csv: 'name\nAbel' });
    expect(await screen.findByText('Line 3: Name is missing')).toBeInTheDocument();
  });

  it('WS-UI-36 viewers and editors see the list read-only', () => {
    renderInWorkspace(<GuestBoard list={guestList([guest()])} />, 'EDITOR');
    expect(screen.queryByRole('button', { name: 'Add a guest' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Attendance of Sara Bekele')).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Sara Bekele/ })).toHaveTextContent('Awaiting response');
  });
});

const idea = (o: Partial<Idea> = {}): Idea => ({
  id: uuid(1), kind: 'NOTE', title: 'Gold and ivory', note: 'Warm candles', imageUrl: null, linkUrl: null, sourceHref: null, category: null, collectionId: null, status: 'UNDECIDED',
  author: { id: EDITOR_ID, displayName: 'Edna Editor' }, version: 1, createdAt: NOW, ...o,
});

describe('WS-UI-IDEA moodboard', () => {
  it('WS-UI-37 uploads a photo first, then saves it as an idea; refuses non-images', async () => {
    const fetchMock = stubFetch(ok({ id: uuid(2), name: 'a.png', mimeType: 'image/png', sizeBytes: 3, url: `${base}/files/${uuid(2)}` }, 201), ok(idea({ kind: 'UPLOAD' })));
    const user = userEvent.setup({ applyAccept: false });
    renderInWorkspace(<IdeasBoard ideas={[]} collections={[]} />, 'EDITOR');
    await user.click(screen.getByText('Add an idea'));
    await user.upload(screen.getByLabelText(/^Photo/), new File(['%PDF'], 'doc.pdf', { type: 'application/pdf' }));
    await user.click(screen.getByRole('button', { name: 'Save idea' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Use a JPEG, PNG or WebP photo');
    await user.upload(screen.getByLabelText(/^Photo/), new File(['png'], 'a.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Save idea' }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(requestUrl(fetchMock)).toBe(`${base}/files`);
    expect(requestInit(fetchMock).headers).toMatchObject({ 'Content-Type': 'image/png', 'X-File-Name': 'a.png' });
    expect(body(fetchMock, 1)).toMatchObject({ kind: 'UPLOAD', fileId: uuid(2) });
  });

  it('WS-UI-38 members change only their own ideas unless they may manage all; filters by status', async () => {
    const user = userEvent.setup();
    renderInWorkspace(<IdeasBoard ideas={[idea(), idea({ id: uuid(3), title: 'Owner’s pick', status: 'SELECTED', author: { id: OWNER_ID, displayName: 'Olivia Owner' } })]} collections={[{ id: uuid(4), name: 'Tables', ideaCount: 0 }]} />, 'EDITOR');
    const cards = screen.getAllByRole('listitem');
    expect(within(cards[0]!).getByLabelText('Status')).toBeInTheDocument();
    expect(within(cards[1]!).queryByLabelText('Status')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Selected' }));
    expect(screen.queryByText('Gold and ivory')).not.toBeInTheDocument();
    expect(screen.getByText('Owner’s pick')).toBeInTheDocument();
  });

  it('WS-UI-39 saves a link only over https and creates collections', async () => {
    const fetchMock = stubFetch(ok({ id: uuid(4), name: 'Tables', ideaCount: 0 }), ok(idea({ kind: 'LINK' })));
    const user = userEvent.setup();
    renderInWorkspace(<IdeasBoard ideas={[]} collections={[]} />);
    await user.type(screen.getByLabelText('New collection name'), 'Tables');
    await user.click(screen.getByRole('button', { name: 'Create collection' }));
    expect(body(fetchMock)).toEqual({ name: 'Tables' });
    await user.click(screen.getByText('Add an idea'));
    await user.click(screen.getByRole('button', { name: 'Link' }));
    await user.type(screen.getByLabelText('Link'), 'http://example.com');
    await user.click(screen.getByRole('button', { name: 'Save idea' }));
    expect(screen.getByRole('alert')).toHaveTextContent('https://');
    await user.clear(screen.getByLabelText('Link'));
    await user.type(screen.getByLabelText('Link'), 'https://example.com/table');
    await user.click(screen.getByRole('button', { name: 'Save idea' }));
    expect(body(fetchMock, 1)).toMatchObject({ kind: 'LINK', linkUrl: 'https://example.com/table' });
  });
});

const people = {
  members: [
    { userId: OWNER_ID, displayName: 'Olivia Owner', email: 'o@example.com', role: 'OWNER' as const, joinedAt: NOW },
    { userId: EDITOR_ID, displayName: 'Edna Editor', email: 'e@example.com', role: 'EDITOR' as const, joinedAt: NOW },
  ],
  invitations: [{ id: uuid(5), channel: 'LINK' as const, role: 'VIEWER' as const, target: null, status: 'PENDING', expiresAt: '2027-01-24T10:00:00.000Z', invitedBy: { displayName: 'Olivia Owner' } }],
};

describe('WS-UI-PEOPLE collaborators', () => {
  it('WS-UI-40 the owner invites by phone (a link to send — no SMS) and the link is shown once', async () => {
    const fetchMock = stubFetch(ok({ ...people.invitations[0], id: uuid(6), channel: 'PHONE', target: '+251911234567', createdAt: NOW, invitedBy: { id: OWNER_ID, displayName: 'Olivia Owner' }, link: 'http://localhost:3000/invite/secret-token-value-123456' }, 201));
    const user = userEvent.setup();
    renderInWorkspace(<PeopleBoard people={people} />);
    await user.click(screen.getByRole('button', { name: 'By phone' }));
    expect(screen.getByText(/We don’t send text messages/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Their phone number'), '+251911234567');
    await user.click(screen.getByRole('button', { name: 'Create invitation' }));
    expect(body(fetchMock)).toEqual({ channel: 'PHONE', phone: '+251911234567', role: 'EDITOR' });
    expect(await screen.findByLabelText('Invitation link')).toHaveValue('http://localhost:3000/invite/secret-token-value-123456');
    expect(screen.getByText('Revoke')).toBeInTheDocument();
  });

  it('WS-UI-41 the owner changes roles; an admin may invite but not manage members or grant admin', () => {
    renderInWorkspace(<PeopleBoard people={people} />, 'ADMIN');
    expect(screen.queryByLabelText('Role of Edna Editor')).not.toBeInTheDocument();
    expect(within(screen.getByLabelText('Role')).queryByRole('option', { name: 'Admin' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave this event' })).toBeInTheDocument();
  });

  it('WS-UI-42 leaving returns to My events', async () => {
    stubFetch({ status: 204 });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderInWorkspace(<PeopleBoard people={people} />, 'EDITOR');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Leave this event' }));
    expect(nav.push).toHaveBeenCalledWith('/my-events');
  });

  it('WS-UI-43 accepts an invitation and opens the workspace; shows a clear error otherwise', async () => {
    stubFetch(ok({ workspaceId: WS_ID }), { status: 404, body: { error: { code: 'NOT_FOUND', message: 'x', requestId: 'r' } } });
    const user = userEvent.setup();
    const { unmount } = render(<AcceptInvitationButton token="secret-token-value-123456" />);
    await user.click(screen.getByRole('button', { name: 'Accept and open' }));
    expect(nav.push).toHaveBeenCalledWith(`/my-events/${WS_ID}/overview`);
    unmount();
    render(<AcceptInvitationButton invitationId={uuid(5)} />);
    await user.click(screen.getByRole('button', { name: 'Accept and open' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

const sug = (o: Partial<Suggestion> = {}): Suggestion => ({
  id: uuid(7), kind: 'PLACE', title: 'Consider Garden Hall', description: null, reason: null, proposal: null, subject: null, price: null, status: 'PENDING',
  author: { id: EDITOR_ID, displayName: 'Edna Editor' }, decidedBy: null, decidedAt: null, decisionNote: null, appliedRef: null, attachments: [], commentCount: 2, version: 1, createdAt: NOW, updatedAt: NOW, ...o,
});

describe('WS-UI-INBOX suggestions inbox', () => {
  it('WS-UI-44 lists open suggestions first and filters decided ones', async () => {
    const user = userEvent.setup();
    renderInWorkspace(<SuggestionInbox suggestions={[sug(), sug({ id: uuid(8), title: 'Old idea', status: 'DECLINED' })]} />);
    expect(screen.getByRole('link', { name: 'Consider Garden Hall' })).toHaveAttribute('href', `/my-events/${WS_ID}/people/suggestions/${uuid(7)}`);
    expect(screen.queryByText('Old idea')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Decided' }));
    expect(screen.getByText('Old idea')).toBeInTheDocument();
    expect(screen.getByText('Declined')).toBeInTheDocument();
  });

  it('WS-UI-45 an editor sends a free-form suggestion', async () => {
    const fetchMock = stubFetch(ok({}));
    const user = userEvent.setup();
    renderInWorkspace(<SuggestionInbox suggestions={[]} />, 'EDITOR');
    await user.click(screen.getByRole('button', { name: 'Suggest something' }));
    await user.type(screen.getByLabelText('Suggestion'), 'A coffee ceremony');
    await user.selectOptions(screen.getByLabelText('About'), 'ACTIVITY');
    await user.click(screen.getByRole('button', { name: 'Send suggestion' }));
    expect(body(fetchMock)).toEqual({ kind: 'ACTIVITY', title: 'A coffee ceremony', description: null, reason: null });
  });
});

const record = (o: Partial<WorkspaceRecord> = {}): WorkspaceRecord => ({
  id: uuid(1), kind: 'BOOKING_CONFIRMATION', title: 'Garden Hall booking confirmed', note: null, date: '2027-02-06', file: null, itemId: null, bookingId: uuid(2), system: true, createdBy: null, createdAt: NOW, ...o,
});

describe('WS-UI-REC records', () => {
  it('WS-UI-46 system records cannot be deleted; uploaded documents can', () => {
    renderInWorkspace(<RecordsBoard records={[record(), record({ id: uuid(3), kind: 'RECEIPT', title: 'Deposit receipt', system: false, file: { id: uuid(4), name: 'r.pdf', mimeType: 'application/pdf', sizeBytes: 2048, url: `${base}/files/${uuid(4)}` } })]} items={[]} />);
    const [system, upload] = screen.getAllByRole('listitem');
    expect(within(system!).getByText('Added automatically')).toBeInTheDocument();
    expect(within(system!).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(within(upload!).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(within(upload!).getByRole('link', { name: 'Open r.pdf' })).toHaveAttribute('href', `${base}/files/${uuid(4)}`);
  });

  it('WS-UI-47 files a receipt with its PDF (only manual kinds offered)', async () => {
    const fetchMock = stubFetch(ok({ id: uuid(4), name: 'r.pdf', mimeType: 'application/pdf', sizeBytes: 4, url: 'x' }, 201), ok(record({ system: false })));
    const user = userEvent.setup();
    renderInWorkspace(<RecordsBoard records={[]} items={[]} />);
    await user.click(screen.getByText('Add a record'));
    expect(within(screen.getByLabelText('Type')).queryByRole('option', { name: 'Booking confirmation' })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Type'), 'RECEIPT');
    await user.type(screen.getByLabelText('Title'), 'Deposit receipt');
    await user.upload(screen.getByLabelText(/^File/), new File(['%PDF-1.4'], 'r.pdf', { type: 'application/pdf' }));
    await user.click(screen.getByRole('button', { name: 'Save record' }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(body(fetchMock, 1)).toMatchObject({ kind: 'RECEIPT', title: 'Deposit receipt', fileId: uuid(4) });
  });
});

describe('WS-UI-NOTIF notifications', () => {
  const n = (o: Partial<Notification> = {}): Notification => ({ id: uuid(5), kind: 'SUGGESTION', title: 'Edna suggested Garden Hall', body: null, href: `/my-events/${WS_ID}/people`, workspaceId: WS_ID, readAt: null, createdAt: NOW, ...o });
  const prefs = { INVITATION: true, SUGGESTION: true, COMMENT: true, DECISION: true, TASK_ASSIGNED: true, DEADLINE: true, BOOKING: true, PRICE_CHANGE: true };

  it('WS-UI-48 marks notifications read and saves preferences', async () => {
    const fetchMock = stubFetch({ status: 204 }, { status: 204 }, ok({ ...prefs, COMMENT: false }));
    const user = userEvent.setup();
    render(<NotificationCenter list={{ notifications: [n()], unread: 1 }} preferences={prefs} />);
    await user.click(screen.getByRole('button', { name: 'Mark as read' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/me/notifications/${uuid(5)}/read`);
    await user.click(screen.getByRole('button', { name: 'Mark all as read' }));
    await user.click(screen.getByText('What to notify me about'));
    await user.click(screen.getByLabelText('Comments and discussion'));
    expect(body(fetchMock, 2)).toEqual({ COMMENT: false });
    expect(screen.getByLabelText('Comments and discussion')).not.toBeChecked();
  });
});

describe('WS-API client helpers', () => {
  it('WS-API-01 maps workspace errors to clear copy', () => {
    const fallback = () => 'fallback';
    expect(workspaceMessageFor(new ApiError(409, 'VERSION_CONFLICT', 'x'), fallback)).toMatch(/Someone else just changed this/);
    expect(workspaceMessageFor(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'), fallback)).toMatch(/confirm your email address first/);
    expect(workspaceMessageFor(new ApiError(422, 'FILE_REJECTED', 'Upload a JPEG'), fallback)).toBe('Upload a JPEG');
    expect(workspaceMessageFor(new ApiError(413, 'PAYLOAD_TOO_LARGE', 'x'), fallback)).toBe('Files can be up to 5 MB.');
    expect(workspaceMessageFor(new ApiError(409, 'PRICE_CHANGED', 'x'), fallback)).toMatch(/listed price changed/);
    expect(workspaceMessageFor(new ApiError(400, 'VALIDATION_ERROR', 'x', 'r', [{ path: 'title', message: 'Too long' }]), fallback)).toBe('Too long');
    expect(workspaceMessageFor(new Error('x'), fallback)).toBe('fallback');
  });

  it('WS-API-02 uploads raw bytes with the CSRF token and validates the answer', async () => {
    document.cookie = 'csrf_token=tok';
    const fetchMock = stubFetch({ status: 422, body: { error: { code: 'FILE_REJECTED', message: 'Upload a JPEG, PNG or WebP image, or a PDF.', requestId: 'r' } } }, { status: 413, body: null }, { status: 201, body: { data: { id: 'nope' } } });
    const file = new File(['x'], 'my photo.png', { type: 'image/png' });
    await expect(uploadFile(WS_ID, file)).rejects.toMatchObject({ code: 'FILE_REJECTED' });
    expect(requestInit(fetchMock).headers).toMatchObject({ 'x-csrf-token': 'tok', 'X-File-Name': 'my%20photo.png' });
    await expect(uploadFile(WS_ID, file)).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
    await expect(uploadFile(WS_ID, file)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });
});

describe('WS-UI-CATS the ten categories on the workspace landing', () => {
  it('WS-UI-28 shows all ten categories and the airline as photo cards, each opening its listings inside the event', async () => {
    const { CategoryCards } = await import('@/components/workspace/CategoryCards');
    render(<CategoryCards workspaceId={WS_ID} counts={{ VENUES: 1, TRANSPORTATION: 2 }} />);
    const links = within(screen.getByTestId('workspace-categories')).getAllByRole('link');
    expect(links.map((a) => a.querySelector('.ws-catgrid__name')?.textContent)).toEqual([
      'Venues', 'Ethiopian Airlines', 'Food & Catering', 'Transportation', 'Decoration & Setup', 'Photography & Media',
      'Rentals & Equipment', 'Accommodation', 'Entertainment', 'Activities & Experiences', 'Other Services',
    ]);
    expect(links[0]).toHaveAttribute('href', `/my-events/${WS_ID}/explore/venues`);
    expect(links[3]).toHaveAttribute('href', `/my-events/${WS_ID}/explore/transportation`);
    expect(links[3]).toHaveTextContent('2 in your plan');
    expect(links.every((a) => a.getAttribute('href')!.startsWith(`/my-events/${WS_ID}/explore`))).toBe(true);
  });

  it('WS-UI-28b Ethiopian Airlines stands beside the venues', async () => {
    const { CategoryCards } = await import('@/components/workspace/CategoryCards');
    render(<CategoryCards workspaceId={WS_ID} counts={{}} />);
    const links = within(screen.getByTestId('workspace-categories')).getAllByRole('link');
    expect(links).toHaveLength(11);
    expect(links[1]!.querySelector('.ws-catgrid__name')).toHaveTextContent('Ethiopian Airlines');
    expect(links[1]).toHaveAttribute('href', `/my-events/${WS_ID}/explore/flights`);
    expect(links[1]!.querySelector('img')!.getAttribute('src')).toContain('ethiopian-airlines');
  });
});
