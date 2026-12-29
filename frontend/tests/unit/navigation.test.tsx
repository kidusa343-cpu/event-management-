import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ pathname: '/explore', query: '', refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ refresh: nav.refresh }),
}));

import { NavigationProgress } from '@/components/NavigationProgress';
import { RefreshOnReturn, isLivePage } from '@/components/RefreshOnReturn';
import { onRouterTransitionStart } from '@/instrumentation-client';

const WS = '12121212-1212-4212-8212-121212121212';
const visibility = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  document.dispatchEvent(new Event('visibilitychange'));
};
/** The address and what the router says about it change together, like in Next.js. */
const at = (address: string) => {
  window.history.replaceState(null, '', address);
  const url = new URL(window.location.href);
  nav.pathname = url.pathname;
  nav.query = url.searchParams.toString();
};

beforeEach(() => {
  vi.useFakeTimers();
  nav.refresh.mockReset();
  at('/explore');
});
afterEach(() => {
  visibility('visible');
  vi.useRealTimers();
});

describe('LIVE pages that were left open', () => {
  it('LIVE-01 knows the pages that show listings, plans and bookings, and leaves forms alone', () => {
    const live = ['/', '/explore', '/explore/transportation', '/vendors/a', '/vendors/a/b', '/venues', '/venues/a', `/my-events/${WS}/explore`, `/my-events/${WS}/explore/vendor/a`, `/planning/${WS}`, `/planning/${WS}/venues`, `/my-events/${WS}/overview`, `/my-events/${WS}/tasks`, '/vendor/dashboard', '/vendor/listings', '/vendor/bookings', `/vendor/bookings/VENDOR/${WS}`];
    const still = ['/login', '/account', '/vendor', '/vendor/setup', '/vendor/profile', '/vendor/listings/new', `/vendor/listings/${WS}`, `/vendor/listings/${WS}/options/new`, '/vendor/availability', '/my-events', `/my-events/${WS}/guests`, '/vendorsomething'];
    expect(live.filter((p) => !isLivePage(p))).toEqual([]);
    expect(still.filter(isLivePage)).toEqual([]);
  });

  it('LIVE-02 loads the latest version once on coming back from another tab or window', () => {
    render(<RefreshOnReturn />);
    window.dispatchEvent(new Event('focus')); // never left
    expect(nav.refresh).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('blur'));
    visibility('hidden');
    expect(nav.refresh).not.toHaveBeenCalled();
    visibility('visible');
    window.dispatchEvent(new Event('focus'));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3000);
    window.dispatchEvent(new Event('blur')); // two windows side by side: the page never was hidden
    window.dispatchEvent(new Event('focus'));
    expect(nav.refresh).toHaveBeenCalledTimes(2);
  });

  it('LIVE-02b counts each return, however soon it follows the last one, and never one return twice', () => {
    render(<RefreshOnReturn />);
    const windowAndTab = () => {
      window.dispatchEvent(new Event('blur'));
      visibility('hidden');
      visibility('visible');
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
      window.dispatchEvent(new Event('focus'));
    };
    windowAndTab();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(300); // a glance at the other window, where something was published just now
    windowAndTab();
    expect(nav.refresh).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(5000);
    window.dispatchEvent(new Event('focus')); // still here
    expect(nav.refresh).toHaveBeenCalledTimes(2);
  });

  it('LIVE-03 loads the latest version after the Back button, whether the browser or the site kept the old page', () => {
    const { rerender } = render(<RefreshOnReturn />);
    at('/vendors/a');
    rerender(<RefreshOnReturn />);
    expect(nav.refresh).not.toHaveBeenCalled(); // a link always loads its page anyway
    at('/explore');
    window.dispatchEvent(new PopStateEvent('popstate'));
    rerender(<RefreshOnReturn />);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3000);
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    expect(nav.refresh).toHaveBeenCalledTimes(2);
  });

  it('LIVE-04 going back within a page, or to a form, loads nothing', () => {
    const { rerender } = render(<RefreshOnReturn />);
    window.dispatchEvent(new PopStateEvent('popstate')); // #section to #section
    at('/vendors/a');
    rerender(<RefreshOnReturn />);
    at('/vendor/profile');
    window.dispatchEvent(new PopStateEvent('popstate'));
    rerender(<RefreshOnReturn />);
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});

describe('NAVP a page on its way', () => {
  const setup = () => {
    const view = render(<NavigationProgress />);
    const bar = view.container.querySelector('.nav-progress')!;
    return { ...view, going: () => bar.hasAttribute('data-going'), bar };
  };
  const start = (url: string, wait = 200) => act(() => {
    onRouterTransitionStart(url);
    vi.advanceTimersByTime(wait);
  });

  it('NAVP-01 appears only when a page takes a moment, and goes when it is there', () => {
    const { going, rerender, bar } = setup();
    expect(bar).toHaveAttribute('aria-hidden', 'true');
    start('/explore/transportation', 50);
    expect(going()).toBe(false);
    act(() => vi.advanceTimersByTime(100));
    expect(going()).toBe(true);
    at('/explore/transportation');
    rerender(<NavigationProgress />);
    expect(going()).toBe(false);
    act(() => vi.advanceTimersByTime(20_000));
    expect(going()).toBe(false);
  });

  it('NAVP-02 a quick page never shows it', () => {
    const { going, rerender } = setup();
    start('/vendors/a', 40);
    at('/vendors/a');
    rerender(<NavigationProgress />);
    act(() => vi.advanceTimersByTime(1000));
    expect(going()).toBe(false);
  });

  it('NAVP-03 filters count as a new page; the same page and its sections do not', () => {
    const { going, rerender } = setup();
    start('/explore');
    start('/explore#vendors');
    expect(going()).toBe(false);
    start('/explore?date=2027-02-06');
    expect(going()).toBe(true);
    at('/explore?date=2027-02-06');
    rerender(<NavigationProgress />);
    expect(going()).toBe(false);
  });

  it('NAVP-04 gives up quietly when the page never comes, and stays off the venue marketplace', () => {
    const { going, rerender } = setup();
    start('/vendors/a');
    expect(going()).toBe(true);
    act(() => vi.advanceTimersByTime(15_000));
    expect(going()).toBe(false);
    at('/venues');
    rerender(<NavigationProgress />);
    start('/venues/blue-hour-pavilion');
    expect(going()).toBe(false);
  });
});
