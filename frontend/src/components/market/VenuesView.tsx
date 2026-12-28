import { MarketLink as Link } from '@/components/market/MarketLink';
import { VENUE_CATEGORIES, venueSearchQuerySchema } from '@event-platform/shared';
import { VenueCard } from '@/components/VenueCard';
import { HeroSlideshow } from '@/components/HeroSlideshow';
import { Picture } from '@/components/Picture';
import { Reveal } from '@/components/Reveal';
import { VenueCarousel } from '@/components/VenueCarousel';
import { VenueSearchForm } from '@/components/VenueSearchForm';
import { CATEGORY_LABELS, EVENT_TYPE_LABELS } from '@/lib/format';
import { marketLinks } from '@/lib/market-links';
import { searchVenues, type VenueQuery } from '@/lib/server-api';

export type Params = Record<string, string | string[] | undefined>;
const FILTER_KEYS = ['location', 'date', 'eventType', 'guests', 'category'] as const;

function readFilters(params: Params): { filters: VenueQuery; invalid: boolean } {
  const raw: Record<string, string> = {};
  for (const k of FILTER_KEYS) {
    const v = params[k];
    if (typeof v === 'string' && v.trim() !== '') raw[k] = v.trim();
  }
  const parsed = venueSearchQuerySchema.safeParse(raw);
  return parsed.success ? { filters: raw, invalid: false } : { filters: {}, invalid: true };
}

/** The venue collection with search, the 3D carousel and settings; inside an event when `base` is set. */
export async function VenuesView({ params, base = '' }: { params: Params; base?: string }) {
  const links = marketLinks(base);
  const { filters, invalid } = readFilters(params);
  const searching = Object.keys(filters).length > 0;
  const [featured, all, results] = await Promise.all([
    searchVenues({ featured: 'true', limit: '12' }),
    searchVenues({ limit: '50' }),
    searching ? searchVenues({ ...filters, limit: '50' }) : Promise.resolve(null),
  ]);
  const hero = featured.data[0] ?? all.data[0];
  const heroSlides = (featured.data.length ? featured.data : all.data)
    .filter((v) => v.coverImage)
    .slice(0, 5)
    .map((v) => ({ src: v.coverImage!.url, caption: `${v.name} · ${v.city}` }));
  const categories = VENUE_CATEGORIES.map((c) => {
    const inCategory = all.data.filter((v) => v.category === c);
    return { category: c, count: inCategory.length, cover: inCategory.find((v) => v.coverImage)?.coverImage ?? null };
  }).filter((c) => c.count > 0);

  return (
    <>
      <section className="hero hero--marketplace" aria-labelledby="mk-title">
        <HeroSlideshow slides={heroSlides} controls={false} />
        <div className="hero__content container">
          <p className="eyebrow eyebrow--light">The venue collection</p>
          <h1 id="mk-title" className="display display--hero">Find the room that sets the tone</h1>
          {hero && (
            <p className="hero__lede">
              Featured: <Link href={links.venue(hero.slug)} className="hero__link">{hero.name}</Link> — {hero.tagline}
            </p>
          )}
          <div className="hero__search">
            <VenueSearchForm values={filters} action={links.venues} />
          </div>
        </div>
      </section>

      <nav className="category-rail" aria-label="Browse by category">
        <ul className="container">
          <li><Link href={links.venues} aria-current={!filters.category ? 'page' : undefined} className="chip">All venues</Link></li>
          {VENUE_CATEGORIES.map((c) => (
            <li key={c}>
              <Link href={`${links.venues}?category=${c}`} className="chip" aria-current={filters.category === c ? 'page' : undefined}>{CATEGORY_LABELS[c]}</Link>
            </li>
          ))}
        </ul>
      </nav>

      {invalid && <p role="alert" className="container notice notice--error">Some search filters were not valid and were ignored.</p>}

      {results && (
        <section className="container section" aria-labelledby="results-heading">
          <header className="section__header">
            <p className="eyebrow">Search results</p>
            <h2 id="results-heading" className="section__title">
              {results.data.length} {results.data.length === 1 ? 'venue' : 'venues'}
              {filters.eventType ? ` for a ${EVENT_TYPE_LABELS[filters.eventType as keyof typeof EVENT_TYPE_LABELS].toLowerCase()}` : ''}
              {filters.location ? ` in “${filters.location}”` : ''}
            </h2>
            {filters.date && <p className="field-hint">Showing venues open on {filters.date}. Exact hours are checked when you schedule.</p>}
          </header>
          {results.data.length === 0 ? (
            <p className="empty">No venues match these filters yet. <Link href={links.venues}>Clear filters</Link></p>
          ) : (
            <div className="venue-grid stagger">{results.data.map((v, i) => <VenueCard key={v.id} venue={v} priority={i < 3} base={base} />)}</div>
          )}
        </section>
      )}

      {featured.data.length > 0 && (
        <section className="section section--stage" aria-labelledby="featured-heading">
          <div className="container section__header section__header--center">
            <p className="eyebrow eyebrow--light">Featured</p>
            <h2 id="featured-heading" className="section__title">Spaces worth the journey</h2>
          </div>
          <VenueCarousel venues={featured.data} base={base} />
        </section>
      )}

      {!searching && categories.length > 1 && (
        <Reveal className="container section" aria-labelledby="settings-heading">
          <header className="section__header">
            <p className="eyebrow">Browse by setting</p>
            <h2 id="settings-heading" className="section__title">Every kind of occasion, every kind of room</h2>
          </header>
          <ul className="category-tiles stagger">
            {categories.map(({ category, count, cover }) => (
              <li key={category} className="category-tile">
                <Link href={`${links.venues}?category=${category}`} className="category-tile__link">
                  {cover && <Picture src={cover.url} alt="" sizes="(max-width: 640px) 46vw, 300px" className="category-tile__image" />}
                  <span className="category-tile__label">
                    <span className="category-tile__name">{CATEGORY_LABELS[category]}</span>
                    <span className="category-tile__count">{count} {count === 1 ? 'venue' : 'venues'}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Reveal>
      )}

      {!searching && all.data.length > 0 && (
        <Reveal className="container section" aria-labelledby="collection-heading">
          <header className="section__header section__header--split">
            <div>
              <p className="eyebrow">The full collection</p>
              <h2 id="collection-heading" className="section__title">{all.data.length} remarkable {all.data.length === 1 ? 'space' : 'spaces'}</h2>
            </div>
          </header>
          <div className="venue-grid venue-grid--feature stagger">{all.data.map((v) => <VenueCard key={v.id} venue={v} base={base} />)}</div>
        </Reveal>
      )}

      {all.data.length === 0 && (
        <p className="container empty">No venues are published yet.</p>
      )}
    </>
  );
}
