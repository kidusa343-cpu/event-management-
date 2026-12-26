import { describe, expect, it } from 'vitest';
import {
  PRICE_UNIT_DIMENSIONS,
  VENDOR_CATEGORIES,
  VENDOR_CATEGORY_INFO,
  VendorSelectionError,
  estimateVendorSelection,
  startingPrice,
  vendorCategoryFromSlug,
  optionAvailability,
  vendorDateStatus,
  vendorDetailSchema,
  vendorOptionNoun,
  vendorSearchQuerySchema,
  type PricedPackage,
  type PricedExtra,
} from '../src/index.js';

describe('EXP-CAT vendor category catalogue', () => {
  it('EXP-CAT-01 lists the nine vendor categories with unique URL slugs that round-trip', () => {
    expect(VENDOR_CATEGORIES).toEqual([
      'FOOD_CATERING',
      'TRANSPORTATION',
      'DECORATION_SETUP',
      'PHOTOGRAPHY_MEDIA',
      'RENTALS_EQUIPMENT',
      'ACCOMMODATION',
      'ENTERTAINMENT',
      'ACTIVITIES_EXPERIENCES',
      'OTHER_SERVICES',
    ]);
    const slugs = VENDOR_CATEGORIES.map((c) => VENDOR_CATEGORY_INFO[c].slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const c of VENDOR_CATEGORIES) {
      expect(VENDOR_CATEGORY_INFO[c].slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(vendorCategoryFromSlug(VENDOR_CATEGORY_INFO[c].slug)).toBe(c);
    }
    expect(VENDOR_CATEGORY_INFO.FOOD_CATERING.label).toBe('Food & Catering');
    // Venues are their own marketplace, not a vendor category.
    expect(vendorCategoryFromSlug('venues')).toBeUndefined();
    expect(vendorCategoryFromSlug('__proto__')).toBeUndefined();
  });

  it('EXP-CAT-02 every category has well-formed filter facets with unique keys and values', () => {
    for (const c of VENDOR_CATEGORIES) {
      const { facets } = VENDOR_CATEGORY_INFO[c];
      expect(facets.length).toBeGreaterThan(0);
      expect(new Set(facets.map((f) => f.key)).size).toBe(facets.length);
      for (const f of facets) {
        expect(f.key).toMatch(/^[a-z]+(-[a-z]+)*$/);
        expect(new Set(f.options.map((o) => o.value)).size).toBe(f.options.length);
        for (const o of f.options) expect(o.value).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      }
    }
    expect(VENDOR_CATEGORY_INFO.TRANSPORTATION.capacityLabel).toBe('Passengers');
    expect(VENDOR_CATEGORY_INFO.PHOTOGRAPHY_MEDIA.capacityLabel).toBeNull();
  });
});

describe('EXP-SRCH vendor search query validation', () => {
  it('EXP-SRCH-01 parses filters, splits facet tags and applies defaults', () => {
    const q = vendorSearchQuerySchema.parse({
      category: 'FOOD_CATERING',
      location: '  Addis Ababa ',
      date: '2027-03-06',
      guests: '120',
      tags: 'cuisine:ethiopian,dietary:fasting',
    });
    expect(q).toEqual({
      category: 'FOOD_CATERING',
      location: 'Addis Ababa',
      date: '2027-03-06',
      guests: 120,
      tags: ['cuisine:ethiopian', 'dietary:fasting'],
      sort: 'recommended',
      limit: 12,
    });
    expect(vendorSearchQuerySchema.parse({ sort: 'price', featured: 'true' })).toMatchObject({ sort: 'price', featured: true });
  });

  it('EXP-SRCH-02 rejects unknown parameters, malformed or foreign facet tags, and impossible dates', () => {
    const bad = [
      { colour: 'red' },
      { category: 'VENUES' },
      { tags: 'cuisine' },
      { tags: "cuisine:ethiopian'--" },
      { category: 'TRANSPORTATION', tags: 'cuisine:ethiopian' }, // facet of another category
      { tags: 'nonsense:value' },
      { tags: Array.from({ length: 11 }, (_, i) => `x:${i}`).join(',') },
      { date: '2027-02-30' },
      { guests: '0' },
      { limit: '51' },
      { sort: 'cheapest' },
    ];
    for (const input of bad) expect(vendorSearchQuerySchema.safeParse(input).success, JSON.stringify(input)).toBe(false);
    // Without a category, a tag is accepted when it belongs to any category.
    expect(vendorSearchQuerySchema.safeParse({ tags: 'vehicle:coach' }).success).toBe(true);
  });
});

const tier = (name: string, priceMinor: number, capacity: number): PricedPackage => ({
  id: name,
  name,
  priceMinor,
  unit: 'PER_EVENT',
  minQuantity: 1,
  maxQuantity: null,
  capacity,
});

describe('EXP-PRC package pricing (integer minor units)', () => {
  it('EXP-PRC-01 a catering guest tier is a fixed price for the event; extras add per guest', () => {
    const extras: PricedExtra[] = [{ id: 'g', name: 'Additional guest', priceMinor: 60_000, unit: 'PER_PERSON', maxQuantity: 100 }];
    const e = estimateVendorSelection('ETB', tier('100 guests', 6_500_000, 100), extras, { extras: [{ id: 'g', quantity: 10 }] });
    expect(e).toEqual({
      currency: 'ETB',
      lines: [
        { label: '100 guests', detail: null, amountMinor: 6_500_000 },
        { label: 'Additional guest', detail: '10 × guests', amountMinor: 600_000 },
      ],
      totalMinor: 7_100_000,
    });
  });

  it('EXP-PRC-02 two-dimensional units multiply (items × days, rooms × nights)', () => {
    const chairs: PricedPackage = { id: 'c', name: 'Chiavari chair', priceMinor: 15_000, unit: 'PER_ITEM_PER_DAY', minQuantity: 10, maxQuantity: 400, capacity: null };
    expect(estimateVendorSelection('ETB', chairs, [], { quantities: { items: 100, days: 2 } }).totalMinor).toBe(3_000_000);
    expect(estimateVendorSelection('ETB', chairs, [], { quantities: { items: 100, days: 2 } }).lines[0]!.detail).toBe('100 items × 2 days');
    const room: PricedPackage = { id: 'r', name: 'Deluxe room', priceMinor: 900_000, unit: 'PER_ROOM_PER_NIGHT', minQuantity: 1, maxQuantity: 40, capacity: 2 };
    expect(estimateVendorSelection('ETB', room, [], { quantities: { rooms: 3, nights: 2 } }).totalMinor).toBe(5_400_000);
  });

  it('EXP-PRC-03 missing quantities default to the minimum; one-off extras always count once', () => {
    const hourly: PricedPackage = { id: 'h', name: 'Photography', priceMinor: 450_000, unit: 'PER_HOUR', minQuantity: 4, maxQuantity: 12, capacity: null };
    const album: PricedExtra = { id: 'a', name: 'Printed album', priceMinor: 1_200_000, unit: 'PER_EVENT', maxQuantity: null };
    const e = estimateVendorSelection('ETB', hourly, [album], { extras: [{ id: 'a', quantity: 3 }] });
    expect(e.lines).toEqual([
      { label: 'Photography', detail: '4 hours', amountMinor: 1_800_000 },
      { label: 'Printed album', detail: null, amountMinor: 1_200_000 },
    ]);
    expect(e.totalMinor).toBe(3_000_000);
  });

  it('EXP-PRC-04 rejects quantities outside the package limits and unknown extras', () => {
    const trip: PricedPackage = { id: 't', name: 'Airport transfer', priceMinor: 350_000, unit: 'PER_TRIP', minQuantity: 1, maxQuantity: 6, capacity: 4 };
    const err = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        expect(e).toBeInstanceOf(VendorSelectionError);
        return (e as VendorSelectionError).code;
      }
      throw new Error('expected a VendorSelectionError');
    };
    expect(err(() => estimateVendorSelection('ETB', trip, [], { quantities: { trips: 7 } }))).toBe('QUANTITY_ABOVE_MAX');
    expect(err(() => estimateVendorSelection('ETB', trip, [], { quantities: { trips: 0 } }))).toBe('QUANTITY_BELOW_MIN');
    expect(err(() => estimateVendorSelection('ETB', trip, [], { quantities: { trips: 1.5 } }))).toBe('INVALID_QUANTITY');
    expect(err(() => estimateVendorSelection('ETB', trip, [], { extras: [{ id: 'nope', quantity: 1 }] }))).toBe('UNKNOWN_EXTRA');
    const extra: PricedExtra = { id: 'w', name: 'Waiting hour', priceMinor: 50_000, unit: 'PER_HOUR', maxQuantity: 5 };
    expect(err(() => estimateVendorSelection('ETB', trip, [extra], { extras: [{ id: 'w', quantity: 6 }] }))).toBe('QUANTITY_ABOVE_MAX');
    expect(err(() => estimateVendorSelection('ETB', trip, [extra], { extras: [{ id: 'w', quantity: 0 }] }))).toBe('QUANTITY_BELOW_MIN');
    // A second dimension (days, nights) is capped too.
    const tent: PricedPackage = { id: 'm', name: 'Marquee', priceMinor: 1, unit: 'PER_ITEM_PER_DAY', minQuantity: 1, maxQuantity: 2, capacity: null };
    expect(err(() => estimateVendorSelection('ETB', tent, [], { quantities: { items: 1, days: 31 } }))).toBe('QUANTITY_ABOVE_MAX');
  });

  it('EXP-PRC-05 every unit declares its dimensions', () => {
    expect(PRICE_UNIT_DIMENSIONS).toEqual({
      PER_EVENT: [],
      PER_PERSON: ['guests'],
      PER_HOUR: ['hours'],
      PER_DAY: ['days'],
      PER_ITEM: ['items'],
      PER_ITEM_PER_DAY: ['items', 'days'],
      PER_TRIP: ['trips'],
      PER_ROOM_PER_NIGHT: ['rooms', 'nights'],
    });
  });

  it('EXP-PRC-06 the starting price is the cheapest package (with its unit); none without packages', () => {
    expect(startingPrice([tier('200', 12_000_000, 200), tier('50', 3_500_000, 50), tier('100', 6_500_000, 100)])).toEqual({
      amountMinor: 3_500_000,
      unit: 'PER_EVENT',
    });
    expect(startingPrice([])).toBeNull();
  });
});

