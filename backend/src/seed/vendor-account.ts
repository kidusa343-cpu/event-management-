import { randomBytes, randomUUID } from 'node:crypto';
import { addDays, localDateOf, type CreateVendorBooking, type ListingOptionInput } from '@event-platform/shared';
import { hashPassword, verifyPassword } from '../lib/password.js';
import type { PrismaClient } from '../lib/prisma.js';
import { BookingService } from '../modules/bookings/booking.service.js';
import { InstantBookingService } from '../modules/bookings/instant-booking.service.js';
import type { BusinessActor } from '../modules/business/actor.js';
import { BookingDeskService } from '../modules/business/booking-desk.service.js';
import { ListingService } from '../modules/business/listing.service.js';
import { PhotoService } from '../modules/business/photo.service.js';
import { evaluateSchedule, loadSchedulingVenue } from '../modules/venues/scheduling.js';
import { PlanService } from '../modules/workspaces/plan.service.js';

export const DEV_VENDOR_DISPLAY_NAME = 'Development Vendor (dev-only test account)';
export const DEV_VENDOR_BUSINESS_SLUG = 'dev-vendor-business';
export const DEV_CUSTOMER_EMAIL = 'sample-customer@event-platform.local';
const DEV_CUSTOMER_NAME = 'Sample Customer';
const PHOTO_CREDIT = 'Photo via Unsplash (Unsplash License)';

export interface VendorAccountConfig {
  email: string;
  password: string;
}
export interface VendorAccountResult {
  email: string;
  created: boolean;
  passwordUpdated: boolean;
  /** False when the business was already there: a re-seed never overwrites what the account changed. */
  businessCreated: boolean;
}

/**
 * The development-only vendor test account: a login that owns its own small business, with listings,
 * prices and sample bookings to try the vendor website with. The listings and bookings are made by the
 * same services the website uses, so they obey the same rules; everything is fictional and flagged isDemo.
 */
export async function seedVendorAccount(prisma: PrismaClient, config: VendorAccountConfig, now = new Date()): Promise<VendorAccountResult> {
  const existing = await prisma.user.findUnique({ where: { email: config.email }, include: { memberships: { select: { organization: { select: { slug: true } } } } } });
  const ours = existing && (existing.displayName === DEV_VENDOR_DISPLAY_NAME || existing.memberships.some((m) => m.organization.slug === DEV_VENDOR_BUSINESS_SLUG));
  if (existing && !ours) throw new Error('Refusing to take over an existing account: SEED_VENDOR_EMAIL already belongs to someone else');

  const same = existing ? await verifyPassword(existing.passwordHash, config.password) : false;
  const passwordHash = same ? existing!.passwordHash : await hashPassword(config.password);
  const user = await prisma.user.upsert({
    where: { email: config.email },
    create: { email: config.email, displayName: DEV_VENDOR_DISPLAY_NAME, passwordHash, emailVerifiedAt: now },
    update: { passwordHash, status: 'ACTIVE', failedLoginCount: 0, lockedUntil: null, emailVerifiedAt: existing?.emailVerifiedAt ?? now },
  });
  if (existing && !same) await prisma.session.deleteMany({ where: { userId: user.id } });

  const before = await prisma.organization.findUnique({ where: { slug: DEV_VENDOR_BUSINESS_SLUG }, select: { id: true } });
  const org =
    before ??
    (await prisma.organization.create({
      data: {
        slug: DEV_VENDOR_BUSINESS_SLUG,
        name: 'Signature Events',
        kind: 'VENDOR',
        about: 'A small team for cars, flowers and evening receptions in Addis Ababa. We answer every message ourselves and stay with you until the last guest has gone home.',
        city: 'Addis Ababa',
        country: 'Ethiopia',
        contactEmail: 'hello@signature-events.example',
        contactPhone: '+251 900 000 000',
        coverUrl: '/venues/blue-hour-pavilion/1.jpg',
      },
      select: { id: true },
    }));
  await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
    create: { organizationId: org.id, userId: user.id, role: 'OWNER' },
    update: { role: 'OWNER' },
  });
  if (!before) {
    try {
      await buildBusiness(prisma, { organizationId: org.id, userId: user.id, meta: { requestId: 'seed' } }, now);
    } catch (error) {
      // Leave nothing half-built: the next run starts again from an empty business.
      await prisma.vendorBooking.deleteMany({ where: { vendor: { organizationId: org.id } } });
      await prisma.booking.deleteMany({ where: { venue: { organizationId: org.id } } });
      await prisma.bookingRequest.deleteMany({ where: { venue: { organizationId: org.id } } });
      await prisma.organization.delete({ where: { id: org.id } });
      throw error;
    }
  }
  return { email: user.email, created: !existing, passwordUpdated: !!existing && !same, businessCreated: !before };
}

