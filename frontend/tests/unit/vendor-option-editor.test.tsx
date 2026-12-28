import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListingOption, VendorListing } from '@event-platform/shared';
import { OptionEditor } from '@/components/vendor/OptionEditor';
import { ChipsField, PillGroup, TextArea } from '@/components/vendor/fields';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { EXTRA, LISTING, OPTION, ORG, OWNER, PACKAGE, STAFF, inBusiness, optionFixture, stubDialogs, vendorListing } from '../vendor-fixtures';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => nav, usePathname: () => '/vendor/listings' }));

const API = `/api/v1/organizations/${ORG}/listings/${LISTING}/options`;
const body = (mock: ReturnType<typeof stubFetch>, call = 0) => JSON.parse(String(requestInit(mock, call).body)) as Record<string, unknown>;
const ok = (data: unknown, status = 200) => ({ status, body: { data } });
const edit = (option: ListingOption | null, listing: VendorListing = vendorListing(), can = OWNER) => render(inBusiness(<OptionEditor listing={listing} option={option} />, can));
const pack = (name: string) => within(screen.getByRole('listitem', { name }));

beforeEach(() => {
  nav.push.mockReset();
  nav.refresh.mockReset();
  stubDialogs();
});

describe('VW-OP adding what a business sells', () => {
  it('VW-OP-01 asks only what fits the category', () => {
    const { unmount } = edit(null);
    expect(screen.getByRole('heading', { level: 1, name: 'Add a vehicle' })).toBeInTheDocument();
    expect(screen.getByLabelText('Passenger seats')).toBeInTheDocument();
    expect(within(screen.getByLabelText('Charged')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Per day', 'Per event', 'Per trip']);
    expect(screen.getByRole('list', { name: 'Usual additional services' })).toHaveTextContent('Child seat');
    unmount();
    edit(null, vendorListing({ category: 'DECORATION_SETUP', options: [] }));
    expect(screen.getByLabelText('Design or package')).toBeInTheDocument();
    expect(screen.queryByLabelText('Passenger seats')).toBeNull();
    expect(within(screen.getByLabelText('Charged')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Per event', 'Per item']);
  });

  it('VW-OP-02 a menu is priced for a number of guests', async () => {
    const user = userEvent.setup();
    edit(null, vendorListing({ category: 'FOOD_CATERING', options: [] }));
    expect(screen.getByLabelText('Fewest guests')).toHaveValue('1');
    await user.selectOptions(screen.getByLabelText('Charged'), 'Per event');
    expect(screen.queryByLabelText('Fewest guests')).toBeNull();
    expect(screen.getByLabelText('Serves up to')).toBeInTheDocument();
  });

  it('VW-OP-03 adds a vehicle with its price, details and an additional service, then returns to the listing', async () => {
    const user = userEvent.setup();
    const l = vendorListing({ options: [] });
    const fetchMock = stubFetch(ok({ ...l, options: [optionFixture()] }, 201));
    edit(null, l);
    await user.click(screen.getByRole('button', { name: 'Add this vehicle' }));
    expect(screen.getByLabelText('Vehicle')).toHaveAccessibleDescription('Give it a name.');
    expect(screen.getByLabelText('Vehicle')).toHaveFocus();
    expect(pack('Package 1').getByLabelText('Price')).toHaveAccessibleDescription('Enter an amount, for example 1500 or 1500.50.');
    expect(fetchMock).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Vehicle'), 'BMW M5');
    await user.type(screen.getByLabelText('Luggage'), '2 cases');
    await user.type(pack('Package 1').getByLabelText('Package name'), 'Full day');
    await user.type(pack('Full day').getByLabelText('Price'), '16,000');
    expect(pack('Full day').getByText(/ETB\s16,000/)).toBeInTheDocument(); // the card customers will compare
    await user.click(pack('Full day').getByRole('button', { name: 'Fuel' }));
    await user.click(screen.getByRole('button', { name: 'Child seat' }));
    const seat = within(screen.getByRole('listitem', { name: 'Child seat' }));
    await user.selectOptions(seat.getByLabelText('Charged'), 'Per item');
    await user.type(seat.getByLabelText('Price'), '350');
    await user.type(seat.getByLabelText('Most per booking'), '2');
    await user.click(screen.getByRole('button', { name: 'Add this vehicle' }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/vendor/listings/${LISTING}?section=pricing`));
    expect(requestUrl(fetchMock)).toBe(API);
    expect(body(fetchMock)).toEqual({
      name: 'BMW M5', subtitle: '', description: '', capacity: null, features: [], specs: [{ label: 'Luggage', value: '2 cases' }], photos: [], active: true,
      packages: [{ name: 'Full day', description: '', priceMinor: 1_600_000, unit: 'PER_DAY', capacity: null, minQuantity: 1, maxQuantity: null, includes: ['Fuel'] }],
      extras: [{ name: 'Child seat', description: '', priceMinor: 35_000, unit: 'PER_ITEM', maxQuantity: 2 }],
    });
    expect(screen.getByText('BMW M5 was added.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled(); // it cannot be added twice
  });
});

describe('VW-OP changing prices and packages', () => {
  it('VW-OP-04 a changed price keeps the package’s identity, so plans and bookings stay linked', async () => {
    const user = userEvent.setup();
    const option = optionFixture({ bookingCount: 2 });
    const l = vendorListing({ status: 'PUBLISHED', options: [option] });
    const fetchMock = stubFetch(ok({ ...l, options: [{ ...option, packages: [{ ...option.packages[0]!, priceMinor: 1_500_000 }] }] }));
    edit(option, l);
    expect(screen.getByText(/2 bookings already made keep their price\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Its calendar' })).toHaveAttribute('href', `/vendor/availability?listing=${LISTING}&option=${OPTION}`);
    const price = pack('Full day').getByLabelText('Price');
    expect(price).toHaveValue('14000');
    await user.clear(price);
    await user.type(price, '15000');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Saved. Customers see it now.')).toBeInTheDocument();
    expect(requestUrl(fetchMock)).toBe(`${API}/${OPTION}`);
    expect(requestInit(fetchMock).method).toBe('PUT');
    expect(body(fetchMock)).toMatchObject({ packages: [{ id: PACKAGE, priceMinor: 1_500_000 }], extras: [{ id: EXTRA }] });
    expect(screen.getByText('Everything here is saved')).toBeInTheDocument();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('VW-OP-05 packages can be copied, added and removed, but one price always stays', async () => {
    const user = userEvent.setup();
    const option = optionFixture();
    const l = vendorListing({ options: [option] });
    const fetchMock = stubFetch(ok(l));
    edit(option, l);
    expect(screen.queryByRole('button', { name: 'Remove Full day' })).toBeNull(); // the only price
    await user.click(screen.getByRole('button', { name: 'Copy Full day' }));
    const copy = pack('Full day (copy)');
    await user.clear(copy.getByLabelText('Package name'));
    await user.type(pack('Package 2').getByLabelText('Package name'), 'Wedding day');
    await user.click(screen.getByRole('button', { name: /Add a package/ }));
    await user.click(screen.getByRole('button', { name: 'Remove Package 3' }));
    await user.click(screen.getByRole('button', { name: 'Remove Child seat' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const sent = body(fetchMock) as { packages: { id?: string; name: string }[]; extras: unknown[] };
    expect(sent.packages.map((p) => [p.id, p.name])).toEqual([[PACKAGE, 'Full day'], [undefined, 'Wedding day']]);
    expect(sent.extras).toEqual([]);
  });

  it('VW-OP-06 two packages with one name are refused in words, and the most cannot be below the least', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    edit(optionFixture());
    await user.click(screen.getByRole('button', { name: 'Copy Full day' }));
    const name = pack('Full day (copy)').getByLabelText('Package name');
    fireEvent.change(name, { target: { value: 'Full day' } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByText('Give each package its own name.')).toBeInTheDocument();
    fireEvent.change(name, { target: { value: 'Long hire' } });
    const long = pack('Long hire');
    fireEvent.change(long.getByLabelText('Fewest days'), { target: { value: '5' } });
    fireEvent.change(long.getByLabelText('Most days'), { target: { value: '3' } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(long.getByLabelText('Most days')).toHaveAccessibleDescription('The most cannot be less than the least.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('VW-OP-07 own details: a missing answer is marked on its own row, and undo brings everything back', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    edit(optionFixture());
    await user.click(screen.getByRole('button', { name: 'Add your own' }));
    const names = screen.getAllByLabelText('What');
    await user.type(names[1]!, 'Colour');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getAllByLabelText('Answer')[1]).toHaveAccessibleDescription('Fill in this detail.');
    expect(screen.getAllByLabelText('Answer')[0]).not.toHaveAccessibleDescription();
    await user.click(screen.getByRole('button', { name: 'Remove Gearbox' }));
    expect(screen.getAllByLabelText('What')).toHaveLength(1);
    await user.click(screen.getByRole('switch', { name: 'Show to customers' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByLabelText('What')).toHaveValue('Gearbox');
    expect(screen.getByRole('switch', { name: 'Show to customers' })).toBeChecked();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('VW-OP-08 what the server refuses is shown at its field and nothing typed is lost', async () => {
    const user = userEvent.setup();
    stubFetch({ status: 422, body: { error: { code: 'VALIDATION_ERROR', message: 'x', requestId: 'r', details: [{ path: 'packages.0.priceMinor', message: 'That price is too high.' }, { path: 'photos', message: 'One of these photos is no longer available.' }] } } });
    edit(optionFixture());
    await user.type(screen.getByLabelText('Model or trim'), ', 2024');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(pack('Full day').getByLabelText('Price')).toHaveAccessibleDescription('That price is too high.'));
    expect(screen.getByText('One of these photos is no longer available.')).toBeInTheDocument();
    expect(screen.getByLabelText('Model or trim')).toHaveValue('Black estate, 2024');
  });

  it('VW-OP-09 a paused option says so; staff cannot change it', () => {
    edit(optionFixture({ active: false }), vendorListing(), STAFF);
    expect(screen.getByText('Paused')).toBeInTheDocument();
    expect(screen.getByLabelText('Vehicle')).toBeDisabled();
    for (const name of ['Save changes', 'Copy Full day', /Add a package/]) expect(screen.queryByRole('button', { name })).toBeNull();
  });
});

describe('VW-OP the fields every form is made of', () => {
  it('VW-OP-10 lines are added by Enter, by a tap or by moving on; repeats and blanks are not', async () => {
    const user = userEvent.setup();
    const change = vi.fn();
    const { rerender } = render(<ChipsField label="Includes" value={['Fuel']} max={3} suggestions={['fuel', 'Driver']} onChange={change} />);
    expect(screen.getByRole('list', { name: 'Includes: suggestions' })).toHaveTextContent(/^Driver$/); // not offered twice
    const input = screen.getByLabelText('Includes');
    await user.type(input, 'FUEL{Enter}');
    await user.type(input, '   {Enter}');
    expect(change).not.toHaveBeenCalled();
    await user.type(input, 'Water');
    await user.tab();
    expect(change).toHaveBeenLastCalledWith(['Fuel', 'Water']);
    await user.click(screen.getByRole('button', { name: 'Driver' }));
    expect(change).toHaveBeenLastCalledWith(['Fuel', 'Driver']);
    await user.click(input);
    await user.keyboard('{Backspace}');
    expect(change).toHaveBeenLastCalledWith([]);
    rerender(<ChipsField label="Includes" value={['a', 'b', 'c']} max={3} suggestions={['Driver']} onChange={change} />);
    expect(screen.queryByRole('textbox')).toBeNull(); // full
  });

  it('VW-OP-11 choices can be taken back, and long texts say how much room is left', async () => {
    const user = userEvent.setup();
    const change = vi.fn();
    render(<><PillGroup label="Days" options={[{ value: 1, label: 'Mon', long: 'Monday' }, { value: 2, label: 'Tue' }]} value={[1]} error="Choose a day." onChange={change} /><TextArea label="Note" value={'x'.repeat(95)} maxLength={100} onChange={change} /></>);
    await user.click(screen.getByRole('checkbox', { name: 'Monday' }));
    expect(change).toHaveBeenLastCalledWith([]);
    await user.click(screen.getByRole('checkbox', { name: 'Tue' }));
    expect(change).toHaveBeenLastCalledWith([1, 2]);
    expect(screen.getByRole('group', { name: 'Days' })).toHaveAccessibleDescription('Choose a day.');
    expect(screen.getByRole('status')).toHaveTextContent('5 characters left');
  });
});
