import { BOOKING_MODES, BOOKING_PERIOD_LABELS, addDays, bookingWhenLabel, localDateOf, localTimeToUtc, } from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import { changeListing } from '../../lib/listing-lock.js';
import { recordAudit } from '../audit/audit.service.js';
import { isoDate, offeredPeriods } from '../bookings/vendor-calendar.js';
import { VENUE_PERIODS, venueWindows } from '../venues/periods.js';
/** How far ahead suppliers see their blocked and booked dates. */
const OUTLOOK_DAYS = 180;
const dbDate = (d) => new Date(`${d}T00:00:00Z`);
/**
 * Suppliers manage their own availability: venues set the window of each period (or stop offering
 * one) and block dates; vendors choose which periods each option is offered in and block dates per
 * option. Every change is scoped to the caller's organization and audited.
 */
export class SupplierService {
    prisma;
    clock;
    constructor(prisma, clock) {
        this.prisma = prisma;
        this.clock = clock;
    }
    async ownVenue(organizationId, venueId) {
        const venue = await this.prisma.venue.findFirst({ where: { id: venueId, organizationId }, select: { id: true, timezone: true, name: true } });
        if (!venue)
            throw Errors.notFound('Venue');
        return venue;
    }
    async ownOption(organizationId, optionId) {
        const option = await this.prisma.vendorService.findFirst({
            where: { id: optionId, vendor: { organizationId } },
            select: { id: true, name: true, vendor: { select: { id: true, category: true, timezone: true } } },
        });
        if (!option)
            throw Errors.notFound('Option');
        return option;
    }
    audit(db, a, action, targetType, targetId, metadata) {
        return recordAudit(db, { action, actorUserId: a.userId, organizationId: a.organizationId, targetType, targetId, metadata, ipAddress: a.meta.ipAddress ?? null, requestId: a.meta.requestId });
    }
    async overview(organizationId) {
        const now = this.clock();
        const [venues, options] = await Promise.all([
            this.prisma.venue.findMany({
                where: { organizationId },
                orderBy: { name: 'asc' },
                take: 100,
                select: { id: true, name: true, timezone: true, periodWindows: true },
            }),
            this.prisma.vendorService.findMany({
                where: { vendor: { organizationId } },
                orderBy: [{ vendor: { name: 'asc' } }, { position: 'asc' }],
                take: 200,
                select: { id: true, name: true, periods: true, vendor: { select: { name: true, category: true, timezone: true } } },
            }),
        ]);
        const out = [];
        for (const v of venues) {
            const today = localDateOf(now, v.timezone);
            const from = localTimeToUtc(today, 0, v.timezone);
            const to = localTimeToUtc(addDays(today, OUTLOOK_DAYS), 0, v.timezone);
            const [blocks, bookings] = await Promise.all([
                this.prisma.venueBlackout.findMany({ where: { venueId: v.id, endsAt: { gt: from }, startsAt: { lt: to } }, orderBy: { startsAt: 'asc' }, select: { startsAt: true, reason: true } }),
                this.prisma.booking.findMany({ where: { venueId: v.id, status: 'CONFIRMED', startsAt: { gte: from, lt: to } }, orderBy: { startsAt: 'asc' }, take: 200, select: { startsAt: true, period: true } }),
            ]);
            const windows = venueWindows(v);
            out.push({
                kind: 'VENUE',
                id: v.id,
                name: v.name,
                category: 'VENUES',
                periods: VENUE_PERIODS.map((p) => ({ period: p, window: windows[p] ? [windows[p][0], windows[p][1]] : null, offered: windows[p] !== null })),
                blockedDates: blocks.map((b) => ({ date: localDateOf(b.startsAt, v.timezone), reason: b.reason })),
                bookedDates: bookings.map((b) => ({ date: localDateOf(b.startsAt, v.timezone), label: bookingWhenLabel(localDateOf(b.startsAt, v.timezone), null, b.period) })),
            });
        }
        for (const o of options) {
            const today = localDateOf(now, o.vendor.timezone);
            const range = { gte: dbDate(today), lt: dbDate(addDays(today, OUTLOOK_DAYS)) };
            const [blocks, bookings] = await Promise.all([
                this.prisma.vendorServiceBlackout.findMany({ where: { serviceId: o.id, date: range }, orderBy: { date: 'asc' }, select: { date: true, reason: true } }),
                this.prisma.vendorBooking.findMany({
                    where: { serviceId: o.id, status: 'CONFIRMED', endDate: { gte: dbDate(today) } },
                    orderBy: { startDate: 'asc' },
                    take: 200,
                    select: { startDate: true, endDate: true, period: true },
                }),
            ]);
            const mode = BOOKING_MODES[o.vendor.category];
            const offered = offeredPeriods(mode, o.periods);
            out.push({
                kind: 'VENDOR_OPTION',
                id: o.id,
                name: `${o.vendor.name} — ${o.name}`,
                category: o.vendor.category,
                periods: mode.kind === 'PERIOD' ? mode.periods.map((p) => ({ period: p, window: null, offered: offered.includes(p) })) : [],
                blockedDates: blocks.map((b) => ({ date: isoDate(b.date), reason: b.reason })),
                bookedDates: bookings.map((b) => ({ date: isoDate(b.startDate), label: bookingWhenLabel(isoDate(b.startDate), isoDate(b.endDate), b.period) })),
            });
        }
        return out;
    }
    // ── Venues ───────────────────────────────────────────────────────────────────────────────
    async setVenuePeriods(a, venueId, windows) {
        await this.ownVenue(a.organizationId, venueId);
        await this.prisma.$transaction(async (tx) => {
            await changeListing(tx, venueId);
            await tx.venue.update({ where: { id: venueId }, data: { periodWindows: windows } });
            await this.audit(tx, a, 'venue.periods_updated', 'venue', venueId, windows);
        });
    }
    /** The whole local day, in the venue's time zone. */
    dayRange(timezone, date) {
        return { start: localTimeToUtc(date, 0, timezone), end: localTimeToUtc(addDays(date, 1), 0, timezone) };
    }
    async blockVenueDate(a, venueId, date, reason) {
        const venue = await this.ownVenue(a.organizationId, venueId);
        if (date < localDateOf(this.clock(), venue.timezone))
            throw Errors.validation([{ path: 'date', message: 'That date has passed.' }]);
        const { start, end } = this.dayRange(venue.timezone, date);
        await this.prisma.$transaction(async (tx) => {
            await changeListing(tx, venueId); // a booking being made for this date finishes first, and is seen here
            const booked = await tx.booking.count({ where: { venueId, status: 'CONFIRMED', blockStartsAt: { lt: end }, blockEndsAt: { gt: start } } });
            if (booked)
                throw Errors.conflict('There is a confirmed booking on that date, so it cannot be blocked.');
            const existing = await tx.venueBlackout.findFirst({ where: { venueId, startsAt: start, endsAt: end }, select: { id: true } });
            if (existing)
                return;
            await tx.venueBlackout.create({ data: { venueId, startsAt: start, endsAt: end, reason: reason || 'Not available' } });
            await this.audit(tx, a, 'venue.date_blocked', 'venue', venueId, { date });
        });
    }
    async unblockVenueDate(a, venueId, date) {
        const venue = await this.ownVenue(a.organizationId, venueId);
        const { start, end } = this.dayRange(venue.timezone, date);
        await this.prisma.$transaction(async (tx) => {
            await changeListing(tx, venueId);
            const { count } = await tx.venueBlackout.deleteMany({ where: { venueId, startsAt: start, endsAt: end } });
            if (count === 0)
                throw Errors.notFound('Blocked date');
            await this.audit(tx, a, 'venue.date_unblocked', 'venue', venueId, { date });
        });
    }
    // ── Vendor options ───────────────────────────────────────────────────────────────────────
    async setOptionPeriods(a, optionId, periods) {
        const option = await this.ownOption(a.organizationId, optionId);
        const mode = BOOKING_MODES[option.vendor.category];
        if (mode.kind !== 'PERIOD')
            throw Errors.validation([{ path: 'periods', message: 'This option is booked by the day.' }]);
        const wrong = periods.filter((p) => !mode.periods.includes(p));
        if (wrong.length) {
            throw Errors.validation([{ path: 'periods', message: `Offer any of: ${mode.periods.map((p) => BOOKING_PERIOD_LABELS[p]).join(', ')}.` }]);
        }
        if (periods.length === 0)
            throw Errors.validation([{ path: 'periods', message: 'Offer at least one period, or block the dates instead.' }]);
        const unique = mode.periods.filter((p) => periods.includes(p));
        await this.prisma.$transaction(async (tx) => {
            await changeListing(tx, option.vendor.id);
            await tx.vendorService.update({ where: { id: optionId }, data: { periods: unique } });
            await this.audit(tx, a, 'option.periods_updated', 'vendor_service', optionId, { periods: unique });
        });
    }
    async blockOptionDate(a, optionId, date, reason) {
        const option = await this.ownOption(a.organizationId, optionId);
        if (date < localDateOf(this.clock(), option.vendor.timezone))
            throw Errors.validation([{ path: 'date', message: 'That date has passed.' }]);
        await this.prisma.$transaction(async (tx) => {
            await changeListing(tx, option.vendor.id);
            const booked = await tx.vendorBookingSlot.count({ where: { serviceId: optionId, date: dbDate(date) } });
            if (booked)
                throw Errors.conflict('There is a confirmed booking on that date, so it cannot be blocked.');
            await tx.vendorServiceBlackout.upsert({
                where: { serviceId_date: { serviceId: optionId, date: dbDate(date) } },
                create: { serviceId: optionId, date: dbDate(date), reason: reason || 'Not available' },
                update: {},
            });
            await this.audit(tx, a, 'option.date_blocked', 'vendor_service', optionId, { date });
        });
    }
    async unblockOptionDate(a, optionId, date) {
        const option = await this.ownOption(a.organizationId, optionId);
        await this.prisma.$transaction(async (tx) => {
            await changeListing(tx, option.vendor.id);
            const { count } = await tx.vendorServiceBlackout.deleteMany({ where: { serviceId: optionId, date: dbDate(date) } });
            if (count === 0)
                throw Errors.notFound('Blocked date');
            await this.audit(tx, a, 'option.date_unblocked', 'vendor_service', optionId, { date });
        });
    }
}
//# sourceMappingURL=supplier.service.js.map