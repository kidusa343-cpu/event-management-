import { z } from 'zod';
import { canonicalCity, canonicalCountry } from '../catalog/places.js';

/** The optional destination of a marketplace search: a country, and a city to narrow it down. */

const place = z.string().trim().min(1).max(100);

/** Put into every marketplace query; `inOnePlace` then writes the place the way listings do. */
export const destinationFields = { country: place.optional(), city: place.optional() };

export function inOnePlace<T extends { country?: string | undefined; city?: string | undefined }>(q: T): T {
  const country = q.country === undefined ? undefined : canonicalCountry(q.country);
  return {
    ...q,
    ...(country === undefined ? {} : { country }),
    ...(q.city === undefined ? {} : { city: canonicalCity(country, q.city) }),
  };
}

export const vendorCategoriesQuerySchema = z.object(destinationFields).strict().transform(inOnePlace);

/** A country with published listings, and the cities they are in. */
export const destinationSchema = z.object({ country: z.string(), cities: z.array(z.string()) });
export type Destination = z.infer<typeof destinationSchema>;
