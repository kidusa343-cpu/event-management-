import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicInvitation } from '@event-platform/shared';
import { PublicInvitationView } from '@/components/invitation/PublicInvitationView';
import { OPENING_MS } from '@/components/invitation/InvitationStage';
import { SiteChrome } from '@/components/SiteChrome';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { ok } from '../workspace-fixtures';

const nav = vi.hoisted(() => ({ path: '/rsvp/x' }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => nav.path }));

const OWN = 'a'.repeat(32);
const SHARED = 'b'.repeat(32);
const guest = (over: Partial<NonNullable<PublicInvitation['guest']>> = {}) => ({ name: 'Meron', rsvp: 'PENDING' as const, plusOnes: 0, dietary: null, mayRename: false, ...over });
const invitation = (over: Partial<PublicInvitation> = {}): PublicInvitation => ({
  kind: 'WEDDING', design: 'garden-vows', title: 'Hana & Dawit', intro: 'Together with their families', greeting: 'Dear Meron,', message: 'Come and dance.', question: 'Will you be there when we say yes?',
  startDate: '2027-03-20', endDate: null, time: 'Dinner', place: 'Rosewood Garden Estate', picture: null, guest: guest(), plusOnesAllowed: 2, askDietary: true, closed: false, ...over,
});
const body = (mock: ReturnType<typeof stubFetch>, call = 0) => JSON.parse(String(requestInit(mock, call).body)) as Record<string, unknown>;
const reply = () => screen.getByRole('region', { name: 'Your answer' });

/** Opens the cover: what is under it cannot be reached before. */
function open(i = invitation(), token = OWN) {
  vi.useFakeTimers();
  render(<PublicInvitationView token={token} invitation={i} />);
  fireEvent.click(screen.getByRole('button', { name: /Open the invitation/ }));
  act(() => void vi.advanceTimersByTime(OPENING_MS + 10));
  vi.useRealTimers();
  return userEvent.setup();
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false }));
  localStorage.clear();
  window.history.replaceState(null, '', `/rsvp/${OWN}`);
});
afterEach(() => vi.useRealTimers());

