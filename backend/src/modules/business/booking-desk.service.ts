import {
  UPCOMING_DAYS,
  addDays,
  bookingWhenLabel,
  localDateOf,
  type BookingBucket,
  type BookingCounts,
  type BookingSource,
  type BusinessBooking,
  type BusinessBookingList,
  type QuoteDto,
} from '@event-platform/shared';
import { z } from 'zod';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { bookedOption } from '../bookings/booked-option.js';
import { isoDate } from '../bookings/vendor-calendar.js';
import { notify, workspaceHref } from '../workspaces/journal.js';
import type { PlanService } from '../workspaces/plan.service.js';
import { auditBusiness, type BusinessActor } from './actor.js';

const dbDate = (d: string) => new Date(`${d}T00:00:00Z`);
const TX = { maxWait: 10_000, timeout: 15_000 };
const COVER = { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true, credit: true } } as const;
const CUSTOMER = { select: { displayName: true, email: true } } as const;

const VENDOR_SELECT = {
  id: true,
  status: true,
  period: true,
  startDate: true,
  endDate: true,
  packageName: true,
  configuration: true,
  currency: true,
  totalMinor: true,
  priceLines: true,
  notes: true,
  confirmedAt: true,
  cancelledAt: true,
  cancelledBySupplier: true,
  cancelReason: true,
  customer: CUSTOMER,
  vendor: { select: { id: true, name: true, category: true, timezone: true, images: COVER } },
  service: { select: { name: true, subtitle: true, images: COVER } },
} satisfies Prisma.VendorBookingSelect;

const VENUE_SELECT = {
  id: true,
  status: true,
  period: true,
  startsAt: true,
  endsAt: true,
  currency: true,
  totalMinor: true,
  depositMinor: true,
  confirmedAt: true,
  cancelledAt: true,
  cancelledBySupplier: true,
  cancelReason: true,
  customer: CUSTOMER,
  venue: { select: { id: true, name: true, images: COVER } },
  bookingRequest: { select: { timezone: true, guestCount: true, eventType: true, notes: true, quote: true } },
} satisfies Prisma.BookingSelect;

const REQUEST_SELECT = {
  id: true,
  status: true,
  period: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  guestCount: true,
  eventType: true,
  notes: true,
  currency: true,
  totalMinor: true,
  depositMinor: true,
  quote: true,
  createdAt: true,
  respondedAt: true,
  declineReason: true,
  customer: CUSTOMER,
  venue: { select: { id: true, name: true, images: COVER } },
  booking: { select: { id: true } },
} satisfies Prisma.BookingRequestSelect;

type VendorRow = Prisma.VendorBookingGetPayload<{ select: typeof VENDOR_SELECT }>;
type VenueRow = Prisma.BookingGetPayload<{ select: typeof VENUE_SELECT }>;
type RequestRow = Prisma.BookingRequestGetPayload<{ select: typeof REQUEST_SELECT }>;

const lineSchema = z.array(z.object({ label: z.string(), detail: z.string().nullable().default(null), amountMinor: z.number().int() }));
const configSchema = z.object({ quantities: z.record(z.string(), z.number().int()).default({}) }).catch({ quantities: {} });
const QUANTITY_LABELS: Record<string, string> = { guests: 'Guests', hours: 'Hours', days: 'Days', items: 'Items', trips: 'Trips', rooms: 'Rooms', nights: 'Nights' };

/** Short code both sides can quote, e.g. "3F2A91C7". */
const reference = (id: string) => id.slice(0, 8).toUpperCase();
const quoteLines = (quote: Prisma.JsonValue) => ((quote as unknown as QuoteDto).lines ?? []).map((l) => ({ label: l.label, detail: null, amountMinor: l.amountMinor }));

