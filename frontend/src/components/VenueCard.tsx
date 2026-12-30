import { MarketLink as Link } from '@/components/market/MarketLink';
import type { VenueSummary } from '@event-platform/shared';
import { CATEGORY_LABELS, formatMoney, formatRating } from '@/lib/format';
import { marketLinks } from '@/lib/market-links';
import { Picture } from './Picture';

export function VenueCard({ venue, priority = false, base = '' }: { venue: VenueSummary; priority?: boolean; base?: string }) {
  return (
    <article className="venue-card">
      <Link href={marketLinks(base).venue(venue.slug)} className="venue-card__link">
        <div className="venue-card__media">
          {venue.coverImage && (
            <Picture src={venue.coverImage.url} alt={venue.coverImage.alt} priority={priority}
              sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 380px" className="venue-card__image" />
          )}
          <span className="venue-card__shade" aria-hidden="true" />
          <span className="venue-card__country">{venue.country}</span>
          <span className="venue-card__price">From {formatMoney(venue.hourlyRateMinor, venue.currency)} / h</span>
        </div>
        <div className="venue-card__body">
          <p className="eyebrow">{CATEGORY_LABELS[venue.category]} · {venue.city}</p>
          <h3 className="venue-card__title">{venue.name}</h3>
          <p className="venue-card__tagline">{venue.tagline}</p>
          <p className="venue-card__meta">
            <span>Up to {venue.maxCapacity} guests</span>
            <span className="venue-card__rating">{formatRating(venue.ratingAverage, venue.reviewCount)}</span>
          </p>
          <span className="venue-card__cta" aria-hidden="true">View venue</span>
        </div>
      </Link>
    </article>
  );
}
