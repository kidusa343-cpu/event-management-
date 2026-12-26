import { VENDOR_CATEGORY_INFO, type VendorDetail } from '@event-platform/shared';
import { optionFacts, type VendorOption } from '@/lib/vendor-options';
import { PackageSelector } from './PackageSelector';
import { VenueGallery } from './VenueGallery';

/**
 * Everything about one option: its photo gallery, name and model, key facts, description, features
 * and details, then its prices. Used on an option's own page and, for a vendor with a single option,
 * directly on the vendor's profile.
 */
export function OptionDetail({ vendor, option, headingLevel }: {
  vendor: Pick<VendorDetail, 'slug' | 'category' | 'currency'>;
  option: VendorOption;
  headingLevel: 1 | 2;
}) {
  const info = VENDOR_CATEGORY_INFO[vendor.category];
  const facts = optionFacts(option, info.capacityLabel, 4);
  const Title = headingLevel === 1 ? 'h1' : 'h2';
  const Sub = headingLevel === 1 ? 'h2' : 'h3';
  const pricingId = `pricing-${option.slug}`;

  return (
    <div className="option-detail">
      <header className="option-detail__header">
        <Title id={`option-${option.slug}`} className={headingLevel === 1 ? 'display display--dark option-detail__title' : 'section__title option-detail__title'}>{option.name}</Title>
        {option.subtitle && <p className="option-detail__subtitle">{option.subtitle}</p>}
        {facts.length > 0 && (
          <ul className="option-facts" aria-label="Key facts">
            {facts.map((f) => (
              <li key={f.label} className="option-facts__item">
                <span className="option-facts__label">{f.label}</span>
                <span className="option-facts__value">{f.value}</span>
              </li>
            ))}
          </ul>
        )}
      </header>

      {option.images.length > 0 && <VenueGallery images={option.images} name={option.name} />}

      <div className="option-detail__about">
        <p className="prose">{option.description}</p>
        {option.features.length > 0 && (
          <ul className="option-features" aria-label="Features">
            {option.features.map((f) => <li key={f}>{f}</li>)}
          </ul>
        )}
        {option.specs.length > 0 && (
          <dl className="specs">
            {option.specs.map((s) => (
              <div key={s.label} className="specs__row"><dt>{s.label}</dt><dd>{s.value}</dd></div>
            ))}
          </dl>
        )}
      </div>

      <section className="option-detail__pricing" aria-labelledby={pricingId}>
        <Sub id={pricingId} className="section__title section__title--small">Prices & packages</Sub>
        <PackageSelector services={[option]} currency={vendor.currency} category={vendor.category} capacityLabel={info.capacityLabel} showIntro={false}
          addToEvent={{ vendorSlug: vendor.slug, optionSlug: option.slug, optionName: option.name, photo: option.images[0] ? { url: option.images[0].url, alt: option.images[0].alt } : null }} />
      </section>
    </div>
  );
}
