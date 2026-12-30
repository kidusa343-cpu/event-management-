import { canonicalCity, canonicalCountry, type Destination } from '@event-platform/shared';

/** The optional destination of a marketplace page (`?country=Italy&city=Milan`): kept while browsing on, never required. */
export interface DestinationValue {
  country?: string;
  city?: string;
}

const MAX = 100;

export function readDestination(params: Record<string, string | string[] | undefined>, destinations: readonly Destination[]): DestinationValue {
  const text = (key: string) => {
    const v = params[key];
    return typeof v === 'string' && v.trim() !== '' && v.trim().length <= MAX ? v.trim() : undefined;
  };
  const [wantedCountry, wantedCity] = [text('country'), text('city')];
  const country = wantedCountry && canonicalCountry(wantedCountry);
  const city = wantedCity && canonicalCity(country || undefined, wantedCity);
  // Without JavaScript the previous country's city is still selected when another country is sent.
  const elsewhere = city && country && !destinations.some((d) => d.country === country && d.cities.includes(city)) && destinations.some((d) => d.country !== country && d.cities.includes(city));
  return { ...(country ? { country } : {}), ...(city && !elsewhere ? { city } : {}) };
}

/** "Milan, Italy", "Italy", or null for anywhere. */
export const destinationLabel = ({ country, city }: DestinationValue): string | null => [city, country].filter(Boolean).join(', ') || null;

export function withDestination(href: string, { country, city }: DestinationValue): string {
  const query = new URLSearchParams({ ...(country ? { country } : {}), ...(city ? { city } : {}) }).toString();
  return query ? `${href}${href.includes('?') ? '&' : '?'}${query}` : href;
}