const PLACE = { city: 'Addis Ababa', country: 'Ethiopia', timezone: 'Africa/Addis_Ababa', currency: 'ETB' } as const;
const etb = (amount: number) => amount * 100;

const car = (name: string, subtitle: string, description: string, capacity: number, day: number): ListingOptionInput => ({
  name,
  subtitle,
  description,
  capacity,
  features: ['Air conditioning', 'Leather seats', 'Phone charger'],
  specs: [{ label: 'Gearbox', value: 'Automatic' }],
  photos: [],
  active: true,
  packages: [
    { name: 'Full day with driver', description: 'Up to 10 hours in the city.', priceMinor: etb(day), unit: 'PER_DAY', capacity: null, minQuantity: 1, maxQuantity: null, includes: ['Driver', 'Fuel', 'City driving'] },
    { name: 'Wedding day', description: 'Ceremony, photos and reception.', priceMinor: etb(Math.round(day * 1.35)), unit: 'PER_EVENT', capacity: null, minQuantity: 1, maxQuantity: null, includes: ['Driver', 'Fuel', 'Ribbon decoration', 'Waiting time'] },
  ],
  extras: [{ name: 'Fresh flower garland', description: 'For the bonnet and doors.', priceMinor: etb(3500), unit: 'PER_EVENT', maxQuantity: null }],
});

