import {
  PLAN_CATEGORY_LABELS,
  summarizeBudget,
  type AddPlanItemInput,
  type BudgetSummaryDto,
  type FlightOffer,
  type Plan,
  type PlanItem,
  type UpdatePlanItemInput,
} from '@event-platform/shared';
import { z } from 'zod';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import { Prisma, type PrismaClient } from '../../lib/prisma.js';
import { flightDetails, flightItem, flightsUnavailable, savedFlightPrice, storedFlightSchema, type FlightDesk } from '../flights/flight-offers.js';
import { assertCan, can, type WorkspaceAccess } from './access.js';
import { logActivity, notify, workspaceHref } from './journal.js';
import { ITEM_SELECT, toPlanItem, type ItemRow } from './mapper.js';
import {
  ListingGoneError,
  VENDOR_OPTION_INCLUDE,
  awaiting,
  isNotFound,
  pendingPriceSchema,
  priceLinesSchema,
  priceVendorOption,
  priceVenue,
  samePrice,
  storedVendorConfigSchema,
  storedVenueConfigSchema,
  type PriceSnapshot,
  type VendorOptionRow,
  type StoredVendorConfig,
} from './pricing.js';

type Db = PrismaClient | Prisma.TransactionClient;

export const MAX_ITEMS_PER_WORKSPACE = 300;

const priceData = (p: PriceSnapshot, at: Date) => ({
  priceStatus: p.status,
  priceCurrency: p.currency,
  priceLines: p.lines as unknown as Prisma.InputJsonValue,
  priceTotalMinor: p.totalMinor,
  priceNote: p.note,
  pricedAt: p.status === 'AWAITING' ? null : at,
});

/** What a new plan item is, resolved from the marketplace (never from the client). */
export interface ResolvedItem {
  data: Omit<Prisma.PlanItemUncheckedCreateInput, 'workspaceId' | 'status' | 'notes' | 'addedById'>;
}

const MAX_DETAILS = 8;
const specsSchema = z.array(z.object({ label: z.string(), value: z.string() })).catch([]);

/** What the venue listing says that matters when planning: capacity, address, a few facilities. */
export function venueFacts(v: { city: string; region: string; address: string; maxCapacity: number; facilities: string[] }) {
  return {
    location: [v.address, v.city].filter(Boolean).join(', ').slice(0, 200) || null,
    details: [`Up to ${v.maxCapacity} guests`, ...v.facilities].slice(0, MAX_DETAILS),
  };
}

/** The chosen package's inclusions, then the option's own facts (vehicle model, seats, features). */
export function optionFacts(
  vendor: { city: string; region: string },
  option: { capacity: number | null; features: string[]; specs: Prisma.JsonValue; packages: readonly { name: string; includes: string[] }[] },
  packageName: string | null,
) {
  const pkg = option.packages.find((p) => p.name === packageName) ?? (option.packages.length === 1 ? option.packages[0] : undefined);
  const specs = specsSchema.parse(option.specs).map((s) => `${s.label}: ${s.value}`);
  const details = [...(pkg?.includes ?? []), ...specs, ...(option.capacity ? [`Up to ${option.capacity} guests`] : []), ...option.features];
  return {
    location: [vendor.city, vendor.region].filter((x, i, a) => x && a.indexOf(x) === i).join(', ').slice(0, 200) || null,
    details: [...new Set(details)].slice(0, MAX_DETAILS),
  };
}

/** What the plan needs to know about its event. */
type PlanEvent = { budgetMinor: number | null; currency: string; ownerId: string };

