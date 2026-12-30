import { randomBytes } from 'node:crypto';
import {
  LISTING_FORMS,
  canonicalCity,
  MAX_TOTAL_MINOR,
  VENDOR_CATEGORY_INFO,
  isKnownFacetTag,
  localDateOf,
  updateVendorListingSchema,
  updateVenueListingSchema,
  type CreateListing,
  type Listing,
  type ListingCard,
  type ListingCheck,
  type ListingOptionInput,
  type UpdateVendorListing,
  type UpdateVenueListing,
} from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import { AppError, Errors, prismaErrorCode } from '../../lib/errors.js';
import { parseInput } from '../../lib/http.js';
import { changeListing } from '../../lib/listing-lock.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { slugBase } from '../organizations/organization.service.js';
import { refreshVendorStats } from '../vendors/vendor-stats.js';
import { auditBusiness, type BusinessActor } from './actor.js';
import { VENDOR_CARD_INCLUDE, VENDOR_LISTING_INCLUDE, VENUE_CARD_INCLUDE, VENUE_LISTING_INCLUDE, toListing, vendorCard, vendorChecklist, venueCard, venueChecklist, type VendorListingRow, type VenueListingRow } from './listing.mapper.js';
import type { PhotoService, StoredImage } from './photo.service.js';

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;
type Found = { kind: 'VENDOR'; row: VendorListingRow } | { kind: 'VENUE'; row: VenueListingRow };

export const MAX_LISTINGS = 100;
export const MAX_OPTIONS = 60;
const TX = { maxWait: 10_000, timeout: 15_000 };
/** Moves rows out of the way before renumbering them under a unique (parent, position) index. */
const PARK = 10_000;
const LEAD_DAY = 1440;

const defined = <T extends object>(o: T): { [K in keyof T]?: Exclude<T[K], undefined> } =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };

/** Everything still missing, in the words of the checklist. */
const notReady = (checks: ListingCheck[], message: string) =>
  new AppError(422, 'LISTING_INCOMPLETE', message, checks.filter((c) => !c.done).map((c) => ({ path: c.section, message: c.label })));

/**
 * A business's own listings. They are the very rows customers browse and book, so a change here is
 * live at once; every read and write is scoped to the caller's organization. Prices already agreed in
 * a booking are stored with that booking and never follow a later change to the listing.
 */
