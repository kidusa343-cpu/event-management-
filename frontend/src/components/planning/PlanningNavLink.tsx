'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { eventIdInPath, myPlanningHref } from '@/lib/planning';

/**
 * My Planning in the main navigation. From inside an event it opens that event's plan; from anywhere
 * else, the plan of the event last worked on. Not prefetched: a plan is always fetched fresh.
 */
export function PlanningNavLink() {
  const pathname = usePathname();
  const eventId = eventIdInPath(pathname);
  const current = pathname === '/planning' || pathname.startsWith('/planning/');
  return (
    <Link prefetch={false} href={eventId ? myPlanningHref(eventId) : '/planning'} aria-current={current ? 'page' : undefined}>
      My Planning
    </Link>
  );
}
