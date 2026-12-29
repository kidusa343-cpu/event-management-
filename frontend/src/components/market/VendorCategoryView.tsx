import { MarketLink as Link } from '@/components/market/MarketLink';
import { VENDOR_CATEGORY_INFO, vendorSearchQuerySchema, type VendorCategory } from '@event-platform/shared';
import { CategoryShowcase } from '@/components/CategoryShowcase';
import { HeroSlideshow } from '@/components/HeroSlideshow';
import { Reveal } from '@/components/Reveal';
import { ShowcaseCarousel } from '@/components/ShowcaseCarousel';
import { VendorCard } from '@/components/VendorCard';
import { VendorFilters, type VendorFilterValues } from '@/components/VendorFilters';
import { marketLinks } from '@/lib/market-links';
import { searchVendors, type VendorQuery } from '@/lib/server-api';
import { readTagParams, tagLabels } from '@/lib/vendor-format';
import { vendorShowcaseItem } from '@/lib/vendor-items';
import { CATEGORY_PRESENTATION, exploreEntries } from '@/lib/vendors';

export type SearchParams = Record<string, string | string[] | undefined>;
type Params = SearchParams;

/** URL filters, validated with the API's own schema; invalid ones are dropped (and the visitor told). */
function readFilters(category: VendorCategory, params: Params): { values: VendorFilterValues; query: VendorQuery; invalid: boolean } {
  const text = (k: string) => (typeof params[k] === 'string' && params[k].trim() !== '' ? params[k].trim() : undefined);
  const values: VendorFilterValues = { location: text('location'), date: text('date'), guests: text('guests'), tags: readTagParams(params['tag']), sort: text('sort') };
  if (!VENDOR_CATEGORY_INFO[category].capacityLabel) values.guests = undefined;
  const candidate = Object.fromEntries(
    Object.entries({ category, ...values, tags: values.tags?.length ? values.tags.join(',') : undefined }).filter(([, v]) => v !== undefined),
  );
  const parsed = vendorSearchQuerySchema.safeParse(candidate);
  if (!parsed.success) return { values: {}, query: { category }, invalid: true };
  const { location, date, guests, tags } = values;
  return { values, query: { category, location, date, guests, tags, sort: parsed.data.sort }, invalid: false };
}

/**
 * One vendor category: hero, filters, results, the 3D carousel, the category showcase and every
 * vendor. Shared by the public marketplace and browsing inside an event (`base`), where the category
 * rail is left out (the browse bar already leads back to all categories).
 */
export async function VendorCategoryView({ category, params, base = '' }: { category: VendorCategory; params: SearchParams; base?: string }) {
  const links = marketLinks(base);
  const info = VENDOR_CATEGORY_INFO[category];
  const look = CATEGORY_PRESENTATION[category];
  const { values, query, invalid } = readFilters(category, params);
  const searching = !!(values.location || values.date || values.guests || values.tags?.length || (query.sort && query.sort !== 'recommended'));

  const [all, results] = await Promise.all([
    searchVendors({ category, limit: '50' }),
    searching ? searchVendors({ ...query, limit: '50' }) : Promise.resolve(null),
  ]);
  const slides = all.data
    .flatMap((v) => [v.coverImage, ...v.highlights.map((h) => h.image)])
    .filter((img): img is NonNullable<typeof img> => !!img)
    .filter((img, i, list) => list.findIndex((x) => x.url === img.url) === i)
    .slice(0, 5)
    .map((img) => ({ src: img.url }));
  const featured = all.data.filter((v) => v.featured);
  const chosen = tagLabels(values.tags ?? [], category);

  return (
    <>
      <section className="hero hero--marketplace" aria-labelledby="cat-title">
        <HeroSlideshow slides={slides} controls={false} />
        <div className="hero__content container">
          <p className="eyebrow eyebrow--light">{look.eyebrow}</p>
          <h1 id="cat-title" className="display display--hero">{look.title}</h1>
          <p className="hero__lede">{look.lede}</p>
          {featured[0] && (
            <p className="hero__lede">
              Featured: <Link prefetch={false} href={links.vendor(featured[0].slug)} className="hero__link">{featured[0].name}</Link> — {featured[0].tagline}
            </p>
          )}
        </div>
      </section>

      {!links.inWorkspace && (
        <nav className="category-rail" aria-label="Explore categories">
          <ul className="container">
            {exploreEntries().map((e) => (
              <li key={e.key}>
                <Link href={e.href} className="chip" aria-current={e.key === category ? 'page' : undefined}>{e.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <section className="container section vendor-search" aria-labelledby="filters-heading">
        <h2 id="filters-heading" className="visually-hidden">Filter {info.label.toLowerCase()}</h2>
        <VendorFilters category={category} values={values} base={base} />
        {invalid && <p role="alert" className="notice notice--error">Some filters were not valid and were ignored.</p>}
      </section>

      {results && (
        <section className="container section" aria-labelledby="results-heading">
          <header className="section__header">
            <p className="eyebrow">Search results</p>
            <h2 id="results-heading" className="section__title">
              {results.data.length} {results.data.length === 1 ? 'vendor' : 'vendors'}
              {values.location ? ` serving “${values.location}”` : ''}
            </h2>
            {(chosen.length > 0 || values.date || values.guests) && (
              <p className="field-hint">
                {[
                  chosen.length ? `Matching: ${chosen.join(', ')}` : '',
                  values.guests && info.capacityLabel ? `${info.capacityLabel}: ${values.guests}` : '',
                  values.date ? `Free on ${values.date}` : '',
                ].filter(Boolean).join(' · ')}
              </p>
            )}
          </header>
          {results.data.length === 0 ? (
            <p className="empty">No vendors match these filters yet. <Link href={links.category(category)}>Clear filters</Link></p>
          ) : (
            <div className="venue-grid stagger">{results.data.map((v, i) => <VendorCard key={v.id} vendor={v} priority={i < 3} base={base} />)}</div>
          )}
        </section>
      )}

      {all.data.length > 0 && (
        <section className="section section--stage" aria-labelledby="cat-featured-heading">
          <div className="container section__header section__header--center">
            <p className="eyebrow eyebrow--light">{info.label}</p>
            <h2 id="cat-featured-heading" className="section__title">{look.featuredTitle}</h2>
          </div>
          <ShowcaseCarousel items={[...featured, ...all.data.filter((v) => !v.featured)].map((x) => vendorShowcaseItem(x, base))} label={`${info.label} vendors`} />
        </section>
      )}

      {!searching && <CategoryShowcase category={category} vendors={all.data} base={base} />}

      {!searching && all.data.length > 0 && (
        <Reveal className="container section" aria-labelledby="all-heading">
          <header className="section__header section__header--split">
            <div>
              <p className="eyebrow">Every vendor</p>
              <h2 id="all-heading" className="section__title">{all.data.length} {info.label.toLowerCase()} {all.data.length === 1 ? 'vendor' : 'vendors'}</h2>
            </div>
          </header>
          <div className="venue-grid stagger">{all.data.map((v) => <VendorCard key={v.id} vendor={v} base={base} />)}</div>
        </Reveal>
      )}

      {all.data.length === 0 && (
        <p className="container empty">No {info.label.toLowerCase()} vendors are listed yet.</p>
      )}
    </>
  );
}
