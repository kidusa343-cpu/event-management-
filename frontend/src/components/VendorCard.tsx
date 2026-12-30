import { MarketLink as Link } from '@/components/market/MarketLink';
import { VENDOR_CATEGORY_INFO, type VendorSummary } from '@event-platform/shared';
import { formatRating } from '@/lib/format';
import { formatCoverage, formatStartingPrice, tagLabels } from '@/lib/vendor-format';
import { marketLinks } from '@/lib/market-links';
import { Picture } from './Picture';
import { VerificationBadge } from './VerificationBadge';

/** Vendor listing card. It shares the venue card's look (`venue-card` classes, unchanged) so both marketplaces feel the same. */
export function VendorCard({ vendor, priority = false, base = '' }: { vendor: VendorSummary; priority?: boolean; base?: string }) {
  const info = VENDOR_CATEGORY_INFO[vendor.category];
  const tags = tagLabels(vendor.tags, vendor.category).slice(0, 3);
  return (
    <article className="venue-card vendor-card">
      <Link prefetch={false} href={marketLinks(base).vendor(vendor.slug)} className="venue-card__link">
        <div className="venue-card__media">
          {vendor.coverImage && (
            <Picture src={vendor.coverImage.url} alt={vendor.coverImage.alt} priority={priority}
              sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 380px" className="venue-card__image" />
          )}
          <span className="venue-card__shade" aria-hidden="true" />
          <span className="venue-card__country">{vendor.country}</span>
          <span className="venue-card__price">{formatStartingPrice(vendor.startingPrice, vendor.currency)}</span>
        </div>
        <div className="venue-card__body">
          <p className="eyebrow">{info.label} · {vendor.city}</p>
          <h3 className="venue-card__title">{vendor.name}</h3>
          <VerificationBadge status={vendor.verification} className="vendor-card__verification" />
          <p className="venue-card__tagline">{vendor.tagline}</p>
          {tags.length > 0 && <p className="vendor-card__tags">{tags.join(' · ')}</p>}
          {vendor.serviceAreas.length > 0 && <p className="vendor-card__coverage">Serves {formatCoverage(vendor.serviceAreas)}</p>}
          <p className="venue-card__meta">
            {info.capacityLabel && vendor.maxCapacity && <span>Up to {vendor.maxCapacity} {info.capacityLabel.toLowerCase()}</span>}
            <span className="venue-card__rating">{formatRating(vendor.ratingAverage, vendor.reviewCount)}</span>
          </p>
          <span className="venue-card__cta" aria-hidden="true">View vendor</span>
        </div>
      </Link>
    </article>
  );
}
