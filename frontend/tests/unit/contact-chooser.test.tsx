import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactChooser } from '@/components/workspace/ContactChooser';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { stubDialogs } from '../vendor-fixtures';
import { WS_ID, ok, renderInWorkspace } from '../workspace-fixtures';

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => nav, usePathname: () => '/my-events' }));

const onClose = vi.fn();
const select = vi.fn();
const body = (mock: ReturnType<typeof stubFetch>) => JSON.parse(String(requestInit(mock).body)) as Record<string, unknown>;
/** A phone with the browser's own contact picker (Chrome on Android). */
const phoneWithPicker = () => Object.defineProperty(navigator, 'contacts', { value: { select }, configurable: true });
const vcf = (name: string, ...people: [string, ...string[]][]) =>
  new File([people.map(([n, ...tel]) => ['BEGIN:VCARD', `FN:${n}`, ...tel.map((t) => `TEL:${t}`), 'END:VCARD'].join('\n')).join('\n')], name, { type: 'text/vcard' });

/** jsdom cannot read a file as text by itself. */
if (!('text' in Blob.prototype))
  Object.defineProperty(Blob.prototype, 'text', {
    configurable: true,
    value(this: Blob) {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsText(this);
      });
    },
  });

beforeEach(() => {
  stubDialogs();
  onClose.mockReset();
  select.mockReset();
  nav.refresh.mockReset();
});
afterEach(() => {
  Reflect.deleteProperty(navigator, 'contacts');
});

