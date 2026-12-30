import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BusinessPerformance, BusinessProfile } from '@event-platform/shared';
import { SiteChrome } from '@/components/SiteChrome';
import { AccountMenu } from '@/components/vendor/AccountMenu';
import { AnswerRequest } from '@/components/vendor/AnswerRequest';
import { BookingCard, CardPhoto, Empty, PageHead } from '@/components/vendor/Bits';
import { BookedValue } from '@/components/vendor/BookedValue';
import { useBusiness } from '@/components/vendor/BusinessContext';
import { CancelBooking } from '@/components/vendor/CancelBooking';
import { Menu } from '@/components/vendor/Menu';
import { NewListingForm } from '@/components/vendor/NewListingForm';
import { ProfileForm } from '@/components/vendor/ProfileForm';
import { SetupForm } from '@/components/vendor/SetupForm';
import { Strip } from '@/components/vendor/Strip';
import { TiltScope } from '@/components/vendor/TiltScope';
import { UnsavedGuard } from '@/components/vendor/UnsavedGuard';
import { VendorAuthShell } from '@/components/vendor/VendorAuthShell';
import { VendorNav } from '@/components/vendor/VendorNav';
import { VendorWordmark } from '@/components/vendor/VendorWordmark';
import type * as PhotoModule from '@/lib/photo';
import { bookingRequestDto, requestInit, requestUrl, stubFetch } from '../helpers';
import { BOOKING, LISTING, ORG, STAFF, bookingFixture, inBusiness, stubDialogs } from '../vendor-fixtures';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), pathname: '/vendor/dashboard' }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: nav.push, refresh: nav.refresh }), usePathname: () => nav.pathname, useSearchParams: () => new URLSearchParams() }));
const preparePhoto = vi.hoisted(() => vi.fn());
vi.mock('@/lib/photo', async (load) => ({ ...(await load<typeof PhotoModule>()), preparePhoto }));

const API = `/api/v1/organizations/${ORG}`;
const body = (mock: ReturnType<typeof stubFetch>, call = 0) => JSON.parse(String(requestInit(mock, call).body)) as Record<string, unknown>;
const ok = (data: unknown, status = 200) => ({ status, body: { data } });
const refused = (code: string, message: string, status = 409, details?: unknown) => ({ status, body: { error: { code, message, requestId: 'r', ...(details ? { details } : {}) } } });

beforeEach(() => {
  nav.push.mockReset();
  nav.refresh.mockReset();
  nav.pathname = '/vendor/dashboard';
  preparePhoto.mockReset().mockImplementation(async () => new Blob(['jpeg'], { type: 'image/jpeg' }));
  stubDialogs();
});

