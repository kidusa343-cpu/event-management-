import { Fragment } from 'react';
import Link from 'next/link';
import type { PlanCategory } from '@event-platform/shared';
import { AIRLINE_VENDOR } from '@/lib/airline';
import { marketLinks, workspaceMarketBase } from '@/lib/market-links';
import { EXPLORE_ORDER, exploreLabel, planningExploreHref } from '@/lib/planning';
import { CATEGORY_PHOTOS } from '@/lib/workspace-format';
import { WsImage } from './PlanBits';

/**
 * The ten categories as photo cards, shown first when an event opens. Each opens that category's
 * listings inside the event; a badge says how much of it is already in the plan. With flights to
 * search (`airline`), the one airline stands beside the venues, as in Explore.
 */
export function CategoryCards({ workspaceId, counts, airline = false, title = 'What would you like to plan?' }: {
  workspaceId: string;
  counts: Partial<Record<PlanCategory, number>>;
  airline?: boolean;
  title?: string;
}) {
  return (
    <section className="ws-card ws-span-12 ws-catgrid-card" aria-labelledby="plan-categories">
      <div className="ws-row ws-row--between">
        <h2 id="plan-categories" className="ws-card__title">{title}</h2>
        <Link prefetch={false} href={planningExploreHref(workspaceId)} className="button button--ghost button--small button--arrow">Explore everything</Link>
      </div>
      <ul className="ws-catgrid" data-testid="workspace-categories">
        {EXPLORE_ORDER.map((c, i) => (
          <Fragment key={c}>
            <li className="ws-catgrid__item">
              <Link prefetch={false} href={planningExploreHref(workspaceId, c)} className="ws-catgrid__link">
                <WsImage url={CATEGORY_PHOTOS[c].url} alt="" sizes={i === 0 ? '(max-width: 640px) 92vw, 40vw' : '(max-width: 640px) 46vw, 20vw'} className="ws-catgrid__image" />
                <span className="ws-catgrid__label">
                  <span className="ws-catgrid__name">{exploreLabel(c)}</span>
                  {counts[c] ? <span className="ws-catgrid__count">{counts[c]} in your plan</span> : <span className="ws-catgrid__count">Browse</span>}
                </span>
              </Link>
            </li>
            {airline && c === 'VENUES' && (
              <li className="ws-catgrid__item" data-bright="">
                <Link prefetch={false} href={marketLinks(workspaceMarketBase(workspaceId)).flights} className="ws-catgrid__link">
                  <WsImage url={AIRLINE_VENDOR.cover.url} alt="" sizes="(max-width: 640px) 46vw, 20vw" className="ws-catgrid__image" />
                  <span className="ws-catgrid__label">
                    <span className="ws-catgrid__name">{AIRLINE_VENDOR.name}</span>
                    <span className="ws-catgrid__count">Browse</span>
                  </span>
                </Link>
              </li>
            )}
          </Fragment>
        ))}
      </ul>
    </section>
  );
}
