import Link from 'next/link';
import type { ComponentProps } from 'react';

/**
 * A link in the marketplace views, which are shown both publicly and inside an event. Inside an event every
 * page is rendered per person (user, event and plan), so preloading each card, chip and breadcrumb would make
 * dozens of API calls per page view and use up the visitor's request allowance. Public pages keep preloading.
 */
export function MarketLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, 'href'> & { href: string }) {
  return <Link href={href} {...(href.startsWith('/my-events/') ? { prefetch: false } : {})} {...rest} />;
}
