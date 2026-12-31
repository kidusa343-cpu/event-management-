import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthShell } from '@/components/AuthShell';
import { LogoutButton } from '@/components/LogoutButton';
import { Reveal } from '@/components/Reveal';
import { SiteHeader } from '@/components/SiteHeader';
import { VenueCard } from '@/components/VenueCard';
import { VenueGallery } from '@/components/VenueGallery';
import { VenueSearchForm } from '@/components/VenueSearchForm';
import { safeNextPath } from '@/lib/safe-redirect';
import { requestUrl, sampleUser, stubFetch, venueSummary } from '../helpers';

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }), usePathname: () => '/planning' }));

describe('MKT-03 VenueCard', () => {
  it('links to the venue and shows category, location, capacity, price and rating — never a “Demo” label', () => {
    render(<VenueCard venue={venueSummary(1)} />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/venues/venue-1');
    expect(screen.getByRole('heading', { name: 'Venue 1' })).toBeInTheDocument();
    expect(link.querySelector('.venue-card__media .venue-card__country')).toHaveTextContent(/^Austria$/); // the country opens the card
    expect(link.querySelector('.eyebrow')).toHaveTextContent(/^Ballrooms · Vienna$/);
    expect(link).toHaveTextContent('Up to 101 guests');
    expect(link).toHaveTextContent('From $400.00 / h');
    expect(link).toHaveTextContent('4.5 · 2 reviews');
    expect(screen.queryByText(/demo/i)).toBeNull();
  });

  it('omits the image when there is none', () => {
    render(<VenueCard venue={{ ...venueSummary(2), coverImage: null, isDemo: false }} />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByText('Demo listing')).toBeNull();
  });
});

describe('SRCH-UI VenueSearchForm', () => {
  it('is a plain GET search form to /venues pre-filled with current values', () => {
    render(<VenueSearchForm values={{ location: 'Vienna', date: '2027-02-06', eventType: 'GALA', guests: '120' }} />);
    const form = screen.getByRole('search', { name: 'Search venues' });
    expect(form).toHaveAttribute('action', '/venues');
    expect(form).toHaveAttribute('method', 'get');
    expect(screen.getByLabelText('Location')).toHaveValue('Vienna');
    expect(screen.getByLabelText('Date')).toHaveValue('2027-02-06');
    expect(screen.getByLabelText('Event type')).toHaveValue('GALA');
    expect(screen.getByLabelText('Guests')).toHaveValue(120);
  });

  it('defaults to empty filters', () => {
    render(<VenueSearchForm />);
    expect(screen.getByLabelText('Event type')).toHaveValue('');
  });
});

describe('VEN-UI VenueGallery', () => {
  const images = [1, 2, 3].map((i) => ({ url: `/venues/x/${i}.jpg`, alt: `Photo ${i}`, credit: i === 2 ? 'Photo via Unsplash' : null }));

  it('switches the main photo from the thumbnails', async () => {
    render(<VenueGallery images={images} name="Hall" />);
    expect(screen.getByRole('img', { name: 'Photo 1' })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Show photo 2 of 3: Photo 2' }));
    expect(screen.getByRole('img', { name: 'Photo 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Show photo 2 of 3/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('Photo via Unsplash')).toBeInTheDocument();
  });

  it('renders nothing without images and no thumbnails for a single image', () => {
    const { container, rerender } = render(<VenueGallery images={[]} name="Hall" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<VenueGallery images={images.slice(0, 1)} name="Hall" />);
    expect(screen.queryByRole('list')).toBeNull();
  });
});

describe('VEN-UI Reveal (progressive scroll reveal)', () => {
  let callback: IntersectionObserverCallback = () => undefined;
  const disconnect = vi.fn();
  beforeEach(() => {
    disconnect.mockReset();
    vi.stubGlobal('IntersectionObserver', vi.fn(function (this: unknown, cb: IntersectionObserverCallback) {
      callback = cb;
      return { observe: vi.fn(), disconnect, unobserve: vi.fn(), takeRecords: vi.fn() };
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps content in the DOM and marks it visible once it enters the viewport', () => {
    render(<Reveal aria-labelledby="h"><h2 id="h">Pricing</h2></Reveal>);
    const region = screen.getByRole('region', { name: 'Pricing' });
    expect(region).toHaveAttribute('data-visible', 'false');
    act(() => callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(region).toHaveAttribute('data-visible', 'true');
    expect(disconnect).toHaveBeenCalled();
  });

  it('only what the script finds outside the screen waits for its entrance: without the script everything can be seen', () => {
    const seen = (isIntersecting: boolean, top: number, bottom: number) =>
      act(() => callback([{ isIntersecting, boundingClientRect: { top, bottom } } as IntersectionObserverEntry], {} as IntersectionObserver));
    render(<Reveal aria-labelledby="h"><h2 id="h">Pricing</h2></Reveal>);
    const region = screen.getByRole('region', { name: 'Pricing' });
    expect(region).not.toHaveAttribute('data-waiting'); // as the server sends it
    seen(false, window.innerHeight * 0.8, 2_000); // it can be seen already: taking it away would flicker
    expect(region).not.toHaveAttribute('data-waiting');
    seen(false, window.innerHeight * 0.95, 2_000); // no more than the edge above its heading
    expect(region).toHaveAttribute('data-waiting');
    seen(true, 300, 1_500);
    expect(region).not.toHaveAttribute('data-waiting');
  });

  it('shows content immediately where IntersectionObserver is unavailable', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    render(<Reveal as="div"><p>Body</p></Reveal>);
    await vi.waitFor(() => expect(screen.getByText('Body').parentElement).toHaveAttribute('data-visible', 'true'));
  });
});

describe('AUTH-UI LogoutButton and header', () => {
  beforeEach(() => {
    push.mockReset();
    refresh.mockReset();
  });

  it('signs out and returns to the sign-in page, even if the session already expired', async () => {
    const fetchMock = stubFetch({ status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' } } });
    render(<LogoutButton />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));
    expect(requestUrl(fetchMock)).toBe('/api/v1/auth/logout');
    expect(push).toHaveBeenCalledWith('/login');
    expect(refresh).toHaveBeenCalled();
  });

  it('shows signed-in navigation with the theme switcher', () => {
    render(<SiteHeader user={{ ...sampleUser, emailVerified: true }} theme="dark" />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    for (const name of ['Explore', 'My Planning', 'Manage', 'Account']) expect(nav).toContainElement(screen.getByRole('link', { name }));
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    // Only the current section is marked as the current page.
    expect(screen.getByRole('link', { name: 'My Planning' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Explore' })).not.toHaveAttribute('aria-current');
    // Venues are browsed inside Explore, not from an item of their own.
    expect(screen.queryByRole('link', { name: 'Venues' })).toBeNull();
  });

  it('shows sign-in and registration links when signed out', () => {
    render(<SiteHeader user={null} theme="classic" />);
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'Explore' })).toHaveAttribute('href', '/explore'); // browsing needs no account
    expect(screen.queryByRole('link', { name: 'My Planning' })).toBeNull();
  });

  it('AuthShell frames auth forms with a decorative photo', () => {
    render(<AuthShell title="Welcome" lede="Lede" image="/venues/x/1.jpg"><button type="button">Inner</button></AuthShell>);
    expect(screen.getByRole('button', { name: 'Inner' })).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull(); // decorative image is hidden from assistive tech
  });
});

describe('SEC-REDIR safeNextPath', () => {
  it.each([
    ['/planning', '/planning'],
    ['/venues?category=GARDEN#top', '/venues?category=GARDEN#top'],
    [undefined, '/venues'],
    ['', '/venues'],
    ['venues', '/venues'],
    ['//evil.example/x', '/venues'],
    ['/\\evil.example', '/venues'],
    ['https://evil.example', '/venues'],
  ])('%s → %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it('uses the given fallback', () => {
    expect(safeNextPath(null, '/account')).toBe('/account');
  });
});

describe('BKG-UI withdraw cancel path', () => {
  it('can back out of withdrawing', async () => {
    const { WithdrawRequestButton } = await import('@/components/WithdrawRequestButton');
    const user = userEvent.setup();
    render(<WithdrawRequestButton id="x" />);
    await user.click(screen.getByRole('button', { name: 'Withdraw request' }));
    await user.click(screen.getByRole('button', { name: 'Keep request' }));
    expect(screen.getByRole('button', { name: 'Withdraw request' })).toBeInTheDocument();
  });

  it('reports a failed withdrawal', async () => {
    stubFetch({ status: 409, body: { error: { code: 'INVALID_STATE_TRANSITION', message: 'x', requestId: 'r' } } });
    const { WithdrawRequestButton } = await import('@/components/WithdrawRequestButton');
    const user = userEvent.setup();
    render(<WithdrawRequestButton id="x" />);
    await user.click(screen.getByRole('button', { name: 'Withdraw request' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, withdraw' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This request can no longer be changed.');
  });
});
