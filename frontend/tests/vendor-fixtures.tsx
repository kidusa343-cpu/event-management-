import type { ReactNode } from 'react';
import type { BusinessBooking, BusinessCalendar, CalendarDay, ListingCheck, ListingOption, VendorListing, VenueListing } from '@event-platform/shared';
import { BusinessProvider } from '@/components/vendor/BusinessContext';

export const ORG = '66666666-6666-4666-8666-666666666666';
export const LISTING = '77777777-7777-4777-8777-777777777777';
export const OPTION = '88888888-8888-4888-8888-888888888888';
export const BOOKING = '99999999-9999-4999-8999-999999999999';

export const OWNER = { edit: true, respond: true, editProfile: true };
export const STAFF = { edit: false, respond: false, editProfile: false };

/** A component inside the business it belongs to; messages appear as they do on the site. */
export function inBusiness(children: ReactNode, can = OWNER) {
  return <BusinessProvider orgId={ORG} can={can}>{children}</BusinessProvider>;
}

/** February 2027 (1 February is a Monday), every day open unless told otherwise. */
export function calendarFixture(overrides: Partial<BusinessCalendar> = {}, days: Record<string, Partial<CalendarDay>> = {}): BusinessCalendar {
  const month = overrides.month ?? '2027-02';
  const [year, m] = month.split('-').map(Number) as [number, number];
  return {
    target: 'venue',
    id: LISTING,
    listingId: LISTING,
    name: 'Garden Hall',
    category: 'VENUES',
    today: '2027-01-15',
    month,
    days: Array.from({ length: new Date(Date.UTC(year, m, 0)).getUTCDate() }, (_, i) => {
      const date = `${month}-${String(i + 1).padStart(2, '0')}`;
      return { date, state: 'OPEN' as const, reason: null, blockedByListing: false, bookings: [], ...days[date] };
    }),
    periods: [
      { period: 'MORNING', window: [480, 720], offered: true },
      { period: 'LUNCH', window: [720, 960], offered: true },
      { period: 'DINNER', window: [1080, 1380], offered: true },
      { period: 'FULL_DAY', window: null, offered: false },
    ],
    ...overrides,
  };
}

const check = (key: string, label: string, section: ListingCheck['section'], done = true): ListingCheck => ({ key, label, section, done });
const image = (n: number) => ({ url: `/photos/aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`, alt: '', credit: null });
export const PACKAGE = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
export const EXTRA = 'cccccccc-cccc-4ccc-8ccc-000000000001';

/** One car, with a day rate and an additional service. */
export function optionFixture(overrides: Partial<ListingOption> = {}): ListingOption {
  return {
    id: OPTION,
    slug: 'audi-rs-6',
    name: 'Audi RS 6',
    subtitle: 'Black estate',
    description: 'A quiet, roomy estate.',
    capacity: 4,
    features: ['Phone charger'],
    specs: [{ label: 'Luggage', value: '3 cases' }, { label: 'Gearbox', value: 'Automatic' }],
    images: [image(1)],
    active: true,
    packages: [{ id: PACKAGE, name: 'Full day', description: '', priceMinor: 1_400_000, unit: 'PER_DAY', capacity: null, minQuantity: 1, maxQuantity: null, includes: ['Fuel'] }],
    extras: [{ id: EXTRA, name: 'Child seat', description: '', priceMinor: 35_000, unit: 'PER_ITEM', maxQuantity: 2 }],
    bookingCount: 0,
    ...overrides,
  };
}

/** A car-hire draft with one car and two things left to do. */
export function vendorListing(overrides: Partial<VendorListing> = {}): VendorListing {
  return {
    id: LISTING,
    kind: 'VENDOR',
    category: 'TRANSPORTATION',
    slug: 'signature-motors',
    name: 'Signature Motors',
    tagline: 'Fine cars with a driver',
    description: 'Three well-kept cars, each with an experienced driver.',
    status: 'DRAFT',
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    country: 'Ethiopia',
    timezone: 'Africa/Addis_Ababa',
    currency: 'ETB',
    cancellationPolicy: '',
    images: [image(1), image(2)],
    checklist: [
      check('description', 'Describe it in at least 40 characters', 'details'),
      check('photos', 'Add at least one photo', 'photos'),
      check('options', 'Add at least one vehicle with a price', 'pricing'),
      check('days', 'Choose the days you work', 'availability'),
      check('cancellation', 'Say what happens when a customer cancels', 'terms', false),
    ],
    bookingCount: 0,
    maxCapacity: 4,
    leadTimeDays: 2,
    serviceAreas: ['Addis Ababa'],
    tags: ['vehicle:luxury', 'service:wedding-car'],
    features: ['Insured vehicles'],
    policies: [],
    workingDays: [1, 2, 3, 4, 5, 6],
    options: [optionFixture()],
    ...overrides,
  };
}