describe('CON-UI choosing guests from the phone’s contacts', () => {
  it('CON-UI-01 asks the phone for names and numbers, then lets the planner check, name and sort them before anything is saved', async () => {
    phoneWithPicker();
    select.mockResolvedValue([{ name: ['Mum ❤'], tel: ['+251 911 22 33 44', '011 551 1234'] }, { name: ['Abel Tesfaye'], tel: ['0922334455'] }, { name: ['Liya'], tel: [] }]);
    const fetchMock = stubFetch(ok({ added: 3, already: [] }));
    const user = userEvent.setup();
    renderInWorkspace(<ContactChooser onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Open my contacts' }));
    expect(select).toHaveBeenCalledWith(['name', 'tel'], { multiple: true });
    expect(await screen.findByText('3 people chosen')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    // Nobody is sorted by a guess.
    for (const other of screen.getAllByRole('radio', { name: 'Other' })) expect(other).toBeChecked();
    const mum = screen.getByRole('group', { name: 'Mum ❤' });
    await user.clear(within(mum).getByLabelText('Name on the invitation'));
    await user.type(within(mum).getByLabelText('Name on the invitation'), 'Almaz');
    await user.selectOptions(within(mum).getByLabelText('Phone number'), '011 551 1234');
    await user.click(within(mum).getByRole('radio', { name: 'Family' }));
    expect(screen.getByText('Liya').closest('fieldset')).toHaveTextContent('No phone number');
    await user.click(screen.getByRole('button', { name: 'Add 3 guests' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(requestUrl(fetchMock)).toBe(`/api/v1/workspaces/${WS_ID}/guests/contacts`);
    expect(body(fetchMock)).toEqual({
      contacts: [
        { name: 'Almaz', phone: '011 551 1234', group: 'Family' },
        { name: 'Abel Tesfaye', phone: '0922334455', group: 'Other' },
        { name: 'Liya', phone: null, group: 'Other' },
      ],
    });
    expect(screen.getByText('3 guests added')).toBeInTheDocument();
  });

  it('CON-UI-02 puts everyone in one group at once, takes somebody out, and adds more without repeating anyone', async () => {
    phoneWithPicker();
    select.mockResolvedValueOnce([{ name: ['Sara'], tel: ['0911000001'] }, { name: ['Abel'], tel: ['0911000002'] }]).mockResolvedValueOnce([{ name: ['Sara B.'], tel: ['+251911000001'] }, { name: ['Hanna'], tel: ['0911000003'] }]);
    const user = userEvent.setup();
    renderInWorkspace(<ContactChooser onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Open my contacts' }));
    await user.click(await screen.findByRole('button', { name: 'All to Friends' }));
    expect(screen.getAllByRole('radio', { name: 'Friends', checked: true })).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Leave out Abel' }));
    expect(screen.getByText('1 person chosen')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Choose more' }));
    expect(await screen.findByText('2 people chosen')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Hanna' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Sara B.' })).toBeNull();
  });

  it('CON-UI-03 nobody chosen, or access refused: says so and how to allow it', async () => {
    phoneWithPicker();
    select.mockResolvedValueOnce([]).mockRejectedValueOnce(new DOMException('no', 'SecurityError'));
    const user = userEvent.setup();
    renderInWorkspace(<ContactChooser onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Open my contacts' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/No contacts were chosen.*allow Contacts for your browser/);
    await user.click(screen.getByRole('button', { name: 'Open my contacts' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Your phone did not open the contact list');
    expect(screen.getByLabelText('Choose a contacts file')).toBeInTheDocument();
  });

  it('CON-UI-04 where the browser has no way into the contacts it says so, and takes a contacts file instead', async () => {
    const fetchMock = stubFetch(ok({ added: 2, already: ['Abel'] }));
    const user = userEvent.setup();
    renderInWorkspace(<ContactChooser onClose={onClose} />);
    expect(screen.queryByRole('button', { name: 'Open my contacts' })).toBeNull();
    expect(screen.getByText(/This browser cannot open your contact list/)).toBeInTheDocument();
    await user.upload(screen.getByLabelText('Choose a contacts file'), vcf('contacts.vcf', ['Sara Bekele', '0911000001'], ['Abel Tesfaye', '0911000002'], ['Hanna', '0911000003'], ['Plumber', '0911000004']));
    expect(await screen.findByText('Nobody chosen yet')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled(); // the file stays in the browser
    await user.click(screen.getByRole('checkbox', { name: /Sara Bekele/ }));
    await user.type(screen.getByLabelText('Search your contacts'), '000003');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await user.click(screen.getByRole('checkbox', { name: /Hanna/ }));
    await user.clear(screen.getByLabelText('Search your contacts'));
    await user.click(screen.getByRole('checkbox', { name: /Abel/ }));
    expect(screen.getByText('3 people chosen')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(screen.getByRole('button', { name: 'Add 3 guests' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((body(fetchMock)['contacts'] as { name: string }[]).map((c) => c.name)).toEqual(['Abel Tesfaye', 'Hanna', 'Sara Bekele']);
    expect(JSON.stringify(body(fetchMock))).not.toContain('Plumber');
    expect(screen.getByText('2 guests added. Already on the list: Abel')).toBeInTheDocument();
  });

  it('CON-UI-05 a file without contacts, an empty name and a failed save are explained, and nothing chosen is lost', async () => {
    stubFetch({ status: 503, body: { error: { code: 'SERVICE_UNAVAILABLE', message: 'x', requestId: 'r' } } });
    const user = userEvent.setup({ applyAccept: false });
    renderInWorkspace(<ContactChooser onClose={onClose} />);
    await user.upload(screen.getByLabelText('Choose a contacts file'), new File(['name,phone'], 'people.csv', { type: 'text/csv' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('There are no contacts in that file');
    await user.upload(screen.getByLabelText('Choose a contacts file'), vcf('one.vcf', ['Sara', '0911000001']));
    await user.click(await screen.findByRole('checkbox', { name: /Sara/ }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.clear(screen.getByLabelText('Name on the invitation'));
    await user.click(screen.getByRole('button', { name: 'Add 1 guest' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Everyone needs a name');
    await user.type(screen.getByLabelText('Name on the invitation'), 'Sara');
    await user.click(screen.getByRole('button', { name: 'Add 1 guest' }));
    await waitFor(() => expect(screen.getByRole('alert')).not.toHaveTextContent('Everyone needs a name'));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Name on the invitation')).toHaveValue('Sara');
  });
});
