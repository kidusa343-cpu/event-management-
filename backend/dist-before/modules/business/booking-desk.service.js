import { UPCOMING_DAYS, bookingWhenLabel, formatMinuteOfDay, localDateOf, zonedParts, } from '@event-platform/shared';
import { z } from 'zod';
import { Errors } from '../../lib/errors.js';
import { Prisma } from '../../lib/prisma.js';
import { bookedOption } from '../bookings/booked-option.js';
import { isoDate } from '../bookings/vendor-calendar.js';
import { notify, workspaceHref } from '../workspaces/journal.js';
import { auditBusiness } from './actor.js';
const TX = { maxWait: 10_000, timeout: 15_000 };
const COVER = { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true, credit: true } };
const CUSTOMER = { select: { displayName: true, email: true } };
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
};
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
};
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
};
const lineSchema = z.array(z.object({ label: z.string(), detail: z.string().nullable().default(null), amountMinor: z.number().int() }));
const configSchema = z.object({ quantities: z.record(z.string(), z.number().int()).default({}) }).catch({ quantities: {} });
const QUANTITY_LABELS = { guests: 'Guests', hours: 'Hours', days: 'Days', items: 'Items', trips: 'Trips', rooms: 'Rooms', nights: 'Nights' };
/** Short code both sides can quote, e.g. "3F2A91C7". */
const reference = (id) => id.slice(0, 8).toUpperCase();
const quoteLines = (quote) => (quote.lines ?? []).map((l) => ({ label: l.label, detail: null, amountMinor: l.amountMinor }));
const hours = (startsAt, endsAt, timeZone) => [startsAt, endsAt].map((at) => formatMinuteOfDay(zonedParts(at, timeZone).minuteOfDay)).join(' – ');
export function vendorBookingDto(b, now) {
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
export function venueBookingDto(b, now) {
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
export function requestDto(r, now) {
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
const BUCKETS = ['new', 'confirmed', 'upcoming', 'completed', 'cancelled'];
/** The vendors of a business, each with today's date where it is: a vendor booking ends with its last day there. */
const vendorsOf = (organizationId, now) => Prisma.sql `(SELECT o.id, (${now}::timestamptz AT TIME ZONE o.timezone)::date AS today FROM vendors o WHERE o.organization_id = ${organizationId}::uuid) v`;
/** What puts a booking (`b`) into a bucket, by where it comes from; null where that kind is never in it. */
function bucketRules(now) {
    const soon = new Date(now.getTime() + UPCOMING_DAYS * 86_400_000);
    const vendorAhead = Prisma.sql `b.status = 'CONFIRMED' AND b.end_date >= v.today`;
    const venueAhead = Prisma.sql `b.status = 'CONFIRMED' AND b.ends_at > ${now}`;
    return {
        new: { VENDOR: null, VENUE: null, REQUEST: Prisma.sql `b.status = 'PENDING'` },
        confirmed: { VENDOR: vendorAhead, VENUE: venueAhead, REQUEST: null },
        upcoming: { VENDOR: Prisma.sql `${vendorAhead} AND b.start_date <= v.today + ${UPCOMING_DAYS}::int`, VENUE: Prisma.sql `${venueAhead} AND b.starts_at <= ${soon}`, REQUEST: null },
        completed: { VENDOR: Prisma.sql `b.status = 'CONFIRMED' AND b.end_date < v.today`, VENUE: Prisma.sql `b.status = 'CONFIRMED' AND b.ends_at <= ${now}`, REQUEST: null },
        cancelled: { VENDOR: Prisma.sql `b.status = 'CANCELLED'`, VENUE: Prisma.sql `b.status = 'CANCELLED'`, REQUEST: Prisma.sql `b.status IN ('DECLINED', 'WITHDRAWN')` },
    };
}
/** The first photo, as the list the selects above give. Table and column names are fixed here, never input. */
const coverJson = (table, column, id) => Prisma.raw(`COALESCE((SELECT json_agg(i) FROM (SELECT url, alt, credit FROM ${table} WHERE ${column} = ${id} ORDER BY position LIMIT 1) i), '[]'::json)`);
const CUSTOMER_JSON = Prisma.sql `json_build_object('displayName', u.display_name, 'email', u.email) AS customer`;
const VENUE_JSON = Prisma.sql `json_build_object('id', v.id, 'name', v.name, 'images', ${coverJson('venue_images', 'venue_id', 'v.id')}) AS venue`;
/** One desk for every booking of a business: venue bookings, vendor bookings and venue requests. */
export class BookingDeskService {
    prisma;
    clock;
    plan;
    constructor(prisma, clock, plan) {
        this.prisma = prisma;
        this.clock = clock;
        this.plan = plan;
    }
    /**
     * How many bookings are in each bucket, and how many were ever made. One statement: every page of the
     * vendor website shows some of these.
     */
    async counts(organizationId) {
        const rules = bucketRules(this.clock());
        const count = (source) => Prisma.join(BUCKETS.map((bucket) => (rules[bucket][source] ? Prisma.sql `count(*) FILTER (WHERE ${rules[bucket][source]})` : Prisma.sql `0`)));
        const [row] = await this.prisma.$queryRaw(Prisma.sql `
      SELECT sum(x.new)::int AS new, sum(x.confirmed)::int AS confirmed, sum(x.upcoming)::int AS upcoming,
             sum(x.completed)::int AS completed, sum(x.cancelled)::int AS cancelled, sum(x.total)::int AS total
      FROM (
        SELECT ${count('VENDOR')}, count(*) FROM ${vendorsOf(organizationId, this.clock())} JOIN vendor_bookings b ON b.vendor_id = v.id
        UNION ALL
        SELECT ${count('VENUE')}, count(*) FROM venues v JOIN bookings b ON b.venue_id = v.id WHERE v.organization_id = ${organizationId}::uuid
        UNION ALL
        SELECT ${count('REQUEST')}, 0 FROM venues v JOIN booking_requests b ON b.venue_id = v.id WHERE v.organization_id = ${organizationId}::uuid
      ) x(new, confirmed, upcoming, completed, cancelled, total)`);
        return row;
    }
    async items(organizationId, bucket, take) {
        const now = this.clock();
        const rule = bucketRules(now)[bucket];
        const cancelled = bucket === 'cancelled';
        const newestFirst = cancelled || bucket === 'completed';
        const order = (cancelledAt, startsAt) => Prisma.raw(`ORDER BY b.${cancelled ? cancelledAt : startsAt} ${newestFirst ? 'DESC' : 'ASC'}, b.id ASC`);
        const [vendor, venue, request] = await Promise.all([
            rule.VENDOR ? this.vendorRows(organizationId, now, rule.VENDOR, order('cancelled_at', 'start_date'), take) : [],
            rule.VENUE ? this.venueRows(organizationId, rule.VENUE, order('cancelled_at', 'starts_at'), take) : [],
            rule.REQUEST ? this.requestRows(organizationId, rule.REQUEST, order('responded_at', 'starts_at'), take) : [],
        ]);
        const all = [...vendor.map((b) => vendorBookingDto(b, now)), ...venue.map((b) => venueBookingDto(b, now)), ...request.map((r) => requestDto(r, now))];
        const key = (b) => (cancelled ? (b.cancelledAt ?? b.createdAt) : b.startDate);
        const sign = newestFirst ? -1 : 1;
        return all.sort((a, b) => sign * key(a).localeCompare(key(b)) || a.id.localeCompare(b.id)).slice(0, take);
    }
    // One statement per kind of booking: the page of bookings first, then what each one shows. Every row has
    // the shape of the selects above, which single bookings are loaded with.
    vendorRows(organizationId, now, rule, order, take) {
        return this.prisma.$queryRaw(Prisma.sql `
      WITH page AS (SELECT b.* FROM ${vendorsOf(organizationId, now)} JOIN vendor_bookings b ON b.vendor_id = v.id WHERE ${rule} ${order} LIMIT ${take})
      SELECT b.id, b.status::text, b.period::text, b.start_date AS "startDate", b.end_date AS "endDate", b.package_name AS "packageName", b.configuration, b.currency,
             b.total_minor AS "totalMinor", b.price_lines AS "priceLines", b.notes, b.confirmed_at AS "confirmedAt", b.cancelled_at AS "cancelledAt",
             b.cancelled_by_supplier AS "cancelledBySupplier", b.cancel_reason AS "cancelReason", ${CUSTOMER_JSON},
             json_build_object('id', v.id, 'name', v.name, 'category', v.category, 'timezone', v.timezone, 'images', ${coverJson('vendor_images', 'vendor_id', 'v.id')}) AS vendor,
             json_build_object('name', s.name, 'subtitle', s.subtitle, 'images', ${coverJson('vendor_service_images', 'service_id', 's.id')}) AS service
        FROM page b JOIN vendors v ON v.id = b.vendor_id JOIN vendor_services s ON s.id = b.service_id JOIN users u ON u.id = b.customer_id`);
    }
    venueRows(organizationId, rule, order, take) {
        return this.prisma.$queryRaw(Prisma.sql `
      WITH page AS (SELECT b.* FROM venues v JOIN bookings b ON b.venue_id = v.id WHERE v.organization_id = ${organizationId}::uuid AND ${rule} ${order} LIMIT ${take})
      SELECT b.id, b.status::text, b.period::text, b.starts_at AS "startsAt", b.ends_at AS "endsAt", b.currency, b.total_minor AS "totalMinor", b.deposit_minor AS "depositMinor",
             b.confirmed_at AS "confirmedAt", b.cancelled_at AS "cancelledAt", b.cancelled_by_supplier AS "cancelledBySupplier", b.cancel_reason AS "cancelReason", ${CUSTOMER_JSON}, ${VENUE_JSON},
             json_build_object('timezone', r.timezone, 'guestCount', r.guest_count, 'eventType', r.event_type, 'notes', r.notes, 'quote', r.quote) AS "bookingRequest"
        FROM page b JOIN venues v ON v.id = b.venue_id JOIN booking_requests r ON r.id = b.booking_request_id JOIN users u ON u.id = b.customer_id`);
    }
    requestRows(organizationId, rule, order, take) {
        return this.prisma.$queryRaw(Prisma.sql `
      WITH page AS (SELECT b.* FROM venues v JOIN booking_requests b ON b.venue_id = v.id WHERE v.organization_id = ${organizationId}::uuid AND ${rule} ${order} LIMIT ${take})
      SELECT b.id, b.status::text, b.period::text, b.starts_at AS "startsAt", b.ends_at AS "endsAt", b.timezone, b.guest_count AS "guestCount", b.event_type::text AS "eventType", b.notes, b.currency,
             b.total_minor AS "totalMinor", b.deposit_minor AS "depositMinor", b.quote, b.created_at AS "createdAt", b.responded_at AS "respondedAt", b.decline_reason AS "declineReason",
             ${CUSTOMER_JSON}, ${VENUE_JSON}, NULL AS booking
        FROM page b JOIN venues v ON v.id = b.venue_id JOIN users u ON u.id = b.customer_id`);
    }
    async list(organizationId, bucket, limit) {
        const [{ total: _ever, ...counts }, rows] = await Promise.all([this.counts(organizationId), this.items(organizationId, bucket, limit + 1)]);
        return { bucket, counts, items: rows.slice(0, limit), hasMore: rows.length > limit };
    }
    async get(organizationId, source, id) {
        const now = this.clock();
        if (source === 'VENDOR') {
            const row = await this.prisma.vendorBooking.findFirst({ where: { id, vendor: { organizationId } }, select: VENDOR_SELECT });
            if (row)
                return vendorBookingDto(row, now);
        }
        else if (source === 'VENUE') {
            const row = await this.prisma.booking.findFirst({ where: { id, venue: { organizationId } }, select: VENUE_SELECT });
            if (row)
                return venueBookingDto(row, now);
        }
        else {
            const row = await this.prisma.bookingRequest.findFirst({ where: { id, venue: { organizationId } }, select: REQUEST_SELECT });
            // Once confirmed, a request is the booking it became: that is where it is cancelled, if need be.
            if (row?.booking)
                return this.get(organizationId, 'VENUE', row.booking.id);
            if (row)
                return requestDto(row, now);
        }
        throw Errors.notFound('Booking');
    }
    /**
     * The business cancels a booking that has not started. The date is free again at once, the customer
     * is told why, and their event plan shows the item as no longer booked.
     */
    async cancel(a, source, id, reason) {
        if (source === 'REQUEST')
            throw Errors.invalidTransition('Decline the request instead.');
        const now = this.clock();
        const workspaces = await this.prisma.$transaction((tx) => (source === 'VENDOR' ? this.cancelVendor(tx, a, id, reason, now) : this.cancelVenue(tx, a, id, reason, now)), TX);
        for (const ws of new Set(workspaces))
            await this.plan.refresh(ws);
        return this.get(a.organizationId, source, id);
    }
    async cancelVendor(tx, a, id, reason, now) {
        const b = await tx.vendorBooking.findFirst({
            where: { id, vendor: { organizationId: a.organizationId } },
            select: { status: true, startDate: true, endDate: true, period: true, customerId: true, configuration: true, vendor: { select: { name: true, timezone: true } }, service: { select: { name: true } }, planItems: { select: { id: true, workspaceId: true } } },
        });
        if (!b)
            throw Errors.notFound('Booking');
        if (b.status !== 'CONFIRMED')
            throw Errors.invalidTransition('This booking is already cancelled.');
        if (isoDate(b.startDate) <= localDateOf(now, b.vendor.timezone))
            throw Errors.invalidTransition('This booking starts today or has started and can no longer be cancelled here.');
        const { count } = await tx.vendorBooking.updateMany({ where: { id, status: 'CONFIRMED' }, data: { status: 'CANCELLED', cancelledAt: now, cancelledBySupplier: true, cancelReason: reason } });
        if (count !== 1)
            throw Errors.invalidTransition('This booking was changed at the same time. Reload and try again.');
        await tx.vendorBookingSlot.deleteMany({ where: { bookingId: id } });
        await auditBusiness(tx, a, 'vendor_booking.cancelled_by_supplier', 'vendor_booking', id, { listing: b.vendor.name });
        await this.tellCustomer(tx, a, b, `${b.vendor.name} cancelled ${bookedOption(b.configuration, b.service).name}`, `${bookingWhenLabel(isoDate(b.startDate), isoDate(b.endDate), b.period)}. ${reason}`);
        return b.planItems.map((p) => p.workspaceId);
    }
    async cancelVenue(tx, a, id, reason, now) {
        const b = await tx.booking.findFirst({
            where: { id, venue: { organizationId: a.organizationId } },
            select: { status: true, startsAt: true, period: true, customerId: true, venue: { select: { name: true, timezone: true } }, planItems: { select: { id: true, workspaceId: true } } },
        });
        if (!b)
            throw Errors.notFound('Booking');
        if (b.status !== 'CONFIRMED')
            throw Errors.invalidTransition('This booking is already cancelled.');
        if (b.startsAt <= now)
            throw Errors.invalidTransition('This booking has already started and can no longer be cancelled here.');
        const { count } = await tx.booking.updateMany({ where: { id, status: 'CONFIRMED' }, data: { status: 'CANCELLED', cancelledAt: now, cancelledBySupplier: true, cancelReason: reason } });
        if (count !== 1)
            throw Errors.invalidTransition('This booking was changed at the same time. Reload and try again.');
        await tx.event.updateMany({ where: { bookingId: id }, data: { status: 'ARCHIVED' } });
        await auditBusiness(tx, a, 'booking.cancelled_by_supplier', 'booking', id, { listing: b.venue.name });
        await this.tellCustomer(tx, a, b, `${b.venue.name} cancelled your booking`, `${bookingWhenLabel(localDateOf(b.startsAt, b.venue.timezone), null, b.period)}. ${reason}`);
        return b.planItems.map((p) => p.workspaceId);
    }
    /**
     * One notice with the reason. When the booking is part of an event plan it takes the place of the
     * plan's own "booking cancelled" notice (same key), so the customer is told once, not twice.
     */
    async tellCustomer(tx, a, b, title, body) {
        const item = b.planItems[0];
        const dedupeKey = item ? `booking-cancelled:${item.id}` : undefined;
        if (dedupeKey)
            await tx.notification.deleteMany({ where: { userId: b.customerId, dedupeKey } });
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
//# sourceMappingURL=booking-desk.service.js.map