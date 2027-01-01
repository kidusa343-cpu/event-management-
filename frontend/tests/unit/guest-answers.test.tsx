import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Guest, GuestInvitation } from '@event-platform/shared';
import { SharedLink } from '@/components/invitation/SharedLink';
import { GuestBoard } from '@/components/workspace/GuestBoard';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { WS_ID, ok, renderInWorkspace } from '../workspace-fixtures';

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => nav, usePathname: () => '/my-events' }));

const base = `/api/v1/workspaces/${WS_ID}`;
const uuid = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const key = (n: number) => String(n).repeat(32);
const guest = (n: number, name: string, o: Partial<Guest> = {}): Guest => ({
  id: uuid(n), name, email: null, phone: '+251911000001', group: 'Family', invitationStatus: 'NOT_INVITED', rsvp: 'PENDING', plusOnes: 0, dietary: null, notes: null, inviteToken: key(n), respondedAt: null, joinedByLink: false, version: 1, ...o,
});
function list(...guests: Guest[]) {
  const n = (rsvp: Guest['rsvp']) => guests.filter((g) => g.rsvp === rsvp).length;
  return {
    guests, groups: [...new Set(guests.flatMap((g) => g.group ?? []))],
    summary: { invited: guests.filter((g) => g.invitationStatus === 'INVITED').length, attending: n('ATTENDING'), declined: n('DECLINED'), maybe: n('MAYBE'), awaiting: n('PENDING'), pending: n('PENDING') + n('MAYBE'), expectedAttendance: guests.filter((g) => g.rsvp === 'ATTENDING').reduce((a, g) => a + 1 + g.plusOnes, 0), total: guests.length },
  };
}
const everyone = () => list(guest(1, 'Meron', { rsvp: 'ATTENDING', plusOnes: 2, dietary: 'Vegan', respondedAt: '2027-01-10T10:00:00.000Z' }), guest(2, 'Abel', { rsvp: 'DECLINED' }), guest(3, 'Hanna', { rsvp: 'MAYBE', joinedByLink: true }), guest(4, 'Sara'), guest(5, 'Liya', { rsvp: 'ATTENDING' }));
const names = () => screen.getAllByRole('rowheader').map((h) => h.querySelector('b')!.textContent);
const body = (mock: ReturnType<typeof stubFetch>, call = 0) => JSON.parse(String(requestInit(mock, call).body)) as Record<string, unknown>;
const clipboard = (writeText: (t: string) => Promise<void>) => Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

beforeEach(() => nav.refresh.mockReset());
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'share');
});

