'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { isVenueMarketplace, onNavigationStart } from '@/lib/navigation';

/** Most pages are there sooner than this; showing something for them would only flicker. */
const SHOW_AFTER_MS = 100;
/** The page did not come (the visitor went offline, for instance). */
const GIVE_UP_MS = 12_000;

/** A thin gold line at the top edge that says a page is on its way, so that no click seems lost. */
export function NavigationProgress() {
  const page = `${usePathname()}?${useSearchParams().toString()}`;
  const [going, setGoing] = useState(false);
  const [shown, setShown] = useState(page);
  if (page !== shown) {
    setShown(page);
    setGoing(false);
  }
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  useEffect(() => onNavigationStart((url) => {
    const { location } = window;
    const to = new URL(url, location.href);
    stop();
    if (isVenueMarketplace(location.pathname) || (to.pathname === location.pathname && to.search === location.search)) return;
    timers.current = [setTimeout(() => setGoing(true), SHOW_AFTER_MS), setTimeout(() => setGoing(false), GIVE_UP_MS)];
  }), []);
  useEffect(() => stop, [page]); // the page is there, or this component is not

  return <div className="nav-progress" data-going={going || undefined} aria-hidden="true" />;
}