export class PlanService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly flights: FlightDesk | null = null,
  ) {}

  // ── Resolving listings ───────────────────────────────────────────────────────────────────

  async loadVendorOption(db: Db, vendorSlug: string, optionSlug: string) {
    const vendor = await db.vendor.findFirst({
      where: { slug: vendorSlug, status: 'PUBLISHED' },
      select: {
        id: true,
        slug: true,
        name: true,
        category: true,
        currency: true,
        city: true,
        region: true,
        images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } },
        services: { where: { slug: optionSlug, active: true }, include: VENDOR_OPTION_INCLUDE },
      },
    });
    const option = vendor?.services[0];
    if (!vendor || !option) throw Errors.notFound('Vendor option');
    return { vendor, option };
  }

  /** Looks the listing up and prices it; the client only names what it wants. */
  async resolve(db: Db, input: AddPlanItemInput, workspaceCurrency: string): Promise<ResolvedItem> {
    const now = this.clock();
    if (input.source === 'VENUE') {
      const venue = await db.venue.findFirst({
        where: { id: input.venueId, status: 'PUBLISHED' },
        select: { id: true, slug: true, name: true, tagline: true, city: true, region: true, address: true, maxCapacity: true, facilities: true, images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } } },
      });
      if (!venue) throw Errors.notFound('Venue');
      const schedule = input.schedule ?? null;
      const price = await priceVenue(db, this.clock, venue.id, schedule);
      return {
        data: {
          category: 'VENUES',
          source: 'VENUE',
          title: venue.name,
          subtitle: venue.tagline,
          providerName: null,
          imageUrl: venue.images[0]?.url ?? null,
          imageAlt: venue.images[0]?.alt ?? null,
          venueId: venue.id,
          listingSlug: venue.slug,
          ...venueFacts(venue),
          configuration: { schedule },
          ...priceData(price, now),
        },
      };
    }
    if (input.source === 'VENDOR_OPTION') {
      const { vendor, option } = await this.loadVendorOption(db, input.vendorSlug, input.optionSlug);
      const { price, config } = priceVendorOption(vendor.currency, option, input, { strict: true });
      const image = option.images[0] ?? vendor.images[0] ?? null;
      return {
        data: {
          category: vendor.category,
          source: 'VENDOR_OPTION',
          title: option.name,
          subtitle: option.subtitle || null,
          providerName: vendor.name,
          imageUrl: image?.url ?? null,
          imageAlt: image?.alt ?? null,
          vendorId: vendor.id,
          listingSlug: vendor.slug,
          optionSlug: option.slug,
          ...optionFacts(vendor, option, config.packageName),
          configuration: config as unknown as Prisma.InputJsonValue,
          ...priceData(price, now),
        },
      };
    }
    if (input.source === 'FLIGHT') {
      if (!this.flights) throw flightsUnavailable();
      return this.flightItem(await this.flights.offer(input.offerId));
    }
    const price = customPrice(input.title, input.amountMinor ?? null, input.currency ?? workspaceCurrency);
    return {
      data: {
        category: input.category,
        source: 'CUSTOM',
        title: input.title,
        subtitle: input.subtitle ?? null,
        configuration: {},
        ...priceData(price, now),
      },
    };
  }

  /** The offer as it is now is kept with the item: a flight has no listing to look up again later. */
  flightItem(offer: FlightOffer): ResolvedItem {
    return { data: { ...flightItem(offer), configuration: { offer } as unknown as Prisma.InputJsonValue, ...priceData(savedFlightPrice(offer), this.clock()) } };
  }

  private savedFlight(db: Db, access: WorkspaceAccess, offerId: string) {
    return db.planItem.findFirst({
      where: { workspaceId: access.workspaceId, deletedAt: null, source: 'FLIGHT', configuration: { path: ['offer', 'id'], equals: offerId } },
      select: { id: true, priceStatus: true },
    });
  }

  /** Where a booking of this flight goes: the item that has it saved, or (undefined) a new one, if the plan has room. */
  async roomForFlight(db: Db, access: WorkspaceAccess, offerId: string): Promise<string | undefined> {
    const saved = await this.savedFlight(db, access, offerId);
    if (saved?.priceStatus === 'BOOKED') throw Errors.conflict('That flight is already booked for this event.');
    if (!saved) await this.assertRoom(db, access);
    return saved?.id;
  }

  private async assertRoom(db: Db, access: WorkspaceAccess): Promise<void> {
    const count = await db.planItem.count({ where: { workspaceId: access.workspaceId, deletedAt: null } });
    if (count >= MAX_ITEMS_PER_WORKSPACE) throw Errors.conflict(`A plan can hold up to ${MAX_ITEMS_PER_WORKSPACE} items.`);
  }

  // ── Commands ─────────────────────────────────────────────────────────────────────────────

  async add(access: WorkspaceAccess, input: AddPlanItemInput): Promise<PlanItem> {
    assertCan(access, input.status === 'SELECTED' ? 'plan:decide' : 'plan:save');
    const ws = await this.prisma.workspace.findUniqueOrThrow({ where: { id: access.workspaceId }, select: { currency: true } });
    await this.assertRoom(this.prisma, access);
    const resolved = await this.resolve(this.prisma, input, ws.currency);
    if (input.source === 'FLIGHT' && (await this.savedFlight(this.prisma, access, input.offerId))) throw Errors.conflict('That flight is already in this event.');
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.planItem.create({
        data: { ...resolved.data, workspaceId: access.workspaceId, status: input.status, notes: input.notes ?? null, addedById: access.userId },
        select: ITEM_SELECT,
      });
      await logActivity(
        tx,
        access.workspaceId,
        access.userId,
        input.status === 'SELECTED' ? 'item.selected' : 'item.saved',
        `${input.status === 'SELECTED' ? 'Chose' : 'Saved'} ${created.title} in ${PLAN_CATEGORY_LABELS[created.category]}`,
      );
      return created;
    });
    return toPlanItem(row);
  }

  private async findItem(db: Db, access: WorkspaceAccess, itemId: string, { includeDeleted = false } = {}): Promise<ItemRow> {
    const item = await db.planItem.findFirst({
      where: { id: itemId, workspaceId: access.workspaceId, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: ITEM_SELECT,
    });
    if (!item) throw Errors.notFound('Plan item');
    return item;
  }

  /** Versioned write: the update only applies to the version the caller saw. */
  private async writeVersioned(db: Db, item: { id: string }, version: number, data: Prisma.PlanItemUncheckedUpdateManyInput): Promise<void> {
    const { count } = await db.planItem.updateMany({ where: { id: item.id, version }, data: { ...data, version: { increment: 1 } } });
    if (count === 0) throw Errors.versionConflict('This item');
  }

  /** Saved while typing: one statement finds the item, checks its version and writes; then it is read once. */
  private async saveNote(access: WorkspaceAccess, itemId: string, input: UpdatePlanItemInput): Promise<PlanItem> {
    const { count } = await this.prisma.planItem.updateMany({
      where: { id: itemId, workspaceId: access.workspaceId, deletedAt: null, version: input.version },
      data: { ...(input.notes === undefined ? {} : { notes: input.notes }), version: { increment: 1 } },
    });
    const item = await this.findItem(this.prisma, access, itemId);
    if (count === 0) throw Errors.versionConflict('This item');
    return toPlanItem(item);
  }

  async update(access: WorkspaceAccess, itemId: string, input: UpdatePlanItemInput): Promise<PlanItem> {
    const onlyNotes = Object.keys(input).every((k) => k === 'notes' || k === 'version');
    if (onlyNotes && can(access, 'plan:save')) return this.saveNote(access, itemId, input);

    const item = await this.findItem(this.prisma, access, itemId);
    const touchesPlan =
      item.status === 'SELECTED' ||
      input.status !== undefined ||
      input.bookingId !== undefined;
    assertCan(access, !onlyNotes && touchesPlan ? 'plan:decide' : 'plan:save');

    const now = this.clock();
    const data: Prisma.PlanItemUncheckedUpdateManyInput = {};
    if (input.notes !== undefined) data.notes = input.notes;
    const changesListing = input.vendor !== undefined || input.venue !== undefined || input.title !== undefined || input.amountMinor !== undefined || input.currency !== undefined || input.subtitle !== undefined;

    if (item.priceStatus === 'BOOKED' && changesListing) {
      throw Errors.invalidTransition('This item has a confirmed booking: its agreed price and details are kept.');
    }
    if (input.status !== undefined) {
      if (input.status === 'SELECTED' && item.listingState === 'UNAVAILABLE') {
        throw Errors.invalidTransition('This listing is no longer available, so it cannot be chosen.');
      }
      if (input.status === 'SAVED' && item.priceStatus === 'BOOKED') {
        throw Errors.invalidTransition('A booked item stays chosen. Unlink the booking first.');
      }
      data.status = input.status;
    }
    if (input.vendor !== undefined) {
      if (item.source !== 'VENDOR_OPTION' || !item.listingSlug || !item.optionSlug) throw Errors.validation([{ path: 'vendor', message: 'Only vendor options have a package.' }]);
      const { vendor, option } = await this.loadVendorOption(this.prisma, item.listingSlug, item.optionSlug).catch((e: unknown) => {
        throw isNotFound(e) ? Errors.invalidTransition('This listing is no longer available.') : e;
      });
      const current = storedVendorConfigSchema.parse(item.configuration);
      const merged = {
        packageId: input.vendor.packageId === undefined ? current.packageId : input.vendor.packageId,
        quantities: input.vendor.quantities ?? current.quantities,
        extras: input.vendor.extras ?? current.extras.map((e) => ({ id: e.id, quantity: e.quantity })),
      };
      const { price, config } = priceVendorOption(vendor.currency, option, merged, { strict: true });
      Object.assign(data, priceData(price, now), { configuration: config as unknown as Prisma.InputJsonValue, listingState: 'AVAILABLE', pendingPrice: Prisma.DbNull });
    }
    if (input.venue !== undefined) {
      if (item.source !== 'VENUE' || !item.venueId) throw Errors.validation([{ path: 'venue', message: 'Only venues have a schedule.' }]);
      const schedule = input.venue.schedule ?? null;
      const price = await priceVenue(this.prisma, this.clock, item.venueId, schedule).catch((e: unknown) => {
        throw isNotFound(e) ? Errors.invalidTransition('This venue is no longer available.') : e;
      });
      Object.assign(data, priceData(price, now), { configuration: { schedule }, listingState: 'AVAILABLE', pendingPrice: Prisma.DbNull });
    }
    if (item.source === 'CUSTOM') {
      if (input.title !== undefined) data.title = input.title;
      if (input.subtitle !== undefined) data.subtitle = input.subtitle;
      if (input.amountMinor !== undefined || input.currency !== undefined) {
        const amount = input.amountMinor === undefined ? item.priceTotalMinor : input.amountMinor;
        const currency = input.currency ?? item.priceCurrency ?? (await this.workspaceCurrency(access.workspaceId));
        Object.assign(data, priceData(customPrice(input.title ?? item.title, amount, currency), now));
      }
    } else if (input.title !== undefined || input.subtitle !== undefined || input.amountMinor !== undefined || input.currency !== undefined) {
      throw Errors.validation([{ path: 'title', message: 'Listing details come from the marketplace and cannot be edited.' }]);
    }

    const row = await this.prisma.$transaction(async (tx) => {
      if (input.bookingId !== undefined) Object.assign(data, await this.bookingLink(tx, access, item, input.bookingId, now));
      await this.writeVersioned(tx, item, input.version, data);
      if (input.status && input.status !== item.status) {
        await logActivity(tx, access.workspaceId, access.userId, input.status === 'SELECTED' ? 'item.selected' : 'item.unselected', `${input.status === 'SELECTED' ? 'Chose' : 'Moved back to saved:'} ${item.title}`);
      } else {
        await logActivity(tx, access.workspaceId, access.userId, 'item.updated', `Updated ${item.title}`);
      }
      return tx.planItem.findUniqueOrThrow({ where: { id: item.id }, select: ITEM_SELECT });
    });
    return toPlanItem(row);
  }

  /** Link (or unlink) one of the owner's own confirmed bookings of this venue. Never creates one. */
  private async bookingLink(tx: Prisma.TransactionClient, access: WorkspaceAccess, item: ItemRow, bookingId: string | null, now: Date) {
    if (item.source !== 'VENUE' || !item.venueId) throw Errors.validation([{ path: 'bookingId', message: 'Only venue items can be linked to a booking.' }]);
    if (bookingId === null) {
      if (!item.bookingId) return {};
      const config = storedVenueConfigSchema.parse(item.configuration);
      const price = await priceVenue(tx, this.clock, item.venueId, config.schedule).catch((e: unknown) => {
        if (isNotFound(e)) return awaiting('This venue is no longer listed.');
        throw e;
      });
      return { bookingId: null, ...priceData(price, now) };
    }
    const booking = await tx.booking.findFirst({
      where: { id: bookingId, customerId: access.ownerId, venueId: item.venueId, status: 'CONFIRMED' },
      select: { id: true, totalMinor: true, currency: true, confirmedAt: true, startsAt: true },
    });
    if (!booking) throw Errors.notFound('Confirmed booking');
    const already = await tx.workspaceRecord.findFirst({ where: { workspaceId: access.workspaceId, bookingId: booking.id, kind: 'BOOKING_CONFIRMATION' }, select: { id: true } });
    if (!already) {
      await tx.workspaceRecord.create({
        data: {
          workspaceId: access.workspaceId,
          kind: 'BOOKING_CONFIRMATION',
          title: `Booking confirmed: ${item.title}`,
          note: `Confirmed on ${booking.confirmedAt.toISOString().slice(0, 10)}. Agreed total ${booking.currency} ${(booking.totalMinor / 100).toFixed(2)}.`,
          date: new Date(`${booking.startsAt.toISOString().slice(0, 10)}T00:00:00Z`),
          itemId: item.id,
          bookingId: booking.id,
          system: true,
          createdById: access.userId,
        },
      });
    }
    return {
      bookingId: booking.id,
      status: 'SELECTED' as const,
      priceStatus: 'BOOKED' as const,
      priceCurrency: booking.currency,
      priceLines: [{ kind: 'BOOKED', label: 'Confirmed booking', detail: null, amountMinor: booking.totalMinor }],
      priceTotalMinor: booking.totalMinor,
      priceNote: null,
      pricedAt: booking.confirmedAt,
      listingState: 'AVAILABLE' as const,
      pendingPrice: Prisma.DbNull,
    };
  }

  /**
   * Puts a booking that was just confirmed into the event's My Choices, inside the booking's own
   * transaction: an item the customer named (e.g. from Maybe) is confirmed in place, otherwise the
   * listing is added. The agreed booking price replaces the listed one.
   */
  async attachBooking(
    tx: Prisma.TransactionClient,
    access: WorkspaceAccess,
    input: {
      planItemId?: string | undefined;
      resolved: ResolvedItem;
      link: { bookingId: string } | { vendorBookingId: string } | { flightBookingId: string };
      currency: string;
      totalMinor: number;
      when: string;
      date: string;
      /** Set when nothing real was booked: said wherever the booking is. */
      sample?: string;
    },
  ): Promise<string> {
    assertCan(access, 'plan:decide');
    const now = this.clock();
    const d = input.resolved.data;
    // The listing as booked (schedule, facts, photo); undefined fields are left as they are.
    const listing = Object.fromEntries(
      Object.entries({ configuration: d.configuration, details: d.details, location: d.location, imageUrl: d.imageUrl, imageAlt: d.imageAlt }).filter(([, v]) => v !== undefined),
    ) as Prisma.PlanItemUncheckedUpdateInput;
    const booked = {
      ...input.link,
      status: 'SELECTED' as const,
      priceStatus: 'BOOKED' as const,
      priceCurrency: input.currency,
      priceLines: [{ kind: 'BOOKED', label: input.sample ? 'Test booking' : 'Confirmed booking', detail: input.when, amountMinor: input.totalMinor }] as unknown as Prisma.InputJsonValue,
      priceTotalMinor: input.totalMinor,
      priceNote: input.sample ?? null,
      pricedAt: now,
      listingState: 'AVAILABLE' as const,
      pendingPrice: Prisma.DbNull,
    };
    let itemId: string;
    if (input.planItemId) {
      const item = await this.findItem(tx, access, input.planItemId);
      const same =
        d.source === 'FLIGHT'
          ? item.source === 'FLIGHT' // found by its offer, in roomForFlight
          : d.source === 'VENUE'
            ? item.venueId === d.venueId
            : item.vendorId === d.vendorId && item.optionSlug === d.optionSlug;
      if (!same) throw Errors.validation([{ path: 'planItemId', message: 'That plan item is a different listing.' }]);
      if (item.priceStatus === 'BOOKED') throw Errors.invalidTransition('That item is already booked.');
      await tx.planItem.update({ where: { id: item.id }, data: { ...listing, ...booked, version: { increment: 1 } } });
      itemId = item.id;
    } else {
      await this.assertRoom(tx, access);
      const created = await tx.planItem.create({ data: { ...d, ...booked, workspaceId: access.workspaceId, addedById: access.userId }, select: { id: true } });
      itemId = created.id;
    }
    await tx.workspaceRecord.create({
      data: {
        workspaceId: access.workspaceId,
        kind: 'BOOKING_CONFIRMATION',
        title: `${input.sample ? 'Test booking' : 'Booked'}: ${d.title}`,
        note: `${input.when}. Agreed total ${input.currency} ${(input.totalMinor / 100).toFixed(2)}.${input.sample ? ` ${input.sample}` : ''}`,
        date: new Date(`${input.date}T00:00:00Z`),
        itemId,
        bookingId: 'bookingId' in input.link ? input.link.bookingId : null,
        system: true,
        createdById: access.userId,
      },
    });
    await logActivity(tx, access.workspaceId, access.userId, 'booking.confirmed', `${input.sample ? 'Made a test booking of' : 'Booked'} ${d.title} (${input.when})`);
    return itemId;
  }

  private async workspaceCurrency(workspaceId: string): Promise<string> {
    return (await this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { currency: true } })).currency;
  }

  async remove(access: WorkspaceAccess, itemId: string, version: number): Promise<void> {
    const item = await this.findItem(this.prisma, access, itemId);
    assertCan(access, item.status === 'SELECTED' ? 'plan:decide' : 'plan:save');
    if (item.priceStatus === 'BOOKED') throw Errors.invalidTransition('A booked item cannot be removed from the plan. Unlink the booking first.');
    await this.prisma.$transaction(async (tx) => {
      await this.writeVersioned(tx, item, version, { deletedAt: this.clock() });
      await logActivity(tx, access.workspaceId, access.userId, 'item.removed', `Removed ${item.title}`);
    });
  }

  async restore(access: WorkspaceAccess, itemId: string): Promise<PlanItem> {
    const item = await this.findItem(this.prisma, access, itemId, { includeDeleted: true });
    assertCan(access, item.status === 'SELECTED' ? 'plan:decide' : 'plan:save');
    if (!item.deletedAt) return toPlanItem(item);
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.planItem.update({ where: { id: item.id }, data: { deletedAt: null, version: { increment: 1 } } });
      await logActivity(tx, access.workspaceId, access.userId, 'item.restored', `Put back ${item.title}`);
      return tx.planItem.findUniqueOrThrow({ where: { id: item.id }, select: ITEM_SELECT });
    });
    return toPlanItem(row);
  }

  /** Swap a chosen item for a saved alternative in the same category; the old one stays saved. */
  async replace(access: WorkspaceAccess, itemId: string, replacementId: string, version: number): Promise<Plan> {
    assertCan(access, 'plan:decide');
    await this.prisma.$transaction(async (tx) => {
      const current = await this.findItem(tx, access, itemId);
      const next = await this.findItem(tx, access, replacementId);
      if (current.status !== 'SELECTED') throw Errors.invalidTransition('Only a chosen item can be replaced.');
      if (current.priceStatus === 'BOOKED') throw Errors.invalidTransition('A booked item cannot be replaced.');
      if (next.id === current.id || next.category !== current.category) throw Errors.validation([{ path: 'replacementId', message: 'Choose another item in the same category.' }]);
      if ((next.source === 'FLIGHT') !== (current.source === 'FLIGHT')) throw Errors.validation([{ path: 'replacementId', message: 'A flight can only be replaced by another flight.' }]);
      if (next.listingState === 'UNAVAILABLE') throw Errors.invalidTransition('That listing is no longer available.');
      await this.writeVersioned(tx, current, version, { status: 'SAVED' });
      await tx.planItem.update({ where: { id: next.id }, data: { status: 'SELECTED', version: { increment: 1 } } });
      await logActivity(tx, access.workspaceId, access.userId, 'item.replaced', `Replaced ${current.title} with ${next.title}`);
    });
    return this.plan(access.workspaceId);
  }

  /** The owner accepts a listing's new price into the plan. */
  async acceptPrice(access: WorkspaceAccess, itemId: string, version: number): Promise<PlanItem> {
    assertCan(access, 'prices:accept');
    const item = await this.findItem(this.prisma, access, itemId);
    if (item.listingState !== 'CHANGED' || !item.pendingPrice) throw Errors.invalidTransition('There is no new price to accept.');
    const pending = pendingPriceSchema.parse(item.pendingPrice);
    const row = await this.prisma.$transaction(async (tx) => {
      await this.writeVersioned(tx, item, version, {
        priceStatus: pending.totalMinor === null ? 'AWAITING' : 'LISTED',
        priceCurrency: pending.currency,
        priceLines: pending.lines as unknown as Prisma.InputJsonValue,
        priceTotalMinor: pending.totalMinor,
        priceNote: pending.note,
        pricedAt: new Date(pending.pricedAt),
        listingState: 'AVAILABLE',
        pendingPrice: Prisma.DbNull,
      });
      await logActivity(tx, access.workspaceId, access.userId, 'price.accepted', `Accepted the new price of ${item.title}`);
      return tx.planItem.findUniqueOrThrow({ where: { id: item.id }, select: ITEM_SELECT });
    });
    return toPlanItem(row);
  }

  /** Brings the customer's saved venues (Maybe / My Choices) into the plan as saved alternatives. */
  async importSelections(access: WorkspaceAccess): Promise<{ added: number }> {
    assertCan(access, 'plan:save');
    const selections = await this.prisma.selection.findMany({
      where: { userId: access.userId, venue: { status: 'PUBLISHED' } },
      select: { venueId: true },
      take: 100,
    });
    const existing = new Set(
      (await this.prisma.planItem.findMany({ where: { workspaceId: access.workspaceId, deletedAt: null, venueId: { not: null } }, select: { venueId: true } })).map((r) => r.venueId),
    );
    const ws = await this.prisma.workspace.findUniqueOrThrow({ where: { id: access.workspaceId }, select: { currency: true } });
    let room = MAX_ITEMS_PER_WORKSPACE - (await this.prisma.planItem.count({ where: { workspaceId: access.workspaceId, deletedAt: null } }));
    let added = 0;
    for (const { venueId } of selections) {
      if (existing.has(venueId)) continue;
      if (room <= 0) break;
      room -= 1;
      const resolved = await this.resolve(this.prisma, { source: 'VENUE', venueId, status: 'SAVED' }, ws.currency);
      await this.prisma.planItem.create({ data: { ...resolved.data, workspaceId: access.workspaceId, status: 'SAVED', addedById: access.userId } });
      added += 1;
    }
    if (added) await logActivity(this.prisma, access.workspaceId, access.userId, 'item.imported', `Brought in ${added} saved venue${added === 1 ? '' : 's'}`);
    return { added };
  }

  // ── Reads ────────────────────────────────────────────────────────────────────────────────

  async items(workspaceId: string): Promise<ItemRow[]> {
    return this.prisma.planItem.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: [{ status: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: ITEM_SELECT,
    });
  }

  async plan(workspaceId: string): Promise<Plan> {
    return (await this.read(workspaceId)).plan;
  }

  /** The plan with its listings checked, and whether the check changed anything of the event. Pass the event if it is being read anyway. */
  async read(workspaceId: string, event?: Promise<PlanEvent>): Promise<{ plan: Plan; changed: boolean }> {
    const [rows, ws] = await Promise.all([
      this.items(workspaceId),
      event ?? this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { budgetMinor: true, currency: true, ownerId: true } }),
    ]);
    const changed = await this.check(rows, ws.ownerId);
    const items = (changed ? await this.items(workspaceId) : rows).map(toPlanItem);
    return { plan: { items, budget: budgetFor(items, ws) }, changed };
  }

  // ── Listing changes ──────────────────────────────────────────────────────────────────────

  /**
   * Compares every listing-based item with its listing as published now. A different price is kept
   * aside for the owner to accept — the saved price never changes silently — and a removed listing is
   * marked unavailable with its last known price. Booked items keep their agreed price.
   */
  async refresh(workspaceId: string): Promise<void> {
    await this.read(workspaceId);
  }

  /** Whether anything had to be written, by this request or by another one at the same moment. */
  private async check(rows: readonly ItemRow[], ownerId: string): Promise<boolean> {
    const items = rows.filter((i) => i.source !== 'CUSTOM');
    if (items.length === 0) return false;
    const now = this.clock();

    const vendorIds = [...new Set(items.map((i) => i.vendorId).filter((v): v is string => v !== null))];
    // Just the options in the plan: a vendor may offer sixty, each with its packages and extras.
    const optionSlugs = [...new Set(items.map((i) => i.optionSlug).filter((s): s is string => s !== null))];
    const vendors = vendorIds.length
      ? await this.prisma.vendor.findMany({
          where: { id: { in: vendorIds } },
          select: { id: true, status: true, currency: true, city: true, region: true, services: { where: { active: true, slug: { in: optionSlugs } }, include: VENDOR_OPTION_INCLUDE } },
        })
      : [];
    const vendorById = new Map(vendors.map((v) => [v.id, v]));
    let changed = await this.backfillFacts(items, vendorById);

    for (const item of items) {
      let next: { state: 'AVAILABLE' | 'CHANGED' | 'UNAVAILABLE'; price: PriceSnapshot | null; config?: StoredVendorConfig; why?: string };
      // A booking that was cancelled releases its item: it goes back to the listing's current price.
      const cancelled = item.priceStatus === 'BOOKED';
      if (cancelled && [item.booking, item.vendorBooking, item.flightBooking].some((b) => b?.status === 'CONFIRMED')) continue;
      if (item.priceStatus === 'CUSTOM') {
        continue;
      } else if (item.source === 'FLIGHT') {
        // Opening a plan never asks the airline: the price saved with the flight stands until it is booked.
        next = { state: 'AVAILABLE', price: savedFlightPrice(storedFlightSchema.parse(item.configuration).offer) };
      } else if (item.source === 'VENDOR_OPTION') {
        const vendor = item.vendorId ? vendorById.get(item.vendorId) : undefined;
        const option = vendor?.status === 'PUBLISHED' ? vendor.services.find((s) => s.slug === item.optionSlug) : undefined;
        if (!vendor || !option) {
          next = { state: 'UNAVAILABLE', price: null, why: 'This option is no longer listed.' };
        } else {
          const config = storedVendorConfigSchema.parse(item.configuration);
          try {
            const priced = priceVendorOption(vendor.currency, option, { packageName: config.packageName, packageId: config.packageId, quantities: config.quantities, extras: config.extras }, { strict: false });
            next = { state: 'AVAILABLE', price: priced.price, config: priced.config };
          } catch (error) {
            if (!(error instanceof ListingGoneError)) throw error;
            next = { state: 'UNAVAILABLE', price: null, why: error.message };
          }
        }
      } else {
        const config = storedVenueConfigSchema.parse(item.configuration);
        if (!item.venueId) {
          next = { state: 'UNAVAILABLE', price: null, why: 'This venue is no longer listed.' };
        } else {
          try {
            next = { state: 'AVAILABLE', price: await priceVenue(this.prisma, this.clock, item.venueId, config.schedule) };
          } catch (error) {
            if (!isNotFound(error)) throw error;
            next = { state: 'UNAVAILABLE', price: null, why: 'This venue is no longer listed.' };
          }
        }
      }
      if (cancelled) {
        const price = next.state === 'AVAILABLE' && next.price ? next.price : awaiting('The linked booking was cancelled.');
        next = { state: 'AVAILABLE', price, why: 'booking-cancelled', ...(next.config ? { config: next.config } : {}) };
      }
      if (await this.applyCheck(item, ownerId, next, now)) changed = true;
    }
    return changed;
  }

  /** Items saved before listing facts were kept get them once, from the listing as published now. */
  private async backfillFacts(
    items: readonly ItemRow[],
    vendorById: Map<string, { city: string; region: string; services: VendorOptionRow[] }>,
  ): Promise<boolean> {
    const missing = items.filter((i) => i.details.length === 0 && i.location === null);
    if (missing.length === 0) return false;
    let changed = false;
    const venueIds = [...new Set(missing.map((i) => i.venueId).filter((v): v is string => v !== null))];
    const venues = venueIds.length
      ? await this.prisma.venue.findMany({ where: { id: { in: venueIds } }, select: { id: true, city: true, region: true, address: true, maxCapacity: true, facilities: true } })
      : [];
    const venueById = new Map(venues.map((v) => [v.id, v]));
    for (const item of missing) {
      let facts: { details: string[]; location: string | null } | null = null;
      if (item.venueId && venueById.has(item.venueId)) facts = venueFacts(venueById.get(item.venueId)!);
      const vendor = item.vendorId ? vendorById.get(item.vendorId) : undefined;
      const option = vendor?.services.find((o) => o.slug === item.optionSlug);
      if (vendor && option) facts = optionFacts(vendor, option, storedVendorConfigSchema.parse(item.configuration).packageName);
      if (item.source === 'FLIGHT') facts = { details: flightDetails(storedFlightSchema.parse(item.configuration).offer), location: null };
      if (!facts) continue;
      await this.prisma.planItem.updateMany({ where: { id: item.id, details: { isEmpty: true }, location: null }, data: facts });
      changed = true;
    }
    return changed;
  }

  private async applyCheck(
    item: ItemRow,
    ownerId: string,
    next: { state: 'AVAILABLE' | 'CHANGED' | 'UNAVAILABLE'; price: PriceSnapshot | null; config?: StoredVendorConfig; why?: string },
    now: Date,
  ): Promise<boolean> {
    const snapshot = { currency: item.priceCurrency, lines: priceLinesSchema.parse(item.priceLines), totalMinor: item.priceTotalMinor };
    const workspaceId = item.workspaceId;
    const href = workspaceHref(workspaceId, 'budget');

    if (next.why === 'booking-cancelled' && next.price) {
      const data: Prisma.PlanItemUncheckedUpdateManyInput = { bookingId: null, vendorBookingId: null, flightBookingId: null, listingState: 'AVAILABLE', pendingPrice: Prisma.DbNull, ...priceData(next.price, now) };
      if (next.config) data.configuration = next.config as unknown as Prisma.InputJsonValue;
      await this.guarded(item, data, async (tx) => {
        await logActivity(tx, workspaceId, null, 'booking.cancelled', `The booking for ${item.title} was cancelled`);
        await notify(tx, [ownerId], null, { kind: 'BOOKING', title: `Booking cancelled: ${item.title}`, body: 'It stays in your plan at its listed price, no longer booked.', href, workspaceId, dedupeKey: `booking-cancelled:${item.id}` });
      });
      return true;
    }
    if (next.state === 'UNAVAILABLE') {
      if (item.listingState === 'UNAVAILABLE') return false;
      await this.guarded(item, { listingState: 'UNAVAILABLE', pendingPrice: Prisma.DbNull }, async (tx) => {
        await tx.workspaceRecord.create({ data: { workspaceId, kind: 'PRICE_CHANGE', title: `No longer available: ${item.title}`, note: `${next.why ?? ''} Your plan keeps its last known price; nothing was replaced.`.trim(), itemId: item.id, system: true } });
        await notify(tx, [ownerId], null, { kind: 'PRICE_CHANGE', title: `${item.title} is no longer available`, body: next.why ?? null, href, workspaceId, dedupeKey: `unavailable:${item.id}` });
      });
      return true;
    }
    const price = next.price!;
    const configChanged = next.config && JSON.stringify(next.config) !== JSON.stringify(storedVendorConfigSchema.parse(item.configuration));
    if (item.priceStatus === 'AWAITING' || samePrice(price, snapshot)) {
      // Unchanged (or still awaiting): clear any earlier alert, refresh ids/notes.
      const needs = item.listingState !== 'AVAILABLE' || item.pendingPrice !== null || configChanged || (item.priceStatus === 'AWAITING' && price.status !== 'AWAITING') || item.priceNote !== price.note;
      if (!needs) return false;
      const data: Prisma.PlanItemUncheckedUpdateManyInput = { listingState: 'AVAILABLE', pendingPrice: Prisma.DbNull, priceNote: price.note };
      if (next.config) data.configuration = next.config as unknown as Prisma.InputJsonValue;
      if (item.priceStatus === 'AWAITING' && price.status !== 'AWAITING') Object.assign(data, priceData(price, now));
      await this.guarded(item, data);
      return true;
    }
    const pending = { currency: price.currency, lines: price.lines, totalMinor: price.totalMinor, pricedAt: now.toISOString(), note: price.note };
    const previous = item.pendingPrice ? pendingPriceSchema.parse(item.pendingPrice) : null;
    if (previous && samePrice(previous, pending)) return false;
    const data: Prisma.PlanItemUncheckedUpdateManyInput = { listingState: 'CHANGED', pendingPrice: pending as unknown as Prisma.InputJsonValue };
    if (next.config) data.configuration = next.config as unknown as Prisma.InputJsonValue;
    await this.guarded(item, data, async (tx) => {
      const fmt = (c: string | null, m: number | null) => (m === null ? 'awaiting confirmation' : `${c} ${(m / 100).toFixed(2)}`);
      const note = `Listed price changed from ${fmt(snapshot.currency, snapshot.totalMinor)} to ${fmt(price.currency, price.totalMinor)}. Your plan keeps the earlier price until you accept the new one.`;
      await tx.workspaceRecord.create({ data: { workspaceId, kind: 'PRICE_CHANGE', title: `Price change: ${item.title}`, note, itemId: item.id, system: true } });
      await notify(tx, [ownerId], null, {
        kind: 'PRICE_CHANGE',
        title: `New price for ${item.title}`,
        body: note,
        href,
        workspaceId,
        dedupeKey: `price:${item.id}:${price.currency}:${price.totalMinor}`,
      });
    });
    return true;
  }

  /**
   * Writes a price-check result only if nobody changed the item meanwhile (same version, taken under
   * a per-item advisory lock), so concurrent page loads record a change exactly once. System checks
   * do not bump the version: they never overwrite what a person chose.
   */
  private async guarded(item: ItemRow, data: Prisma.PlanItemUncheckedUpdateManyInput, after?: (tx: Prisma.TransactionClient) => Promise<void>): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${item.id}, 0))`;
      const current = await tx.planItem.findUnique({ where: { id: item.id }, select: { version: true, listingState: true, pendingPrice: true, priceTotalMinor: true, bookingId: true, vendorBookingId: true, flightBookingId: true } });
      if (!current || current.version !== item.version) return;
      if (
        current.listingState !== item.listingState ||
        JSON.stringify(current.pendingPrice) !== JSON.stringify(item.pendingPrice) ||
        current.priceTotalMinor !== item.priceTotalMinor ||
        current.bookingId !== item.bookingId ||
        current.vendorBookingId !== item.vendorBookingId ||
        current.flightBookingId !== item.flightBookingId
      ) {
        return; // another request already recorded this check
      }
      await tx.planItem.updateMany({ where: { id: item.id, version: item.version }, data });
      await after?.(tx);
    });
  }
}

export function customPrice(title: string, amountMinor: number | null, currency: string): PriceSnapshot {
  if (amountMinor === null) return awaiting('Add an amount when you know it.');
  return { status: 'CUSTOM', currency, lines: [{ kind: 'CUSTOM', label: title, detail: null, amountMinor }], totalMinor: amountMinor, note: null };
}

export function budgetFor(items: readonly PlanItem[], ws: { budgetMinor: number | null; currency: string }): BudgetSummaryDto {
  return summarizeBudget(
    items.map((i) => ({ status: i.status, listingState: i.listingState, price: i.price })),
    ws.budgetMinor === null ? null : { currency: ws.currency, amountMinor: ws.budgetMinor },
  );
}