/** A venue ready to publish. */
export function venueListing(overrides: Partial<VenueListing> = {}): VenueListing {
  return {
    id: LISTING,
    kind: 'VENUE',
    category: 'VENUES',
    slug: 'garden-hall',
    name: 'Garden Hall',
    tagline: 'A hall among the trees',
    description: 'A bright hall that opens onto its own garden, ten minutes from the centre.',
    status: 'DRAFT',
    city: 'Addis Ababa',
    region: 'Bole',
    country: 'Ethiopia',
    timezone: 'Africa/Addis_Ababa',
    currency: 'ETB',
    cancellationPolicy: 'Free cancellation up to 30 days before.',
    images: [image(3)],
    checklist: [check('photos', 'Add at least one photo', 'photos'), check('rate', 'Set your hourly rate', 'pricing')],
    bookingCount: 0,
    maxCapacity: 250,
    leadTimeDays: 7,
    venueCategory: 'GARDEN',
    setting: 'INDOOR_OUTDOOR',
    address: 'Bole Road 12',
    eventTypes: ['WEDDING'],
    facilities: ['Wi-Fi'],
    accessibility: [],
    parkingAvailable: true,
    parkingSpaces: 80,
    parkingDetails: 'Free for guests',
    bookingConditions: ['Music ends at 23:00'],
    hourlyRateMinor: 900_000,
    taxBasisPoints: 1500,
    depositBasisPoints: 3000,
    pricingRules: [{ label: 'Weekend evenings', daysOfWeek: [5, 6], startMinute: 1080, endMinute: 1440, rateBasisPoints: 12_500 }],
    fees: [{ kind: 'FIXED', label: 'Cleaning', amountMinor: 450_000 }, { kind: 'PERCENT', label: 'Service', basisPoints: 250 }],
    spaces: [{ id: 'dddddddd-dddd-4ddd-8ddd-000000000001', name: 'Main hall', setting: 'INDOOR', areaSqm: 420.5, capacityBanquet: 200, capacityStanding: 250, capacityTheatre: null }],
    openingHours: [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, openMinute: 480, closeMinute: 1380 })).concat([{ dayOfWeek: 6, openMinute: 600, closeMinute: 1560 }]),
    bufferBeforeMinutes: 60,
    bufferAfterMinutes: 75,
    periodWindows: { MORNING: [480, 720], LUNCH: [720, 960], DINNER: [1080, 1380], FULL_DAY: [480, 1380] },
    ...overrides,
  };
}

export function bookingFixture(overrides: Partial<BusinessBooking> = {}): BusinessBooking {
  return {
    id: BOOKING,
    source: 'VENDOR',
    status: 'CONFIRMED',
    reference: '99999999',
    listing: { id: LISTING, kind: 'VENDOR', name: 'Signature Motors', category: 'TRANSPORTATION' },
    option: { name: 'Audi RS 6', subtitle: 'Black estate' },
    packageName: 'Full day',
    includes: ['Driver', 'Fuel'],
    image: null,
    customer: { name: 'Hana Bekele', email: 'hana@example.com' },
    when: 'Tue 5 Jan 2027',
    startDate: '2027-01-05',
    endDate: '2027-01-05',
    period: null,
    hours: null,
    quantities: [{ label: 'Days', value: 1 }],
    eventType: 'WEDDING',
    notes: null,
    currency: 'ETB',
    totalMinor: 1_435_000,
    depositMinor: null,
    lines: [{ label: 'Full day', detail: null, amountMinor: 1_400_000 }],
    createdAt: '2026-12-20T09:00:00.000Z',
    cancelledAt: null,
    cancelledBy: null,
    cancelReason: null,
    actions: ['CANCEL'],
    ...overrides,
  };
}

/** jsdom has no modal dialogs: opening and closing one is all these tests need. */
export function stubDialogs(): void {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}