export class ListingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly photos: PhotoService,
  ) {}

  private async find(db: Db, organizationId: string, id: string): Promise<Found> {
    const vendor = await db.vendor.findFirst({ where: { id, organizationId }, include: VENDOR_LISTING_INCLUDE });
    if (vendor) {
      // Apart from the listing: Prisma's own count per option would first add up every booking on the platform.
      const booked = await db.vendorBooking.groupBy({ by: ['serviceId'], where: { vendorId: id }, _count: { _all: true } });
      const per = new Map(booked.map((b) => [b.serviceId, b._count._all]));
      return { kind: 'VENDOR', row: { ...vendor, services: vendor.services.map((s) => ({ ...s, bookingCount: per.get(s.id) ?? 0 })) } };
    }
    const venue = await db.venue.findFirst({ where: { id, organizationId }, include: VENUE_LISTING_INCLUDE });
    if (venue) return { kind: 'VENUE', row: venue };
    throw Errors.notFound('Listing');
  }

  /** One writer at a time per listing, so two open tabs cannot interleave their changes. */
  private async locked<T>(id: string, run: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await changeListing(tx, id);
      return run(tx);
    }, TX);
  }

  private checks = (l: Found) => (l.kind === 'VENDOR' ? vendorChecklist(l.row) : venueChecklist(l.row));

  /** A live listing must stay complete: customers never see one without a photo, a price or terms. */
  private async keepPublishable(tx: Tx, organizationId: string, id: string): Promise<Listing> {
    const now = await this.find(tx, organizationId, id);
    const checks = this.checks(now);
    if (now.row.status === 'PUBLISHED' && checks.some((c) => !c.done)) {
      throw notReady(checks, 'This listing is live, so it has to stay complete. Unpublish it first, or fill in what is missing.');
    }
    return toListing(now);
  }

  async list(organizationId: string): Promise<ListingCard[]> {
    const own = { organizationId };
    const newest = { where: own, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: MAX_LISTINGS } satisfies Prisma.VendorFindManyArgs & Prisma.VenueFindManyArgs;
    const now = this.clock();
    const today = new Date(`${localDateOf(now, 'UTC')}T00:00:00Z`);
    const [vendors, venues, vendorUpcoming, venueUpcoming, ratings] = await Promise.all([
      this.prisma.vendor.findMany({ ...newest, include: VENDOR_CARD_INCLUDE }),
      this.prisma.venue.findMany({ ...newest, include: VENUE_CARD_INCLUDE }),
      this.prisma.vendorBooking.groupBy({ by: ['vendorId'], where: { vendor: own, status: 'CONFIRMED', endDate: { gte: today } }, _count: { _all: true } }),
      this.prisma.booking.groupBy({ by: ['venueId'], where: { venue: own, status: 'CONFIRMED', endsAt: { gt: now } }, _count: { _all: true } }),
      this.prisma.venueReview.groupBy({ by: ['venueId'], where: { venue: own }, _avg: { rating: true }, _count: { _all: true } }),
    ]);
    const byVendor = new Map(vendorUpcoming.map((r) => [r.vendorId, r._count._all]));
    const byVenue = new Map(venueUpcoming.map((r) => [r.venueId, r._count._all]));
    const rating = new Map(ratings.map((r) => [r.venueId, { average: r._avg.rating, count: r._count._all }]));
    const cards = [
      ...vendors.map((v) => ({ at: v.createdAt, card: vendorCard(v, byVendor.get(v.id) ?? 0) })),
      ...venues.map((v) => ({ at: v.createdAt, card: venueCard(v, byVenue.get(v.id) ?? 0, rating.get(v.id)) })),
    ];
    return cards.sort((a, b) => b.at.getTime() - a.at.getTime() || a.card.name.localeCompare(b.card.name)).map((c) => c.card);
  }

  async get(organizationId: string, id: string): Promise<Listing> {
    return toListing(await this.find(this.prisma, organizationId, id));
  }

  /** Starts a private draft with sensible defaults; the editor fills in the rest. */
  async create(a: BusinessActor, input: CreateListing): Promise<{ id: string }> {
    const city = canonicalCity(input.country, input.city);
    const [vendors, venues] = await Promise.all([
      this.prisma.vendor.count({ where: { organizationId: a.organizationId } }),
      this.prisma.venue.count({ where: { organizationId: a.organizationId } }),
    ]);
    if (vendors + venues >= MAX_LISTINGS) throw Errors.conflict(`A business can have up to ${MAX_LISTINGS} listings.`);
    const base = slugBase(input.name, 140);
    for (let attempt = 0; ; attempt += 1) {
      const slug = attempt === 0 && base ? base : `${base || 'listing'}-${randomBytes(3).toString('hex')}`;
      try {
        return await this.prisma.$transaction(async (tx) => {
          const common = { organizationId: a.organizationId, slug, name: input.name, tagline: '', description: '', city, region: city, country: input.country, timezone: input.timezone, currency: input.currency, status: 'DRAFT' as const };
          const row =
            input.category === 'VENUES'
              ? await tx.venue.create({
                  data: {
                    ...common,
                    category: 'BALLROOM',
                    setting: 'INDOOR',
                    address: '',
                    hourlyRateMinor: 0,
                    maxCapacity: 1,
                    eventTypes: [],
                    openingHours: { create: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, openMinute: 8 * 60, closeMinute: 23 * 60 })) },
                  },
                  select: { id: true },
                })
              : await tx.vendor.create({ data: { ...common, category: input.category, serviceAreas: [city], workingDays: [0, 1, 2, 3, 4, 5, 6], leadTimeDays: 3 }, select: { id: true } });
          await auditBusiness(tx, a, 'listing.created', 'listing', row.id, { name: input.name, category: input.category });
          return row;
        }, TX);
      } catch (error) {
        if (prismaErrorCode(error) === 'P2002' && attempt < 5) continue; // the address is taken: try another
        throw error;
      }
    }
  }

  async update(a: BusinessActor, id: string, body: unknown): Promise<Listing> {
    return this.locked(id, async (tx) => {
      const current = await this.find(tx, a.organizationId, id);
      if (current.kind === 'VENDOR') await this.updateVendor(tx, current.row, parseInput(updateVendorListingSchema, body));
      else await this.updateVenue(tx, a, current.row, parseInput(updateVenueListingSchema, body));
      await auditBusiness(tx, a, 'listing.updated', 'listing', id, { name: current.row.name, fields: Object.keys(body as object).slice(0, 40) });
      return this.keepPublishable(tx, a.organizationId, id);
    });
  }

  /** Every price in a listing is in its currency, so it can only change while nothing is priced yet. */
  private checkCurrency(current: string, wanted: string | undefined, priced: boolean): void {
    if (wanted && wanted !== current && priced) {
      throw Errors.validation([{ path: 'currency', message: 'Your prices are already in this currency. Remove them before changing it.' }]);
    }
  }

  private async updateVendor(tx: Tx, v: VendorListingRow, input: UpdateVendorListing): Promise<void> {
    this.checkCurrency(v.currency, input.currency, v.services.length > 0);
    const wrong = (input.tags ?? []).filter((t) => !isKnownFacetTag(t, v.category));
    if (wrong.length) throw Errors.validation([{ path: 'tags', message: 'Choose from the options shown for this category.' }]);
    const country = input.country ?? v.country;
    const data: Prisma.VendorUpdateInput = defined(input);
    if (input.serviceAreas) data.serviceAreas = [...new Set(input.serviceAreas.map((area) => canonicalCity(country, area)))];
    if (input.city) {
      const city = canonicalCity(country, input.city);
      data.city = city;
      // Businesses that do not travel are found by where they are.
      if (!LISTING_FORMS[v.category].travels) data.serviceAreas = [city];
    }
    if (input.tags) data.tags = [...new Set(input.tags)];
    await tx.vendor.update({ where: { id: v.id }, data });
  }

  private async updateVenue(tx: Tx, a: BusinessActor, v: VenueListingRow, input: UpdateVenueListing): Promise<void> {
    this.checkCurrency(v.currency, input.currency, v.hourlyRateMinor > 0);
    const { venueCategory, leadTimeDays, pricingRules, fees, spaces, openingHours, ...plain } = input;
    const rate = input.hourlyRateMinor ?? v.hourlyRateMinor;
    this.checkVenueTotal({
      rate,
      rules: pricingRules ?? v.pricingRules,
      fees: fees ?? v.fees.map((f) => ({ amountMinor: f.amountMinor ?? 0, basisPoints: f.basisPoints ?? 0 })),
      tax: input.taxBasisPoints ?? v.taxBasisPoints,
    });
    const where = { venueId: v.id };
    await tx.venue.update({
      where: { id: v.id },
      data: { ...defined(plain), ...(input.city ? { city: canonicalCity(input.country ?? v.country, input.city) } : {}), ...(venueCategory ? { category: venueCategory } : {}), ...(leadTimeDays !== undefined ? { leadTimeMinutes: leadTimeDays * LEAD_DAY } : {}) },
    });
    if (openingHours) {
      await tx.venueOpeningHour.deleteMany({ where });
      await tx.venueOpeningHour.createMany({ data: openingHours.map((h) => ({ ...h, ...where })) });
    }
    if (pricingRules) {
      await tx.venuePricingRule.deleteMany({ where });
      await tx.venuePricingRule.createMany({ data: pricingRules.map((r) => ({ ...r, ...where })) });
    }
    if (fees) {
      await tx.venueFee.deleteMany({ where });
      await tx.venueFee.createMany({
        data: fees.map((f, position) => ({ ...where, position, label: f.label, kind: f.kind, amountMinor: f.kind === 'FIXED' ? f.amountMinor : null, basisPoints: f.kind === 'PERCENT' ? f.basisPoints : null })),
      });
    }
    if (spaces) {
      const own = new Set(v.spaces.map((s) => s.id));
      if (spaces.some((s) => s.id && !own.has(s.id))) throw Errors.validation([{ path: 'spaces', message: 'One of these spaces no longer exists. Reload the page.' }]);
      const kept = spaces.flatMap((s) => (s.id ? [s.id] : []));
      await tx.venueSpace.deleteMany({ where: { ...where, id: { notIn: kept } } });
      for (const [position, { id, ...s }] of spaces.entries()) {
        if (id) await tx.venueSpace.update({ where: { id }, data: { ...s, position } });
        else await tx.venueSpace.create({ data: { ...s, position, ...where } });
      }
    }
    if (rate !== v.hourlyRateMinor) {
      await auditBusiness(tx, a, 'listing.price_changed', 'listing', v.id, { name: v.name, currency: v.currency, changes: [{ item: 'Hourly rate', from: v.hourlyRateMinor, to: rate }] });
    }
  }

  /** The dearest possible day (24 h at the highest rate, with fees and tax) must fit a booking total. */
  private checkVenueTotal(v: { rate: number; rules: readonly { rateBasisPoints: number }[]; fees: readonly { amountMinor?: number; basisPoints?: number }[]; tax: number }): void {
    const top = Math.max(10_000, ...v.rules.map((r) => r.rateBasisPoints)) / 10_000;
    const rental = v.rate * 24 * top;
    const fees = v.fees.reduce((sum, f) => sum + (f.amountMinor ?? 0) + (rental * (f.basisPoints ?? 0)) / 10_000, 0);
    if ((rental + fees) * (1 + v.tax / 10_000) > MAX_TOTAL_MINOR) {
      throw Errors.validation([{ path: 'hourlyRateMinor', message: 'A full day at this rate is too large to book online. Lower the rate or the fees.' }]);
    }
  }

  async setPhotos(a: BusinessActor, id: string, photos: readonly { url: string; alt: string }[]): Promise<Listing> {
    return this.locked(id, async (tx) => {
      const l = await this.find(tx, a.organizationId, id);
      const images = await this.photos.resolve(tx, a.organizationId, this.allImages(l), photos, l.row.name);
      const rows = images.map((image, position) => ({ ...image, position }));
      if (l.kind === 'VENDOR') {
        await tx.vendorImage.deleteMany({ where: { vendorId: id } });
        await tx.vendorImage.createMany({ data: rows.map((r) => ({ ...r, vendorId: id })) });
      } else {
        await tx.venueImage.deleteMany({ where: { venueId: id } });
        await tx.venueImage.createMany({ data: rows.map((r) => ({ ...r, venueId: id })) });
      }
      await auditBusiness(tx, a, 'listing.photos_updated', 'listing', id, { name: l.row.name, photos: rows.length });
      return this.keepPublishable(tx, a.organizationId, id);
    });
  }

  private allImages(l: Found): StoredImage[] {
    return l.kind === 'VENDOR' ? [...l.row.images, ...l.row.services.flatMap((s) => s.images)] : l.row.images;
  }

  // ── Options (vehicles, menus, rooms…), their packages and additional services ─────────────────

  private async vendorListing(tx: Tx, a: BusinessActor, id: string): Promise<VendorListingRow> {
    const l = await this.find(tx, a.organizationId, id);
    if (l.kind !== 'VENDOR') throw Errors.validation([{ path: 'listing', message: 'Venues are priced by the hour, not by options.' }]);
    return l.row;
  }

  private checkUnits(v: VendorListingRow, input: ListingOptionInput, current?: VendorListingRow['services'][number]): void {
    const form = LISTING_FORMS[v.category];
    const issues: { path: string; message: string }[] = [];
    const before = new Map((current?.packages ?? []).map((p) => [p.id, p.unit]));
    input.packages.forEach((p, i) => {
      if (p.id && !before.has(p.id)) issues.push({ path: `packages.${i}`, message: 'This package no longer exists. Reload the page.' });
      else if (!form.units.includes(p.unit) && before.get(p.id ?? '') !== p.unit) issues.push({ path: `packages.${i}.unit`, message: 'That way of pricing is not used in this category.' });
      if (p.priceMinor * (p.maxQuantity ?? p.minQuantity) > MAX_TOTAL_MINOR) issues.push({ path: `packages.${i}.priceMinor`, message: 'At the most you allow, this total is too large to book online.' });
    });
    const extras = new Map((current?.extras ?? []).map((e) => [e.id, e.unit]));
    input.extras.forEach((e, i) => {
      if (e.id && !extras.has(e.id)) issues.push({ path: `extras.${i}`, message: 'This additional service no longer exists. Reload the page.' });
      else if (!form.extraUnits.includes(e.unit) && extras.get(e.id ?? '') !== e.unit) issues.push({ path: `extras.${i}.unit`, message: 'That way of pricing is not used in this category.' });
    });
    if (issues.length) throw Errors.validation(issues);
  }

  private optionData(v: VendorListingRow, input: ListingOptionInput) {
    const { name, subtitle, description, features, specs, active } = input;
    return { name, subtitle, description, features, specs, active, capacity: LISTING_FORMS[v.category].option.capacity ? input.capacity : null };
  }

  /** The group size customers filter by follows the largest option still on sale. */
  private async refreshListing(tx: Tx, v: VendorListingRow): Promise<void> {
    if (VENDOR_CATEGORY_INFO[v.category].capacityLabel) {
      const { _max } = await tx.vendorService.aggregate({ where: { vendorId: v.id, active: true }, _max: { capacity: true } });
      if (_max.capacity) await tx.vendor.update({ where: { id: v.id }, data: { maxCapacity: _max.capacity } });
    }
    await refreshVendorStats(tx, v.id);
  }

  async addOption(a: BusinessActor, id: string, input: ListingOptionInput): Promise<Listing> {
    return this.locked(id, async (tx) => {
      const v = await this.vendorListing(tx, a, id);
      if (v.services.length >= MAX_OPTIONS) throw Errors.conflict(`A listing can have up to ${MAX_OPTIONS} ${VENDOR_CATEGORY_INFO[v.category].optionNoun[1]}.`);
      this.checkUnits(v, input);
      const images = await this.photos.resolve(tx, a.organizationId, v.images.concat(v.services.flatMap((s) => s.images)), input.photos, input.name);
      const taken = new Set(v.services.map((s) => s.slug));
      const base = slugBase(input.name, 60) || VENDOR_CATEGORY_INFO[v.category].optionNoun[0];
      let slug = base;
      for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
      const created = await tx.vendorService.create({
        data: {
          vendorId: id,
          slug,
          pricingModel: LISTING_FORMS[v.category].pricingModel,
          position: Math.max(-1, ...v.services.map((s) => s.position)) + 1,
          ...this.optionData(v, input),
          images: { create: images.map((image, position) => ({ ...image, position })) },
          packages: { create: input.packages.map(({ id: _id, ...p }, position) => ({ ...p, position })) },
          extras: { create: input.extras.map(({ id: _id, ...e }, position) => ({ ...e, position })) },
        },
        select: { id: true },
      });
      await this.refreshListing(tx, v);
      await auditBusiness(tx, a, 'option.created', 'vendor_service', created.id, { listingId: id, name: input.name });
      return this.keepPublishable(tx, a.organizationId, id);
    });
  }

  /**
   * Packages and extras are changed in place, never recreated: plans that hold them keep their link,
   * see the new price as a change to accept, and bookings keep the price that was agreed.
   */
  async updateOption(a: BusinessActor, id: string, optionId: string, input: ListingOptionInput): Promise<Listing> {
    return this.locked(id, async (tx) => {
      const v = await this.vendorListing(tx, a, id);
      const option = v.services.find((s) => s.id === optionId);
      if (!option) throw Errors.notFound('Option');
      this.checkUnits(v, input, option);
      const images = await this.photos.resolve(tx, a.organizationId, v.images.concat(v.services.flatMap((s) => s.images)), input.photos, input.name);
      const own = { serviceId: optionId };

      await tx.vendorService.update({ where: { id: optionId }, data: this.optionData(v, input) });
      await tx.vendorServiceImage.deleteMany({ where: own });
      await tx.vendorServiceImage.createMany({ data: images.map((image, position) => ({ ...image, position, ...own })) });

      await tx.vendorPackage.deleteMany({ where: { ...own, id: { notIn: input.packages.flatMap((p) => (p.id ? [p.id] : [])) } } });
      await tx.vendorPackage.updateMany({ where: own, data: { position: { increment: PARK } } });
      for (const [position, { id: packageId, ...p }] of input.packages.entries()) {
        if (packageId) await tx.vendorPackage.update({ where: { id: packageId }, data: { ...p, position } });
        else await tx.vendorPackage.create({ data: { ...p, position, ...own } });
      }
      await tx.vendorExtra.deleteMany({ where: { ...own, id: { notIn: input.extras.flatMap((e) => (e.id ? [e.id] : [])) } } });
      await tx.vendorExtra.updateMany({ where: own, data: { position: { increment: PARK } } });
      for (const [position, { id: extraId, ...e }] of input.extras.entries()) {
        if (extraId) await tx.vendorExtra.update({ where: { id: extraId }, data: { ...e, position } });
        else await tx.vendorExtra.create({ data: { ...e, position, ...own } });
      }
      await this.refreshListing(tx, v);

      const old = new Map([...option.packages, ...option.extras].map((p) => [p.id, p.priceMinor]));
      const changes = [...input.packages, ...input.extras].flatMap((p) => (p.id && old.get(p.id) !== p.priceMinor ? [{ item: p.name, from: old.get(p.id)!, to: p.priceMinor }] : []));
      if (changes.length) await auditBusiness(tx, a, 'listing.price_changed', 'listing', id, { name: `${v.name}: ${input.name}`, currency: v.currency, changes });
      else await auditBusiness(tx, a, 'option.updated', 'vendor_service', optionId, { listingId: id, name: input.name });
      return this.keepPublishable(tx, a.organizationId, id);
    });
  }

  async removeOption(a: BusinessActor, id: string, optionId: string): Promise<Listing> {
    return this.locked(id, async (tx) => {
      const v = await this.vendorListing(tx, a, id);
      const option = v.services.find((s) => s.id === optionId);
      if (!option) throw Errors.notFound('Option');
      if (option.bookingCount > 0) throw Errors.conflict(`${option.name} has bookings on record, so it cannot be deleted. Pause it instead: customers will no longer see it.`);
      await tx.vendorService.delete({ where: { id: optionId } });
      await this.refreshListing(tx, v);
      await auditBusiness(tx, a, 'option.deleted', 'vendor_service', optionId, { listingId: id, name: option.name });
      return this.keepPublishable(tx, a.organizationId, id);
    });
  }

  // ── Publishing ─────────────────────────────────────────────────────────────────────────────────

  async publish(a: BusinessActor, id: string): Promise<Listing> {
    return this.locked(id, async (tx) => {
      const l = await this.find(tx, a.organizationId, id);
      if (l.row.status === 'SUSPENDED') throw Errors.invalidTransition('This listing was suspended by the platform and cannot be published.');
      if (l.row.status === 'PUBLISHED') return toListing(l);
      const checks = this.checks(l);
      if (checks.some((c) => !c.done)) throw notReady(checks, 'Finish the checklist to publish this listing.');
      if (l.kind === 'VENDOR') await tx.vendor.update({ where: { id }, data: { status: 'PUBLISHED' } });
      else await tx.venue.update({ where: { id }, data: { status: 'PUBLISHED' } });
      await auditBusiness(tx, a, 'listing.published', 'listing', id, { name: l.row.name });
      return toListing(await this.find(tx, a.organizationId, id));
    });
  }

  /** Takes it off the marketplace. Confirmed bookings stand. */
  async unpublish(a: BusinessActor, id: string): Promise<Listing> {
    return this.locked(id, async (tx) => {
      const l = await this.find(tx, a.organizationId, id);
      if (l.row.status === 'SUSPENDED') throw Errors.invalidTransition('This listing was suspended by the platform.');
      if (l.row.status !== 'PUBLISHED') return toListing(l);
      if (l.kind === 'VENDOR') await tx.vendor.update({ where: { id }, data: { status: 'DRAFT' } });
      else await tx.venue.update({ where: { id }, data: { status: 'DRAFT' } });
      await auditBusiness(tx, a, 'listing.unpublished', 'listing', id, { name: l.row.name });
      return toListing(await this.find(tx, a.organizationId, id));
    });
  }

  async remove(a: BusinessActor, id: string): Promise<void> {
    await this.locked(id, async (tx) => {
      const l = await this.find(tx, a.organizationId, id);
      if (toListing(l).bookingCount > 0) throw Errors.conflict('This listing has bookings on record, so it cannot be deleted. Unpublish it instead: customers will no longer see it.');
      if (l.kind === 'VENDOR') await tx.vendor.delete({ where: { id } });
      else await tx.venue.delete({ where: { id } });
      await auditBusiness(tx, a, 'listing.deleted', 'listing', id, { name: l.row.name, slug: l.row.slug });
    });
  }
}
