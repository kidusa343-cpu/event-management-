import { Fragment } from 'react';
import { MarketLink as Link } from '@/components/market/MarketLink';
import { VENDOR_CATEGORY_INFO, vendorSearchQuerySchema, type VendorCategory } from '@event-platform/shared';
import { CategoryShowcase } from '@/components/CategoryShowcase';
import { AirlineCard } from '@/components/market/AirlineCard';
import { FlightsEntry } from '@/components/market/FlightsEntry';
import { DestinationFilter } from '@/components/DestinationFilter';
import { HeroSlideshow } from '@/components/HeroSlideshow';
import { Reveal } from '@/components/Reveal';
import { ShowcaseCarousel } from '@/components/ShowcaseCarousel';
import { VendorCard } from '@/components/VendorCard';
import { VendorFilters, type VendorFilterValues } from '@/components/VendorFilters';
import { AIRLINE_VENDOR, airlineShowcaseItem, isAirlineHome } from '@/lib/airline';
import { destinationLabel, readDestination, withDestination } from '@/lib/destination';
import { marketLinks } from '@/lib/market-links';
import { getDestinations, getFlightService, searchVendors, type VendorQuery } from '@/lib/server-api';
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
 * rail is left out (the browse bar already leads back to all categories). With a destination the whole
 * page is about it; without one it shows every vendor.
 */
