import type { PrismaClient } from '../../src/lib/prisma.js';

let n = 0;

export interface VenueOverrides {
  name?: string;
  city?: string;
  country?: string;
  category?: 'BALLROOM' | 'ROOFTOP' | 'TERRACE' | 'GARDEN' | 'VILLA' | 'HOTEL' | 'RESTAURANT' | 'LOFT' | 'WATERFRONT';
  status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  featured?: boolean;
  maxCapacity?: number;
  eventTypes?: ('WEDDING' | 'CORPORATE' | 'BIRTHDAY' | 'GALA')[];
  openDays?: number[];
  timezone?: string;
  isDemo?: boolean;
}

/**
 * Published test venue (UTC, open 08:00–02:00 on `openDays`, $400/h, Saturday-evening surcharge,
 * cleaning fee + 5 % service + 15 % tax, 30-min slots, 2–12 h, 48 h lead time, 60-min buffers).
 */
export async function createVenue(prisma: PrismaClient, organizationId: string, o: VenueOverrides = {}) {
  n += 1;
  const name = o.name ?? `Test Venue ${n}`;
  return prisma.venue.create({
    data: {
      organizationId,
      slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${n}-${Date.now()}`,
      name,
      tagline: 'A test venue',
      description: 'Description',
      category: o.category ?? 'BALLROOM',
      setting: 'INDOOR',
      status: o.status ?? 'PUBLISHED',
      featured: o.featured ?? false,
      isDemo: o.isDemo ?? false,
      address: '1 Test Street',
      city: o.city ?? 'Addis Ababa',
      region: o.city ?? 'Addis Ababa',
      country: o.country ?? 'Ethiopia',
      timezone: o.timezone ?? 'UTC',
      currency: 'USD',
      hourlyRateMinor: 40_000,
      taxBasisPoints: 1500,
      depositBasisPoints: 3000,
      maxCapacity: o.maxCapacity ?? 200,
      eventTypes: o.eventTypes ?? ['WEDDING', 'CORPORATE'],
      facilities: ['Wi-Fi', 'Sound system'],
      accessibility: ['Step-free entrance'],
      parkingAvailable: true,
      parkingSpaces: 40,
      parkingDetails: 'On-site parking',
      bookingConditions: ['No confetti'],
      cancellationPolicy: 'Full refund up to 30 days before the event.',
      slotStepMinutes: 30,
      minDurationMinutes: 120,
      maxDurationMinutes: 720,
      leadTimeMinutes: 2880,
      horizonDays: 540,
      bufferBeforeMinutes: 60,
      bufferAfterMinutes: 60,
      images: { create: [{ url: '/venues/test/1.jpg', alt: 'Hall', position: 0 }, { url: '/venues/test/2.jpg', alt: 'Table', position: 1 }] },
      spaces: {
        create: [{ name: 'Main hall', setting: 'INDOOR', areaSqm: 500, lengthM: 25, widthM: 20, ceilingHeightM: 6, capacityBanquet: 200, capacityTheatre: 300, position: 0 }],
      },
      pricingRules: {
        create: [{ label: 'Saturday evening', daysOfWeek: [6], startMinute: 18 * 60, endMinute: 24 * 60, rateBasisPoints: 15_000 }],
      },
      fees: {
        create: [
          { label: 'Cleaning', kind: 'FIXED', amountMinor: 25_000, position: 0 },
          { label: 'Service fee', kind: 'PERCENT', basisPoints: 500, position: 1 },
        ],
      },
      openingHours: { create: (o.openDays ?? [0, 1, 2, 3, 4, 5, 6]).map((d) => ({ dayOfWeek: d, openMinute: 480, closeMinute: 1560 })) },
      reviews: { create: [{ authorName: 'Abebe', rating: 5, title: 'Wonderful', body: 'Great evening', isDemo: true }, { authorName: 'Sara', rating: 4, title: 'Good', body: 'Nice', isDemo: true }] },
    },
  });
}
