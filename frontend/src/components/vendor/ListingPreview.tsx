import type { Listing, VendorListing, VenueListing } from '@event-platform/shared';
import { bookablePackages, startingPrice } from '@event-platform/shared';
import { VendorCard } from '@/components/VendorCard';
import { VenueCard } from '@/components/VenueCard';
import { workspaceMarketBase } from '@/lib/market-links';

/** The card's link leads nowhere here; with this base Next also does not preload a page that may not be public yet. */
const NOWHERE = workspaceMarketBase('preview');

const vendorSummary = (l: VendorListing) => ({
  id: l.id,
  slug: l.slug,
  name: l.name || 'Your listing',
  category: l.category,
  tagline: l.tagline,
  city: l.city,
  country: l.country,
  serviceAreas: l.serviceAreas,
  verification: 'UNVERIFIED' as const,
  isDemo: false,
  featured: false,
  coverImage: l.images[0] ?? l.options.find((o) => o.images[0])?.images[0] ?? null,
  currency: l.currency,
  startingPrice: startingPrice(bookablePackages(l.category, l.options.filter((o) => o.active).flatMap((o) => o.packages))),
  ratingAverage: null,
  reviewCount: 0,
  maxCapacity: l.maxCapacity,
  tags: l.tags,
  highlights: [],
});
const venueSummary = (l: VenueListing) => ({
  id: l.id,
  slug: l.slug,
  name: l.name || 'Your venue',
  tagline: l.tagline,
  city: l.city,
  country: l.country,
  category: l.venueCategory,
  setting: l.setting,
  coverImage: l.images[0] ?? null,
  maxCapacity: l.maxCapacity ?? 1,
  hourlyRateMinor: l.hourlyRateMinor,
  currency: l.currency,
  ratingAverage: null,
  reviewCount: 0,
  featured: false,
  isDemo: false,
});

/** The marketplace's own card, so what the vendor sees here is what customers will see. */
export function ListingPreview({ listing }: { listing: Listing }) {
  return (
    <div className="vd-preview" inert>
      {listing.kind === 'VENUE' ? <VenueCard venue={venueSummary(listing)} base={NOWHERE} /> : <VendorCard vendor={vendorSummary(listing)} base={NOWHERE} />}
    </div>
  );
}