async function buildBusiness(prisma: PrismaClient, actor: BusinessActor, now: Date): Promise<void> {
  const photos = new PhotoService(prisma, () => now);
  const listings = new ListingService(prisma, () => now, photos);
  const vendorImages = (vendorId: string, folder: string, alts: string[]) =>
    prisma.vendorImage.createMany({ data: alts.map((alt, i) => ({ vendorId, url: `/vendors/${folder}/${i + 1}.jpg`, alt, credit: PHOTO_CREDIT, position: i })) });

  // 1. A fleet: each car has its own photo, prices and calendar.
  const motors = await listings.create(actor, { ...PLACE, category: 'TRANSPORTATION', name: 'Signature Motors' });
  await vendorImages(motors.id, 'signature-motors', ['Black Audi estate seen from the front at dusk', 'Pale blue BMW saloon driving through the city', 'Red Mercedes-AMG coupé on a country road']);
  await listings.update(actor, motors.id, {
    tagline: 'Fine cars with a driver, for weddings and evenings out',
    description: 'Three well-kept cars, each with an experienced driver who arrives early and knows the city. Choose the car you like, tell us the dates, and we take care of the route, the parking and the timing.',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama'],
    features: ['Driver included', 'Cars cleaned before every trip'],
    policies: ['Trips outside the city are priced separately.', 'No smoking in the cars.'],
    cancellationPolicy: 'Free cancellation up to 7 days before. After that the first day is charged.',
    leadTimeDays: 2,
  });
  const fleet: [ListingOptionInput, string][] = [
    [car('Audi RS 6 Avant', 'Black estate', 'A quiet, roomy estate with space for luggage and a wedding dress.', 4, 14_000), 'Black Audi estate seen from the front at dusk'],
    [car('BMW M5', 'Pale blue saloon', 'A smooth saloon for guests, airport trips and evenings out.', 4, 16_000), 'Pale blue BMW saloon driving through the city'],
    [car('Mercedes-AMG GT', 'Red two-seater', 'Two seats and a long bonnet: made for the couple’s photos.', 1, 22_000), 'Red Mercedes-AMG coupé on a country road'],
  ];
  for (const [i, [input, alt]] of fleet.entries()) {
    const saved = await listings.addOption(actor, motors.id, input);
    if (saved.kind !== 'VENDOR') throw new Error('Expected a vendor listing');
    await prisma.vendorServiceImage.create({ data: { serviceId: saved.options.at(-1)!.id, url: `/vendors/signature-motors/${i + 1}.jpg`, alt, credit: PHOTO_CREDIT, position: 0 } });
  }

  // 2. Flowers and décor: one booking per day and package.
  const decor = await listings.create(actor, { ...PLACE, category: 'DECORATION_SETUP', name: 'Signature Floral & Décor' });
  await vendorImages(decor.id, 'signature-floral-and-decor', ['Long outdoor table set with red napkins and small lamps', 'Bouquet of roses, berries and eucalyptus', 'Couple holding a pale bouquet in evening light']);
  await listings.update(actor, decor.id, {
    tagline: 'Seasonal flowers and quietly beautiful tables',
    description: 'We design flowers, tables and ceremony arches with what is in season, and set everything up ourselves on the day. You see a sample table before you decide.',
    serviceAreas: ['Addis Ababa', 'Bishoftu'],
    features: ['Sample table before you decide', 'Set-up and clearing included'],
    policies: ['We need access to the venue 4 hours before guests arrive.'],
    cancellationPolicy: 'Half is returned up to 14 days before. Flowers already ordered cannot be refunded.',
    leadTimeDays: 7,
  });
  const flowers = await listings.addOption(actor, decor.id, {
    name: 'Table flowers', subtitle: 'Fresh, seasonal', description: 'Low arrangements that let guests see each other, with candles and linen napkins.', capacity: null, features: ['Fresh flowers', 'Candles'], specs: [], photos: [], active: true,
    packages: [
      { name: 'Ten tables', description: '', priceMinor: etb(38_000), unit: 'PER_EVENT', capacity: null, minQuantity: 1, maxQuantity: null, includes: ['10 arrangements', 'Candles', 'Set-up', 'Clearing'] },
      { name: 'Twenty tables', description: '', priceMinor: etb(70_000), unit: 'PER_EVENT', capacity: null, minQuantity: 1, maxQuantity: null, includes: ['20 arrangements', 'Candles', 'Set-up', 'Clearing', 'Bride’s bouquet'] },
    ],
    extras: [{ name: 'Ceremony arch', description: 'Three metres wide, dressed with fresh flowers.', priceMinor: etb(18_000), unit: 'PER_EVENT', maxQuantity: 1 }],
  });
  if (flowers.kind === 'VENDOR') {
    await prisma.vendorServiceImage.create({ data: { serviceId: flowers.options[0]!.id, url: '/vendors/signature-floral-and-decor/2.jpg', alt: 'Bouquet of roses, berries and eucalyptus', credit: PHOTO_CREDIT, position: 0 } });
  }

  // 3. A venue, booked by period or by request for other hours.
  const venue = await listings.create(actor, { ...PLACE, category: 'VENUES', name: 'Blue Hour Pavilion' });
  await prisma.venueImage.createMany({
    data: ['Glass pavilion beside a still pool at dusk', 'Dining room with white tablecloths by the window', 'Bright hall with long tables and an open kitchen'].map((alt, i) => ({ venueId: venue.id, url: `/venues/blue-hour-pavilion/${i + 1}.jpg`, alt, credit: PHOTO_CREDIT, position: i })),
  });
  await listings.update(actor, venue.id, {
    tagline: 'A glass pavilion beside still water',
    description: 'Dinner beside the pool, dancing under glass. The pavilion opens onto the water on three sides and seats up to 180 guests, with a separate dining room for smaller evenings.',
    address: 'Lake Road, Bole',
    venueCategory: 'TERRACE',
    setting: 'INDOOR_OUTDOOR',
    maxCapacity: 180,
    eventTypes: ['WEDDING', 'CORPORATE', 'BIRTHDAY', 'PRIVATE_DINNER'],
    facilities: ['Open kitchen', 'Poolside terrace', 'Sound system', 'Backup power'],
    accessibility: ['Step-free entrance'],
    parkingAvailable: true,
    parkingSpaces: 60,
    parkingDetails: 'Free for guests, beside the entrance.',
    bookingConditions: ['Music ends at 23:00.', 'Outside caterers are welcome.'],
    cancellationPolicy: 'Full refund up to 30 days before, half up to 14 days before.',
    hourlyRateMinor: etb(9000),
    taxBasisPoints: 1500,
    depositBasisPoints: 3000,
    pricingRules: [{ label: 'Weekend', daysOfWeek: [0, 6], startMinute: 0, endMinute: 1440, rateBasisPoints: 12_500 }],
    fees: [{ kind: 'FIXED', label: 'Cleaning', amountMinor: etb(4500) }],
    spaces: [
      { name: 'Glass pavilion', setting: 'INDOOR', areaSqm: 320, capacityBanquet: 180, capacityStanding: 180, capacityTheatre: 170 },
      { name: 'Poolside terrace', setting: 'OUTDOOR', areaSqm: 260, capacityBanquet: 120, capacityStanding: 180, capacityTheatre: null },
    ],
    leadTimeDays: 3,
  });
  for (const l of [motors, decor, venue]) await listings.publish(actor, l.id);

  // 4. A draft, to show what is still missing before a listing can go live.
  const dining = await listings.create(actor, { ...PLACE, category: 'FOOD_CATERING', name: 'Signature Dining' });
  await vendorImages(dining.id, 'signature-dining', ['Three plates of grilled meat with fresh herbs', 'Seared salmon with a green salsa']);
  await listings.update(actor, dining.id, { tagline: 'A tasting menu, served at your table' });

  await prisma.vendor.updateMany({ where: { organizationId: actor.organizationId }, data: { isDemo: true } });
  await prisma.venue.updateMany({ where: { organizationId: actor.organizationId }, data: { isDemo: true } });
  await sampleBookings(prisma, actor, { motors: motors.id, decor: decor.id, venue: venue.id }, now);
}

