import { MarketLink as Link } from '@/components/market/MarketLink';
import { DestinationFilter } from '@/components/DestinationFilter';
import { HeroSlideshow } from '@/components/HeroSlideshow';
import { Picture } from '@/components/Picture';
import { Reveal } from '@/components/Reveal';
import { ShowcaseCarousel } from '@/components/ShowcaseCarousel';
import { AIRLINE_VENDOR, airlineShowcaseItem, isAirlineHome } from '@/lib/airline';
import { destinationLabel, readDestination, withDestination } from '@/lib/destination';
import { getDestinations, getFlightService, getVendorCategories, searchVendors, searchVenues } from '@/lib/server-api';
import { vendorShowcaseItem } from '@/lib/vendor-items';
import { marketLinks } from '@/lib/market-links';
import { exploreEntries } from '@/lib/vendors';

/**
 * The ten categories as photo tiles. On the public marketplace they follow a cinematic hero; inside
 * an event (`base` set) they come first, so planning starts with one click. A destination is optional:
 * with one, the tiles count and open what it has. The one airline has a tile of its own beside the venues.
 */
export async function ExploreHome({ base = '', eventName, params = {} }: { base?: string; eventName?: string; params?: Record<string, string | string[] | undefined> }) {
  const links = marketLinks(base);
  const destinations = await getDestinations();
  const destination = readDestination(params, destinations);
  const place = destinationLabel(destination);
  const [everywhere, there, featured, venues, airline] = await Promise.all([
    getVendorCategories(),
    place ? getVendorCategories(destination) : null,
    searchVendors(place ? { ...destination, limit: '24' } : { featured: 'true', limit: '24' }),
    searchVenues({ featured: 'true', limit: '1' }),
    getFlightService(),
  ]);
  const usualCover = new Map(everywhere.map((c) => [c.category, c.coverImage]));
  const flights = airline?.available ? airline : null;
  // Where it is at home the airline counts among the transportation vendors, as on their page.
  const listsAirline = !!flights && (!place || isAirlineHome(destination));
  const categories = (there ?? everywhere).map((c) => ({ ...c, vendorCount: c.vendorCount + (listsAirline && c.category === 'TRANSPORTATION' ? 1 : 0), coverImage: c.coverImage ?? usualCover.get(c.category) ?? null }));
  const byCategory = new Map(categories.map((c) => [c.category, c]));
  const venueCover = venues.data[0]?.coverImage ?? null;
  const tiles = exploreEntries(base).map((e) => {
    const overview = e.key === 'VENUES' ? null : byCategory.get(e.key);
    return { ...e, href: withDestination(e.href, destination), cover: e.key === 'VENUES' ? venueCover : overview?.coverImage ?? null, note: overview ? `${overview.vendorCount} ${overview.vendorCount === 1 ? 'vendor' : 'vendors'}` : null };
  });
  const slides = tiles.filter((t) => t.cover).slice(0, 6).map((t) => ({ src: t.cover!.url, caption: t.label }));
  const vendorTotal = categories.reduce((n, c) => n + c.vendorCount, 0);

  const gridTiles = flights
    ? [tiles[0]!, { key: 'AIRLINE' as const, label: AIRLINE_VENDOR.name, href: links.flights, blurb: 'Flights for you and your guests', cover: AIRLINE_VENDOR.cover, note: '1 vendor' }, ...tiles.slice(1)]
    : tiles;
  const showcase = [
    ...(flights && listsAirline ? [airlineShowcaseItem(flights, base)] : []),
    ...featured.data.map((f) => vendorShowcaseItem(f, base)),
  ];
  const filter = <DestinationFilter key={place} destinations={destinations} value={destination} action={links.explore} />;
  const grid = (
    <ul className="explore-tiles stagger" data-airline={flights ? true : undefined} data-testid="explore-categories">
      {gridTiles.map((t, i) => (
        <li key={t.key} className="explore-tile" data-feature={i === 0 || undefined} data-bright={t.key === 'AIRLINE' || undefined}>
          <Link href={t.href} {...(links.inWorkspace ? { prefetch: false } : {})} className="explore-tile__link">
            {t.cover && (
              <Picture src={t.cover.url} alt="" priority={i < 4} className="explore-tile__image"
                sizes={i === 0 ? '(max-width: 640px) 92vw, 50vw' : '(max-width: 640px) 46vw, 25vw'} />
            )}
            <span className="explore-tile__label">
              <span className="explore-tile__name">{t.label}</span>
              <span className="explore-tile__blurb">{t.blurb}</span>
              {t.note && <span className="explore-tile__count">{t.note}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );

  if (links.inWorkspace) {
    return (
      <>
        <section className="container section explore-start" aria-labelledby="categories">
          <header className="section__header section__header--split">
            <div>
              <p className="eyebrow">Explore for {eventName}</p>
              <h1 id="categories" className="section__title">What would you like to plan?</h1>
            </div>
            <p className="section__lede">Open a category, choose the exact option and add it to My Choices or Maybe — you stay right here in your event.</p>
          </header>
          {filter}
          {grid}
        </section>
        {showcase.length > 0 && (
          <section className="section section--stage" aria-labelledby="featured-vendors-heading">
            <div className="container section__header section__header--center">
              <p className="eyebrow eyebrow--light">Featured vendors</p>
              <h2 id="featured-vendors-heading" className="section__title">The people behind remarkable days</h2>
            </div>
            <ShowcaseCarousel items={showcase} label="Featured vendors" />
          </section>
        )}
      </>
    );
  }

  return (
    <>
      <section className="hero hero--marketplace" aria-labelledby="explore-title">
        <HeroSlideshow slides={slides} controls={false} />
        <div className="hero__content container">
          <p className="eyebrow eyebrow--light">Explore</p>
          <h1 id="explore-title" className="display display--hero">Everything your event needs, in one place</h1>
          <p className="hero__lede">
            Start with the room, then find the food, the cars, the flowers, the music and the people who make the day.
            Browse freely: no event or venue needed.
          </p>
          <div className="hero__actions">
            <a className="button button--light button--arrow" href="#categories">Browse categories</a>
          </div>
        </div>
      </section>

      <Reveal className="container section" aria-labelledby="categories">
        <header className="section__header section__header--split">
          <div>
            <p className="eyebrow">{flights ? 'Eleven' : 'Ten'} ways to plan</p>
            <h2 id="categories" className="section__title">Choose where to begin</h2>
          </div>
          {vendorTotal > 0 && <p className="section__lede">{vendorTotal} {vendorTotal === 1 ? 'vendor' : 'vendors'}{place ? ` in ${place}` : ''} across nine categories, plus the venue collection.</p>}
        </header>
        {filter}
        {grid}
      </Reveal>

      {showcase.length > 0 && (
        <section className="section section--stage" aria-labelledby="featured-vendors-heading">
          <div className="container section__header section__header--center">
            <p className="eyebrow eyebrow--light">Featured vendors</p>
            <h2 id="featured-vendors-heading" className="section__title">The people behind remarkable days</h2>
          </div>
          <ShowcaseCarousel items={showcase} label="Featured vendors" />
        </section>
      )}

      <Reveal className="container section steps" aria-labelledby="pricing-heading">
        <header className="section__header section__header--center">
          <p className="eyebrow">Clear pricing</p>
          <h2 id="pricing-heading" className="section__title">How vendor pricing works</h2>
        </header>
        <ol className="steps__list stagger">
          <li className="step">
            <span className="step__number" aria-hidden="true">01</span>
            <h3 className="step__title">Pick a package</h3>
            <p>Caterers price by guest count, drivers by vehicle and trip, decorators by Basic, Standard or Premium, rentals per item or per day.</p>
          </li>
          <li className="step">
            <span className="step__number" aria-hidden="true">02</span>
            <h3 className="step__title">See what is included</h3>
            <p>Every package lists what it includes, and every add-on shows what it costs, before you commit to anything.</p>
          </li>
          <li className="step">
            <span className="step__number" aria-hidden="true">03</span>
            <h3 className="step__title">Get an honest estimate</h3>
            <p>Set the quantities and extras you need and the estimate adds up line by line, with no hidden fees.</p>
          </li>
        </ol>
      </Reveal>
    </>
  );
}