describe('EXP-AVL vendor date availability', () => {
  const availability = { workingDays: [1, 2, 3, 4, 5, 6], leadTimeDays: 7, unavailableDates: ['2027-03-13'], today: '2027-03-01' };
  it('EXP-AVL-01 classifies dates: past, inside lead time, closed weekday, booked, available', () => {
    expect(vendorDateStatus(availability, '2027-02-28')).toBe('PAST');
    expect(vendorDateStatus(availability, '2027-03-05')).toBe('TOO_SOON'); // < today + 7 days
    expect(vendorDateStatus(availability, '2027-03-14')).toBe('CLOSED'); // Sunday
    expect(vendorDateStatus(availability, '2027-03-13')).toBe('BOOKED');
    expect(vendorDateStatus(availability, '2027-03-08')).toBe('AVAILABLE'); // exactly today + 7
  });
});

describe('EXP-DET vendor detail contract', () => {
  it('EXP-DET-01 accepts a complete vendor and refuses prices that are not integer minor units', () => {
    const vendor = {
      id: '7f1c4a5e-1b2c-4d3e-8f90-123456789abc',
      slug: 'saba-table-catering',
      name: 'Saba Table Catering',
      category: 'FOOD_CATERING',
      tagline: 'Generous feasts',
      city: 'Addis Ababa',
      region: 'Addis Ababa',
      country: 'Ethiopia',
      timezone: 'Africa/Addis_Ababa',
      serviceAreas: ['Addis Ababa'],
      verification: 'UNVERIFIED',
      isDemo: true,
      featured: true,
      coverImage: { url: '/vendors/saba-table-catering/1.jpg', alt: 'Buffet', credit: null },
      currency: 'ETB',
      startingPrice: { amountMinor: 3_500_000, unit: 'PER_EVENT' },
      ratingAverage: 4.7,
      reviewCount: 3,
      maxCapacity: 400,
      tags: ['cuisine:ethiopian'],
      highlights: [{ slug: 'wedding-feast', name: 'Wedding feast', image: null, startingPrice: null }],
      description: 'Long description',
      images: [],
      features: ['Tasting session'],
      policies: ['30% deposit'],
      cancellationPolicy: 'Free up to 30 days before',
      services: [
        {
          id: '7f1c4a5e-1b2c-4d3e-8f90-123456789abd',
          slug: 'wedding-feast',
          name: 'Wedding feast',
          subtitle: 'Buffet menu',
          description: 'Buffet',
          pricingModel: 'GUEST_TIERS',
          image: null,
          images: [],
          capacity: 400,
          features: ['Coffee ceremony'],
          unavailableDates: [],
          specs: [{ label: 'Style', value: 'Buffet' }],
          packages: [
            {
              id: '7f1c4a5e-1b2c-4d3e-8f90-123456789abe',
              name: '50 guests',
              description: '',
              priceMinor: 3_500_000,
              unit: 'PER_EVENT',
              capacity: 50,
              minQuantity: 1,
              maxQuantity: null,
              includes: ['Service staff'],
            },
          ],
          extras: [],
        },
      ],
      reviews: [],
      availability: { timezone: 'Africa/Addis_Ababa', today: '2027-03-01', workingDays: [1, 2], leadTimeDays: 7, unavailableDates: [] },
    };
    expect(vendorDetailSchema.parse(vendor).services[0]!.packages[0]!.priceMinor).toBe(3_500_000);
    const fractional = structuredClone(vendor);
    fractional.services[0]!.packages[0]!.priceMinor = 35_000.5;
    expect(vendorDetailSchema.safeParse(fractional).success).toBe(false);
  });

  it('EXP-DET-02 every option carries a URL slug, a photo gallery, capacity, features and its own booked dates', () => {
    const base = vendorDetailSchema.shape.services.element;
    const option = {
      id: '7f1c4a5e-1b2c-4d3e-8f90-123456789abd',
      slug: 'rolls-royce-wraith',
      name: 'Rolls-Royce Wraith',
      subtitle: 'Two-door grand tourer',
      description: 'A chauffeured coupé',
      pricingModel: 'VEHICLE_HIRE',
      image: { url: '/vendors/m/options/rolls-royce-wraith/1.jpg', alt: 'Front', credit: 'Photo: A, CC BY-SA 3.0' },
      images: [
        { url: '/vendors/m/options/rolls-royce-wraith/1.jpg', alt: 'Front', credit: 'Photo: A, CC BY-SA 3.0' },
        { url: '/vendors/m/options/rolls-royce-wraith/2.jpg', alt: 'Rear', credit: null },
      ],
      capacity: 3,
      features: ['Starlight headliner'],
      unavailableDates: ['2027-03-13'],
      specs: [{ label: 'Luggage', value: '2 suitcases' }],
      packages: [],
      extras: [],
    };
    expect(base.parse(option).images).toHaveLength(2);
    for (const slug of ['', 'Rolls Royce', 'rolls_royce', '-wraith', 'a'.repeat(81)]) {
      expect(base.safeParse({ ...option, slug }).success, slug).toBe(false);
    }
    expect(base.safeParse({ ...option, capacity: 0 }).success).toBe(false);
    expect(base.safeParse({ ...option, unavailableDates: ['2027-02-30'] }).success).toBe(false);
  });
});

