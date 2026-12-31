import { AIRLINE, type FlightService } from '@event-platform/shared';
import { MarketLink as Link } from '@/components/market/MarketLink';
import { marketLinks } from '@/lib/market-links';

/** The way to the flights, where there are any to search. */
export function FlightsEntry({ service, base = '' }: { service: FlightService | null; base?: string }) {
  if (!service?.available) return null;
  return (
    <aside className="destination flights-entry" aria-label="Flights">
      <div className="destination__lead">
        <p className="eyebrow">Getting there</p>
        <p className="destination__place">Fly with {AIRLINE}</p>
        <p className="field-hint">For you or your guests, kept with the rest of your event.{service.sample ? ' Sample flights for testing: not real offers.' : ''}</p>
      </div>
      <div className="destination__actions">
        <Link prefetch={false} href={marketLinks(base).flights} className="button button--primary">Search flights</Link>
      </div>
    </aside>
  );
}