describe('GLIST-UI answers on the Guests page', () => {
  it('GLIST-UI-01 counts who is coming, not coming, not sure and still to answer, and shows each of them', async () => {
    const user = userEvent.setup();
    renderInWorkspace(<GuestBoard list={everyone()} />);
    const answers = within(screen.getByRole('group', { name: 'Answers' }));
    expect(answers.getAllByRole('button').map((b) => b.textContent)).toEqual(['2Coming4 with plus-ones', '1Not coming', '1Not sure', '1Awaiting response']);
    expect(screen.getByText('5 on the list, 0 invited')).toBeInTheDocument();
    await user.click(answers.getByRole('button', { name: /Not sure/ }));
    expect(names()).toEqual(['Hanna']);
    expect(screen.getByText('Joined through the shared link')).toBeInTheDocument();
    await user.click(answers.getByRole('button', { name: /Not sure/ }));
    expect(names()).toHaveLength(5);
    await user.click(answers.getByRole('button', { name: /^2\s*Coming/ }));
    expect(names()).toEqual(['Meron', 'Liya']);
    const meron = screen.getByRole('row', { name: /Meron/ });
    for (const words of ['Vegan', '2', 'Answered 10 Jan']) expect(within(meron).getByText(words)).toBeInTheDocument();
  });

  it('GLIST-UI-02 copies a guest’s own link and marks the guest invited', async () => {
    const fetchMock = stubFetch(ok(guest(4, 'Sara', { invitationStatus: 'INVITED' })));
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    clipboard(writeText);
    renderInWorkspace(<GuestBoard list={list(guest(4, 'Sara', { version: 7 }))} />);
    await user.click(screen.getByRole('button', { name: 'Copy link for Sara' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/rsvp/${key(4)}`);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(requestUrl(fetchMock)).toBe(`${base}/guests/${uuid(4)}`);
    expect(body(fetchMock)).toEqual({ invitationStatus: 'INVITED', version: 7 });
    expect(screen.getByText(/Link for Sara copied/)).toBeInTheDocument();
  });

  it('GLIST-UI-03 on a phone the link goes out through the phone’s own share menu; cancelling changes nothing', async () => {
    vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: true }));
    const fetchMock = stubFetch(ok(guest(4, 'Sara', { invitationStatus: 'INVITED' })));
    const share = vi.fn().mockRejectedValueOnce(new DOMException('x', 'AbortError')).mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    const user = userEvent.setup();
    renderInWorkspace(<GuestBoard list={list(guest(4, 'Sara'))} />);
    await user.click(screen.getByRole('button', { name: 'Send link to Sara' }));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Send link to Sara' }));
    expect(share).toHaveBeenLastCalledWith({ text: 'Sara, you are invited: Hana & Dawit’s wedding', url: `${window.location.origin}/rsvp/${key(4)}` });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  });

  it('GLIST-UI-04 a new answer appears by itself while the page is open, without asking when nothing changed', async () => {
    vi.useFakeTimers();
    const before = everyone();
    const fetchMock = stubFetch(ok(before), ok(list(...before.guests.slice(0, 3), guest(4, 'Sara', { rsvp: 'ATTENDING', version: 2 }), before.guests[4]!)));
    renderInWorkspace(<GuestBoard list={before} />);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(requestUrl(fetchMock)).toBe(`${base}/guests`);
    expect(nav.refresh).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(nav.refresh).toHaveBeenCalledOnce();
  });

  it('GLIST-UI-05 editing a guest sends only what the planner changed, so an answer that came in meanwhile stays', async () => {
    const fetchMock = stubFetch(ok(guest(4, 'Sara T.')));
    const user = userEvent.setup();
    const { rerender } = renderInWorkspace(<GuestBoard list={list(guest(4, 'Sara'))} />);
    await user.click(screen.getByRole('button', { name: 'Edit Sara' }));
    await user.type(screen.getByLabelText('Name'), ' T.');
    rerender(<GuestBoard list={list(guest(4, 'Sara', { rsvp: 'ATTENDING', plusOnes: 1, dietary: 'Nuts', version: 2 }))} />);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(body(fetchMock)).toEqual({ name: 'Sara T.', version: 2 });
  });

  it('GLIST-UI-06 a guest is moved to another group in the list itself', async () => {
    const fetchMock = stubFetch(ok(guest(4, 'Sara', { group: 'Friends' })));
    const user = userEvent.setup();
    renderInWorkspace(<GuestBoard list={list(guest(4, 'Sara', { group: 'Neighbours' }))} />);
    const group = screen.getByLabelText('Group of Sara');
    expect(within(group).getAllByRole('option').map((o) => o.textContent)).toEqual(['No group', 'Family', 'Friends', 'Colleagues', 'Other', 'Neighbours']);
    await user.selectOptions(group, 'Friends');
    expect(body(fetchMock)).toEqual({ group: 'Friends', version: 1 });
  });

  it('GLIST-UI-07 who may not invite sees the answers and no links', () => {
    renderInWorkspace(<GuestBoard list={list(guest(4, 'Sara', { inviteToken: null, rsvp: 'MAYBE' }))} />, 'VIEWER');
    const row = screen.getByRole('row', { name: /Sara/ });
    expect(row).toHaveTextContent('Not sure');
    expect(within(row).queryByRole('button')).toBeNull();
    expect(within(row).queryByRole('combobox')).toBeNull();
  });
});

describe('GLIST-UI the shared link', () => {
  const invitation = (o: Partial<GuestInvitation> = {}) => ({ openToken: null, version: 3, ...o }) as GuestInvitation;

  it('GLIST-UI-08 is made on request, copied, renewed and turned off', async () => {
    const answer = { kind: 'WEDDING', design: 'garden-vows', own: { title: null, intro: null, greeting: null, message: null, time: null, place: null }, automatic: { title: 'x', intro: '', greeting: 'Dear', message: '', time: null, place: null }, startDate: null, endDate: null, picture: null, maxPlusOnes: 1, askDietary: true, openToken: key(8), version: 4 };
    const fetchMock = stubFetch(ok(answer), ok({ ...answer, openToken: null, version: 5 }));
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    const writeText = vi.fn(async () => undefined);
    const user = userEvent.setup();
    clipboard(writeText);
    const { rerender } = renderInWorkspace(<SharedLink invitation={invitation()} title="Hana & Dawit" />);
    await user.click(screen.getByRole('button', { name: 'Make a shared link' }));
    expect(requestUrl(fetchMock)).toBe(`${base}/guest-invitation/link`);
    expect(body(fetchMock)).toEqual({ on: true, version: 3 });
    rerender(<SharedLink invitation={invitation({ openToken: key(8), version: 4 })} title="Hana & Dawit" />);
    expect(screen.getByLabelText('Shared invitation link')).toHaveValue(`${window.location.origin}/rsvp/${key(8)}`);
    await user.click(screen.getByRole('button', { name: 'Copy the shared link' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/rsvp/${key(8)}`);
    await user.click(screen.getByRole('button', { name: 'Turn it off' }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(body(fetchMock, 1)).toEqual({ on: false, version: 4 });
  });
});