describe('VW-UI the frame around every vendor page', () => {
  it('VW-UI-01 five sections, with the open one marked on its inner pages too', () => {
    nav.pathname = `/vendor/listings/${LISTING}`;
    render(<><VendorWordmark href="/vendor/dashboard" /><VendorNav /></>);
    const links = within(screen.getByRole('navigation', { name: 'Vendor' })).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Overview', 'Listings', 'Availability', 'Bookings', 'Profile']);
    expect(links.filter((l) => l.getAttribute('aria-current') === 'page').map((l) => l.textContent)).toEqual(['Listings']);
    expect(screen.getByRole('link', { name: 'Event Platform for vendors' })).toHaveAttribute('href', '/vendor/dashboard');
  });

  it('VW-UI-02 the vendor website has its own frame; vendors customers browse keep the site’s', () => {
    const page = <SiteChrome header={<header>Site header</header>} footer={<footer>Site footer</footer>}><p>Page</p></SiteChrome>;
    nav.pathname = '/vendor/listings';
    const { rerender } = render(page);
    expect(screen.queryByText('Site header')).toBeNull();
    nav.pathname = '/vendors/signature-motors';
    rerender(<SiteChrome header={<header>Site header</header>} footer={<footer>Site footer</footer>}><p>Page</p></SiteChrome>);
    expect(screen.getByText('Site header')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByText('Page')).toBeInTheDocument();
  });

  it('VW-UI-02b a new page opens at its top at once; the venue marketplace keeps the way it was approved', () => {
    const page = () => <SiteChrome header={<header>Site header</header>} footer={<footer>Site footer</footer>}><p>Page</p></SiteChrome>;
    const mark = () => document.documentElement.dataset.scrollBehavior; // Next.js reads this when it changes page
    nav.pathname = '/vendor/listings';
    const { rerender } = render(page());
    expect(mark()).toBe('smooth');
    for (const [path, expected] of [['/venues', undefined], ['/my-events/1/explore/venues', 'smooth'], ['/venues/blue-hour-pavilion', undefined], ['/planning', 'smooth']] as const) {
      nav.pathname = path;
      rerender(page());
      expect([path, mark()]).toEqual([path, expected]);
    }
  });

  it('VW-UI-03 the account menu switches between businesses, and closes on Escape and on a click elsewhere', async () => {
    const user = userEvent.setup();
    const other = { id: LISTING, name: 'Blue Hour' };
    render(<><AccountMenu business={{ id: ORG, name: 'signature events' }} businesses={[{ id: ORG, name: 'signature events' }, other]} email="owner@example.com" theme="classic" /><p>Elsewhere</p></>);
    const toggle = screen.getByRole('button', { name: 'Account menu, signature events' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('owner@example.com')).not.toBeVisible();
    await user.click(toggle);
    expect(screen.getByText('owner@example.com')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Visit the marketplace' })).toHaveAttribute('href', '/venues');
    await user.keyboard('{Escape}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
    await user.click(toggle);
    await user.click(screen.getByText('Elsewhere'));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'signature events' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Blue Hour' }));
    expect(document.cookie).toContain(`business=${LISTING}`);
    expect(nav.push).toHaveBeenCalledWith('/vendor/dashboard');
    expect(nav.refresh).toHaveBeenCalled();
  });

  it('VW-UI-04 one business needs no switcher; signing out leads to the vendor sign-in page', async () => {
    const user = userEvent.setup();
    stubFetch({ status: 204 });
    render(<AccountMenu business={{ id: ORG, name: 'Signature Events' }} businesses={[{ id: ORG, name: 'Signature Events' }]} email="owner@example.com" theme="dark" />);
    await user.click(screen.getByRole('button', { name: /Account menu/ }));
    expect(screen.queryByText('Your businesses')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/vendor/login'));
  });

  it('VW-UI-05 a card’s menu closes once something is chosen, and when the page changes', async () => {
    const user = userEvent.setup();
    const chosen = vi.fn();
    const menu = <Menu label="More for Audi"><button type="button" onClick={chosen}>Pause</button></Menu>;
    const { rerender } = render(menu);
    const toggle = screen.getByRole('button', { name: 'More for Audi' });
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    expect(chosen).toHaveBeenCalledOnce();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    nav.pathname = '/vendor/listings';
    rerender(<Menu label="More for Audi"><button type="button" onClick={chosen}>Pause</button></Menu>);
    expect(screen.getByRole('button', { name: 'More for Audi' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('VW-UI-06 cards lean towards a mouse, rest afterwards, and stay still for touch and reduced motion', () => {
    let calm = false;
    vi.stubGlobal('matchMedia', (query: string) => ({ get matches() { return query.includes('reduced-motion') ? calm : true; } }));
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => { run(); return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const { unmount } = render(<TiltScope><div data-tilt="" data-testid="card"><span>Audi</span></div><p>Space between</p></TiltScope>);
    const card = screen.getByTestId('card');
    card.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
    const move = (target: Element, pointerType: string) => act(() => { target.dispatchEvent(Object.assign(new Event('pointermove', { bubbles: true }), { pointerType, clientX: 200, clientY: 0 })); });
    move(screen.getByText('Audi'), 'touch');
    expect(card.style.getPropertyValue('--ry')).toBe('');
    move(screen.getByText('Audi'), 'mouse');
    expect([card.style.getPropertyValue('--rx'), card.style.getPropertyValue('--ry'), card.style.getPropertyValue('--gx')]).toEqual(['3.00deg', '3.00deg', '100.0%']);
    move(screen.getByText('Space between'), 'mouse');
    expect(card.style.getPropertyValue('--rx')).toBe('');
    calm = true;
    move(screen.getByText('Audi'), 'mouse');
    expect(card.style.getPropertyValue('--rx')).toBe('');
    unmount();
  });

  it('VW-UI-07 a sideways strip opens on its chosen item', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    render(<Strip label="Bookings by status" className="tabs" current="new"><a href="#a">Upcoming</a><a href="#b" aria-current="page">New</a></Strip>);
    expect(screen.getByRole('navigation', { name: 'Bookings by status' }).scrollLeft).toBe(400);
  });

  it('VW-UI-07b a sideways strip says on which side it goes on, as it is scrolled and as the screen changes', () => {
    let room = 300;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(700);
    const { unmount } = render(<Strip label="Bookings by status" className="tabs" current="new"><a href="#a">New</a></Strip>);
    const strip = screen.getByRole('navigation', { name: 'Bookings by status' });
    const at = (left: number) => { strip.scrollLeft = left; fireEvent.scroll(strip); return strip.getAttribute('data-more'); };
    expect(strip).toHaveAttribute('data-more', 'after');
    expect(at(200)).toBe('both');
    expect(at(400)).toBe('before');
    room = 700;
    strip.scrollLeft = 0;
    fireEvent(window, new Event('resize'));
    expect(strip).not.toHaveAttribute('data-more');
    unmount();
    room = 300;
    fireEvent(window, new Event('resize'));
    expect(strip).not.toHaveAttribute('data-more'); // no longer looked after
  });

  it('VW-UI-08 messages: good news leaves by itself, a problem stays until it is closed', async () => {
    vi.useFakeTimers();
    const Say = () => {
      const { notify } = useBusiness();
      return <><button type="button" onClick={() => notify('Saved')}>good</button><button type="button" onClick={() => notify('Not saved', 'problem')}>bad</button></>;
    };
    render(inBusiness(<Say />));
    fireEvent.click(screen.getByText('good'));
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByText('bad'));
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByRole('alert')).toHaveTextContent('Not saved');
    fireEvent.click(screen.getByRole('button', { name: 'Close message' }));
    expect(screen.queryByRole('alert')).toBeNull();
    vi.useRealTimers();
    expect(() => render(<Say />)).toThrow('inside <BusinessProvider>');
  });
});

describe('VW-UI unsaved changes', () => {
  const page = (dirty: boolean) => (
    <>
      <a href="/vendor/bookings?show=new">Bookings</a>
      <a href="/venues/garden-hall" target="_blank" rel="noreferrer">See it</a>
      <a href="#below">Below</a>
      <UnsavedGuard dirty={dirty} />
    </>
  );

  it('VW-UI-09 asks before leaving, then goes where the link led', async () => {
    const user = userEvent.setup();
    render(page(true));
    await user.click(screen.getByRole('link', { name: 'Bookings' }));
    expect(screen.getByRole('heading', { name: 'Leave without saving?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(screen.queryByRole('heading', { name: 'Leave without saving?' })).toBeNull();
    expect(nav.push).not.toHaveBeenCalled();
    await user.click(screen.getByRole('link', { name: 'Bookings' }));
    await user.click(screen.getByRole('button', { name: 'Leave' }));
    expect(nav.push).toHaveBeenCalledWith('/vendor/bookings?show=new');
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
  });

  it('VW-UI-10 never holds back a new tab, a link on the same page, or a page with nothing to lose', () => {
    const { rerender } = render(page(true));
    const held: boolean[] = [];
    const last = (e: Event) => { held.push(e.defaultPrevented); e.preventDefault(); }; // jsdom itself cannot open pages
    window.addEventListener('click', last);
    for (const name of ['See it', 'Below']) screen.getByRole('link', { name }).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    screen.getByRole('link', { name: 'Bookings' }).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    window.removeEventListener('click', last);
    expect(held).toEqual([false, false, false]);
    expect(screen.queryByRole('heading')).toBeNull();
    rerender(page(false));
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(false);
  });
});

describe('VW-UI becoming a vendor', () => {
  it('VW-UI-11 names the business once, remembers it and opens the dashboard', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(ok({ id: ORG, name: 'Saba Kitchen', slug: 'saba-kitchen', kind: 'VENDOR', createdAt: '2026-12-27T10:00:00.000Z', myRole: 'OWNER' }, 201));
    render(<SetupForm />);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Business name'), 'Saba Kitchen');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/vendor/dashboard'));
    expect(body(fetchMock)).toEqual({ name: 'Saba Kitchen', kind: 'VENDOR' });
    expect(document.cookie).toContain(`business=${ORG}`);
  });

  it('VW-UI-12 says what went wrong when the business could not be created', async () => {
    const user = userEvent.setup();
    stubFetch(refused('RATE_LIMITED', 'x', 429));
    render(<SetupForm />);
    await user.type(screen.getByLabelText('Business name'), 'Saba Kitchen');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wait a minute, then try again.');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('VW-UI-14 the sign-in pages show one photograph beside one form', () => {
    render(<VendorAuthShell title="Good to see you again" lede="Your bookings are waiting." photo="/vendors/for-business/sign-in.jpg"><form aria-label="Sign in" /></VendorAuthShell>);
    expect(screen.getByRole('form', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByText('Good to see you again')).not.toBeNull();
  });
});

describe('VW-UI a new listing', () => {
  const start = () => render(inBusiness(<NewListingForm category="TRANSPORTATION" city="Addis Ababa" country="Ethiopia" suggestedName="" />));

  it('VW-UI-15 needs only a name and a place; time zone and currency follow the country', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(ok({ id: LISTING }, 201));
    start();
    await user.type(screen.getByLabelText('Listing name'), 'Nairobi Cars');
    await user.clear(screen.getByLabelText('City'));
    await user.type(screen.getByLabelText('City'), 'Nairobi');
    await user.selectOptions(screen.getByLabelText('Country'), 'Kenya');
    expect(screen.getByText(/Prices in KES/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create my draft' }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/vendor/listings/${LISTING}`));
    expect(requestUrl(fetchMock)).toBe(`${API}/listings`);
    expect(body(fetchMock)).toEqual({ category: 'TRANSPORTATION', name: 'Nairobi Cars', city: 'Nairobi', country: 'Kenya', timezone: 'Africa/Nairobi', currency: 'KES' });
    expect(screen.getByRole('button', { name: 'One moment…' })).toBeDisabled(); // it cannot be created twice
  });

  it('VW-UI-16 points at the first missing answer without asking the server', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    start();
    await user.click(screen.getByRole('button', { name: 'Create my draft' }));
    expect(screen.getByText('Give your listing a name.')).toBeInTheDocument();
    expect(screen.getByLabelText('Listing name')).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('VW-UI-16b assumes no country: without one in the profile it has to be chosen, and it comes before the city', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(ok({ id: LISTING }, 201));
    render(inBusiness(<NewListingForm category="PHOTOGRAPHY_MEDIA" city="" country="" suggestedName="Studio Nord" />));
    const country = screen.getByLabelText('Country');
    const city = screen.getByLabelText('City');
    expect(country).toHaveValue('');
    expect(country.compareDocumentPosition(city) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Create my draft' }));
    expect(screen.getByText('Choose the country from the list.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.selectOptions(country, 'Norway');
    expect(screen.queryByRole('option', { name: 'Choose the country' })).toBeNull();
    const offered = [...document.getElementById(city.getAttribute('list')!)!.children].map((o) => (o as HTMLOptionElement).value);
    expect(offered).toContain('Oslo');
    await user.type(city, 'Oslo');
    await user.click(screen.getByRole('button', { name: 'Create my draft' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(body(fetchMock)).toEqual({ category: 'PHOTOGRAPHY_MEDIA', name: 'Studio Nord', city: 'Oslo', country: 'Norway', timezone: 'Europe/Oslo', currency: 'NOK' });
  });
});

describe('VW-UI the business profile', () => {
  const profile = (over: Partial<BusinessProfile> = {}): BusinessProfile => ({
    id: ORG, name: 'Signature Events', about: '', city: 'Addis Ababa', country: 'Ethiopia', contactEmail: null, contactPhone: null, website: null, coverUrl: null, myRole: 'OWNER', createdAt: '2026-12-01T10:00:00.000Z', ...over,
  });

  it('VW-UI-17 saves the profile, completes a web address and shows how customers will read it', async () => {
    const user = userEvent.setup();
    const saved = profile({ about: 'A small team.', website: 'https://signature.example' });
    const fetchMock = stubFetch(ok(saved));
    render(inBusiness(<ProfileForm profile={profile()} />));
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled();
    await user.type(screen.getByLabelText('About your business'), 'A small team.');
    expect(within(screen.getByRole('region', { name: 'Preview' })).getByText('A small team.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Website'), 'signature.example');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText('Your profile is saved.')).toBeInTheDocument();
    expect(requestInit(fetchMock).method).toBe('PATCH');
    expect(body(fetchMock)).toMatchObject({ about: 'A small team.', website: 'https://signature.example', contactEmail: null, contactPhone: null });
    expect(screen.getByLabelText('Website')).toHaveValue('https://signature.example');
    expect(screen.getByText('Everything here is saved')).toBeInTheDocument();
  });

  it('VW-UI-18 explains a field that cannot be used, and can be undone', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    render(inBusiness(<ProfileForm profile={profile()} />));
    await user.type(screen.getByLabelText('Phone'), 'call me');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(screen.getByLabelText('Phone')).toHaveAccessibleDescription(/Enter a phone number/);
    expect(screen.getByLabelText('Phone')).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByLabelText('Phone')).toHaveValue('');
    expect(screen.queryByText(/Enter a phone number/)).toBeNull();
  });

  it('VW-UI-18b a session that ended while a form was open: sign in again in a new tab, what was typed stays', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(refused('UNAUTHENTICATED', 'Authentication required', 401), refused('FORBIDDEN', 'Forbidden', 403));
    render(inBusiness(<ProfileForm profile={profile()} />));
    await user.type(screen.getByLabelText('About your business'), 'Flowers for every table.');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    const said = await screen.findByRole('alert');
    expect(said).toHaveTextContent('You have been signed out. What you entered is still here');
    const link = within(said).getByRole('link', { name: 'Sign in (opens in a new tab)' });
    expect(link).toHaveAttribute('href', '/vendor/login');
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByLabelText('About your business')).toHaveValue('Flowers for every table.');
    // Any other problem has no such link.
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => { expect(screen.getByRole('alert')).toHaveTextContent('You do not have permission to do that.'); });
    expect(within(screen.getByRole('alert')).queryByRole('link')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('VW-UI-19 adds and removes the cover photo; a photo that cannot be used is explained', async () => {
    const user = userEvent.setup();
    const { PhotoError } = await import('@/lib/photo');
    const url = '/photos/aaaaaaaa-aaaa-4aaa-8aaa-000000000009';
    const fetchMock = stubFetch(ok({ id: LISTING, url, sizeBytes: 4 }, 201));
    render(inBusiness(<ProfileForm profile={profile()} />));
    await user.upload(screen.getByLabelText('Add a cover photo'), new File(['x'], 'cover.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByText('Change cover photo')).toBeInTheDocument();
    expect(requestUrl(fetchMock)).toBe(`${API}/photos`);
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.getByText('Add a cover photo')).toBeInTheDocument();
    preparePhoto.mockRejectedValueOnce(new PhotoError('cover.jpg could not be opened. The file may be damaged.'));
    await user.upload(screen.getByLabelText('Add a cover photo'), new File(['x'], 'cover.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The file may be damaged.');
  });

  it('VW-UI-20 staff can read the profile, not change it', () => {
    render(inBusiness(<ProfileForm profile={profile({ about: 'A small team.' })} />, STAFF));
    expect(screen.getByLabelText('Business name')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save profile' })).toBeNull();
    expect(screen.getByText(/Only the owner and managers/)).toBeInTheDocument();
  });
});

describe('VW-UI bookings', () => {
  it('VW-UI-21 a booking card says what, who, when and how much, and asks for an answer when one is due', () => {
    const { rerender } = render(<BookingCard b={bookingFixture()} />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', `/vendor/bookings/vendor/${BOOKING}`);
    expect(link).toHaveTextContent(/Confirmed.*Audi RS 6.*Hana Bekele.*Tue 5 Jan 2027.*14,350.*Open/);
    rerender(<BookingCard b={bookingFixture({ source: 'REQUEST', status: 'PENDING', option: null, listing: { id: LISTING, kind: 'VENUE', name: 'Garden Hall', category: 'VENUES' }, hours: '15:00 – 20:00', image: { url: '/venues/x/1.jpg', alt: '', credit: null } })} />);
    expect(screen.getByRole('link')).toHaveTextContent(/Waiting for your answer.*Garden Hall.*15:00 – 20:00.*Answer/);
  });

  it('VW-UI-22 cancelling asks for a reason, then tells the customer', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(ok(bookingFixture({ status: 'CANCELLED', actions: [] })));
    render(inBusiness(<CancelBooking source="VENDOR" id={BOOKING} what="Audi RS 6" customer="Hana Bekele" />));
    await user.click(screen.getByRole('button', { name: 'Cancel this booking' }));
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));
    expect(screen.getByText('Tell the customer why, in a few words.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Tell the customer why'), 'The car broke down.');
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));
    expect(await screen.findByText('The booking was cancelled and Hana Bekele was told.')).toBeInTheDocument();
    expect(requestUrl(fetchMock)).toBe(`${API}/bookings/VENDOR/${BOOKING}/cancel`);
    expect(body(fetchMock)).toEqual({ reason: 'The car broke down.' });
    expect(nav.refresh).toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Cancel Audi RS 6?' })).toBeNull();
  });

  it('VW-UI-23 a cancellation the server refuses keeps the message that was written', async () => {
    const user = userEvent.setup();
    stubFetch(refused('INVALID_STATE_TRANSITION', 'This booking has already started.'));
    render(inBusiness(<CancelBooking source="VENUE" id={BOOKING} what="Garden Hall" customer="Hana Bekele" />));
    await user.click(screen.getByRole('button', { name: 'Cancel this booking' }));
    await user.type(screen.getByLabelText('Tell the customer why'), 'A burst pipe.');
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This booking has already started.');
    expect(screen.getByLabelText('Tell the customer why')).toHaveValue('A burst pipe.');
  });
});

describe('VW-UI the dashboard', () => {
  const performance: BusinessPerformance = {
    currency: 'ETB', otherCurrencyBookings: 0, topListing: null,
    months: [0, 100, 0, 50, 400, 200].map((birr, i) => ({ month: `2026-${String(i + 7).padStart(2, '0')}`, bookings: birr ? i : 0, valueMinor: birr * 100_000 })),
  };

  it('VW-UI-24 the chart reads out every month, by pointer, by keyboard and as a table', () => {
    const { container } = render(<BookedValue performance={performance} />);
    const columns = [...container.querySelectorAll<HTMLElement>('[data-column]')];
    expect(columns.map((c) => c.style.getPropertyValue('--value'))).toEqual(['0px', 'max(3px, 25.00%)', '0px', 'max(3px, 12.50%)', 'max(3px, 100.00%)', 'max(3px, 50.00%)']);
    expect([...container.querySelectorAll('.vd-chart__cap')].map((c) => c.textContent)).toEqual(['400K', '200K']); // the best and the latest
    const november = screen.getByRole('button', { name: /^November 2026: ETB\s400,000 from 4 bookings$/ });
    fireEvent.pointerEnter(november);
    expect(container.querySelector('.vd-chart__tip')).toHaveTextContent(/^ETB 400,000\s*4 bookings · November 2026$/);
    fireEvent.pointerLeave(container.querySelector('.vd-chart__plot')!);
    expect(container.querySelector('.vd-chart__tip')).toBeNull();
    fireEvent.focus(screen.getByRole('button', { name: /August 2026/ }));
    expect(container.querySelector('.vd-chart__tip')).toHaveAttribute('data-side', 'start');
    fireEvent.blur(screen.getByRole('button', { name: /August 2026/ }));
    fireEvent.click(november);
    expect(container.querySelector('.vd-chart__tip')).not.toBeNull();
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(7);
  });

  it('VW-UI-25 page heads, empty sections and listings without a photo', () => {
    render(
      <>
        <PageHead eyebrow="Listings" title="What you offer" lede="Open a listing." back={{ href: '/vendor/listings', label: 'Your listings' }}><button type="button">Add</button></PageHead>
        <Empty icon="calendar" title="No bookings yet" action={{ href: '/vendor/availability', label: 'Open the calendar' }}>They will appear here.</Empty>
        <CardPhoto image={null} name="garden hall" sizes="100vw" />
      </>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'What you offer' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Your listings' })).toHaveAttribute('href', '/vendor/listings');
    expect(screen.getByRole('link', { name: 'Open the calendar' })).toHaveAttribute('href', '/vendor/availability');
    expect(screen.getByText('G')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('BKG-UI a request at the customer’s own hours is answered', () => {
  const REQ = bookingRequestDto().id;
  const answer = (canAccept = true) => render(inBusiness(<AnswerRequest requestId={REQ} customer="Hana Bekele" canAccept={canAccept} />));

  it('confirms it, says so and shows the page as it is now', async () => {
    const fetchMock = stubFetch(ok(bookingRequestDto({ status: 'ACCEPTED', bookingId: BOOKING, eventId: BOOKING })));
    answer();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(requestUrl(fetchMock)).toBe(`${API}/booking-requests/${REQ}/accept`);
    expect(await screen.findByRole('status')).toHaveTextContent('Booking confirmed. Hana Bekele was told.');
    expect(nav.refresh).toHaveBeenCalledOnce();
  });

  it('says plainly when another booking already covers those hours', async () => {
    stubFetch(refused('SLOT_UNAVAILABLE', 'x'));
    answer();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Another booking already covers these hours, so this cannot be confirmed.');
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it('declines with a few words, or with none, after asking', async () => {
    const fetchMock = stubFetch(ok(bookingRequestDto({ status: 'DECLINED', declineReason: 'Private event' })), ok(bookingRequestDto({ status: 'DECLINED' })));
    const user = userEvent.setup();
    answer();
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(fetchMock).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Decline this request?' });
    await user.type(within(dialog).getByLabelText('A few words for the customer'), ' Private event ');
    await user.click(within(dialog).getByRole('button', { name: 'Decline request' }));
    expect(requestUrl(fetchMock)).toBe(`${API}/booking-requests/${REQ}/decline`);
    expect(body(fetchMock)).toEqual({ reason: 'Private event' });
    expect(await screen.findByRole('status')).toHaveTextContent('Request declined. Hana Bekele was told.');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Decline' }));
    await user.clear(screen.getByLabelText('A few words for the customer'));
    await user.click(screen.getByRole('button', { name: 'Decline request' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(body(fetchMock, 1)).toEqual({});
  });

  it('a request whose time has passed can only be declined', () => {
    answer(false);
    expect(screen.queryByRole('button', { name: 'Confirm booking' })).toBeNull();
    expect(screen.getByText('The requested time has passed, so it can only be declined.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeEnabled();
  });
});
