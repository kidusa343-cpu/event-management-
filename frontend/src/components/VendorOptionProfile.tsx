import { MarketLink as Link } from '@/components/market/MarketLink';
import { VENDOR_CATEGORY_INFO, type VendorDetail } from '@event-platform/shared';
import { marketLinks } from '@/lib/market-links';
import { UNIT_SUFFIX, formatPrice } from '@/lib/vendor-format';
import { optionStartingPrice, optionWords, otherOptions, type VendorOption } from '@/lib/vendor-options';
import { OptionDetail } from './OptionDetail';
import { Reveal } from './Reveal';
import { VendorOptionCard } from './VendorOptionCard';

/**
 * One option of a vendor on its own page — a vehicle, menu, package or room: gallery, facts, details,
 * prices and its own calendar, then the vendor's other options to compare.
 */
export function VendorOptionProfile({ vendor, option, base = '' }: { vendor: VendorDetail; option: VendorOption; base?: string }) {
  const links = marketLinks(base);
  const info = VENDOR_CATEGORY_INFO[vendor.category];
  const words = optionWords(vendor.category);
  const price = optionStartingPrice(option, vendor.category);
  const others = otherOptions(vendor.services, option.slug);

  return (
    <article className="venue vendor option-page">
      <div className="container venue__top">
        <nav aria-label="Breadcrumb" className="breadcrumb">
          <Link href={links.explore}>Explore</Link> <span aria-hidden="true">/</span>{' '}
          <Link href={links.category(vendor.category)}>{info.label}</Link> <span aria-hidden="true">/</span>{' '}
          <Link prefetch={false} href={links.vendor(vendor.slug)}>{vendor.name}</Link> <span aria-hidden="true">/</span> <span>{option.name}</span>
        </nav>
      </div>

      <div className="container option-page__layout">
        <p className="option-page__from">
          {price ? <>From {formatPrice(price.amountMinor, vendor.currency)} <span>{UNIT_SUFFIX[price.unit]}</span></> : 'Price on request'}
          {' · '}<Link prefetch={false} href={`${links.vendor(vendor.slug)}#options`}>All {words.many} from {vendor.name}</Link>
        </p>
        <OptionDetail vendor={vendor} option={option} headingLevel={1} />
      </div>

      {others.length > 0 && (
        <Reveal className="container section option-page__others" aria-labelledby="others-h">
          <h2 id="others-h" className="section__title section__title--small">{words.others}</h2>
          <ul className="option-grid option-grid--compact stagger">
            {others.map((o, i) => (
              <li key={o.id}><VendorOptionCard vendor={vendor} option={o} index={i + 1} base={base} /></li>
            ))}
          </ul>
        </Reveal>
      )}
    </article>
  );
}
