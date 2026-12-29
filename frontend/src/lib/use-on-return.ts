import { useEffect } from 'react';

/**
 * Calls `onReturn` when the visitor comes back to a page that was left open: from another tab, from
 * another window beside it, or with the Back button to a page the browser had kept as it was.
 *
 * The browser announces one return in up to three ways; the first counts and the others are ignored until
 * the page is left again. No clock is involved: someone back after half a second gets the latest version too.
 */
export function useOnReturn(onReturn: () => void): void {
  useEffect(() => {
    let away = false;
    let handled = false;
    const leave = () => {
      away = true;
      handled = false;
    };
    const back = () => {
      if (handled) return;
      away = false;
      handled = true;
      onReturn();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') back();
      else leave();
    };
    const onFocus = () => { if (away) back(); };
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) back(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', leave);
    window.addEventListener('pagehide', leave);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', leave);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [onReturn]);
}