function hours(startsAt: Date, endsAt: Date, timeZone: string): string {
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${time.format(startsAt)} – ${time.format(endsAt)}`;
}

export function vendorBookingDto(b: VendorRow, now: Date): BusinessBooking {
  const today = localDateOf(now, b.vendor.timezone);
  const startDate = isoDate(b.startDate);
  const endDate = isoDate(b.endDate);
  const { quantities } = configSchema.parse(b.configuration ?? {});
  const { name, subtitle, includes } = bookedOption(b.configuration, b.service);
  return {
    id: b.id,
    source: 'VENDOR',
    status: b.status === 'CANCELLED' ? 'CANCELLED' : endDate < today ? 'COMPLETED' : 'CONFIRMED',
    reference: reference(b.id),
    listing: { id: b.vendor.id, kind: 'VENDOR', name: b.vendor.name, category: b.vendor.category },
    option: { name, subtitle },
    packageName: b.packageName,
    includes,
    image: b.service.images[0] ?? b.vendor.images[0] ?? null,
    customer: { name: b.customer.displayName, email: b.customer.email },
    when: bookingWhenLabel(startDate, endDate, b.period),
    startDate,
    endDate,
    period: b.period,
    hours: null,
    quantities: Object.entries(quantities).flatMap(([k, value]) => (QUANTITY_LABELS[k] ? [{ label: QUANTITY_LABELS[k], value }] : [])),
    eventType: null,
    notes: b.notes,
    currency: b.currency,
    totalMinor: b.totalMinor,
    depositMinor: null,
    lines: lineSchema.parse(b.priceLines),
    createdAt: b.confirmedAt.toISOString(),
    cancelledAt: b.cancelledAt?.toISOString() ?? null,
    cancelledBy: b.status === 'CANCELLED' ? (b.cancelledBySupplier ? 'BUSINESS' : 'CUSTOMER') : null,
    cancelReason: b.cancelReason,
    actions: b.status === 'CONFIRMED' && startDate > today ? ['CANCEL'] : [],
  };
}

export function venueBookingDto(b: VenueRow, now: Date): BusinessBooking {
  const { timezone, guestCount, eventType, notes, quote } = b.bookingRequest;
  const date = localDateOf(b.startsAt, timezone);
  return {
    id: b.id,
    source: 'VENUE',
    status: b.status === 'CANCELLED' ? 'CANCELLED' : b.endsAt <= now ? 'COMPLETED' : 'CONFIRMED',
    reference: reference(b.id),
    listing: { id: b.venue.id, kind: 'VENUE', name: b.venue.name, category: 'VENUES' },
    option: null,
    packageName: null,
    includes: [],
    image: b.venue.images[0] ?? null,
    customer: { name: b.customer.displayName, email: b.customer.email },
    when: bookingWhenLabel(date, null, b.period),
    startDate: date,
    endDate: date,
    period: b.period,
    hours: hours(b.startsAt, b.endsAt, timezone),
    quantities: [{ label: 'Guests', value: guestCount }],
    eventType,
    notes,
    currency: b.currency,
    totalMinor: b.totalMinor,
    depositMinor: b.depositMinor,
    lines: quoteLines(quote),
    createdAt: b.confirmedAt.toISOString(),
    cancelledAt: b.cancelledAt?.toISOString() ?? null,
    cancelledBy: b.status === 'CANCELLED' ? (b.cancelledBySupplier ? 'BUSINESS' : 'CUSTOMER') : null,
    cancelReason: b.cancelReason,
    actions: b.status === 'CONFIRMED' && b.startsAt > now ? ['CANCEL'] : [],
  };
}

export function requestDto(r: RequestRow, now: Date): BusinessBooking {
  const date = localDateOf(r.startsAt, r.timezone);
  const open = r.status === 'PENDING';
  return {
    id: r.id,
    source: 'REQUEST',
    status: r.status === 'ACCEPTED' ? 'CONFIRMED' : r.status,
    reference: reference(r.id),
    listing: { id: r.venue.id, kind: 'VENUE', name: r.venue.name, category: 'VENUES' },
    option: null,
    packageName: null,
    includes: [],
    image: r.venue.images[0] ?? null,
    customer: { name: r.customer.displayName, email: r.customer.email },
    when: bookingWhenLabel(date, null, r.period),
    startDate: date,
    endDate: date,
    period: r.period,
    hours: hours(r.startsAt, r.endsAt, r.timezone),
    quantities: [{ label: 'Guests', value: r.guestCount }],
    eventType: r.eventType,
    notes: r.notes,
    currency: r.currency,
    totalMinor: r.totalMinor,
    depositMinor: r.depositMinor,
    lines: quoteLines(r.quote),
    createdAt: r.createdAt.toISOString(),
    cancelledAt: r.status === 'DECLINED' || r.status === 'WITHDRAWN' ? (r.respondedAt?.toISOString() ?? null) : null,
    cancelledBy: r.status === 'DECLINED' ? 'BUSINESS' : r.status === 'WITHDRAWN' ? 'CUSTOMER' : null,
    cancelReason: r.declineReason,
    actions: open ? (r.startsAt > now ? ['ACCEPT', 'DECLINE'] : ['DECLINE']) : [],
  };
}

/** One desk for every booking of a business: venue bookings, vendor bookings and venue requests. */
export class BookingDeskService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly plan: PlanService,
  ) {}

  /** A vendor booking ends with its last day in the listing's own time zone. */
  private async vendorDays(organizationId: string): Promise<{ ids: string[]; today: string }[]> {
    const vendors = await this.prisma.vendor.findMany({ where: { organizationId }, select: { id: true, timezone: true } });
    const byDay = new Map<string, string[]>();
    for (const v of vendors) {
      const today = localDateOf(this.clock(), v.timezone);
      byDay.set(today, [...(byDay.get(today) ?? []), v.id]);
    }
    return [...byDay].map(([today, ids]) => ({ ids, today }));
  }

  private filters(organizationId: string, bucket: BookingBucket, days: { ids: string[]; today: string }[]) {
    const now = this.clock();
    const soon = new Date(now.getTime() + UPCOMING_DAYS * 86_400_000);
    const vendor = (range: (today: string) => Prisma.VendorBookingWhereInput): Prisma.VendorBookingWhereInput => ({ status: 'CONFIRMED', OR: days.map((d) => ({ vendorId: { in: d.ids }, ...range(d.today) })) });
    const own = { venue: { organizationId } };
    switch (bucket) {
      case 'new':
        return { vendor: null, venue: null, request: { ...own, status: 'PENDING' } satisfies Prisma.BookingRequestWhereInput };
      case 'confirmed':
        return { vendor: vendor((t) => ({ endDate: { gte: dbDate(t) } })), venue: { ...own, status: 'CONFIRMED', endsAt: { gt: now } } satisfies Prisma.BookingWhereInput, request: null };
      case 'upcoming':
        return {
          vendor: vendor((t) => ({ endDate: { gte: dbDate(t) }, startDate: { lte: dbDate(addDays(t, UPCOMING_DAYS)) } })),
          venue: { ...own, status: 'CONFIRMED', endsAt: { gt: now }, startsAt: { lte: soon } } satisfies Prisma.BookingWhereInput,
          request: null,
        };
      case 'completed':
        return { vendor: vendor((t) => ({ endDate: { lt: dbDate(t) } })), venue: { ...own, status: 'CONFIRMED', endsAt: { lte: now } } satisfies Prisma.BookingWhereInput, request: null };
      case 'cancelled':
        return {
          vendor: { status: 'CANCELLED', vendor: { organizationId } } satisfies Prisma.VendorBookingWhereInput,
          venue: { ...own, status: 'CANCELLED' } satisfies Prisma.BookingWhereInput,
          request: { ...own, status: { in: ['DECLINED', 'WITHDRAWN'] } } satisfies Prisma.BookingRequestWhereInput,
        };
    }
  }

  async counts(organizationId: string): Promise<BookingCounts> {
    const days = await this.vendorDays(organizationId);
    const count = async (bucket: BookingBucket) => {
      const f = this.filters(organizationId, bucket, days);
      const parts = await Promise.all([
        f.vendor ? this.prisma.vendorBooking.count({ where: f.vendor }) : 0,
        f.venue ? this.prisma.booking.count({ where: f.venue }) : 0,
        f.request ? this.prisma.bookingRequest.count({ where: f.request }) : 0,
      ]);
      return parts.reduce((a, b) => a + b, 0);
    };
    const [fresh, confirmed, upcoming, completed, cancelled] = await Promise.all([count('new'), count('confirmed'), count('upcoming'), count('completed'), count('cancelled')]);
    return { new: fresh, confirmed, upcoming, completed, cancelled };
  }

  async items(organizationId: string, bucket: BookingBucket, take: number): Promise<BusinessBooking[]> {
    const now = this.clock();
    const f = this.filters(organizationId, bucket, await this.vendorDays(organizationId));
    const dir = bucket === 'completed' ? 'desc' : 'asc';
    const cancelled = bucket === 'cancelled';
    const [vendor, venue, request] = await Promise.all([
      f.vendor ? this.prisma.vendorBooking.findMany({ where: f.vendor, orderBy: [cancelled ? { cancelledAt: 'desc' } : { startDate: dir }, { id: 'asc' }], take, select: VENDOR_SELECT }) : [],
      f.venue ? this.prisma.booking.findMany({ where: f.venue, orderBy: [cancelled ? { cancelledAt: 'desc' } : { startsAt: dir }, { id: 'asc' }], take, select: VENUE_SELECT }) : [],
      f.request ? this.prisma.bookingRequest.findMany({ where: f.request, orderBy: [cancelled ? { respondedAt: 'desc' } : { startsAt: 'asc' }, { id: 'asc' }], take, select: REQUEST_SELECT }) : [],
    ]);
    const all = [...vendor.map((b) => vendorBookingDto(b, now)), ...venue.map((b) => venueBookingDto(b, now)), ...request.map((r) => requestDto(r, now))];
    const key = (b: BusinessBooking) => (cancelled ? (b.cancelledAt ?? b.createdAt) : b.startDate);
    const sign = dir === 'desc' || cancelled ? -1 : 1;
    return all.sort((a, b) => sign * key(a).localeCompare(key(b)) || a.id.localeCompare(b.id)).slice(0, take);
  }

  async list(organizationId: string, bucket: BookingBucket, limit: number): Promise<BusinessBookingList> {
    const [counts, rows] = await Promise.all([this.counts(organizationId), this.items(organizationId, bucket, limit + 1)]);
    return { bucket, counts, items: rows.slice(0, limit), hasMore: rows.length > limit };
  }

  async get(organizationId: string, source: BookingSource, id: string): Promise<BusinessBooking> {
    const now = this.clock();
    if (source === 'VENDOR') {
      const row = await this.prisma.vendorBooking.findFirst({ where: { id, vendor: { organizationId } }, select: VENDOR_SELECT });
      if (row) return vendorBookingDto(row, now);
    } else if (source === 'VENUE') {
      const row = await this.prisma.booking.findFirst({ where: { id, venue: { organizationId } }, select: VENUE_SELECT });
      if (row) return venueBookingDto(row, now);
    } else {
      const row = await this.prisma.bookingRequest.findFirst({ where: { id, venue: { organizationId } }, select: REQUEST_SELECT });
      // Once confirmed, a request is the booking it became: that is where it is cancelled, if need be.
      if (row?.booking) return this.get(organizationId, 'VENUE', row.booking.id);
      if (row) return requestDto(row, now);
    }
    throw Errors.notFound('Booking');
  }

  /**
   * The business cancels a booking that has not started. The date is free again at once, the customer
   * is told why, and their event plan shows the item as no longer booked.
   */
  async cancel(a: BusinessActor, source: BookingSource, id: string, reason: string): Promise<BusinessBooking> {
    if (source === 'REQUEST') throw Errors.invalidTransition('Decline the request instead.');
    const now = this.clock();
    const workspaces = await this.prisma.$transaction((tx) => (source === 'VENDOR' ? this.cancelVendor(tx, a, id, reason, now) : this.cancelVenue(tx, a, id, reason, now)), TX);
    for (const ws of new Set(workspaces)) await this.plan.refresh(ws);
    return this.get(a.organizationId, source, id);
  }

  private async cancelVendor(tx: Prisma.TransactionClient, a: BusinessActor, id: string, reason: string, now: Date): Promise<string[]> {
    const b = await tx.vendorBooking.findFirst({
      where: { id, vendor: { organizationId: a.organizationId } },
      select: { status: true, startDate: true, endDate: true, period: true, customerId: true, configuration: true, vendor: { select: { name: true, timezone: true } }, service: { select: { name: true } }, planItems: { select: { id: true, workspaceId: true } } },
    });
    if (!b) throw Errors.notFound('Booking');
    if (b.status !== 'CONFIRMED') throw Errors.invalidTransition('This booking is already cancelled.');
    if (isoDate(b.startDate) <= localDateOf(now, b.vendor.timezone)) throw Errors.invalidTransition('This booking starts today or has started and can no longer be cancelled here.');
    const { count } = await tx.vendorBooking.updateMany({ where: { id, status: 'CONFIRMED' }, data: { status: 'CANCELLED', cancelledAt: now, cancelledBySupplier: true, cancelReason: reason } });
    if (count !== 1) throw Errors.invalidTransition('This booking was changed at the same time. Reload and try again.');
    await tx.vendorBookingSlot.deleteMany({ where: { bookingId: id } });
    await auditBusiness(tx, a, 'vendor_booking.cancelled_by_supplier', 'vendor_booking', id, { listing: b.vendor.name });
    await this.tellCustomer(tx, a, b, `${b.vendor.name} cancelled ${bookedOption(b.configuration, b.service).name}`, `${bookingWhenLabel(isoDate(b.startDate), isoDate(b.endDate), b.period)}. ${reason}`);
    return b.planItems.map((p) => p.workspaceId);
  }

  private async cancelVenue(tx: Prisma.TransactionClient, a: BusinessActor, id: string, reason: string, now: Date): Promise<string[]> {
    const b = await tx.booking.findFirst({
      where: { id, venue: { organizationId: a.organizationId } },
      select: { status: true, startsAt: true, period: true, customerId: true, venue: { select: { name: true, timezone: true } }, planItems: { select: { id: true, workspaceId: true } } },
    });
    if (!b) throw Errors.notFound('Booking');
    if (b.status !== 'CONFIRMED') throw Errors.invalidTransition('This booking is already cancelled.');
    if (b.startsAt <= now) throw Errors.invalidTransition('This booking has already started and can no longer be cancelled here.');
    const { count } = await tx.booking.updateMany({ where: { id, status: 'CONFIRMED' }, data: { status: 'CANCELLED', cancelledAt: now, cancelledBySupplier: true, cancelReason: reason } });
    if (count !== 1) throw Errors.invalidTransition('This booking was changed at the same time. Reload and try again.');
    await tx.event.updateMany({ where: { bookingId: id }, data: { status: 'ARCHIVED' } });
    await auditBusiness(tx, a, 'booking.cancelled_by_supplier', 'booking', id, { listing: b.venue.name });
    await this.tellCustomer(tx, a, b, `${b.venue.name} cancelled your booking`, `${bookingWhenLabel(localDateOf(b.startsAt, b.venue.timezone), null, b.period)}. ${reason}`);
    return b.planItems.map((p) => p.workspaceId);
  }

  /**
   * One notice with the reason. When the booking is part of an event plan it takes the place of the
   * plan's own "booking cancelled" notice (same key), so the customer is told once, not twice.
   */
  private async tellCustomer(tx: Prisma.TransactionClient, a: BusinessActor, b: { customerId: string; planItems: { id: string; workspaceId: string }[] }, title: string, body: string): Promise<void> {
    const item = b.planItems[0];
    const dedupeKey = item ? `booking-cancelled:${item.id}` : undefined;
    if (dedupeKey) await tx.notification.deleteMany({ where: { userId: b.customerId, dedupeKey } });
    await notify(tx, [b.customerId], a.userId, {
      kind: 'BOOKING',
      title,
      body,
      href: item ? workspaceHref(item.workspaceId, 'budget') : '/planning',
      workspaceId: item?.workspaceId ?? null,
      ...(dedupeKey ? { dedupeKey } : {}),
    });
  }
}
