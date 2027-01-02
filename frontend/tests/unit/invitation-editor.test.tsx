import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuestInvitation } from '@event-platform/shared';
import { InvitationSection } from '@/components/invitation/InvitationSection';
import type * as PhotoModule from '@/lib/photo';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { stubDialogs } from '../vendor-fixtures';
import { WS_ID, ok, renderInWorkspace } from '../workspace-fixtures';

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => nav, usePathname: () => '/my-events' }));
const preparePhoto = vi.hoisted(() => vi.fn());
vi.mock('@/lib/photo', async (load) => ({ ...(await load<typeof PhotoModule>()), preparePhoto }));

const base = `/api/v1/workspaces/${WS_ID}`;
const FILE_ID = '55555555-5555-4555-8555-555555555555';
const picture = { id: FILE_ID, name: 'us.jpg', mimeType: 'image/jpeg', sizeBytes: 4, url: `${base}/files/${FILE_ID}` };
const nothing = { title: null, intro: null, greeting: null, message: null, time: null, place: null };

const invitation = (over: Partial<GuestInvitation> = {}): GuestInvitation => ({
  kind: 'WEDDING',
  design: 'garden-vows',
  own: nothing,
  automatic: { title: 'Hana & Dawit', intro: 'Together with their families', greeting: 'Dear', message: 'Come and dance.', time: 'Dinner', place: 'Rosewood Garden Estate' },
  startDate: '2027-03-20',
  endDate: null,
  picture: null,
  maxPlusOnes: 1,
  askDietary: true,
  openToken: null,
  version: 0,
  ...over,
});
const body = (mock: ReturnType<typeof stubFetch>, call = 0) => JSON.parse(String(requestInit(mock, call).body)) as Record<string, unknown>;

async function openEditor(i = invitation(), role: 'OWNER' | 'EDITOR' = 'OWNER') {
  const user = userEvent.setup();
  renderInWorkspace(<InvitationSection invitation={i} sampleName="Meron" />, role);
  await user.click(screen.getByRole('button', { name: i.version ? 'Edit the invitation' : 'Design the invitation' }));
  const dialog = screen.getByRole('dialog', { name: 'Your invitation' });
  return { user, dialog, preview: () => within(within(dialog).getByRole('region', { name: 'Preview' })) };
}

beforeEach(() => {
  stubDialogs();
  nav.refresh.mockReset();
  preparePhoto.mockReset().mockImplementation(async () => new Blob(['jpeg'], { type: 'image/jpeg' }));
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false }));
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:picture', revokeObjectURL: () => undefined }));
});

