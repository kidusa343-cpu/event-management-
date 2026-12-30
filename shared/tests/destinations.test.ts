import { describe, expect, it } from 'vitest';
import {
  COUNTRY_CITIES,
  LISTING_COUNTRIES,
  ROUTES,
  canonicalCity,
  canonicalCountry,
  createListingSchema,
  destinationSchema,
  updateVendorListingSchema,
  updateVenueListingSchema,
  vendorCategoriesQuerySchema,
  vendorSearchQuerySchema,
  venueSearchQuerySchema,
} from '../src/index.js';

describe('DST-01 countries and cities a listing can be in', () => {
  it('offers the example destinations with their time zone, currency and cities', () => {
    const country = (name: string) => LISTING_COUNTRIES.find((c) => c.name === name);
    expect(country('Italy')).toMatchObject({ timezone: 'Europe/Rome', currency: 'EUR' });
    expect(country('France')).toMatchObject({ timezone: 'Europe/Paris', currency: 'EUR' });
    expect(country('Norway')).toMatchObject({ timezone: 'Europe/Oslo', currency: 'NOK' });
    // Króna has no smaller unit, and every amount here has two decimals: Iceland is priced in euro.
    expect(country('Iceland')).toMatchObject({ timezone: 'Atlantic/Reykjavik', currency: 'EUR' });
    expect(COUNTRY_CITIES['Italy']).toEqual(expect.arrayContaining(['Milan', 'Rome', 'Florence', 'Venice']));
    expect(COUNTRY_CITIES['France']).toContain('Paris');
    expect(COUNTRY_CITIES['Norway']).toContain('Oslo');
    expect(COUNTRY_CITIES['Iceland']).toContain('Reykjavik');
  });

  it('suggests cities for every country, each once', () => {
    for (const { name } of LISTING_COUNTRIES) {
      const cities = COUNTRY_CITIES[name];
      expect([name, cities.length > 0]).toEqual([name, true]);
      expect([name, new Set(cities).size]).toEqual([name, cities.length]);
    }
  });

  it('writes a place one way, however it was typed, so a filter finds every listing there', () => {
    expect(canonicalCountry('  italy ')).toBe('Italy');
    expect(canonicalCity('Italy', 'milano')).toBe('Milan');
    expect(canonicalCity('Italy', ' MILAN ')).toBe('Milan');
    expect(canonicalCity('Iceland', 'Reykjavík')).toBe('Reykjavik');
    expect(canonicalCity('Norway', 'tromso')).toBe('Tromsø');
    expect(canonicalCity('Ethiopia', 'addis')).toBe('Addis Ababa');
    // A place that is not suggested stays as written, only tidied.
    expect(canonicalCity('Italy', '  Castel   Gandolfo ')).toBe('Castel Gandolfo');
    expect(canonicalCountry('Atlantis')).toBe('Atlantis');
    // The same word is only another name where it is one.
    expect(canonicalCity('United States', 'Milano')).toBe('Milano');
  });
});

describe('DST-02 the destination filter', () => {
  it('is optional for venues and every vendor category, and is written one way', () => {
    expect(venueSearchQuerySchema.parse({})).not.toHaveProperty('country');
    expect(venueSearchQuerySchema.parse({ country: 'italy', city: 'Milano' })).toMatchObject({ country: 'Italy', city: 'Milan' });
    expect(vendorSearchQuerySchema.parse({ category: 'FOOD_CATERING', country: 'Italy' })).toMatchObject({ country: 'Italy' });
    expect(vendorCategoriesQuerySchema.parse({ country: 'France', city: 'paris' })).toEqual({ country: 'France', city: 'Paris' });
    expect(vendorCategoriesQuerySchema.parse({})).toEqual({});
  });

  it('refuses blank and over-long places', () => {
    for (const schema of [venueSearchQuerySchema, vendorSearchQuerySchema, vendorCategoriesQuerySchema]) {
      expect(schema.safeParse({ country: ' ' }).success).toBe(false);
      expect(schema.safeParse({ country: 'Italy', city: 'x'.repeat(101) }).success).toBe(false);
    }
  });

  it('describes the destinations on offer', () => {
    expect(ROUTES.destinations).toBe('/destinations');
    expect(destinationSchema.parse({ country: 'Italy', cities: ['Milan', 'Rome'] })).toEqual({ country: 'Italy', cities: ['Milan', 'Rome'] });
  });
});

describe('DST-03 vendors say where they work', () => {
  const draft = { category: 'FOOD_CATERING', name: 'Tavola', city: 'Milan', country: 'Italy', timezone: 'Europe/Rome', currency: 'EUR' };

  it('a listing needs a city and a country from the list', () => {
    expect(createListingSchema.safeParse(draft).success).toBe(true);
    expect(createListingSchema.safeParse({ ...draft, city: ' ' }).success).toBe(false);
    for (const country of ['', 'Atlantis', 'italia']) {
      const r = createListingSchema.safeParse({ ...draft, country });
      expect([country, r.success]).toEqual([country, false]);
      expect(r.error?.issues[0]).toMatchObject({ path: ['country'], message: 'Choose the country from the list.' });
    }
  });

  it('and so does every later change of it', () => {
    for (const schema of [updateVendorListingSchema, updateVenueListingSchema]) {
      expect(schema.safeParse({ country: 'Norway', city: 'Oslo' }).success).toBe(true);
      expect(schema.safeParse({ country: 'Atlantis' }).success).toBe(false);
      expect(schema.safeParse({ city: '' }).success).toBe(false);
    }
  });
});
