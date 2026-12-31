import { AIRLINE, CABIN_LABELS, SAMPLE_FLIGHT_NOTE, flightPriceLines, passengerCount, type FlightJourney, type FlightOffer, type PlanItem, type Workspace } from '@event-platform/shared';
import { FlightOfferActions } from '@/components/booking/FlightOfferActions';
import { MarketLink as Link } from '@/components/market/MarketLink';
import { AIRLINE_VENDOR } from '@/lib/airline';
import { bookableDates, cityOf, describeJourney, flightDefaults, isFlightField, placeOf, readFlightSearch } from '@/lib/flights';
import { marketLinks } from '@/lib/market-links';
import { getFlightService, searchFlights } from '@/lib/server-api';
import { formatPrice } from '@/lib/vendor-format';
import { AirlineFacts } from './AirlineFacts';
import { FlightSearchForm } from './FlightSearchForm';

function Journey({ label, journey }: { label: string; journey: FlightJourney }) {
  const j = describeJourney(journey);
  return (
    <div className="flight__journey">
      <p className="flight__direction">{label} · {j.date}</p>
      <p className="flight__times">
        <span><strong>{j.leaves}</strong> {placeOf(journey.from)}</span>
        <span className="flight__line" aria-hidden="true" />
        <span className="visually-hidden">to</span>
        <span><strong>{j.lands}</strong>{j.nextDay && <sup> {j.nextDay}</sup>} {placeOf(journey.to)}</span>
      </p>
      <p className="flight__facts">{j.route} · {j.duration} · {j.flights}</p>
    </div>
  );
}

function Offer({ offer }: { offer: FlightOffer }) {
  const { currency, totalMinor } = offer.price;
  return (
    <li className="flight" data-testid="flight-offer">
      <div className="flight__trip">
        <p className="flight__cabin">
          {CABIN_LABELS[offer.cabin]}
          {offer.sample && <span className="status-pill status-pill--neutral">Sample, not a real offer</span>}
        </p>
        <Journey label="Outbound" journey={offer.outbound} />
        {offer.inbound && <Journey label="Return" journey={offer.inbound} />}
      </div>
      <div className="flight__cost">
        <dl className="flight__price" aria-label="Price">
          {flightPriceLines(offer.price, offer.passengers).map((l) => (
            <div key={l.kind}><dt>{l.label}</dt><dd>{formatPrice(l.amountMinor, currency)}</dd></div>
          ))}
          <div className="flight__total"><dt>Total</dt><dd>{formatPrice(totalMinor, currency)}</dd></div>
        </dl>
        <p className="field-hint">For {passengerCount(offer.passengers)}, taxes included.</p>
      </div>
      <FlightOfferActions offer={offer} />
    </li>
  );
}

/** Flights for an event, with the one airline the platform works with. Everything stays inside the event. */
export async function FlightsView({ base, event, items, params }: {
  base: string;
  event: Pick<Workspace, 'startDate' | 'endDate'>;
  items: readonly PlanItem[];
  params: Record<string, string | string[] | undefined>;
}) {
  const links = marketLinks(base);
  const service = await getFlightService();
  const head = (
    <header className="section__header section__header--split">
      <div>
        <p className="eyebrow">Getting there</p>
        <h1 id="flights-title" className="section__title">Flights with {AIRLINE}</h1>
      </div>
      <p className="section__lede">
        {service?.available ? 'For you or your guests. Save an option to My Choices or Maybe and it counts with the rest of your event.' : `${AIRLINE_VENDOR.tagline}.`}
      </p>
    </header>
  );
  if (!service?.available) {
    return (
      <section className="container section flights" aria-labelledby="flights-title">
        {head}
        <div className="venue__content"><AirlineFacts service={service} /></div>
        <Link href={links.category('TRANSPORTATION')} className="button button--ghost button--arrow">More transportation</Link>
      </section>
    );
  }

  const now = new Date();
  const { values, search, problems } = readFlightSearch(params, flightDefaults(event, items, now));
  const result = search ? await searchFlights(search) : null;
  const problem = result && 'problem' in result ? result.problem : null;
  const found = result && 'found' in result ? result.found : null;
  const atField = problem && isFlightField(problem.path) ? { [problem.path]: problem.message } : {};

  return (
    <section className="container section flights" aria-labelledby="flights-title">
      {head}
      {service.sample && <p className="notice flights__sample"><strong>{SAMPLE_FLIGHT_NOTE}</strong></p>}
      <FlightSearchForm action={links.flights} values={values} problems={{ ...problems, ...atField }} dates={bookableDates(now)} />
      <p className="field-hint">
        Going somewhere {AIRLINE} does not fly, such as Iceland? Fly to Oslo, Copenhagen or London and continue from there with another airline.
      </p>
      {problem && !isFlightField(problem.path) && <p role="alert" className="notice notice--error">{problem.message}</p>}
      {found && search && (
        <section aria-labelledby="flights-found" className="flights__found">
          <h2 id="flights-found" className="section__title">{cityOf(search.from)} to {cityOf(search.to)}</h2>
          {found.offers.length === 0
            ? <p className="empty">No flights for these dates. Try a day earlier or later.</p>
            : <ul className="flights__list stagger">{found.offers.map((o) => <Offer key={o.id} offer={o} />)}</ul>}
        </section>
      )}
    </section>
  );
}
