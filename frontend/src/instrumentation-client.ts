import { announceNavigation } from './lib/navigation';

/** Called by Next.js when a page change starts (a link or a button), before the page is there. */
export function onRouterTransitionStart(url: string): void {
  announceNavigation(url);
}