export async function VendorCategoryView({ category, params, base = '' }: { category: VendorCategory; params: SearchParams; base?: string }) {
  const links = marketLinks(base);
  const info = VENDOR_CATEGORY_INFO[category];
  const look = CATEGORY_PRESENTATION[category];
  const { values, query, invalid } = readFilters(category, params);
  const destinations = await getDestinations();
  const destination = readDestination(params, destinations);
  const place = destinationLabel(destination);
  const searching = !!(place || values.location || values.date || values.guests || values.tags?.length || (query.sort && query.sort !== 'recommended'));

  const transport = category === 'TRANSPORTATION';
  const [all, results, service] = await Promise.all([
    searchVendors({ category, ...destination, limit: '50' }),
    searching ? searchVendors({ ...query, ...destination, limit: '50' }) : Promise.resolve(null),
    // For the vendors here, and for the category rail, which only the public pages have.
    transport || !links.inWorkspace ? getFlightService() : Promise.resolve(null),
  ]);
  // An empty destination still opens with the category's own photos.
  const pictured = place && all.data.length === 0 ? (await searchVendors({ category, limit: '12' })).data : all.data;
  const keep: [string, string][] = [
    ...(['location', 'date', 'guests', 'sort'] as const).flatMap((k): [string, string][] => (values[k] ? [[k, values[k]]] : [])),
    ...(values.tags ?? []).map((t): [string, string] => ['tag', t]),
  ];
  const slides = pictured
    .flatMap((v) => [v.coverImage, ...v.highlights.map((h) => h.image)])
    .filter((img): img is NonNullable<typeof img> => !!img)
    .filter((img, i, list) => list.findIndex((x) => x.url === img.url) === i)
    .slice(0, 5)
    .map((img) => ({ src: img.url }));
  const featured = all.data.filter((v) => v.featured);
  // Prices of several countries are not converted, so the order is only meaningful within one currency.
  const currencies = values.sort === 'price' && results ? [...new Set(results.data.map((v) => v.currency))] : [];
  // The one airline stands among the transportation vendors. A search finds it where it is at home; for other places, and for
  // questions it has no answer to (a date, a kind of car), a strip offers the flight there instead.
  const flights = service?.available ? service : null;
  const airline = transport && flights && (!place || isAirlineHome(destination))
    && !(values.location || values.date || values.guests || values.tags?.length) ? flights : null;
  const countOf = (vendors: readonly unknown[]) => vendors.length + (airline ? 1 : 0);
  const airlineCard = airline && <AirlineCard service={airline} base={base} />;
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
              <Fragment key={e.key}>
                <li><Link href={withDestination(e.href, destination)} className="chip" aria-current={e.key === category ? 'page' : undefined}>{e.label}</Link></li>
                {e.key === 'VENUES' && flights && <li><Link prefetch={false} href={links.flights} className="chip">{AIRLINE_VENDOR.name}</Link></li>}
              </Fragment>
            ))}
          </ul>
        </nav>
      )}

      <section className="container section vendor-search" aria-labelledby="filters-heading">
        <h2 id="filters-heading" className="visually-hidden">Filter {info.label.toLowerCase()}</h2>
        <DestinationFilter key={place} destinations={destinations} value={destination} action={links.category(category)} keep={keep} />
        <VendorFilters category={category} values={{ ...values, ...destination }} base={base} />
        {invalid && <p role="alert" className="notice notice--error">Some filters were not valid and were ignored.</p>}
        {transport && !airline && <FlightsEntry service={flights} base={base} />}
      </section>

      {results && (
        <section className="container section" aria-labelledby="results-heading">
          <header className="section__header">
            <p className="eyebrow">Search results</p>
            <h2 id="results-heading" className="section__title">
              {countOf(results.data)} {countOf(results.data) === 1 ? 'vendor' : 'vendors'}
              {values.location ? ` serving “${values.location}”` : ''}
              {place ? ` in ${place}` : ''}
            </h2>
            {(chosen.length > 0 || values.date || values.guests || currencies.length > 1) && (
              <p className="field-hint">
                {[
                  chosen.length ? `Matching: ${chosen.join(', ')}` : '',
                  values.guests && info.capacityLabel ? `${info.capacityLabel}: ${values.guests}` : '',
                  values.date ? `Free on ${values.date}` : '',
                  currencies.length > 1 ? `Lowest price first within each currency: ${currencies.join(', ')}` : '',
                ].filter(Boolean).join(' · ')}
              </p>
            )}
          </header>
          {countOf(results.data) === 0 ? (
            <p className="empty">{place ? `No vendors in ${place} match yet.` : 'No vendors match these filters yet.'} <Link href={links.category(category)}>Clear filters</Link></p>
          ) : (
            <div className="venue-grid stagger">
              {airlineCard}
              {results.data.map((v, i) => <VendorCard key={v.id} vendor={v} priority={i < 3} base={base} />)}
            </div>
          )}
        </section>
      )}

      {all.data.length > 0 && (
        <section className="section section--stage" aria-labelledby="cat-featured-heading">
          <div className="container section__header section__header--center">
            <p className="eyebrow eyebrow--light">{info.label}</p>
            <h2 id="cat-featured-heading" className="section__title">{look.featuredTitle}</h2>
          </div>
          <ShowcaseCarousel items={[
            ...(airline ? [airlineShowcaseItem(airline, base)] : []),
            ...[...featured, ...all.data.filter((v) => !v.featured)].map((x) => vendorShowcaseItem(x, base)),
          ]} label={`${info.label} vendors`} />
        </section>
      )}

      {!searching && <CategoryShowcase category={category} vendors={all.data} base={base} />}

      {!searching && countOf(all.data) > 0 && (
        <Reveal className="container section" aria-labelledby="all-heading">
          <header className="section__header section__header--split">
            <div>
              <p className="eyebrow">Every vendor</p>
              <h2 id="all-heading" className="section__title">
                {countOf(all.data)} {info.label.toLowerCase()} {countOf(all.data) === 1 ? 'vendor' : 'vendors'}
              </h2>
            </div>
          </header>
          <div className="venue-grid stagger">
            {airlineCard}
            {all.data.map((v) => <VendorCard key={v.id} vendor={v} base={base} />)}
          </div>
        </Reveal>
      )}

      {!place && countOf(all.data) === 0 && (
        <p className="container empty">No {info.label.toLowerCase()} vendors are listed yet.</p>
      )}
    </>
  );
}
