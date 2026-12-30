import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { COUNTRY_CITIES, LISTING_COUNTRIES, VENDOR_CATEGORIES, isKnownFacetTag } from '@event-platform/shared';
import { describe, expect, it } from 'vitest';
import { INTERNATIONAL_VENDORS, INTERNATIONAL_VENUES, SAMPLE_VENDORS, SAMPLE_VENUES } from '../../src/seed/demo-international.js';
import { DEMO_VENDORS, optionSlug, vendorPhoto } from '../../src/seed/demo-vendors.js';
import { DEMO_VENUES, venuePhoto } from '../../src/seed/demo-venues.js';

const PUBLIC_DIR = resolve(import.meta.dirname, '..', '..', '..', 'frontend', 'public');
const onDisk = (url: string) => existsSync(resolve(PUBLIC_DIR, url.slice(1)));
const DESTINATIONS = ['Italy', 'France', 'Norway', 'Iceland'] as const;

describe('SEED-INT sample listings for international destinations', () => {
  it('covers every category in Italy, France, Norway and Iceland, with Milan and Paris to narrow down to', () => {
    for (const country of DESTINATIONS) {
      const vendors = INTERNATIONAL_VENDORS.filter((v) => v.country === country);
      expect(new Set(vendors.map((v) => v.category)), country).toEqual(new Set(VENDOR_CATEGORIES));
      expect(SAMPLE_VENUES.filter((v) => v.country === country).length, country).toBeGreaterThanOrEqual(2);
      // More than one city, so choosing one really narrows the results.
      expect(new Set(SAMPLE_VENUES.filter((v) => v.country === country).map((v) => v.city)).size, country).toBeGreaterThanOrEqual(2);
    }
    for (const city of ['Milan', 'Paris']) {
      expect(SAMPLE_VENUES.some((v) => v.city === city), city).toBe(true);
      expect(SAMPLE_VENDORS.filter((v) => v.city === city).length, city).toBeGreaterThanOrEqual(3);
    }
  });

  it('gives every listing a real place, its own currency and time zone, and photos that exist', () => {
    const slugs = [...SAMPLE_VENDORS, ...SAMPLE_VENUES].map((v) => v.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const v of [...INTERNATIONAL_VENDORS, ...INTERNATIONAL_VENUES]) {
      const country = LISTING_COUNTRIES.find((c) => c.name === v.country)!;
      expect(v, v.slug).toMatchObject({ timezone: country.timezone, currency: country.currency });
      expect(COUNTRY_CITIES[country.name], `${v.slug}: ${v.city}`).toContain(v.city);
    }
    for (const v of INTERNATIONAL_VENUES) v.images.forEach((_, i) => expect(onDisk(venuePhoto(v, i + 1)), `${v.slug} ${i + 1}`).toBe(true));
    for (const v of INTERNATIONAL_VENDORS) {
      v.images.forEach((alt, i) => expect([alt.length > 0, onDisk(vendorPhoto(v, i + 1))], `${v.slug} ${i + 1}`).toEqual([true, true]));
      expect(v.serviceAreas, v.slug).toContain(v.city);
      for (const tag of v.tags) expect(isKnownFacetTag(tag, v.category), `${v.slug} ${tag}`).toBe(true);
      expect(new Set(v.services.map(optionSlug)).size).toBe(v.services.length);
      for (const s of v.services) {
        expect(s.gallery ? s.gallery.length : s.photos!.length, `${v.slug}/${s.name}`).toBeGreaterThan(0);
        for (const n of s.photos ?? []) expect(v.images[n - 1], `${v.slug}/${s.name} photo ${n}`).toBeTruthy();
        for (const p of [...s.packages, ...(s.extras ?? [])]) expect(Number.isSafeInteger(p.priceMinor) && p.priceMinor > 0, `${v.slug}/${p.name}`).toBe(true);
      }
    }
  });

  it('says nothing about Ethiopia in listings of other countries, and nothing about being a demo', () => {
    for (const v of [...INTERNATIONAL_VENDORS, ...INTERNATIONAL_VENUES]) {
      expect(JSON.stringify(v), v.slug).not.toMatch(/ethio|addis|amharic|injera|habesha|\bbirr\b|safari|demo/i);
    }
  });

  it('leaves the usual recommendations first: the new listings are not featured', () => {
    expect([...INTERNATIONAL_VENDORS, ...INTERNATIONAL_VENUES].some((v) => v.featured)).toBe(false);
    expect(SAMPLE_VENDORS.slice(0, DEMO_VENDORS.length)).toEqual(DEMO_VENDORS);
    expect(SAMPLE_VENUES.slice(0, DEMO_VENUES.length)).toEqual(DEMO_VENUES);
  });
});
