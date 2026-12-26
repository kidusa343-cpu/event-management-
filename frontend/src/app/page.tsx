import Link from 'next/link';
import { redirect } from 'next/navigation';
import { HealthStatus } from '@/components/HealthStatus';
import { HeroSlideshow } from '@/components/HeroSlideshow';
import { Picture } from '@/components/Picture';
import { Reveal } from '@/components/Reveal';
import { getCurrentUser, searchVenues } from '@/lib/server-api';

const HERO_SLIDES = [
  { src: '/venues/grand-aurelia-ballroom/1.jpg', caption: 'Grand Aurelia Ballroom · Vienna' },
  { src: '/venues/skyline-lake-terrace/1.jpg', caption: 'Skyline Sea Terrace · Positano' },
  { src: '/venues/rosewood-garden-estate/1.jpg', caption: 'Rosewood Garden Estate · Cotswolds' },
  { src: '/venues/lumiere-hotel/1.jpg', caption: 'Lumière Hotel · Marrakech' },
  { src: '/venues/azure-cove-resort/1.jpg', caption: 'Azure Cove Resort · Bali' },
];

const STEPS = [
  { n: '01', title: 'Discover', body: 'Browse ballrooms, gardens, terraces and villas with real photography, capacities by arrangement and transparent pricing.' },
  { n: '02', title: 'Schedule', body: 'Choose your own date and exact hours. Availability and the full price are checked live before you ask.' },
  { n: '03', title: 'Plan', body: 'Once the venue confirms, your event workspace opens with the date, time and place already in it.' },
];

export default async function HomePage() {
  // After sign-in the marketplace is the first page.
  if (await getCurrentUser().catch(() => null)) redirect('/venues');
  const featured = await searchVenues({ featured: 'true', limit: '4' }).then((r) => r.data).catch(() => []);

  return (
    <>
      <section className="hero hero--landing" aria-labelledby="landing-title">
        <HeroSlideshow slides={HERO_SLIDES} label="background slideshow" />
        <div className="hero__content container">
          <p className="eyebrow eyebrow--light">Venues · Scheduling · Planning</p>
          <h1 id="landing-title" className="display display--hero">Event Platform</h1>
          <p className="hero__lede">Discover remarkable venues, choose your own date and hours, and plan every detail in one place.</p>
          <div className="hero__actions">
            <Link className="button button--primary button--arrow button--large" href="/venues">Explore venues</Link>
            <Link className="button button--glass button--large" href="/login">Sign in</Link>
          </div>
        </div>
        <p className="hero__scroll" aria-hidden="true"><span /></p>
      </section>

      <Reveal className="container section steps" aria-labelledby="steps-heading">
        <header className="section__header section__header--center">
          <p className="eyebrow">How it works</p>
          <h2 id="steps-heading" className="section__title">From first look to a secured date</h2>
        </header>
        <ol className="steps__list stagger">
          {STEPS.map((s) => (
            <li key={s.n} className="step">
              <span className="step__number" aria-hidden="true">{s.n}</span>
              <h3 className="step__title">{s.title}</h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
      </Reveal>

      {featured.length > 0 && (
        <Reveal className="section section--tinted" aria-labelledby="mosaic-heading">
          <div className="container">
            <header className="section__header section__header--split">
              <div>
                <p className="eyebrow">The collection</p>
                <h2 id="mosaic-heading" className="section__title">Spaces with a sense of occasion</h2>
              </div>
              <Link className="button button--ghost button--arrow" href="/venues">See all venues</Link>
            </header>
            <ul className="mosaic stagger">
              {featured.map((v, i) => (
                <li key={v.id} className={`mosaic__item mosaic__item--${i + 1}`}>
                  <Link href={`/venues/${v.slug}`} className="mosaic__link">
                    {v.coverImage && <Picture src={v.coverImage.url} alt={v.coverImage.alt} sizes="(max-width: 768px) 92vw, 50vw" className="mosaic__image" />}
                    <span className="mosaic__label">
                      <span className="mosaic__place">{v.city}, {v.country}</span>
                      <span className="mosaic__name">{v.name}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      )}

      <section className="container section status-panel" aria-labelledby="status-heading">
        <h2 id="status-heading" className="section__title section__title--small">System status</h2>
        <HealthStatus />
      </section>
    </>
  );
}