describe('RSVP-UI the invitation a guest opens', () => {
  it('RSVP-UI-01 comes closed with the guest’s name on it; the answer waits until it is open', () => {
    vi.useFakeTimers();
    render(<PublicInvitationView token={OWN} invitation={invitation({ picture: 'abc' })} />);
    expect(screen.getByRole('button', { name: /For Meron/ })).toBeInTheDocument();
    expect(document.getElementById('reply')).toHaveAttribute('inert');
    fireEvent.click(screen.getByRole('button', { name: /Open the invitation/ }));
    act(() => void vi.advanceTimersByTime(OPENING_MS + 10));
    expect(screen.getByRole('heading', { level: 1, name: 'Hana & Dawit' })).toBeInTheDocument();
    for (const words of ['Dear Meron,', 'Come and dance.', 'Saturday, 20 March 2027', 'Dinner', 'Rosewood Garden Estate']) expect(screen.getByText(words)).toBeInTheDocument();
    expect(document.querySelector('.inv__picture img')).toHaveAttribute('src', `/api/v1/rsvp/${OWN}/picture?v=abc`);
    expect(document.getElementById('reply')).not.toHaveAttribute('inert');
    expect(within(reply()).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual(['ATTENDING', 'MAYBE', 'DECLINED']);
  });

  it('RSVP-UI-02 accepts with somebody along and dietary needs, and confirms it', async () => {
    const fetchMock = stubFetch(ok({ token: OWN, invitation: invitation({ guest: guest({ rsvp: 'ATTENDING', plusOnes: 2, dietary: 'Vegan' }) }) }));
    const user = open();
    expect(screen.queryByLabelText('Who is coming with you?')).toBeNull();
    await user.click(screen.getByRole('radio', { name: /Accept/ }));
    await user.selectOptions(screen.getByLabelText('Who is coming with you?'), '2');
    await user.type(screen.getByLabelText(/Dietary needs/), 'Vegan');
    await user.click(screen.getByRole('button', { name: 'Send my answer' }));
    expect(await screen.findByRole('heading', { name: 'You are coming' })).toHaveFocus();
    expect(requestUrl(fetchMock)).toBe(`/api/v1/rsvp/${OWN}`);
    expect(body(fetchMock)).toEqual({ answer: 'ATTENDING', plusOnes: 2, dietary: 'Vegan' });
    expect(reply()).toHaveTextContent('2 more people');
    expect(reply()).toHaveTextContent('Vegan');
  });

  it('RSVP-UI-03 an answer is needed first; declining asks nothing more', async () => {
    const fetchMock = stubFetch(ok({ token: OWN, invitation: invitation({ guest: guest({ rsvp: 'DECLINED' }) }) }));
    const user = open();
    await user.click(screen.getByRole('button', { name: 'Send my answer' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose Accept, Maybe or Decline');
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('radio', { name: /Decline/ }));
    expect(screen.queryByLabelText('Who is coming with you?')).toBeNull();
    expect(screen.queryByLabelText(/Dietary needs/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Send my answer' }));
    expect(await screen.findByRole('heading', { name: 'You cannot come' })).toBeInTheDocument();
    expect(body(fetchMock)).toEqual({ answer: 'DECLINED', plusOnes: 0, dietary: null });
  });

  it('RSVP-UI-04 coming back shows the answer given and lets it be changed', async () => {
    const fetchMock = stubFetch(ok({ token: OWN, invitation: invitation({ guest: guest({ rsvp: 'MAYBE', plusOnes: 1 }) }) }));
    const user = open(invitation({ guest: guest({ rsvp: 'ATTENDING', plusOnes: 1, dietary: 'Nuts' }) }));
    expect(screen.getByRole('heading', { name: 'You are coming' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change my answer' }));
    expect(screen.getByRole('radio', { name: /Accept/ })).toBeChecked();
    expect(screen.getByLabelText('Who is coming with you?')).toHaveValue('1');
    expect(screen.getByLabelText(/Dietary needs/)).toHaveValue('Nuts');
    await user.click(screen.getByRole('radio', { name: /Maybe/ }));
    await user.click(screen.getByRole('button', { name: 'Send my answer' }));
    expect(await screen.findByRole('heading', { name: 'You are not sure yet' })).toBeInTheDocument();
    expect(body(fetchMock)).toMatchObject({ answer: 'MAYBE', plusOnes: 1, dietary: 'Nuts' });
  });

  it('RSVP-UI-05 asks only what the host wants to know', async () => {
    const user = open(invitation({ plusOnesAllowed: 0, askDietary: false }));
    await user.click(screen.getByRole('radio', { name: /Accept/ }));
    expect(screen.queryByLabelText('Who is coming with you?')).toBeNull();
    expect(screen.queryByLabelText(/Dietary needs/)).toBeNull();
    expect(screen.queryByLabelText('Your name')).toBeNull();
  });

  it('RSVP-UI-06 on the link for everybody the guest says who they are, and goes on with a link of their own', async () => {
    window.history.replaceState(null, '', `/rsvp/${SHARED}`);
    const fetchMock = stubFetch(ok({ token: OWN, invitation: invitation({ guest: guest({ name: 'Abel', rsvp: 'ATTENDING', mayRename: true }) }) }));
    const user = open(invitation({ guest: null, greeting: 'Dear guest,' }), SHARED);
    await user.click(screen.getByRole('radio', { name: /Accept/ }));
    await user.click(screen.getByRole('button', { name: 'Send my answer' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Please tell us your name');
    await user.type(screen.getByLabelText('Your name'), 'Abel');
    await user.click(screen.getByRole('button', { name: 'Send my answer' }));
    await screen.findByRole('heading', { name: 'You are coming' });
    expect(requestUrl(fetchMock)).toBe(`/api/v1/rsvp/${SHARED}`);
    expect(body(fetchMock)).toMatchObject({ name: 'Abel', answer: 'ATTENDING' });
    expect(window.location.pathname).toBe(`/rsvp/${OWN}`);
    expect(screen.getByRole('button', { name: 'Copy my link' })).toBeInTheDocument();
    expect(localStorage.getItem(`rsvp:${SHARED}`)).toBe(OWN);
  });

  it('RSVP-UI-07 opening the shared link again on the same device leads back to that answer', () => {
    localStorage.setItem(`rsvp:${SHARED}`, OWN);
    open(invitation({ guest: null }), SHARED);
    expect(within(reply()).getByRole('link', { name: 'See or change that answer' })).toHaveAttribute('href', `/rsvp/${OWN}`);
  });

  it('RSVP-UI-08 after the event nothing can be sent', () => {
    open(invitation({ closed: true }));
    expect(reply()).toHaveTextContent('This event has taken place');
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('RSVP-UI-09 when sending fails the choice stays and the reason is given', async () => {
    stubFetch({ status: 409, body: { error: { code: 'CONFLICT', message: 'This event has taken place, so answers can no longer be changed.', requestId: 'r' } } }, { status: 404, body: { error: { code: 'NOT_FOUND', message: 'x', requestId: 'r' } } });
    const user = open();
    await user.click(screen.getByRole('radio', { name: /Maybe/ }));
    await user.click(screen.getByRole('button', { name: 'Send my answer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('answers can no longer be changed');
    await user.click(screen.getByRole('button', { name: 'Send my answer' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('ask your host for a new link'));
    expect(screen.getByRole('radio', { name: /Maybe/ })).toBeChecked();
  });

  it('RSVP-UI-10 stands alone: no site header or footer around a guest’s invitation', () => {
    nav.path = `/rsvp/${OWN}`;
    render(<SiteChrome header={<header>Site header</header>} footer={<footer>Site footer</footer>}><p>Page</p></SiteChrome>);
    expect(screen.getByText('Page')).toBeInTheDocument();
    expect(screen.queryByText('Site header')).toBeNull();
    expect(screen.queryByText('Site footer')).toBeNull();
  });
});