describe('EXP-OPT vendor options', () => {
  it('EXP-OPT-01 each category names its options (vehicles, menus, packages, rooms, …)', () => {
    expect(vendorOptionNoun('TRANSPORTATION', 1)).toBe('vehicle');
    expect(vendorOptionNoun('TRANSPORTATION', 3)).toBe('vehicles');
    expect(vendorOptionNoun('FOOD_CATERING', 2)).toBe('menus');
    expect(vendorOptionNoun('ACCOMMODATION', 2)).toBe('rooms');
    for (const c of VENDOR_CATEGORIES) {
      expect(vendorOptionNoun(c, 1)).toMatch(/^[a-z ]+$/);
      expect(vendorOptionNoun(c, 2)).not.toBe(vendorOptionNoun(c, 1));
    }
  });

  it('EXP-OPT-02 an option is unavailable on the vendor\'s booked dates and on its own', () => {
    const vendor = { workingDays: [1, 2, 3, 4, 5, 6], leadTimeDays: 7, unavailableDates: ['2027-03-13', '2027-03-20'], today: '2027-03-01' };
    const merged = optionAvailability(vendor, ['2027-03-12', '2027-03-13']);
    expect(merged.unavailableDates).toEqual(['2027-03-12', '2027-03-13', '2027-03-20']);
    expect(vendorDateStatus(merged, '2027-03-12')).toBe('BOOKED');
    expect(vendorDateStatus(vendor, '2027-03-12')).toBe('AVAILABLE');
    expect(merged.workingDays).toEqual(vendor.workingDays);
    expect(vendor.unavailableDates).toEqual(['2027-03-13', '2027-03-20']); // input not mutated
  });
});
