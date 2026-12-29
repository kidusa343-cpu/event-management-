/** The venue marketplace: approved as it is, so shared page furniture stays off it. */
export const isVenueMarketplace = (pathname: string) => pathname === '/venues' || pathname.startsWith('/venues/');

const STARTED = 'app:navigation-start';

/** Next.js says when a page change starts (src/instrumentation-client.ts); this passes it on to the page. */
export function announceNavigation(url: string): void {
  window.dispatchEvent(new CustomEvent<string>(STARTED, { detail: url }));
}

export function onNavigationStart(listener: (url: string) => void): () => void {
  const handle = (event: Event) => listener((event as CustomEvent<string>).detail);
  window.addEventListener(STARTED, handle);
  return () => window.removeEventListener(STARTED, handle);
}
