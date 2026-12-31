import { MAX_FLIGHT_PASSENGERS, type FlightService } from '@event-platform/shared';
import { MarketLink as Link } from '@/components/market/MarketLink';
import { Picture } from '@/components/Picture';
import { VerificationBadge } from '@/components/VerificationBadge';
import { AIRLINE_VENDOR, airlinePriceNote } from '@/lib/airline';
import { marketLinks } from '@/lib/market-links';

/** The airline among the vendors: the parts of `VendorCard` in the same places. */
export function AirlineCard({ service, base = '' }: { service: FlightService | null; base?: string }) {
  return (
    <article className="venue-card vendor-card">
      <Link prefetch={false} href={marketLinks(base).flights} className="venue-card__link">
        <div className="venue-card__media">
          <Picture src={AIRLINE_VENDOR.cover.url} alt={AIRLINE_VENDOR.cover.alt}
            sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 380px" className="venue-card__image" />
          <span className="venue-card__shade" aria-hidden="true" />
          <span className="venue-card__country">{AIRLINE_VENDOR.country}</span>
          <span className="venue-card__price">{airlinePriceNote(service)}</span>
        </div>
        <div className="venue-card__body">
          <p className="eyebrow">{AIRLINE_VENDOR.eyebrow}</p>
          <h3 className="venue-card__title">{AIRLINE_VENDOR.name}</h3>
          <VerificationBadge status={AIRLINE_VENDOR.verification} className="vendor-card__verification" />
          <p className="venue-card__tagline">{AIRLINE_VENDOR.tagline}</p>
          <p className="vendor-card__tags">Economy · Business · One way or return</p>
          <p className="vendor-card__coverage">{AIRLINE_VENDOR.coverage}</p>
          <p className="venue-card__meta">
            <span>Up to {MAX_FLIGHT_PASSENGERS} passengers</span>
            <span className="venue-card__rating">{AIRLINE_VENDOR.rating}</span>
          </p>
          <span className="venue-card__cta" aria-hidden="true">View vendor</span>
        </div>
      </Link>
    </article>
  );
}
