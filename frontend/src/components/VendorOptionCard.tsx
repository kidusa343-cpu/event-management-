import { MarketLink as Link } from '@/components/market/MarketLink';
import { VENDOR_CATEGORY_INFO, type VendorDetail } from '@event-platform/shared';
import { formatStartingPrice } from '@/lib/vendor-format';
import { marketLinks } from '@/lib/market-links';
import { optionFacts, optionStartingPrice, type VendorOption } from '@/lib/vendor-options';
import { Picture } from './Picture';

/**
 * One of a vendor's options as a premium card: its own photo with depth on hover, name and model,
 * the facts that tell options apart, and the starting price. The whole card opens the option.
 */
export function VendorOptionCard({ vendor, option, index, base = '' }: { vendor: Pick<VendorDetail, 'slug' | 'category' | 'currency'>; option: VendorOption; index: number; base?: string }) {
  const info = VENDOR_CATEGORY_INFO[vendor.category];
  const facts = optionFacts(option, info.capacityLabel);
  const cover = option.images[0] ?? option.image;
  return (
    <Link prefetch={false} href={marketLinks(base).option(vendor.slug, option.slug)} className="option-card">
      <span className="option-card__media">
        {cover ? (
          <Picture src={cover.url} alt={cover.alt} sizes="(max-width: 640px) 92vw, (max-width: 1100px) 46vw, 30vw" priority={index === 0} className="option-card__image" />
        ) : (
          <span className="option-card__placeholder" aria-hidden="true" />
        )}
        {option.images.length > 1 && <span className="option-card__count">{option.images.length} photos</span>}
      </span>
      <span className="option-card__body">
        <span className="option-card__name">{option.name}</span>
        {option.subtitle && <span className="option-card__subtitle">{option.subtitle}</span>}
        {facts.length > 0 && (
          <span className="option-card__facts">
            {facts.map((f) => (
              <span key={f.label} className="option-card__fact"><span className="option-card__fact-label">{f.label}</span> {f.value}</span>
            ))}
          </span>
        )}
        <span className="option-card__footer">
          <span className="option-card__price">{formatStartingPrice(optionStartingPrice(option, vendor.category), vendor.currency)}</span>
          <span className="option-card__cta">View {info.optionNoun[0]}</span>
        </span>
      </span>
    </Link>
  );
}
