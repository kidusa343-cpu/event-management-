import Link from 'next/link';
import type { Workspace } from '@event-platform/shared';
import { WsImage } from '@/components/workspace/PlanBits';
import { myPlanningHref } from '@/lib/planning';
import { EVENT_TYPE_PHOTOS, formatEventDates } from '@/lib/workspace-format';

/** The customer's events as small photo cards: one tap shows that event's own plan. */
export function EventSwitcher({ events, current }: { events: readonly Workspace[]; current: string }) {
  if (events.length < 2) return null;
  // The current event first, so it is always in view on a phone.
  const ordered = [...events.filter((e) => e.id === current), ...events.filter((e) => e.id !== current)];
  return (
    <nav className="plan-events" aria-label="Choose an event">
      <ul className="plan-events__list">
        {ordered.map((e) => {
          const cover = e.cover ?? EVENT_TYPE_PHOTOS[e.eventType];
          return (
            <li key={e.id}>
              <Link prefetch={false} href={myPlanningHref(e.id)} className="plan-events__link" aria-current={e.id === current ? 'page' : undefined}>
                <WsImage url={cover.url} alt="" sizes="48px" className="plan-events__image" />
                <span className="plan-events__text">
                  <strong>{e.name}</strong>
                  <span>{formatEventDates(e.startDate, e.endDate) ?? 'Date not set'}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
