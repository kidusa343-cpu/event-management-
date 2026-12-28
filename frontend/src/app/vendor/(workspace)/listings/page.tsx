import type { Metadata } from 'next';
import Link from 'next/link';
import type { ListingCard } from '@event-platform/shared';
import { CardPhoto, Empty, PageHead, StatusPill } from '@/components/vendor/Bits';
import { Icon } from '@/components/vendor/Icon';
import { ListingMenu } from '@/components/vendor/ListingActions';
import { LISTING_STATUS, categoryName, optionNoun, plural, vendorLinks } from '@/lib/business';
import { getListings, requireBusiness } from '@/lib/business-server';
import { formatRating } from '@/lib/format';
import { formatStartingPrice } from '@/lib/vendor-format';

export const metadata: Metadata = { title: 'Your listings' };

const GROUPS = [
  { status: 'PUBLISHED', title: 'Live on the marketplace', hint: 'Customers can find and book these now.' },
  { status: 'DRAFT', title: 'Drafts', hint: 'Only your business can see these.' },
  { status: 'SUSPENDED', title: 'Suspended by the platform', hint: 'Customers cannot see these.' },
] as const;

/** "3 vehicles · 5 photos", in the words of what it sells. */
function contents(l: ListingCard): string {
  const [one, many] = l.category === 'VENUES' ? ['space', 'spaces'] : optionNoun(l.category);
  return [l.optionCount > 0 || l.category !== 'VENUES' ? plural(l.optionCount, one, many) : null, plural(l.photoCount, 'photo')].filter(Boolean).join(' · ');
}

function Tile({ l, first }: { l: ListingCard; first: boolean }) {
  const status = LISTING_STATUS[l.status];
  return (
    <li className="vd-tilt" data-tilt="" data-testid={`listing-${l.id}`}>
      <article className="vd-card vd-listing" data-status={l.status}>
        <Link prefetch={false} href={vendorLinks.listing(l.id)} className="vd-listing__link">
          <span className="vd-card__media vd-card__media--tall">
            <CardPhoto image={l.coverImage} name={l.name} priority={first} sizes="(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 33vw" />
            <span className="vd-card__shade" aria-hidden="true" />
          </span>
          <span className="vd-card__badge"><StatusPill tone={status.tone}>{status.label}</StatusPill></span>
          <span className="vd-listing__price">{l.startingPrice ? formatStartingPrice(l.startingPrice, l.currency) : 'No price yet'}</span>
          <span className="vd-listing__text">
            <span className="vd-label">{categoryName(l.category)} · {l.city}</span>
            <span className="vd-card__title">{l.name}</span>
            <span className="vd-listing__facts">{contents(l)}</span>
            {l.status === 'DRAFT'
              ? <span className="vd-listing__next">{l.missing === 0 ? 'Ready to publish' : `${plural(l.missing, 'thing')} left before you can publish`}</span>
              : <span className="vd-listing__next">{l.upcomingBookings === 0 ? 'No bookings ahead' : `${plural(l.upcomingBookings, 'booking')} ahead`}{l.reviewCount > 0 ? ` · ★ ${formatRating(l.ratingAverage, l.reviewCount)}` : ''}</span>}
          </span>
        </Link>
        <div className="vd-card__actions">
          <Link prefetch={false} href={vendorLinks.listing(l.id)} className="button button--ghost button--small" aria-label={`${l.status === 'DRAFT' ? 'Finish' : 'Edit'} ${l.name}`}><Icon name="edit" />{l.status === 'DRAFT' ? 'Finish' : 'Edit'}</Link>
          <Link prefetch={false} href={vendorLinks.calendar(l.id)} className="button button--ghost button--small" aria-label={`Calendar of ${l.name}`}><Icon name="calendar" />Calendar</Link>
          <ListingMenu listing={{ id: l.id, name: l.name, kind: l.kind, slug: l.slug, status: l.status, missing: l.missing }} />
        </div>
      </article>
    </li>
  );
}

export default async function VendorListingsPage() {
  const { business, can } = await requireBusiness(vendorLinks.listings);
  const listings = await getListings(business.id);
  const groups = GROUPS.map((g) => ({ ...g, items: listings.filter((l) => l.status === g.status) })).filter((g) => g.items.length > 0);

  return (
    <div className="vd-page">
      <PageHead eyebrow="Listings" title="What you offer" lede={listings.length ? 'Open a listing to change its words, photos, prices or dates.' : undefined}>
        {can.edit && listings.length > 0 && <Link prefetch={false} href={vendorLinks.newListing} className="button button--primary"><Icon name="plus" />Add a listing</Link>}
      </PageHead>
      {listings.length === 0 && (
        <Empty icon="listings" title="Nothing listed yet" {...(can.edit ? { action: { href: vendorLinks.newListing, label: 'Add your first listing' } } : {})}>
          A listing is what customers find on the marketplace: a venue, a fleet, a menu, a service.
        </Empty>
      )}
      {groups.map((g, i) => (
        <section key={g.status} className="vd-block" aria-labelledby={`group-${g.status}`}>
          <header className="vd-section-head">
            <div>
              <h2 id={`group-${g.status}`} className="section__title section__title--small">{g.title}</h2>
              <p className="field-hint">{g.hint}</p>
            </div>
          </header>
          <ul className="vd-grid vd-grid--cards">{g.items.map((l, j) => <Tile key={l.id} l={l} first={i === 0 && j < 3} />)}</ul>
        </section>
      ))}
    </div>
  );
}
