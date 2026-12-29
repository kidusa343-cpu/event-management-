import { createHash } from 'node:crypto';
import { BOOKING_PERIOD_LABELS, PRICE_UNIT_DIMENSIONS, UNBOOKABLE_UNITS, addDays, bookingWhenLabel, datesBetween, localDateOf, } from '@event-platform/shared';
import { AppError, Errors, isExclusionViolation, prismaErrorCode } from '../../lib/errors.js';
import { holdListing, holdVenueForBooking } from '../../lib/listing-lock.js';
import { recordAudit } from '../audit/audit.service.js';
import { VENUE_CALENDAR_DAYS, evaluateVenuePeriod, requireVenuePeriod, venueCalendar, venuePeriodsForDate } from '../venues/periods.js';
import { loadSchedulingVenue } from '../venues/scheduling.js';
import { loadAccess } from '../workspaces/access.js';
import { priceVendorOption } from '../workspaces/pricing.js';
import { agreedOption, bookedOption } from './booked-option.js';
import { SUPPLIER_CONTACT_SELECT, supplierContact } from './supplier-contact.js';
import { CALENDAR_DAYS, calendarFor, dayStatus, isoDate, loadBookableOption, loadCalendar, offeredPeriods, slotRows, } from './vendor-calendar.js';
const MAX_ATTEMPTS = 3;
const TX_OPTIONS = { maxWait: 10_000, timeout: 15_000 };
const EVENT_TYPE_LABEL = {
    WEDDING: 'Wedding',
    CORPORATE: 'Corporate event',
    BIRTHDAY: 'Birthday',
    GALA: 'Gala',
    CONFERENCE: 'Conference',
    PRIVATE_DINNER: 'Private dinner',
    PRODUCT_LAUNCH: 'Product launch',
    CELEBRATION: 'Celebration',
};
const hash = (parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const unavailable = (message) => new AppError(422, 'NOT_AVAILABLE', message);
const VENDOR_BOOKING_SELECT = {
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
    confirmedAt: true,
    workspaceId: true,
    requestHash: true,
    cancelReason: true,
    vendor: { select: { slug: true, name: true, category: true, organization: { select: SUPPLIER_CONTACT_SELECT } } },
    service: { select: { slug: true, name: true, subtitle: true } },
    planItems: { select: { id: true }, where: { deletedAt: null }, take: 1 },
};
function toVendorBooking(b) {
    const { name, subtitle } = bookedOption(b.configuration, b.service);
    return {
        id: b.id,
        status: b.status === 'CONFIRMED' ? 'CONFIRMED' : 'CANCELLED',
        category: b.vendor.category,
        vendor: { slug: b.vendor.slug, name: b.vendor.name },
        option: { slug: b.service.slug, name, subtitle },
        packageName: b.packageName,
        period: b.period,
        startDate: isoDate(b.startDate),
        endDate: isoDate(b.endDate),
        currency: b.currency,
        lines: b.priceLines.map((l) => ({ label: l.label, detail: l.detail ?? null, amountMinor: l.amountMinor })),
        totalMinor: b.totalMinor,
        confirmedAt: b.confirmedAt.toISOString(),
        workspaceId: b.workspaceId,
        planItemId: b.planItems[0]?.id ?? null,
        cancelReason: b.cancelReason,
        contact: b.status === 'CONFIRMED' ? supplierContact(b.vendor.organization) : null,
    };
}
/**
 * Immediate bookings: the customer picks an available date and period (or a range of days) and the
 * booking is confirmed at once — no request waits for the supplier. Whether the listing is still
 * published, the date free and the price the one shown is decided in the booking's own transaction, which
 * the vendor's changes wait for (listing-lock.ts), and the database makes a double booking impossible:
 *  - venues: the `bookings_no_overlap` exclusion constraint, under a per-venue advisory lock;
 *  - vendor options: a unique (option, date, slot) row per occupied slot.
 */
export class InstantBookingService {
    prisma;
    clock;
    plan;
    constructor(prisma, clock, plan) {
        this.prisma = prisma;
        this.clock = clock;
        this.plan = plan;
    }
    /** The customer's own event, for adding the booked item to My Choices (owner only). */
    async planAccess(customerId, workspaceId) {
        if (!workspaceId)
            return null;
        const access = await loadAccess(this.prisma, workspaceId, customerId);
        if (!access)
            throw Errors.notFound('Workspace');
        if (access.archived)
            throw Errors.invalidTransition('This workspace is archived. Restore it to keep planning.');
        if (access.role !== 'OWNER')
            throw Errors.forbidden();
        return access;
    }
    async workspaceCurrency(db, access) {
        if (!access)
            return 'USD';
        return (await db.workspace.findUniqueOrThrow({ where: { id: access.workspaceId }, select: { currency: true } })).currency;
    }
    // ── Venues ───────────────────────────────────────────────────────────────────────────────
    async venuePeriods(venueId, date, guests) {
        const venue = await loadSchedulingVenue(this.prisma, venueId);
        return { date, timezone: venue.timezone, periods: await venuePeriodsForDate(this.prisma, venue, date, guests, this.clock()) };
    }
    async venueCalendar(venueId, from) {
        const venue = await loadSchedulingVenue(this.prisma, venueId);
        const now = this.clock();
        const today = localDateOf(now, venue.timezone);
        const start = from && from > today ? from : today;
        if (start > addDays(today, 730))
            throw Errors.validation([{ path: 'from', message: 'The calendar is shown up to two years ahead.' }]);
        return venueCalendar(this.prisma, venue, start, VENUE_CALENDAR_DAYS, now);
    }
    async venueReplay(customerId, key, requestHash) {
        const existing = await this.prisma.bookingRequest.findUnique({
            where: { customerId_idempotencyKey: { customerId, idempotencyKey: key } },
            select: {
                requestHash: true,
                timezone: true,
                period: true,
                venue: { select: { id: true, slug: true, name: true } },
                booking: { select: { id: true, startsAt: true, endsAt: true, currency: true, totalMinor: true, depositMinor: true, planItems: { select: { id: true, workspaceId: true }, where: { deletedAt: null }, take: 1 } } },
            },
        });
        if (!existing)
            return null;
        if (existing.requestHash !== requestHash || !existing.booking || !existing.period)
            throw Errors.idempotencyKeyReused();
        const b = existing.booking;
        return {
            bookingId: b.id,
            venue: existing.venue,
            date: localDateOf(b.startsAt, existing.timezone),
            period: existing.period,
            startsAt: b.startsAt.toISOString(),
            endsAt: b.endsAt.toISOString(),
            timezone: existing.timezone,
            currency: b.currency,
            totalMinor: b.totalMinor,
            depositMinor: b.depositMinor,
            workspaceId: b.planItems[0]?.workspaceId ?? null,
            planItemId: b.planItems[0]?.id ?? null,
        };
    }
    async bookVenue(customerId, input, key, meta) {
        const requestHash = hash(['venue-period', input.venueId, input.date, input.period, input.guestCount, input.eventType, input.notes ?? null, input.expectedTotalMinor, input.workspaceId ?? null, input.planItemId ?? null]);
        const replay = await this.venueReplay(customerId, key, requestHash);
        if (replay)
            return replay;
        const period = requireVenuePeriod(input.period);
        // Most refusals are settled here, before anyone has to queue for the venue.
        const shown = await loadSchedulingVenue(this.prisma, input.venueId);
        const first = await evaluateVenuePeriod(this.prisma, shown, input.date, period, input.guestCount, this.clock());
        if (!first.range || !first.quote)
            throw unavailable(`${BOOKING_PERIOD_LABELS[period]} is not offered on that date.`);
        if (!first.available) {
            if (first.issues.includes('CONFLICT'))
                throw Errors.slotUnavailable();
            throw Errors.venueUnavailable(first.issues);
        }
        if (first.quote.totalMinor !== input.expectedTotalMinor)
            throw Errors.priceChanged();
        const access = await this.planAccess(customerId, input.workspaceId);
        let resolved = null;
        if (access) {
            resolved = await this.plan.resolve(this.prisma, { source: 'VENUE', venueId: shown.id, status: 'SELECTED', schedule: { date: input.date, period, guestCount: input.guestCount } }, await this.workspaceCurrency(this.prisma, access));
        }
        for (let attempt = 1;; attempt += 1) {
            try {
                await this.prisma.$transaction(async (tx) => {
                    await holdVenueForBooking(tx, shown.id);
                    const now = this.clock();
                    // Everything again under the lock: while this customer was confirming, someone may have booked it,
                    // or the venue may have closed the date, changed its price or taken the listing down.
                    const venue = await loadSchedulingVenue(tx, shown.id);
                    const check = await evaluateVenuePeriod(tx, venue, input.date, period, input.guestCount, now);
                    if (!check.range || !check.quote || !check.available) {
                        throw check.issues.includes('CONFLICT') ? Errors.slotUnavailable() : Errors.venueUnavailable(check.issues);
                    }
                    if (check.quote.totalMinor !== input.expectedTotalMinor)
                        throw Errors.priceChanged();
                    const { range, quote } = check;
                    const request = await tx.bookingRequest.create({
                        data: {
                            venueId: venue.id,
                            customerId,
                            status: 'ACCEPTED',
                            period,
                            startsAt: range.start,
                            endsAt: range.end,
                            timezone: venue.timezone,
                            guestCount: input.guestCount,
                            eventType: input.eventType,
                            notes: input.notes || null,
                            currency: quote.currency,
                            totalMinor: quote.totalMinor,
                            depositMinor: quote.depositMinor,
                            quote: quote,
                            idempotencyKey: key,
                            requestHash,
                            respondedAt: now,
                        },
                        select: { id: true },
                    });
                    const booking = await tx.booking.create({
                        data: {
                            bookingRequestId: request.id,
                            venueId: venue.id,
                            customerId,
                            period,
                            startsAt: range.start,
                            endsAt: range.end,
                            // A period is self-contained (setup is part of it), so it blocks exactly its own window.
                            blockStartsAt: range.start,
                            blockEndsAt: range.end,
                            currency: quote.currency,
                            totalMinor: quote.totalMinor,
                            depositMinor: quote.depositMinor,
                            confirmedAt: now,
                        },
                        select: { id: true },
                    });
                    await tx.event.create({
                        data: {
                            bookingId: booking.id,
                            ownerId: customerId,
                            venueId: venue.id,
                            title: `${EVENT_TYPE_LABEL[input.eventType] ?? 'Event'} at ${venue.name}`,
                            eventType: input.eventType,
                            startsAt: range.start,
                            endsAt: range.end,
                            timezone: venue.timezone,
                            guestCount: input.guestCount,
                        },
                    });
                    if (access && resolved) {
                        await this.plan.attachBooking(tx, access, {
                            planItemId: input.planItemId,
                            resolved,
                            link: { bookingId: booking.id },
                            currency: quote.currency,
                            totalMinor: quote.totalMinor,
                            when: bookingWhenLabel(input.date, null, period),
                            date: input.date,
                        });
                    }
                    await recordAudit(tx, {
                        action: 'booking.confirmed_instantly',
                        actorUserId: customerId,
                        targetType: 'booking',
                        targetId: booking.id,
                        metadata: { venueId: venue.id, date: input.date, period },
                        ipAddress: meta.ipAddress ?? null,
                        requestId: meta.requestId,
                    });
                }, TX_OPTIONS);
                break;
            }
            catch (error) {
                if (isExclusionViolation(error, 'bookings_no_overlap'))
                    throw Errors.slotUnavailable();
                if (prismaErrorCode(error) === 'P2002') {
                    const winner = await this.venueReplay(customerId, key, requestHash);
                    if (winner)
                        return winner;
                }
                if (prismaErrorCode(error) === 'P2034' && attempt < MAX_ATTEMPTS)
                    continue;
                throw error;
            }
        }
        return (await this.venueReplay(customerId, key, requestHash));
    }
    // ── Vendor options ───────────────────────────────────────────────────────────────────────
    async optionAvailability(vendorSlug, optionSlug, from) {
        const b = await loadBookableOption(this.prisma, vendorSlug, optionSlug);
        const today = localDateOf(this.clock(), b.vendor.timezone);
        const start = from && from > today ? from : today;
        if (start > addDays(today, 365))
            throw Errors.validation([{ path: 'from', message: 'Availability is shown up to a year ahead.' }]);
        const cal = await loadCalendar(this.prisma, b, start, addDays(start, CALENDAR_DAYS - 1), this.clock());
        return calendarFor(b, cal, start, CALENDAR_DAYS);
    }
    /** The dates and period a request occupies, validated against how this category books. */
    bookingShape(b, input) {
        const mode = b.mode;
        if (mode.kind === 'PERIOD') {
            if (!input.period || !offeredPeriods(mode, b.option.periods).includes(input.period)) {
                const offered = offeredPeriods(mode, b.option.periods).map((p) => BOOKING_PERIOD_LABELS[p]).join(', ');
                throw Errors.validation([{ path: 'period', message: `Choose one of: ${offered}.` }]);
            }
            if (input.endDate && input.endDate !== input.date)
                throw Errors.validation([{ path: 'endDate', message: 'This is booked for one date.' }]);
            return { dates: [input.date], period: input.period };
        }
        if (input.period)
            throw Errors.validation([{ path: 'period', message: 'This is booked by the day, not by period.' }]);
        if (mode.kind === 'DATE') {
            if (input.endDate && input.endDate !== input.date)
                throw Errors.validation([{ path: 'endDate', message: 'This is booked for one date.' }]);
            return { dates: [input.date], period: null };
        }
        const end = input.endDate ?? input.date;
        if (end < input.date)
            throw Errors.validation([{ path: 'endDate', message: 'The last day must be on or after the first.' }]);
        const dates = datesBetween(input.date, end);
        if (dates.length > mode.maxDays)
            throw Errors.validation([{ path: 'endDate', message: `Book up to ${mode.maxDays} days at a time.` }]);
        return { dates, period: null };
    }
    async vendorReplay(customerId, key, requestHash) {
        const existing = await this.prisma.vendorBooking.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey: key } }, select: VENDOR_BOOKING_SELECT });
        if (!existing)
            return null;
        if (existing.requestHash !== requestHash)
            throw Errors.idempotencyKeyReused();
        return toVendorBooking(existing);
    }
    /** The option, package, price and dates of a booking as they are right now, or why it cannot be made. */
    async checkVendorBooking(db, input) {
        const b = await loadBookableOption(db, input.vendorSlug, input.optionSlug);
        const { dates, period } = this.bookingShape(b, input);
        const pkg = b.option.packages.find((p) => p.id === input.packageId);
        if (!pkg)
            throw Errors.validation([{ path: 'packageId', message: 'That package is not offered with this option.' }]);
        const refused = UNBOOKABLE_UNITS[b.vendor.category] ?? [];
        if (refused.includes(pkg.unit))
            throw Errors.validation([{ path: 'packageId', message: 'This is hired by the day. Choose a daily package.' }]);
        for (const e of input.extras ?? []) {
            const extra = b.option.extras.find((x) => x.id === e.id);
            if (extra && refused.includes(extra.unit))
                throw Errors.validation([{ path: 'extras', message: `${extra.name} is charged by the hour and cannot be booked here.` }]);
        }
        // Whole-day hires are priced for the days actually booked, never a number typed separately.
        const quantities = { ...(input.quantities ?? {}) };
        const dims = PRICE_UNIT_DIMENSIONS[pkg.unit];
        if (b.mode.kind === 'DAYS') {
            if (dims.includes('days'))
                quantities['days'] = dates.length;
            if (dims.includes('nights'))
                quantities['nights'] = dates.length;
        }
        const { price, config } = priceVendorOption(b.vendor.currency, b.option, { packageId: pkg.id, quantities, extras: input.extras ?? [] }, { strict: true });
        if (price.totalMinor === null)
            throw Errors.validation([{ path: 'packageId', message: 'Choose a package.' }]);
        const startDate = dates[0];
        const endDate = dates[dates.length - 1];
        const cal = await loadCalendar(db, b, startDate, endDate, this.clock());
        for (const d of dates) {
            const day = dayStatus(b, cal, d);
            if (day.status === 'BOOKED' || (period && !day.freePeriods.includes(period) && (day.status === 'AVAILABLE' || day.status === 'PARTLY_BOOKED'))) {
                throw Errors.slotUnavailable();
            }
            if (day.status !== 'AVAILABLE' && day.status !== 'PARTLY_BOOKED') {
                throw unavailable(day.status === 'CLOSED' ? `${b.vendor.name} is not available on ${d}.` : day.status === 'PAST' ? 'That date has passed.' : `${b.vendor.name} needs more notice for ${d}.`);
            }
        }
        if (price.totalMinor !== input.expectedTotalMinor)
            throw Errors.priceChanged();
        return { b, pkg, dates, startDate, endDate, period, quantities, config, lines: price.lines, totalMinor: price.totalMinor };
    }
    async bookVendor(customerId, input, key, meta) {
        const requestHash = hash(['vendor', input.vendorSlug, input.optionSlug, input.packageId, input.quantities ?? {}, input.extras ?? [], input.date, input.endDate ?? null, input.period ?? null, input.expectedTotalMinor, input.notes ?? null, input.workspaceId ?? null, input.planItemId ?? null]);
        const replay = await this.vendorReplay(customerId, key, requestHash);
        if (replay)
            return replay;
        const listing = await this.prisma.vendor.findUnique({ where: { slug: input.vendorSlug }, select: { id: true } });
        if (!listing)
            throw Errors.notFound('Vendor option');
        const access = await this.planAccess(customerId, input.workspaceId);
        try {
            return await this.prisma.$transaction(async (tx) => {
                await holdListing(tx, listing.id);
                const { b, pkg, dates, startDate, endDate, period, quantities, config, lines, totalMinor } = await this.checkVendorBooking(tx, input);
                const resolved = access
                    ? await this.plan.resolve(tx, { source: 'VENDOR_OPTION', vendorSlug: b.vendor.slug, optionSlug: b.option.slug, status: 'SELECTED', packageId: pkg.id, quantities, extras: input.extras ?? [] }, await this.workspaceCurrency(tx, access))
                    : null;
                const booking = await tx.vendorBooking.create({
                    data: {
                        serviceId: b.option.id,
                        vendorId: b.vendor.id,
                        customerId,
                        workspaceId: access?.workspaceId ?? null,
                        period,
                        startDate: new Date(`${startDate}T00:00:00Z`),
                        endDate: new Date(`${endDate}T00:00:00Z`),
                        packageName: pkg.name,
                        configuration: { ...config, ...agreedOption(b.option, pkg) },
                        currency: b.vendor.currency,
                        totalMinor,
                        priceLines: lines.map((l) => ({ label: l.label, detail: l.detail, amountMinor: l.amountMinor })),
                        notes: input.notes || null,
                        idempotencyKey: key,
                        requestHash,
                        confirmedAt: this.clock(),
                    },
                    select: { id: true },
                });
                // One row per occupied (date, slot): a concurrent booking of any of them fails here (P2002).
                await tx.vendorBookingSlot.createMany({ data: slotRows(b, dates, period).map((r) => ({ ...r, bookingId: booking.id })) });
                if (access && resolved) {
                    await this.plan.attachBooking(tx, access, {
                        planItemId: input.planItemId,
                        resolved,
                        link: { vendorBookingId: booking.id },
                        currency: b.vendor.currency,
                        totalMinor,
                        when: bookingWhenLabel(startDate, endDate, period),
                        date: startDate,
                    });
                }
                await recordAudit(tx, {
                    action: 'vendor_booking.confirmed',
                    actorUserId: customerId,
                    targetType: 'vendor_booking',
                    targetId: booking.id,
                    metadata: { option: `${b.vendor.slug}/${b.option.slug}`, startDate, endDate, period },
                    ipAddress: meta.ipAddress ?? null,
                    requestId: meta.requestId,
                });
                return toVendorBooking(await tx.vendorBooking.findUniqueOrThrow({ where: { id: booking.id }, select: VENDOR_BOOKING_SELECT }));
            }, TX_OPTIONS);
        }
        catch (error) {
            const taken = prismaErrorCode(error) === 'P2002';
            if (!taken && !(error instanceof AppError))
                throw error;
            // Pressed twice: the first press may have just made this very booking. Then that is the answer.
            const winner = await this.vendorReplay(customerId, key, requestHash);
            if (winner)
                return winner;
            throw taken ? Errors.slotUnavailable() : error;
        }
    }
    // ── Cancellation (the customer's own confirmed, upcoming bookings) ──────────────────────
    /**
     * Cancels a confirmed venue booking that has not started. The period is released at once (the
     * overlap constraint only covers CONFIRMED rows) and a plan item that held it reverts to unbooked.
     */
    async cancelVenueBooking(customerId, bookingId, meta) {
        const now = this.clock();
        const result = await this.prisma.$transaction(async (tx) => {
            const booking = await tx.booking.findFirst({
                where: { id: bookingId, customerId },
                select: { id: true, status: true, startsAt: true, venueId: true, cancelledAt: true, planItems: { select: { workspaceId: true } } },
            });
            if (!booking)
                throw Errors.notFound('Booking');
            if (booking.status === 'CANCELLED')
                return { id: booking.id, cancelledAt: booking.cancelledAt ?? now, workspaces: [] };
            if (booking.startsAt <= now)
                throw Errors.invalidTransition('This booking has already started and can no longer be cancelled here.');
            const changed = await tx.booking.updateMany({ where: { id: booking.id, status: 'CONFIRMED' }, data: { status: 'CANCELLED', cancelledAt: now } });
            if (changed.count === 0)
                throw Errors.invalidTransition('This booking was changed at the same time. Reload and try again.');
            await tx.event.updateMany({ where: { bookingId: booking.id }, data: { status: 'ARCHIVED' } });
            await recordAudit(tx, {
                action: 'booking.cancelled_by_customer',
                actorUserId: customerId,
                targetType: 'booking',
                targetId: booking.id,
                metadata: { venueId: booking.venueId },
                ipAddress: meta.ipAddress ?? null,
                requestId: meta.requestId,
            });
            return { id: booking.id, cancelledAt: now, workspaces: booking.planItems.map((p) => p.workspaceId) };
        }, TX_OPTIONS);
        for (const ws of new Set(result.workspaces))
            await this.plan.refresh(ws);
        return { id: result.id, status: 'CANCELLED', cancelledAt: result.cancelledAt.toISOString() };
    }
    /** Cancels a confirmed vendor booking whose first day has not passed; its slots are freed at once. */
    async cancelVendorBooking(customerId, bookingId, meta) {
        const now = this.clock();
        const result = await this.prisma.$transaction(async (tx) => {
            const booking = await tx.vendorBooking.findFirst({
                where: { id: bookingId, customerId },
                select: { id: true, status: true, startDate: true, cancelledAt: true, vendor: { select: { slug: true, timezone: true } }, service: { select: { slug: true } }, planItems: { select: { workspaceId: true } } },
            });
            if (!booking)
                throw Errors.notFound('Booking');
            if (booking.status === 'CANCELLED')
                return { id: booking.id, cancelledAt: booking.cancelledAt ?? now, workspaces: [] };
            if (isoDate(booking.startDate) <= localDateOf(now, booking.vendor.timezone)) {
                throw Errors.invalidTransition('This booking starts today or has started and can no longer be cancelled here.');
            }
            const changed = await tx.vendorBooking.updateMany({ where: { id: booking.id, status: 'CONFIRMED' }, data: { status: 'CANCELLED', cancelledAt: now } });
            if (changed.count === 0)
                throw Errors.invalidTransition('This booking was changed at the same time. Reload and try again.');
            await tx.vendorBookingSlot.deleteMany({ where: { bookingId: booking.id } });
            await recordAudit(tx, {
                action: 'vendor_booking.cancelled_by_customer',
                actorUserId: customerId,
                targetType: 'vendor_booking',
                targetId: booking.id,
                metadata: { option: `${booking.vendor.slug}/${booking.service.slug}` },
                ipAddress: meta.ipAddress ?? null,
                requestId: meta.requestId,
            });
            return { id: booking.id, cancelledAt: now, workspaces: booking.planItems.map((p) => p.workspaceId) };
        }, TX_OPTIONS);
        for (const ws of new Set(result.workspaces))
            await this.plan.refresh(ws);
        return { id: result.id, status: 'CANCELLED', cancelledAt: result.cancelledAt.toISOString() };
    }
    async listVendorBookings(customerId) {
        const rows = await this.prisma.vendorBooking.findMany({
            where: { customerId },
            orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
            take: 100,
            select: VENDOR_BOOKING_SELECT,
        });
        return rows.map(toVendorBooking);
    }
}
//# sourceMappingURL=instant-booking.service.js.map