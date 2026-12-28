import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Listing, ListingSection } from '@event-platform/shared';
import { ListingEditor } from '@/components/vendor/ListingEditor';
import { ListingMenu } from '@/components/vendor/ListingActions';
import type * as PhotoModule from '@/lib/photo';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { LISTING, OPTION, ORG, OWNER, STAFF, inBusiness, optionFixture, stubDialogs, vendorListing, venueListing } from '../vendor-fixtures';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => nav, usePathname: () => '/vendor/listings' }));
const preparePhoto = vi.hoisted(() => vi.fn());
vi.mock('@/lib/photo', async (load) => ({ ...(await load<typeof PhotoModule>()), preparePhoto }));

const API = `/api/v1/organizations/${ORG}/listings/${LISTING}`;
const body = (mock: ReturnType<typeof stubFetch>, call = 0) => JSON.parse(String(requestInit(mock, call).body)) as Record<string, unknown>;
const ok = (data: unknown, status = 200) => ({ status, body: { data } });
const refused = (code: string, message: string, status = 409, details?: unknown) => ({ status, body: { error: { code, message, requestId: 'r', ...(details ? { details } : {}) } } });
const edit = (listing: Listing, section: ListingSection = 'details', can = OWNER) => render(inBusiness(<ListingEditor listing={listing} section={section} />, can));
const tab = (name: RegExp) => screen.getByRole('tab', { name });
const panel = () => within(screen.getByRole('tabpanel'));
const allDone = <L extends Listing>(l: L): L => ({ ...l, checklist: l.checklist.map((c) => ({ ...c, done: true })) });

beforeEach(() => {
  nav.push.mockReset();
  nav.refresh.mockReset();
  preparePhoto.mockReset().mockImplementation(async () => new Blob(['jpeg'], { type: 'image/jpeg' }));
  stubDialogs();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => { run(); return 1; });
});

