import { vi, type Mock } from 'vitest';

export interface StubbedResponse {
  status: number;
  body?: unknown;
}

/** Stubs global fetch at the network boundary with a queue of responses; returns the mock for assertions. */
export function stubFetch(...responses: StubbedResponse[]): Mock {
  const queue = [...responses];
  const mock = vi.fn(async () => {
    const next = queue.shift();
    if (!next) throw new Error('Unexpected fetch call');
    return new Response(next.body === undefined ? null : JSON.stringify(next.body), {
      status: next.status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

export const sampleUser = {
  id: '8f14e45f-ceea-467f-a8f9-1e6b1c4f6f3a',
  email: 'alice@example.com',
  displayName: 'Alice',
  emailVerified: false,
  platformRole: 'USER' as const,
  createdAt: '2026-12-01T10:00:00.000Z',
};

export function requestInit(mock: Mock, call = 0): RequestInit & { headers: Record<string, string> } {
  const args = mock.mock.calls[call] as unknown as [string, RequestInit & { headers: Record<string, string> }];
  return args[1];
}

export function requestUrl(mock: Mock, call = 0): string {
  return (mock.mock.calls[call] as unknown as [string])[0];
}

export const sampleVenueRef = {
  id: '3b9f3f7e-8a8e-4c55-9d0c-0d6f2f8f1a01',
  slug: 'grand-aurelia-ballroom',
  name: 'Grand Aurelia Ballroom',
  city: 'Vienna',
  country: 'Austria',
  coverImage: { url: '/venues/grand-aurelia-ballroom/1.jpg', alt: 'Ballroom', credit: null },
  isDemo: true,
};

export function venueSummary(i: number) {
  return {
    ...sampleVenueRef,
    id: `3b9f3f7e-8a8e-4c55-9d0c-0d6f2f8f1a${String(i).padStart(2, '0')}`,
    slug: `venue-${i}`,
    name: `Venue ${i}`,
    tagline: `Tagline ${i}`,
    category: 'BALLROOM' as const,
    setting: 'INDOOR' as const,
    maxCapacity: 100 + i,
    hourlyRateMinor: 40_000,
    currency: 'USD',
    ratingAverage: 4.5,
    reviewCount: 2,
    featured: true,
  };
}

export const sampleQuote = {
  currency: 'USD',
  durationMinutes: 240,
  segments: [{ label: 'Standard rate', minutes: 240, rateBasisPoints: 10_000, amountMinor: 160_000 }],
  lines: [
    { kind: 'RENTAL' as const, label: 'Venue rental (4 h)', amountMinor: 160_000 },
    { kind: 'FEE' as const, label: 'Cleaning', amountMinor: 25_000 },
    { kind: 'TAX' as const, label: 'Tax (15%)', amountMinor: 27_750 },
  ],
  rentalMinor: 160_000,
  feesMinor: 25_000,
  taxMinor: 27_750,
  totalMinor: 212_750,
  depositMinor: 63_825,
};

export function bookingRequestDto(overrides: Record<string, unknown> = {}) {
  return {
    id: '9a1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d',
    status: 'PENDING',
    venue: sampleVenueRef,
    startsAt: '2027-02-06T16:00:00.000Z',
    endsAt: '2027-02-06T20:00:00.000Z',
    timezone: 'UTC',
    guestCount: 120,
    eventType: 'WEDDING',
    notes: null,
    quote: sampleQuote,
    createdAt: '2027-02-01T00:00:00.000Z',
    respondedAt: null,
    declineReason: null,
    bookingId: null,
    eventId: null,
    ...overrides,
  };
}

const vendorImage = (slug: string, n: number, alt = `Photo ${n}`) => ({ url: `/vendors/${slug}/${n}.jpg`, alt, credit: 'Photo via Unsplash (Unsplash License)' });

export function vendorSummary(i: number, overrides: Record<string, unknown> = {}) {
  const slug = `vendor-${i}`;
  return {
    id: `5b9f3f7e-8a8e-4c55-9d0c-0d6f2f8f1b${String(i).padStart(2, '0')}`,
    slug,
    name: `Vendor ${i}`,
    category: 'FOOD_CATERING' as const,
    tagline: `Tagline ${i}`,
    city: 'Addis Ababa',
    country: 'Ethiopia',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama', 'Sebeta'],
    verification: 'UNVERIFIED' as const,
    isDemo: true,
    featured: true,
    coverImage: vendorImage(slug, 1, `Cover of vendor ${i}`),
    currency: 'ETB',
    startingPrice: { amountMinor: 3_500_000, unit: 'PER_EVENT' as const },
    ratingAverage: 4.7,
    reviewCount: 3,
    maxCapacity: 600,
    tags: ['cuisine:ethiopian', 'service:buffet', 'dietary:fasting'],
    highlights: [{ slug: `signature-${i}`, name: `Signature ${i}`, image: { url: `/vendors/${slug}/2.jpg`, alt: `Signature dish ${i}`, credit: null }, startingPrice: { amountMinor: 3_500_000, unit: 'PER_EVENT' as const } }],
    ...overrides,
  };
}

const uuid = (n: number) => `7c1e2d3f-4a5b-4c6d-8e7f-${String(n).padStart(12, '0')}`;

/** A catering service priced in guest tiers (illustrative prices) plus a per-item rental service. */
export const sampleServices = [
  {
    id: uuid(1),
    slug: 'wedding-feast',
    name: 'Wedding feast',
    subtitle: 'Hot buffet menu',
    description: 'A full buffet served hot by our own staff.',
    pricingModel: 'GUEST_TIERS' as const,
    image: { url: '/vendors/vendor-1/1.jpg', alt: 'Buffet', credit: null },
    images: [
      { url: '/vendors/vendor-1/1.jpg', alt: 'Buffet', credit: null },
      { url: '/vendors/vendor-1/2.jpg', alt: 'Coffee ceremony', credit: null },
    ],
    capacity: 200,
    features: ['Coffee ceremony', 'Fasting dishes'],
    unavailableDates: ['2027-03-12'],
    specs: [{ label: 'Service style', value: 'Buffet' }],
    packages: [
      { id: uuid(11), name: '50 guests', description: '', priceMinor: 3_500_000, unit: 'PER_EVENT' as const, capacity: 50, minQuantity: 1, maxQuantity: null, includes: ['Four mains', 'Service staff'] },
      { id: uuid(12), name: '100 guests', description: '', priceMinor: 6_500_000, unit: 'PER_EVENT' as const, capacity: 100, minQuantity: 1, maxQuantity: null, includes: ['Four mains', 'Service staff', 'Coffee ceremony'] },
      { id: uuid(13), name: '200 guests', description: '', priceMinor: 12_000_000, unit: 'PER_EVENT' as const, capacity: 200, minQuantity: 1, maxQuantity: null, includes: ['Six mains'] },
    ],
    extras: [
      { id: uuid(21), name: 'Wedding cake', description: 'Three tiers', priceMinor: 900_000, unit: 'PER_EVENT' as const, maxQuantity: null },
      { id: uuid(22), name: 'Extra dessert', description: '', priceMinor: 15_000, unit: 'PER_PERSON' as const, maxQuantity: 300 },
    ],
  },
  {
    id: uuid(2),
    slug: 'chair-hire',
    name: 'Chair hire',
    subtitle: '',
    description: 'Padded chairs, delivered.',
    pricingModel: 'ITEM_RENTAL' as const,
    image: null,
    images: [],
    capacity: null,
    features: [],
    unavailableDates: [],
    specs: [],
    packages: [
      { id: uuid(31), name: 'Chiavari chair', description: 'Gold frame', priceMinor: 25_000, unit: 'PER_ITEM_PER_DAY' as const, capacity: null, minQuantity: 20, maxQuantity: 400, includes: ['Seat pad'] },
    ],
    extras: [],
  },
];

export function vendorDetail(overrides: Record<string, unknown> = {}) {
  return {
    ...vendorSummary(1),
    description: 'We cook for weddings.',
    region: 'Addis Ababa',
    timezone: 'Africa/Addis_Ababa',
    images: [1, 2, 3].map((n) => vendorImage('vendor-1', n)),
    features: ['Fasting menus at no extra cost'],
    policies: ['A 30 % deposit confirms the booking.'],
    cancellationPolicy: 'Full refund up to 30 days before.',
    services: sampleServices,
    reviews: [{ id: uuid(41), authorName: 'Hana', rating: 5, title: 'Wonderful', body: 'Guests loved it.', eventType: 'WEDDING' as const, createdAt: '2026-11-01T00:00:00.000Z', isDemo: true }],
    availability: { timezone: 'Africa/Addis_Ababa', today: '2027-03-01', workingDays: [1, 2, 3, 4, 5, 6], leadTimeDays: 7, unavailableDates: ['2027-03-10'] },
    ...overrides,
  };
}

const photo = (slug: string, n: number, alt: string) => ({ url: `/vendors/fleet/options/${slug}/${n}.jpg`, alt, credit: 'Photo: Someone, CC BY-SA 4.0, via Wikimedia Commons' });
const hire = (id: number, name: string, priceMinor: number, unit: 'PER_EVENT' | 'PER_HOUR' | 'PER_TRIP', capacity: number) => ({
  id: uuid(id), name, description: '', priceMinor, unit, capacity, minQuantity: 1, maxQuantity: unit === 'PER_EVENT' ? null : 10, includes: ['Chauffeur'],
});

/** A car-hire vendor's fleet: three vehicles, each with its own gallery, seats, luggage and booked dates. */
export const sampleFleet = [
  {
    id: uuid(51), slug: 'rolls-royce-wraith', name: 'Rolls-Royce Wraith', subtitle: 'Grand tourer coupé', description: 'The signature wedding car.',
    pricingModel: 'VEHICLE_HIRE' as const,
    image: photo('rolls-royce-wraith', 1, 'Wraith front'),
    images: [photo('rolls-royce-wraith', 1, 'Wraith front'), photo('rolls-royce-wraith', 2, 'Wraith rear'), photo('rolls-royce-wraith', 3, 'Wraith interior')],
    capacity: 3, features: ['Coach doors', 'Ribbon dressing'], unavailableDates: ['2027-03-12'],
    specs: [{ label: 'Passengers', value: '3 plus chauffeur' }, { label: 'Luggage', value: '2 suitcases' }, { label: 'Doors', value: '2 coach doors' }],
    packages: [hire(61, 'Ceremony · up to 3 hours', 1_800_000, 'PER_EVENT', 3), hire(62, 'Full day', 3_800_000, 'PER_EVENT', 3)],
    extras: [],
  },
  {
    id: uuid(52), slug: 'mercedes-benz-s-class', name: 'Mercedes-Benz S-Class', subtitle: 'Executive saloon', description: 'For VIP guests.',
    pricingModel: 'VEHICLE_HIRE' as const,
    image: photo('mercedes-benz-s-class', 1, 'S-Class front'),
    images: [photo('mercedes-benz-s-class', 1, 'S-Class front'), photo('mercedes-benz-s-class', 2, 'S-Class rear')],
    capacity: 3, features: ['Wi-Fi', 'Privacy glass'], unavailableDates: [],
    specs: [{ label: 'Passengers', value: '3 plus chauffeur' }, { label: 'Luggage', value: '3 suitcases' }, { label: 'Climate', value: 'Four-zone' }],
    packages: [hire(63, 'By the hour', 280_000, 'PER_HOUR', 3), hire(64, 'Airport transfer', 320_000, 'PER_TRIP', 3)],
    extras: [],
  },
  {
    id: uuid(53), slug: 'mercedes-benz-v-class', name: 'Mercedes-Benz V-Class', subtitle: 'Seven-seat people carrier', description: 'For the bridal party.',
    pricingModel: 'VEHICLE_HIRE' as const,
    image: photo('mercedes-benz-v-class', 1, 'V-Class front'),
    images: [photo('mercedes-benz-v-class', 1, 'V-Class front'), photo('mercedes-benz-v-class', 2, 'V-Class seats')],
    capacity: 7, features: ['Sliding doors', 'Rear lounge'], unavailableDates: [],
    specs: [{ label: 'Passengers', value: '7 plus chauffeur' }, { label: 'Luggage', value: '5 suitcases' }],
    packages: [hire(65, 'Airport transfer', 450_000, 'PER_TRIP', 7), hire(66, 'By the hour', 360_000, 'PER_HOUR', 7)],
    extras: [],
  },
];

export function fleetVendor(overrides: Record<string, unknown> = {}) {
  return vendorDetail({
    ...vendorSummary(7, { slug: 'fleet', name: 'Fleet Chauffeurs', category: 'TRANSPORTATION', maxCapacity: 7, tags: ['vehicle:luxury'] }),
    services: sampleFleet,
    ...overrides,
  });
}
