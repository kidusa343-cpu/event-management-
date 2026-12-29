'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';
import { useOnReturn } from '@/lib/use-on-return';

/**
 * Pages that show what others change: listings, plans and bookings. Pages with a form are left alone, so
 * that nothing being entered is touched; the calendars look after themselves.
 */
const LIVE = [
  /^\/$/,
  /^\/(explore|vendors|venues|planning)(\/|$)/,
  /^\/my-events\/[^/]+\/explore(\/|$)/,
  /^\/my-events\/[^/]+\/(overview|tasks)$/,
  /^\/vendor\/(dashboard|listings|bookings)$/,
  /^\/vendor\/bookings\//,
];
export const isLivePage = (pathname: string) => LIVE.some((page) => page.test(pathname));

/**
 * Every link loads its page anew, but a page that stays open, or that the Back button brings back, is
 * still the one of earlier. Coming back to it loads the latest version in place: what was typed, chosen
 * or scrolled to stays as it is.
 */
export function RefreshOnReturn() {
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const wentBackTo = useRef<string | null>(null);
  const live = isLivePage(pathname);

  useOnReturn(useCallback(() => {
    if (live) router.refresh();
  }, [live, router]));

  useEffect(() => {
    const onPopState = () => { wentBackTo.current = window.location.pathname; };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  useEffect(() => {
    const back = wentBackTo.current === pathname;
    wentBackTo.current = null;
    if (back && isLivePage(pathname)) router.refresh();
  }, [pathname, query, router]);
  return null;
}