describe('VW-ED the listing editor', () => {
  it('VW-ED-01 says what is left before publishing and leads straight to it', async () => {
    const user = userEvent.setup();
    edit(vendorListing());
    expect(screen.getByRole('heading', { name: '1 thing left before you can publish' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();
    expect(screen.getByRole('progressbar', { name: 'Checklist completed' })).toHaveAttribute('value', '4');
    expect(tab(/^Terms/)).toHaveTextContent('1 to do');
    await user.click(screen.getByRole('button', { name: 'Say what happens when a customer cancels' }));
    expect(tab(/^Terms/)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveFocus();
    expect(window.location.search).toBe('?section=terms');
    expect(screen.getByLabelText('Cancellation terms')).toBeVisible();
  });

  it('VW-ED-02 the parts are tabs that answer to the arrow keys', async () => {
    const user = userEvent.setup();
    edit(vendorListing());
    expect(screen.getAllByRole('tab').map((t) => t.firstChild?.textContent)).toEqual(['Details', 'Photos', 'Vehicles & prices', 'Availability', 'Terms']);
    act(() => tab(/^Details/).focus());
    await user.keyboard('{ArrowRight}');
    expect(tab(/^Photos/)).toHaveFocus();
    await user.keyboard('{End}');
    expect(tab(/^Terms/)).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowRight}');
    expect(tab(/^Details/)).toHaveFocus();
    await user.keyboard('{ArrowLeft}{Home}x');
    expect(tab(/^Details/)).toHaveAttribute('aria-selected', 'true');
  });

  it('VW-ED-03 saves one part, updates the preview while typing, and moves a draft on to the next', async () => {
    const user = userEvent.setup();
    const l = vendorListing();
    const fetchMock = stubFetch(ok({ ...l, tagline: 'Quiet cars, careful drivers', serviceAreas: ['Addis Ababa', 'Adama'] }));
    edit(l);
    const line = screen.getByLabelText('In one line');
    await user.clear(line);
    await user.type(line, 'Quiet cars, careful drivers');
    expect(within(screen.getByRole('region', { name: 'How customers see it' })).getByText('Quiet cars, careful drivers')).toBeInTheDocument();
    expect(tab(/^Details/)).toHaveTextContent('not saved');
    await user.type(screen.getByLabelText('Places you serve'), 'Adama{Enter}');
    await user.click(panel().getByRole('checkbox', { name: 'Minibus' }));
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(tab(/^Photos/)).toHaveAttribute('aria-selected', 'true'));
    expect(requestUrl(fetchMock)).toBe(API);
    expect(requestInit(fetchMock).method).toBe('PATCH');
    expect(body(fetchMock)).toMatchObject({ tagline: 'Quiet cars, careful drivers', serviceAreas: ['Addis Ababa', 'Adama'], tags: ['service:wedding-car', 'vehicle:luxury', 'vehicle:minibus'] });
    expect(body(fetchMock)).not.toHaveProperty('cancellationPolicy'); // only this part's own fields
    expect(tab(/^Details/)).not.toHaveTextContent('not saved');
  });

  it('VW-ED-04 marks the field that needs attention; what the server refuses stays typed', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(refused('VALIDATION_ERROR', 'x', 422, [{ path: 'description', message: 'Leave out web addresses.' }, { path: 'city', message: 'Enter the city.' }]));
    edit(vendorListing());
    await user.clear(screen.getByLabelText('Listing name'));
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(screen.getByLabelText('Listing name')).toHaveAccessibleDescription('Give your listing a name.');
    expect(screen.getByLabelText('Listing name')).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Listing name'), 'Meskel Cars');
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByText('Leave out web addresses.')).toBeInTheDocument();
    expect(screen.getByLabelText('Listing name')).toHaveValue('Meskel Cars');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByLabelText('Listing name')).toHaveValue('Signature Motors');
    expect(screen.queryByText('Leave out web addresses.')).toBeNull();
  });

  it('VW-ED-05 publishes a finished listing; unsaved changes have to be saved first', async () => {
    const user = userEvent.setup();
    const l = allDone(vendorListing());
    const fetchMock = stubFetch(ok({ ...l, status: 'PUBLISHED' }));
    edit(l, 'terms');
    expect(screen.getByRole('heading', { name: 'Ready to publish' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Conditions'), 'No smoking in the car{Enter}');
    await user.click(tab(/^Photos/));
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Save your changes in Terms first');
    expect(tab(/^Terms/)).toHaveAttribute('aria-selected', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByRole('heading', { name: 'Live on the marketplace' })).toBeInTheDocument();
    expect(requestUrl(fetchMock)).toBe(`${API}/publish`);
    expect(screen.getByRole('link', { name: 'View as a customer' })).toHaveAttribute('href', '/vendors/signature-motors');
  });

  it('VW-ED-06 unpublishes and deletes only after asking', async () => {
    const user = userEvent.setup();
    const l = allDone(vendorListing({ status: 'PUBLISHED' }));
    const fetchMock = stubFetch(ok({ ...l, status: 'DRAFT' }), { status: 204 });
    edit(l);
    await user.click(screen.getByRole('button', { name: 'Unpublish' }));
    await user.click(screen.getByRole('button', { name: 'Keep it live' }));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Unpublish' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Unpublish' }));
    expect(await screen.findByRole('heading', { name: 'Ready to publish' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete listing' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete listing' }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/vendor/listings'));
    expect(requestInit(fetchMock, 1).method).toBe('DELETE');
    expect(nav.refresh).toHaveBeenCalledTimes(1); // the deleted listing's own page is not asked for again
  });

  it('VW-ED-07 a listing with bookings cannot be deleted; a suspended one says why it is hidden', () => {
    const { unmount } = edit(allDone(vendorListing({ status: 'PUBLISHED', bookingCount: 3 })));
    expect(screen.queryByRole('button', { name: 'Delete listing' })).toBeNull();
    unmount();
    edit(vendorListing({ status: 'SUSPENDED' }));
    expect(screen.getByRole('heading', { name: 'Suspended by the platform' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
  });

  it('VW-ED-08 staff can look at every part and change nothing', () => {
    edit(vendorListing(), 'details', STAFF);
    expect(screen.getByLabelText('Listing name')).toBeDisabled();
    for (const name of ['Publish', 'Delete listing', 'Save and continue', 'Continue']) expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('VW-ED-09 keeps what was typed in one part while another is open, and takes over fresher data', async () => {
    const user = userEvent.setup();
    const l = vendorListing();
    const { rerender } = edit(l);
    await user.type(screen.getByLabelText('In one line'), '!');
    await user.click(tab(/^Terms/));
    await user.click(tab(/^Details/));
    expect(screen.getByLabelText('In one line')).toHaveValue('Fine cars with a driver!');
    rerender(inBusiness(<ListingEditor listing={{ ...l, name: 'Renamed elsewhere' }} section="details" />));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Renamed elsewhere');
    expect(screen.getByLabelText('In one line')).toHaveValue('Fine cars with a driver!');
  });

  it('VW-ED-10 sets the working week and the notice needed', async () => {
    const user = userEvent.setup();
    const l = vendorListing();
    const fetchMock = stubFetch(ok(l));
    edit(l, 'availability');
    await user.click(screen.getByRole('checkbox', { name: 'Sunday' }));
    const notice = screen.getByLabelText('Notice you need');
    await user.clear(notice);
    await user.type(notice, '5');
    expect(screen.getByRole('link', { name: 'Open the calendar' })).toHaveAttribute('href', `/vendor/availability?listing=${LISTING}`);
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(body(fetchMock)).toEqual({ workingDays: [0, 1, 2, 3, 4, 5, 6], leadTimeDays: 5 }));
  });

  it('VW-ED-11 the last part finishes at the checklist', async () => {
    const user = userEvent.setup();
    const l = vendorListing();
    const fetchMock = stubFetch(ok(allDone({ ...l, cancellationPolicy: 'Free up to 7 days before.' })));
    edit(l, 'terms');
    await user.type(screen.getByLabelText('Cancellation terms'), 'Free up to 7 days before.');
    await user.click(screen.getByRole('button', { name: '30% deposit to confirm the date' }));
    await user.click(screen.getByRole('button', { name: 'Save and finish' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Ready to publish' })).toHaveFocus());
    expect(body(fetchMock)).toEqual({ cancellationPolicy: 'Free up to 7 days before.', policies: ['30% deposit to confirm the date'] });
  });
});

describe('VW-ED a venue', () => {
  it('VW-ED-12 its details, the events it suits and parking', async () => {
    const user = userEvent.setup();
    const l = venueListing();
    const fetchMock = stubFetch(ok(l));
    edit(l);
    expect(tab(/^Prices/)).toBeInTheDocument();
    const details = panel();
    await user.selectOptions(details.getByLabelText('Kind of venue'), 'Villa');
    await user.click(details.getByLabelText('Conference'));
    await user.click(details.getByLabelText('Parking on site'));
    expect(details.queryByLabelText('Parking places')).toBeNull();
    await user.click(details.getByText('Save and continue'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(body(fetchMock)).toMatchObject({ venueCategory: 'VILLA', eventTypes: ['WEDDING', 'CONFERENCE'], parkingAvailable: false, parkingSpaces: null, parkingDetails: '', maxCapacity: 250 });
  });

  it('VW-ED-12b its spaces: added, checked one by one, and removed', async () => {
    const user = userEvent.setup();
    const l = venueListing();
    const fetchMock = stubFetch(ok(l));
    edit(l);
    const details = panel();
    await user.click(details.getByText('Add a space'));
    const space = () => within(details.getAllByRole('listitem').find((li) => /^(Space 2|Rose garden)$/.test(li.getAttribute('aria-label') ?? ''))!);
    await user.type(space().getByLabelText('Name of the space'), 'Rose garden');
    await user.selectOptions(space().getByLabelText('Setting'), 'Outdoors');
    await user.click(details.getByText('Save and continue'));
    expect(space().getByText('Enter the floor area.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(space().getByLabelText('Floor area'), '600');
    await user.click(details.getByLabelText('Remove Main hall'));
    await user.click(details.getByText('Save and continue'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(body(fetchMock)).toMatchObject({ spaces: [{ name: 'Rose garden', setting: 'OUTDOOR', areaSqm: 600, capacityBanquet: null, capacityStanding: null, capacityTheatre: null }] });
  });

  it('VW-ED-13 its rate, special rates and fees, each explained in money', async () => {
    const user = userEvent.setup();
    const l = venueListing();
    const fetchMock = stubFetch(ok(l));
    edit(l, 'pricing');
    const prices = panel();
    const evenings = prices.getByLabelText('Share of your hourly rate');
    expect(evenings).toHaveAccessibleDescription(/ETB\s11,250 an hour/);
    const rate = prices.getByLabelText('Price per hour');
    await user.clear(rate);
    await user.type(rate, '10,000');
    expect(evenings).toHaveAccessibleDescription(/ETB\s12,500 an hour/);
    await user.click(prices.getByLabelText('Remove Service'));
    await user.click(prices.getByText('Add a fee'));
    await user.type(prices.getAllByLabelText('What it is for')[1]!, 'Security');
    await user.selectOptions(prices.getAllByLabelText('Charged as')[1]!, 'A share of the rental');
    await user.type(prices.getByLabelText('Share'), '2.5');
    await user.click(prices.getByText('Add a rate'));
    await user.click(prices.getAllByLabelText('Remove Weekend evenings')[1]!);
    await user.click(prices.getByText('Save and continue'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(body(fetchMock)).toEqual({
      hourlyRateMinor: 1_000_000, taxBasisPoints: 1500, depositBasisPoints: 3000,
      pricingRules: [{ label: 'Weekend evenings', daysOfWeek: [5, 6], startMinute: 1080, endMinute: 1440, rateBasisPoints: 12_500 }],
      fees: [{ kind: 'FIXED', label: 'Cleaning', amountMinor: 450_000 }, { kind: 'PERCENT', label: 'Security', basisPoints: 250 }],
    });
  });

  it('VW-ED-14 its opening hours, copied to the other days, closed days and pauses', async () => {
    const user = userEvent.setup();
    const l = venueListing();
    const fetchMock = stubFetch(ok(l));
    edit(l, 'availability');
    const hours = panel();
    expect(hours.getByLabelText('Saturday closes')).toHaveValue('02:00'); // ends the next morning
    fireEvent.change(hours.getByLabelText('Monday opens'), { target: { value: '09:00' } });
    await user.click(hours.getByText('Same hours as Monday'));
    expect(hours.getByLabelText('Saturday closes')).toHaveValue('23:00');
    await user.click(hours.getByLabelText('Sunday'));
    expect(hours.getByLabelText('Sunday opens')).toHaveValue('09:00');
    await user.click(hours.getByLabelText('Tuesday'));
    await user.selectOptions(hours.getByLabelText('Preparing before'), '2 hours');
    expect(hours.getByLabelText('Clearing after')).toHaveDisplayValue('75 minutes'); // an unusual pause is kept
    await user.click(hours.getByText('Save and continue'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const sent = body(fetchMock) as { openingHours: { dayOfWeek: number; openMinute: number; closeMinute: number }[]; bufferBeforeMinutes: number; bufferAfterMinutes: number };
    expect(sent.openingHours.map((h) => h.dayOfWeek)).toEqual([1, 3, 4, 5, 6, 0]);
    expect(sent.openingHours[3]).toEqual({ dayOfWeek: 5, openMinute: 540, closeMinute: 1380 });
    expect([sent.bufferBeforeMinutes, sent.bufferAfterMinutes]).toEqual([120, 75]);
  });

  it('VW-ED-14b an hour left empty is marked on its own day', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    edit(venueListing(), 'availability');
    const hours = panel();
    fireEvent.change(hours.getByLabelText('Friday closes'), { target: { value: '' } });
    await user.click(hours.getByText('Save and continue'));
    expect(hours.getByText('Enter a time, for example 18:00.').closest('li')).toHaveTextContent('Friday');
    expect(hours.getByLabelText('Friday closes')).toHaveAttribute('aria-invalid', 'true');
    expect(hours.getByLabelText('Thursday closes')).toHaveAttribute('aria-invalid', 'false');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('VW-ED-15 its terms are kept as booking conditions', async () => {
    const user = userEvent.setup();
    const l = allDone(venueListing({ status: 'PUBLISHED' }));
    const fetchMock = stubFetch(ok(l));
    edit(l, 'terms');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Remove Music ends at 23:00' }));
    await user.click(screen.getByRole('button', { name: 'No confetti indoors' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Saved. Customers see it now.')).toBeInTheDocument();
    expect(body(fetchMock)).toMatchObject({ bookingConditions: ['No confetti indoors'] });
    expect(tab(/^Terms/)).toHaveAttribute('aria-selected', 'true'); // a live listing stays where it was edited
  });
});

describe('VW-ED photos', () => {
  const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
  const stored = (n: number) => ({ id: LISTING, url: `/photos/aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`, sizeBytes: 4 });

  it('VW-ED-16 uploads photos one after another and saves them at once; repeats are added once', async () => {
    const user = userEvent.setup();
    const l = vendorListing();
    const saved = { ...l, images: [...l.images, { url: stored(7).url, alt: '', credit: null }] };
    const fetchMock = stubFetch(ok(stored(7), 201), ok(stored(7), 201), ok(saved));
    edit(l, 'photos');
    expect(screen.getByText(/18 more photos fit/)).toBeInTheDocument();
    await user.upload(screen.getByLabelText(/Add photos/), [jpeg('a.jpg'), jpeg('b.jpg')]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(requestUrl(fetchMock, 2)).toBe(`${API}/photos`);
    expect((body(fetchMock, 2) as { photos: { url: string }[] }).photos.map((p) => p.url)).toEqual([l.images[0]!.url, l.images[1]!.url, stored(7).url]);
    expect(await screen.findByRole('button', { name: 'Remove photo 3' })).toBeInTheDocument();
  });

  it('VW-ED-17 chooses the cover, changes the order, describes and removes photos', async () => {
    const user = userEvent.setup();
    const l = vendorListing();
    const [a, b] = l.images.map(({ url, alt }) => ({ url, alt }));
    const answer = (images: Listing['images']) => ok({ ...l, images });
    const [x, y] = l.images as [Listing['images'][number], Listing['images'][number]];
    const fetchMock = stubFetch(answer([y, x]), answer([x, y]), answer([{ ...x, alt: 'Black car at dusk' }, y]), answer([{ ...x, alt: 'Black car at dusk' }]));
    edit(l, 'photos');
    await user.click(screen.getByRole('button', { name: 'Make photo 2 the cover' }));
    await waitFor(() => expect(body(fetchMock)).toEqual({ photos: [b, a] }));
    await user.click(await screen.findByRole('button', { name: 'Move photo 1 later' }));
    await waitFor(() => expect(body(fetchMock, 1)).toEqual({ photos: [a, b] }));
    await user.type(await screen.findByLabelText('What photo 1 shows'), 'Black car at dusk{Enter}');
    await waitFor(() => expect(body(fetchMock, 2)).toEqual({ photos: [{ ...a, alt: 'Black car at dusk' }, b] }));
    await user.click(await screen.findByRole('button', { name: 'Remove photo 2' }));
    await waitFor(() => expect(body(fetchMock, 3)).toEqual({ photos: [{ ...a, alt: 'Black car at dusk' }] }));
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(tab(/^Vehicles/)).toHaveAttribute('aria-selected', 'true');
  });

  it('VW-ED-18 one photo that fails does not lose the others, and the saved photos return when saving fails', async () => {
    const user = userEvent.setup();
    const { PhotoError } = await import('@/lib/photo');
    preparePhoto.mockRejectedValueOnce(new PhotoError('a.jpg could not be opened. The file may be damaged.'));
    const l = vendorListing();
    const fetchMock = stubFetch(refused('FILE_REJECTED', 'This is not a photo.', 422), ok(stored(8), 201), refused('CONFLICT', 'The listing changed. Reload the page.'));
    edit(l, 'photos');
    await user.upload(screen.getByLabelText(/Add photos/), [jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(await screen.findByText('The listing changed. Reload the page.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove photo 3' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Remove photo 2' })).toBeEnabled();
  });

  it('VW-ED-18b when the session has ended, the remaining photos wait and signing in again is offered', async () => {
    const user = userEvent.setup();
    const l = vendorListing();
    const saved = { ...l, images: [...l.images, { url: stored(7).url, alt: '', credit: null }] };
    const fetchMock = stubFetch(ok(stored(7), 201), refused('UNAUTHENTICATED', 'Authentication required', 401), ok(saved));
    edit(l, 'photos');
    await user.upload(screen.getByLabelText(/Add photos/), [jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')]);
    expect(await screen.findByRole('link', { name: 'Sign in (opens in a new tab)' })).toHaveAttribute('href', '/vendor/login');
    expect(screen.getByRole('alert')).toHaveTextContent('You have been signed out.');
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/organizations/' + ORG + '/photos'))).toHaveLength(2); // the third was not tried
  });

  it('VW-ED-19 photos can be dropped in; too many are left out and said so', async () => {
    const l = vendorListing({ images: Array.from({ length: 19 }, (_, i) => ({ url: stored(i + 1).url, alt: '', credit: null })) });
    const fetchMock = stubFetch(ok(stored(40), 201), ok({ ...l, images: [...l.images, { url: stored(40).url, alt: '', credit: null }] }));
    edit(l, 'photos');
    const drop = screen.getByText('Add photos').closest('label')!;
    fireEvent.dragOver(drop);
    expect(drop).toHaveAttribute('data-over');
    fireEvent.dragLeave(drop);
    expect(drop).not.toHaveAttribute('data-over');
    fireEvent.drop(drop, { dataTransfer: { files: [jpeg('a.jpg'), jpeg('b.jpg')] } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Only 20 photos fit here, so 1 was left out.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Remove photo 20' })).toBeInTheDocument();
    expect(screen.queryByText('Add photos')).toBeNull(); // no room left
  });
});

describe('VW-ED what a listing sells', () => {
  it('VW-ED-20 each vehicle has its own card with prices, calendar and actions', async () => {
    const user = userEvent.setup();
    const l = vendorListing({
      options: [optionFixture({ packages: Array.from({ length: 6 }, (_, i) => ({ ...optionFixture().packages[0]!, id: `bbbbbbbb-bbbb-4bbb-8bbb-00000000000${i}`, name: `Offer ${i + 1}` })) }), optionFixture({ id: ORG, name: 'BMW M5', active: false, images: [], extras: [] })],
    });
    const fetchMock = stubFetch(ok(l), ok(l), ok(l));
    edit(l, 'pricing');
    const audi = within(screen.getByTestId(`option-${OPTION}`));
    expect(audi.getAllByText('Audi RS 6').length).toBeGreaterThan(0);
    expect(audi.getByText('and 2 more packages')).toBeInTheDocument();
    expect(audi.getByText('1 additional service')).toBeInTheDocument();
    expect(audi.getByRole('link', { name: 'Dates' })).toHaveAttribute('href', `/vendor/availability?listing=${LISTING}&option=${OPTION}`);
    expect(within(screen.getByTestId(`option-${ORG}`)).getByText('Paused')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Add a vehicle/ })).toHaveAttribute('href', `/vendor/listings/${LISTING}/options/new`);

    await user.click(audi.getByRole('button', { name: 'More for Audi RS 6' }));
    await user.click(audi.getByRole('button', { name: 'Pause' }));
    expect(await screen.findByText(/Audi RS 6 is paused/)).toBeInTheDocument();
    expect(body(fetchMock)).toMatchObject({ name: 'Audi RS 6', active: false });

    await user.click(audi.getByRole('button', { name: 'More for Audi RS 6' }));
    await user.click(audi.getByRole('button', { name: 'Make a copy' }));
    await waitFor(() => expect(requestInit(fetchMock, 1).method).toBe('POST'));
    expect(body(fetchMock, 1)).toMatchObject({ name: 'Audi RS 6 (copy)' });

    await user.click(audi.getByRole('button', { name: 'More for Audi RS 6' }));
    await user.click(audi.getByRole('button', { name: 'Delete' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete vehicle' }));
    expect(await screen.findByText('Audi RS 6 was deleted.')).toBeInTheDocument();
    expect(requestInit(fetchMock, 2).method).toBe('DELETE');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(tab(/^Availability/)).toHaveAttribute('aria-selected', 'true');
  });

  it('VW-ED-21 a new listing explains what to add first', () => {
    edit(vendorListing({ category: 'FOOD_CATERING', options: [] }), 'pricing');
    expect(screen.getByRole('heading', { name: 'Add your first menu' })).toBeInTheDocument();
    expect(screen.getByText('Your menus, how you serve them and what each guest costs.')).toBeInTheDocument();
  });

  it('VW-ED-22 the menu on a listing’s card offers only what makes sense for it', async () => {
    const user = userEvent.setup();
    const card = { id: LISTING, name: 'Garden Hall', kind: 'VENUE' as const, slug: 'garden-hall', status: 'DRAFT' as const, missing: 0 };
    const fetchMock = stubFetch(ok(venueListing({ status: 'PUBLISHED' })));
    const { rerender } = render(inBusiness(<ListingMenu listing={card} />));
    await user.click(screen.getByRole('button', { name: 'More for Garden Hall' }));
    expect(screen.queryByRole('link', { name: 'View as a customer' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Garden Hall is live on the marketplace.')).toBeInTheDocument();
    expect(requestUrl(fetchMock)).toBe(`${API}/publish`);
    rerender(inBusiness(<ListingMenu listing={{ ...card, status: 'DRAFT', missing: 2 }} />));
    await user.click(screen.getByRole('button', { name: 'More for Garden Hall' }));
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    rerender(inBusiness(<ListingMenu listing={{ ...card, status: 'PUBLISHED' }} />, STAFF));
    expect(screen.getByRole('link', { name: 'View as a customer' })).toHaveAttribute('href', '/venues/garden-hall');
    expect(screen.queryByRole('button', { name: 'Unpublish' })).toBeNull();
    rerender(inBusiness(<ListingMenu listing={card} />, STAFF));
    expect(screen.queryByRole('button', { name: 'More for Garden Hall' })).toBeNull();
  });
});
