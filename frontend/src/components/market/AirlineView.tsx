import Link from 'next/link';
import { AIRLINE, SAMPLE_FLIGHT_NOTE, type WorkspaceCard } from '@event-platform/shared';
import { Picture } from '@/components/Picture';
import { AIRLINE_VENDOR } from '@/lib/airline';
import { airportGroups, flightQuery } from '@/lib/flights';
import { marketLinks, workspaceMarketBase } from '@/lib/market-links';
import { getCurrentUser, getFlightService, getWorkspaces } from '@/lib/server-api';
import { formatEventDates } from '@/lib/workspace-format';

const links = marketLinks();

function EventChoice({ event, query }: { event: Pick<WorkspaceCard, 'id' | 'name' | 'startDate' | 'endDate'>; query: string }) {
  return (
    <li className="destination flights-entry">
      <div className="destination__lead">
        <p className="destination__place">{event.name}</p>
        <p className="field-hint">{formatEventDates(event.startDate, event.endDate) ?? 'Date not set'}</p>
      </div>
      <div className="destination__actions">
        <Link prefetch={false} href={`${marketLinks(workspaceMarketBase(event.id)).flights}${query}`} className="button button--primary">
          Search flights<span className="visually-hidden"> for {event.name}</span>
        </Link>
      </div>
    </li>
  );
}

/** Where a flight is planned from here: in one of the person's events, or in the first one they start. */
async function WhereTo({ query }: { query: string }) {
  if (!(await getCurrentUser())) {
    return (
      <div className="destination flights-entry">
        <div className="destination__lead">
          <p className="destination__place">Sign in to search flights</p>
          <p className="field-hint">Flights are planned with an event, so that they count with everything else in it.</p>
        </div>
        <div className="destination__actions">
          <Link prefetch={false} href={`/login?next=${encodeURIComponent(`${links.flights}${query}`)}`} className="button button--primary">Sign in</Link>
          <Link prefetch={false} href="/register" className="button button--secondary">Create account</Link>
        </div>
      </div>
    );
  }
  const events = await getWorkspaces();
  if (events.length === 0) {
    return (
      <div className="destination flights-entry">
        <div className="destination__lead">
          <p className="destination__place">First, the event</p>
          <p className="field-hint">Give it a name and you can search flights for it right away.</p>
        </div>
        <div className="destination__actions">
          <Link prefetch={false} href="/my-events/new" className="button button--primary">Start planning an event</Link>
        </div>
      </div>
    );
  }
  return <ul className="flights__list">{events.map((e) => <EventChoice key={e.id} event={e} query={query} />)}</ul>;
}

/** The one airline on the marketplace, introduced like a vendor. Searching and booking happen inside an event. */
export async function AirlineView({ params }: { params: Record<string, string | string[] | undefined> }) {
  const service = await getFlightService();
  const whereTo = service?.available ? await WhereTo({ query: flightQuery(params) }) : null;
  return (
    <article className="vendor-profile">
      <header className="vendor-hero">
        <Picture src={AIRLINE_VENDOR.cover.url} alt={AIRLINE_VENDOR.cover.alt} priority sizes="100vw" className="vendor-hero__image" />
        <div className="vendor-hero__shade vendor-hero__shade--bright" aria-hidden="true" />
        <div className="container vendor-hero__content">
          <nav aria-label="Breadcrumb" className="breadcrumb breadcrumb--light">
            <Link prefetch={false} href={links.explore}>Explore</Link> <span aria-hidden="true">/</span>{' '}
            <Link prefetch={false} href={links.category('TRANSPORTATION')}>Transportation</Link> <span aria-hidden="true">/</span> <span>{AIRLINE}</span>
          </nav>
          <p className="eyebrow vendor-hero__eyebrow">{AIRLINE_VENDOR.eyebrow}, {AIRLINE_VENDOR.country}</p>
          <h1 className="display vendor-hero__title">{AIRLINE}</h1>
          <p className="vendor-hero__tagline">{AIRLINE_VENDOR.tagline}</p>
          {service?.available && (
            <>
              <p className="vendor-hero__facts"><span>Economy and Business</span><span>One way or return</span><span>Up to 9 passengers</span></p>
              <a href="#fly" className="button button--arrow vendor-hero__cta">Search flights</a>
            </>
          )}
        </div>
      </header>

      {!service?.available ? (
        <section className="container section" aria-label="Flights">
          <p className="empty">Flight booking is not available yet. It opens here once {AIRLINE} is connected. <Link prefetch={false} href={links.explore}>Back to all categories</Link></p>
        </section>
      ) : (
        <>
          <section id="fly" className="container section" aria-labelledby="fly-h">
            <header className="section__header">
              <p className="eyebrow">Search flights</p>
              <h2 id="fly-h" className="section__title">Which event are you flying for?</h2>
            </header>
            {service.sample && <p className="notice flights__sample"><strong>{SAMPLE_FLIGHT_NOTE}</strong></p>}
            {whereTo}
          </section>
          <section className="container section" aria-labelledby="places-h">
            <header className="section__header">
              <p className="eyebrow">Destinations</p>
              <h2 id="places-h" className="section__title">Where you can fly</h2>
            </header>
            <dl className="specs flights__places">
              {airportGroups.map((g) => (
                <div key={g.country} className="specs__row"><dt>{g.country}</dt><dd>{[...new Set(g.airports.map((a) => a.city))].join(', ')}</dd></div>
              ))}
            </dl>
            <p className="field-hint">Going somewhere {AIRLINE} does not fly, such as Reykjavik? Fly to Oslo, Copenhagen or London and continue from there with another airline.</p>
          </section>
        </>
      )}
    </article>
  );
}
