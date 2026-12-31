import { AIRLINE } from '@event-platform/shared';
import { MarketLink as Link } from '@/components/market/MarketLink';
import { Picture } from '@/components/Picture';
import { AIRLINE_PHOTO } from '@/lib/flights';
import { marketLinks } from '@/lib/market-links';

/** The one airline, as a card among the transportation vendors. No price: fares depend on the trip and are asked for there. */
export function AirlineCard({ sample, base = '' }: { sample: boolean; base?: string }) {
  return (
    <article className="venue-card vendor-card">
      <Link prefetch={false} href={marketLinks(base).flights} className="venue-card__link">
        <div className="venue-card__media">
          <Picture src={AIRLINE_PHOTO.url} alt={AIRLINE_PHOTO.alt} sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 380px" className="venue-card__image" />
          <span className="venue-card__shade" aria-hidden="true" />
          <span className="venue-card__country">Ethiopia</span>
        </div>
        <div className="venue-card__body">
          <p className="eyebrow">Flights · Addis Ababa</p>
          <h3 className="venue-card__title">{AIRLINE}</h3>
          <p className="venue-card__tagline">Flights for you and your guests, planned with the rest of your event</p>
          <p className="vendor-card__tags">Economy · Business</p>
          <p className="vendor-card__coverage">{sample ? 'Sample flights for testing: not real offers' : 'Flies to Africa, Europe, Asia and the Americas'}</p>
          <span className="venue-card__cta" aria-hidden="true">Search flights</span>
        </div>
      </Link>
    </article>
  );
}
