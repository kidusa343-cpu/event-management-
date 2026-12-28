import { MarketLink as Link } from '@/components/market/MarketLink';
import { VENDOR_CATEGORY_INFO, type VendorDetail } from '@event-platform/shared';
import { EVENT_TYPE_LABELS, formatRating } from '@/lib/format';
import { marketLinks } from '@/lib/market-links';
import { UNIT_SUFFIX, formatPrice, tagLabels } from '@/lib/vendor-format';
import { optionCountLabel, optionWords } from '@/lib/vendor-options';
import { AboutBusiness } from './AboutBusiness';
import { OptionComparison } from './OptionComparison';
import { OptionDetail } from './OptionDetail';
import { Picture } from './Picture';
import { Reveal } from './Reveal';
import { VendorOptionCard } from './VendorOptionCard';
import { VenueGallery } from './VenueGallery';
import { VerificationBadge } from './VerificationBadge';

/**
 * A vendor's profile. Customers meet the vendor first — a cinematic cover, name, story and badges —
 * then explore its options: every vehicle, menu, package or room as a card, plus a side-by-side
 * comparison. A vendor with a single option shows it directly, with no selection step in between.
 */
export function VendorProfile({ vendor, base = '' }: { vendor: VendorDetail; base?: string }) {
  const links = marketLinks(base);
  const info = VENDOR_CATEGORY_INFO[vendor.category];
  const words = optionWords(vendor.category);
  const options = vendor.services;
  const single = options.length === 1 ? options[0]! : null;
  const facets = info.facets.map((f) => ({ label: f.label, values: tagLabels(vendor.tags, vendor.category, f.key) })).filter((f) => f.values.length);

  return (
    <article className="vendor-profile">
      <header className="vendor-hero">
        {vendor.coverImage && (
          <Picture src={vendor.coverImage.url} alt={vendor.coverImage.alt} priority sizes="100vw" className="vendor-hero__image" />
        )}
        <div className="vendor-hero__shade" aria-hidden="true" />
        <div className="container vendor-hero__content">
          <nav aria-label="Breadcrumb" className="breadcrumb breadcrumb--light">
            <Link href={links.explore}>Explore</Link> <span aria-hidden="true">/</span>{' '}
            <Link href={links.category(vendor.category)}>{info.label}</Link> <span aria-hidden="true">/</span> <span>{vendor.name}</span>
          </nav>
          <p className="eyebrow vendor-hero__eyebrow">{info.label} · {vendor.city}, {vendor.country}</p>
          <h1 className="display vendor-hero__title">{vendor.name}</h1>
          <p className="vendor-hero__tagline">{vendor.tagline}</p>
          <p className="vendor-hero__facts">
            <span>Based in {vendor.city}{vendor.region !== vendor.city ? `, ${vendor.region}` : ''}</span>
            {options.length > 1 && <span>{optionCountLabel(vendor.category, options.length)}</span>}
            {info.capacityLabel && vendor.maxCapacity && <span>Up to {vendor.maxCapacity} {info.capacityLabel.toLowerCase()}</span>}
            <span>{formatRating(vendor.ratingAverage, vendor.reviewCount)}</span>
          </p>
          <div className="vendor-hero__badges">
            <VerificationBadge status={vendor.verification} />
          </div>
          {options.length > 0 && (
            <a href="#options" className="button button--arrow vendor-hero__cta">
              {single ? 'See prices & packages' : `See ${optionCountLabel(vendor.category, options.length)}`}
            </a>
          )}
        </div>
      </header>

      <div className={`container venue__layout vendor-profile__layout${single ? ' vendor-profile__layout--single' : ''}`}>
        <div className="venue__content">
          {single ? (
            <Reveal id="options" className="vendor-profile__single" aria-labelledby={`option-${single.slug}`}>
              <OptionDetail vendor={vendor} option={single} headingLevel={2} />
            </Reveal>
          ) : options.length > 1 ? (
            <>
              <Reveal id="options" aria-labelledby="options-h">
                <header className="vendor-profile__section-head">
                  <p className="eyebrow">{optionCountLabel(vendor.category, options.length)}</p>
                  <h2 id="options-h" className="section__title">{words.choose}</h2>
                  <p className="field-hint">Open one to see its photos, details, prices and availability.</p>
                </header>
                <ul className="option-grid stagger">
                  {options.map((o, i) => (
                    <li key={o.id}><VendorOptionCard vendor={vendor} option={o} index={i} base={base} /></li>
                  ))}
                </ul>
              </Reveal>
              <Reveal aria-labelledby="compare-h">
                <h2 id="compare-h" className="section__title section__title--small">Compare at a glance</h2>
                <OptionComparison vendor={vendor} base={base} />
              </Reveal>
            </>
          ) : (
            <p className="empty">This vendor has not published any {words.many} yet.</p>
          )}

          <Reveal aria-labelledby="about-h">
            <h2 id="about-h" className="section__title section__title--small">About {vendor.name}</h2>
            <p className="prose">{vendor.description}</p>
            {vendor.features.length > 0 && <ul className="list list--columns">{vendor.features.map((f) => <li key={f}>{f}</li>)}</ul>}
            {facets.length > 0 && (
              <dl className="specs vendor__facets">
                {facets.map((f) => <div key={f.label} className="specs__row"><dt>{f.label}</dt><dd>{f.values.join(', ')}</dd></div>)}
              </dl>
            )}
            {vendor.images.length > 1 && (
              <div className="vendor-profile__gallery">
                <VenueGallery images={vendor.images} name={vendor.name} />
              </div>
            )}
          </Reveal>

          {vendor.business && (
            <Reveal aria-labelledby="business-h">
              <AboutBusiness id="business-h" business={vendor.business} />
            </Reveal>
          )}

          <Reveal aria-labelledby="coverage-h">
            <h2 id="coverage-h" className="section__title section__title--small">Where they work</h2>
            {vendor.serviceAreas.length > 0 ? (
              <ul className="vendor__areas">{vendor.serviceAreas.map((a) => <li key={a} className="chip">{a}</li>)}</ul>
            ) : (
              <p>{vendor.city} only.</p>
            )}
          </Reveal>

          <Reveal aria-labelledby="policies-h">
            <h2 id="policies-h" className="section__title section__title--small">Booking terms</h2>
            {vendor.policies.length > 0 && <ul className="list">{vendor.policies.map((p) => <li key={p}>{p}</li>)}</ul>}
            <p><strong>Cancellation:</strong> {vendor.cancellationPolicy}</p>
          </Reveal>

          <Reveal aria-labelledby="reviews-h">
            <h2 id="reviews-h" className="section__title section__title--small">Reviews</h2>
            {vendor.reviews.length === 0 ? (
              <p>No reviews yet.</p>
            ) : (
              <ul className="reviews">
                {vendor.reviews.map((r) => (
                  <li key={r.id} className="review">
                    <p className="review__rating" aria-label={`${r.rating} out of 5`}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</p>
                    <h3 className="review__title">{r.title}</h3>
                    <p>{r.body}</p>
                    <p className="field-hint">
                      {r.authorName}{r.eventType ? ` · ${EVENT_TYPE_LABELS[r.eventType]}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Reveal>
        </div>

        {!single && (
          <aside className="venue__aside" aria-label={`About ${vendor.name}’s prices`}>
            <div className="venue__sticky">
              {vendor.startingPrice ? (
                <p className="venue__price">
                  From {formatPrice(vendor.startingPrice.amountMinor, vendor.currency)} <span>{UNIT_SUFFIX[vendor.startingPrice.unit]}</span>
                </p>
              ) : (
                <p className="venue__price">Price on request</p>
              )}
              <p className="field-hint">Each {words.one} has its own calendar: open one to see its free dates, choose a package and book it.</p>
              <Link href={links.category(vendor.category)} className="button button--ghost button--arrow">More {info.label.toLowerCase()}</Link>
            </div>
          </aside>
        )}
      </div>
    </article>
  );
}
