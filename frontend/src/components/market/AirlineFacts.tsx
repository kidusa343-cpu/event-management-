import { AIRLINE, MAX_FLIGHT_PASSENGERS, type FlightService } from '@event-platform/shared';
import { Reveal } from '@/components/Reveal';
import { airportGroups } from '@/lib/flights';

/** Who the airline is and where it flies: true whether or not its flights can be searched here yet. If not, it says so first. */
export function AirlineFacts({ service }: { service: FlightService | null }) {
  const open = !!service?.available;
  return (
    <>
      {!open && (
        <section aria-label="Flight booking">
          <p className="notice">Flight booking is not available yet. It opens here once {AIRLINE} is connected.</p>
        </section>
      )}

      <Reveal aria-labelledby="about-h">
        <h2 id="about-h" className="section__title section__title--small">About {AIRLINE}</h2>
        <p className="prose">
          {AIRLINE} is the national airline of Ethiopia and flies from Addis Ababa.{' '}
          {open
            ? 'Here you find its flights for yourself or your guests, compare the tickets, and keep the one you choose beside the venue, the cars and everything else you plan.'
            : 'Once it is connected, flights for you and your guests are planned here, beside the venue, the cars and everything else.'}
          {service?.sample && ' The airline is not connected yet: the flights you find are samples for testing.'}
        </p>
        <ul className="list list--columns">
          <li>Economy and Business</li>
          <li>One way or return</li>
          <li>Up to {MAX_FLIGHT_PASSENGERS} passengers at once</li>
          {open && <li>Taxes included in the total</li>}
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
    </>
  );
}