/** Bookings from one sample customer (who cannot sign in), spread over the past months and the next ones. */
async function sampleBookings(prisma: PrismaClient, actor: BusinessActor, ids: { motors: string; decor: string; venue: string }, now: Date): Promise<void> {
  const customer = await prisma.user.upsert({
    where: { email: DEV_CUSTOMER_EMAIL },
    create: { email: DEV_CUSTOMER_EMAIL, displayName: DEV_CUSTOMER_NAME, passwordHash: await hashPassword(randomBytes(32).toString('base64url')), emailVerifiedAt: now },
    update: {},
    select: { id: true },
  });
  const today = localDateOf(now, PLACE.timezone);
  const meta = { requestId: 'seed' };
  const vendors = await prisma.vendor.findMany({ where: { id: { in: [ids.motors, ids.decor] } }, include: { services: { orderBy: { position: 'asc' }, include: { packages: { orderBy: { position: 'asc' } } } } } });
  const motors = vendors.find((v) => v.id === ids.motors)!;
  const decor = vendors.find((v) => v.id === ids.decor)!;

  /** Books through the real booking service, as if on an earlier day. */
  const at = (daysAgo: number) => {
    const when = new Date(now.getTime() - daysAgo * 86_400_000);
    return { when, booking: new InstantBookingService(prisma, () => when, new PlanService(prisma, () => when)) };
  };
  const book = async (v: typeof motors, option: number, pack: number, daysAgo: number, startIn: number, days = 1, notes?: string): Promise<string> => {
    const { when, booking } = at(daysAgo);
    const o = v.services[option]!;
    const p = o.packages[pack]!;
    const input: CreateVendorBooking = {
      vendorSlug: v.slug,
      optionSlug: o.slug,
      packageId: p.id,
      date: addDays(today, startIn),
      ...(days > 1 ? { endDate: addDays(today, startIn + days - 1) } : {}),
      expectedTotalMinor: p.unit === 'PER_DAY' ? p.priceMinor * days : p.priceMinor,
      ...(notes ? { notes } : {}),
    };
    const made = await booking.bookVendor(customer.id, input, randomUUID(), meta);
    await prisma.vendorBooking.update({ where: { id: made.id }, data: { confirmedAt: when } });
    return made.id;
  };
  const bookVenue = async (daysAgo: number, startIn: number, guests: number): Promise<void> => {
    const { when, booking } = at(daysAgo);
    const date = addDays(today, startIn);
    const { periods } = await booking.venuePeriods(ids.venue, date, guests);
    const dinner = periods.find((p) => p.period === 'DINNER');
    if (!dinner?.quote) throw new Error('The sample venue should offer dinner');
    const made = await booking.bookVenue(customer.id, { venueId: ids.venue, date, period: 'DINNER', guestCount: guests, eventType: 'WEDDING', expectedTotalMinor: dinner.quote.totalMinor }, randomUUID(), meta);
    await prisma.booking.update({ where: { id: made.bookingId }, data: { confirmedAt: when } });
  };

  await book(motors, 0, 0, 140, -110, 2);
  await book(decor, 0, 0, 120, -80);
  await bookVenue(95, -45, 120);
  await book(motors, 1, 1, 70, -30);
  await book(decor, 0, 1, 50, -12);
  await book(motors, 2, 1, 34, 9, 1, 'Please bring the garland to the hotel entrance.');
  await book(motors, 1, 0, 20, 16, 3);
  await bookVenue(12, 24, 150);
  await book(decor, 0, 1, 5, 47);
  const cancelled = await book(motors, 0, 0, 15, 30);
  await new BookingDeskService(prisma, () => now, new PlanService(prisma, () => now)).cancel(actor, 'VENDOR', cancelled, 'The car is booked in for repairs that week.');

  // One request for hours outside the standard periods: only these wait for the vendor's answer.
  const venue = await loadSchedulingVenue(prisma, ids.venue);
  const ask = { date: addDays(today, 38), startTime: '15:00', endTime: '20:00', guestCount: 90 };
  const schedule = await evaluateSchedule(prisma, venue, ask, now);
  if (!schedule.available) throw new Error('The sample request should fit the sample venue');
  await new BookingService(prisma, () => now).createRequest(customer.id, { ...ask, venueId: ids.venue, eventType: 'BIRTHDAY', notes: 'We would like to start in the afternoon, by the pool.', expectedTotalMinor: schedule.quote.totalMinor }, randomUUID(), meta);
}
