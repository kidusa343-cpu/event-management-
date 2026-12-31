import Link from 'next/link';
import { AIRLINE, MAX_FLIGHT_PASSENGERS, SAMPLE_FLIGHT_NOTE, type WorkspaceCard } from '@event-platform/shared';
import { Picture } from '@/components/Picture';
import { Reveal } from '@/components/Reveal';
import { VerificationBadge } from '@/components/VerificationBadge';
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

/** The one airline on the marketplace, on a page made like every vendor's (`VendorProfile`). Searching and booking happen inside an event. */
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
          <p className="vendor-hero__facts">
            <span>Economy and Business</span><span>One way or return</span><span>Up to {MAX_FLIGHT_PASSENGERS} passengers</span><span>{AIRLINE_VENDOR.rating}</span>
          </p>
          <div className="vendor-hero__badges"><VerificationBadge status={AIRLINE_VENDOR.verification} /></div>
          {whereTo && <a href="#fly" className="button button--arrow vendor-hero__cta">Search flights</a>}
        </div>
      </header>

      {!service?.available ? (
        <section className="container section" aria-label="Flights">
          <p className="empty">Flight booking is not available yet. It opens here once {AIRLINE} is connected. <Link prefetch={false} href={links.explore}>Back to all categories</Link></p>
        </section>
      ) : (
        <div className="container venue__layout vendor-profile__layout">
          <div className="venue__content">
            <Reveal id="fly" aria-labelledby="fly-h">
              <header className="vendor-profile__section-head">
                <p className="eyebrow">Search flights</p>
                <h2 id="fly-h" className="section__title">Which event are you flying for?</h2>
                <p className="field-hint">The flight is kept with everything else you plan for it.</p>
              </header>
              {service.sample && <p className="notice flights__sample"><strong>{SAMPLE_FLIGHT_NOTE}</strong></p>}
              {whereTo}
            </Reveal>

            <Reveal aria-labelledby="about-h">
              <h2 id="about-h" className="section__title section__title--small">About {AIRLINE}</h2>
              <p className="prose">
                {AIRLINE} is the national airline of Ethiopia and flies from Addis Ababa. Here you find its flights for yourself or your
                guests, compare the tickets, and keep the one you choose beside the venue, the cars and everything else you plan.
                {service.sample && ' The airline is not connected yet: the flights you find are samples for testing.'}
              </p>
              <ul className="list list--columns">
                <li>Economy and Business</li>
                <li>One way or return</li>
                <li>Up to {MAX_FLIGHT_PASSENGERS} passengers at once</li>
                <li>Taxes included in the total</li>
              </ul>
            </Reveal>

            <Reveal aria-labelledby="places-h">
              <h2 id="places-h" className="section__title section__title--small">Where you can fly</h2>
              <dl className="specs flights__places">
                {airportGroups.map((g) => (
                  <div key={g.country} className="specs__row"><dt>{g.country}</dt><dd>{[...new Set(g.airports.map((a) => a.city))].join(', ')}</dd></div>
                ))}
              </dl>
              <p className="field-hint">Going somewhere {AIRLINE} does not fly, such as Reykjavik? Fly to Oslo, Copenhagen or London and continue from there with another airline.</p>
            </Reveal>

            <Reveal aria-labelledby="policies-h">
              <h2 id="policies-h" className="section__title section__title--small">Booking terms</h2>
              <ul className="list">
                <li>The price is checked again at the moment you book. If it has changed, nothing is booked until you have seen the new one.</li>
                <li>A flight can be booked for up to {MAX_FLIGHT_PASSENGERS} passengers at once.</li>
              </ul>
              <p><strong>Cancellation:</strong> In My Planning, until the flight leaves.</p>
            </Reveal>

            <Reveal aria-labelledby="reviews-h">
              <h2 id="reviews-h" className="section__title section__title--small">Reviews</h2>
              <p>{AIRLINE_VENDOR.rating}.</p>
            </Reveal>
          </div>

          <aside className="venue__aside" aria-label={`About ${AIRLINE}’s prices`}>
            <div className="venue__sticky">
              <p className="venue__price">Fares by trip</p>
              <p className="field-hint">A ticket’s price depends on the route, the dates and the class. You see the total, taxes included, before you choose.</p>
              <a href="#fly" className="button button--primary">Search flights</a>
              <Link prefetch={false} href={links.category('TRANSPORTATION')} className="button button--ghost button--arrow">More transportation</Link>
            </div>
          </aside>
        </div>
      )}
    </article>
  );
}
