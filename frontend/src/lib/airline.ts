import { AIRLINE, FLIGHT_COUNTRIES, type FlightService } from '@event-platform/shared';
import type { ShowcaseItem } from '@/components/ShowcaseCarousel';
import type { DestinationValue } from './destination';
import { formatRating } from './format';
import { marketLinks } from './market-links';

/**
 * The one airline, as the marketplace shows a vendor. It is no row in `vendors`: nobody edits, reviews or copies it.
 * It is listed everywhere and always; only searching and booking its flights waits until it is connected (`FlightService`).
 */
export const AIRLINE_VENDOR = {
  name: AIRLINE,
  country: 'Ethiopia',
  city: 'Addis Ababa',
  eyebrow: 'Flights · Addis Ababa',
  tagline: 'Flights for you and your guests, planned with the rest of your event',
  /** What is true today: nobody has verified it here, and nobody has reviewed it. */
  verification: 'UNVERIFIED',
  rating: formatRating(null, 0),
  coverage: `Flights to ${FLIGHT_COUNTRIES.length} countries`,
  /** A plane, any plane: no airline's name or logo. CC0, see public/vendors/CREDITS.md. */
  cover: { url: '/vendors/ethiopian-airlines/1.jpg', alt: 'A passenger plane seen from below in a blue sky', credit: null },
} as const;

/** Stands where other vendors show their starting price: a fare depends on the trip, and a made-up one is never advertised. */
export function airlinePriceNote(service: FlightService | null): string {
  if (!service?.available) return 'Booking not available yet';
  return service.sample ? 'Sample flights for testing' : 'Fares by route and date';
}

export const isAirlineHome = ({ country, city }: DestinationValue) =>
  country === AIRLINE_VENDOR.country && (!city || city === AIRLINE_VENDOR.city);

/** The airline as a card of the 3D showcase carousel, like `vendorShowcaseItem`. */
export function airlineShowcaseItem(service: FlightService | null, base = ''): ShowcaseItem {
  return {
    id: 'ethiopian-airlines',
    href: marketLinks(base).flights,
    name: AIRLINE_VENDOR.name,
    image: AIRLINE_VENDOR.cover,
    country: AIRLINE_VENDOR.country,
    eyebrow: AIRLINE_VENDOR.eyebrow,
    tagline: AIRLINE_VENDOR.tagline,
    meta: airlinePriceNote(service),
    cta: 'View vendor',
  };
}
