import { announceNavigation } from './lib/navigation';

// Runs before any page code. The form library (zod) would otherwise try once whether it may run generated code;
// the content policy forbids that (src/proxy.ts), and Firefox reports the attempt as an error on every form.
// Set directly rather than through zod's `config`, so that pages without a form need not load the library.
const forms = globalThis as { __zod_globalConfig?: { jitless?: boolean } };
(forms.__zod_globalConfig ??= {}).jitless = true;

/** Called by Next.js when a page change starts (a link or a button), before the page is there. */
export function onRouterTransitionStart(url: string): void {
  announceNavigation(url);
}