describe('INV-UI the invitation editor', () => {
  it('INV-UI-01 offers the designs of this kind of event only, and shows the event’s own facts', async () => {
    const { dialog, preview } = await openEditor();
    expect(within(dialog).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual(['cathedral-veil', 'garden-vows', 'moonlit-waltz', 'gilded-wreath']);
    expect(within(dialog).getByRole('radio', { name: /Garden vows/ })).toBeChecked();
    for (const words of ['Hana & Dawit', 'Dear Meron,', 'Come and dance.', 'Saturday, 20 March 2027', 'Dinner', 'Rosewood Garden Estate']) expect(preview().getByText(words)).toBeInTheDocument();
  });

  it('INV-UI-02 the preview follows every change, and only the planner’s own words are saved', async () => {
    const fetchMock = stubFetch(ok(invitation({ version: 1 })));
    const { user, dialog, preview } = await openEditor();
    await user.click(within(dialog).getByRole('radio', { name: /Moonlit waltz/ }));
    expect(dialog.querySelector('.ie-preview [data-design="moonlit-waltz"]')).not.toBeNull();
    await user.clear(within(dialog).getByLabelText('Title'));
    expect(preview().getByText('Hana & Dawit')).toBeInTheDocument(); // never without a title
    await user.type(within(dialog).getByLabelText('Title'), 'We are getting married');
    await user.clear(within(dialog).getByLabelText('Time'));
    await user.type(within(dialog).getByLabelText('Time'), '18:00');
    await user.clear(within(dialog).getByLabelText('Line above the title'));
    expect(preview().getByText('We are getting married')).toBeInTheDocument();
    expect(preview().getByText('18:00')).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText('Guests may bring'), '2');
    await user.click(within(dialog).getByLabelText('Ask about dietary needs'));
    await user.click(within(dialog).getByRole('button', { name: 'Save invitation' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(requestUrl(fetchMock)).toBe(`${base}/guest-invitation`);
    expect(requestInit(fetchMock).method).toBe('PUT');
    expect(body(fetchMock)).toEqual({ design: 'moonlit-waltz', ...nothing, title: 'We are getting married', time: '18:00', intro: '', pictureId: null, maxPlusOnes: 2, askDietary: false, version: 0 });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Invitation saved')).toBeInTheDocument();
    expect(nav.refresh).toHaveBeenCalled();
  });

  it('INV-UI-03 a picture is shown at once, and sent when the invitation is saved', async () => {
    const fetchMock = stubFetch(ok(picture, 201), ok(invitation({ version: 2, picture })));
    const { user, dialog } = await openEditor(invitation({ version: 1 }));
    await user.upload(within(dialog).getByLabelText('Add a picture'), new File(['raw'], 'us.png', { type: 'image/png' }));
    await waitFor(() => expect(dialog.querySelector('.ie-preview .inv__picture img')).toHaveAttribute('src', 'blob:picture'));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Save invitation' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(requestUrl(fetchMock)).toBe(`${base}/files`);
    expect(requestInit(fetchMock).headers['Content-Type']).toBe('image/jpeg');
    expect(body(fetchMock, 1)).toMatchObject({ pictureId: FILE_ID, version: 1 });
  });

  it('INV-UI-04 the picture can be taken off again', async () => {
    const fetchMock = stubFetch(ok(invitation({ version: 2 })));
    const { user, dialog } = await openEditor(invitation({ version: 1, picture }));
    expect(dialog.querySelector('.ie-preview .inv__picture img')).toHaveAttribute('src', picture.url);
    await user.click(within(dialog).getByRole('button', { name: 'Remove the picture' }));
    expect(dialog.querySelector('.ie-preview .inv__picture img')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Save invitation' }));
    await waitFor(() => expect(body(fetchMock)).toMatchObject({ pictureId: null }));
  });

  it('INV-UI-05 when saving fails the editor stays open with the words and says why', async () => {
    stubFetch({ status: 409, body: { error: { code: 'VERSION_CONFLICT', message: 'x', requestId: 'r' } } });
    const { user, dialog } = await openEditor();
    await user.type(within(dialog).getByLabelText('Message'), ' Until late.');
    await user.click(within(dialog).getByRole('button', { name: 'Save invitation' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Someone else just changed this');
    expect(within(dialog).getByLabelText('Message')).toHaveValue('Come and dance. Until late.');
  });

  it('INV-UI-06 closing with changes asks first; without changes it does not', async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const { user, dialog } = await openEditor();
    await user.type(within(dialog).getByLabelText('Title'), '!');
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.getByRole('dialog', { name: 'Your invitation' })).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Title'), '{Backspace}');
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('INV-UI-07 “See it as a guest” plays the opening, from the editor with the unsaved words', async () => {
    const { user, dialog } = await openEditor();
    await user.clear(within(dialog).getByLabelText('Title'));
    await user.type(within(dialog).getByLabelText('Title'), 'Ours');
    await user.click(within(dialog).getByRole('button', { name: 'See it as a guest' }));
    const seen = screen.getByRole('dialog', { name: 'The invitation as a guest sees it' });
    expect(within(seen).getByRole('button', { name: /For Meron/ })).toBeInTheDocument();
    expect(within(seen).getByText('Ours')).toBeInTheDocument();
    await user.click(within(seen).getByRole('button', { name: 'Back' }));
    expect(screen.queryByRole('dialog', { name: 'The invitation as a guest sees it' })).toBeNull();
  });

  it('INV-UI-08 people who only help planning can look at it, not change it', async () => {
    renderInWorkspace(<InvitationSection invitation={invitation({ version: 1 })} sampleName={null} />, 'EDITOR');
    expect(screen.queryByRole('button', { name: /Edit the invitation|Design the invitation/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'See it as a guest' })).toBeInTheDocument();
  });
});
