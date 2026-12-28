'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { previousBrowsePage, rememberScroll, requestRestore, takeRestore, visitBrowsePage } from '@/lib/planning';
import { formatPrice } from '@/lib/vendor-format';
import { usePlanning } from './PlanningContext';

/** Scrolls to a remembered position once the page is tall enough (images and sections may still be settling). */
function restoreScroll(y: number) {
  let tries = 0;
  const step = () => {
    window.scrollTo({ top: y, behavior: 'instant' });
    if (Math.abs(window.scrollY - y) > 2 && tries++ < 20) setTimeout(step, 50);
  };
  requestAnimationFrame(step);
}

/** The address right now. The router changes it together with the page, a moment before this bar hears of it. */
function currentUrl(): string {
  const { pathname, search } = window.location;
  const query = new URLSearchParams(search).toString();
  return `${pathname}${query ? `?${query}` : ''}`;
}

/**
 * The small bar shown while browsing inside an event: a back arrow that returns to the exact previous
 * view (its search, filters and scroll position), a shortcut to all ten categories, the event's name,
 * and what is in My Choices so far (information only: My Planning is in the main navigation). It stays visible while scrolling.
 */
export function BrowseBar() {
  const plan = usePlanning()!;
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const router = useRouter();
  const url = `${pathname}${query ? `?${query}` : ''}`;
  const popped = useRef(false);
  const [back, setBack] = useState<string | null>(null);
  const atOverview = pathname === plan.base;

  useEffect(() => {
    const onPop = () => {
      popped.current = true;
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Record this view in the trail, restore its scroll position when coming back, and keep it updated.
  useEffect(() => {
    const previous = visitBrowsePage(url, plan.base);
    const y = takeRestore(url, popped.current);
    popped.current = false;
    if (y !== null) restoreScroll(y);
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      // In that moment the next page already opens at its top, which is not where this one was left.
      frame = requestAnimationFrame(() => {
        if (currentUrl() === url) rememberScroll(url, window.scrollY);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    // The previous view is read from session storage, so it is only known in the browser.
    queueMicrotask(() => setBack(previous));
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, [url, plan.base]);

  function goBack() {
    rememberScroll(url, window.scrollY);
    const target = previousBrowsePage(url, plan.base) ?? back;
    if (target) {
      requestRestore(target);
      router.push(target, { scroll: false });
    } else {
      router.push(atOverview ? `/my-events/${plan.id}/overview` : plan.base);
    }
  }

  const total = plan.totals.map((t) => formatPrice(t.totalMinor, t.currency)).join(' + ');
  const backLabel = back ? 'Back' : atOverview ? `Back to ${plan.name}` : 'Back to all categories';

  return (
    <nav className="browse-bar" aria-label={`Planning ${plan.name}`} data-testid="browse-bar">
      <div className="browse-bar__inner">
        <button type="button" className="browse-bar__icon" onClick={goBack} aria-label={backLabel} title={backLabel} data-testid="browse-back">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        {!atOverview && (
          <Link prefetch={false} href={plan.base} className="browse-bar__icon" aria-label="All categories" title="All categories" data-testid="browse-categories">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
              <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
            </svg>
          </Link>
        )}
        <span className="browse-bar__event">
          <span className="browse-bar__eyebrow">Planning</span> <strong>{plan.name}</strong>
        </span>
        <p className="browse-bar__plan" role="status" data-testid="browse-planning">
          <span>My Choices</span>
          <span className="browse-bar__count" aria-label={`${plan.choices} in My Choices`}>{plan.choices}</span>
          {total && <span className="browse-bar__total">{total}</span>}
        </p>
      </div>
    </nav>
  );
}
