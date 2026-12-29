import { BOOKING_MODES, addDays, dayOfWeekOfDate, localDateOf, periodFree, slotsForPeriod, } from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import { Prisma } from '../../lib/prisma.js';
import { VENDOR_OPTION_INCLUDE } from '../workspaces/pricing.js';
/** How far ahead an option's calendar is shown in one response. */
export const CALENDAR_DAYS = 62;
/** How far ahead an option can be booked at all. */
export const BOOKING_HORIZON_DAYS = 365;
export const isoDate = (d) => d.toISOString().slice(0, 10);
const dbDate = (d) => new Date(`${d}T00:00:00Z`);
/** A published vendor option with everything needed to show and book its calendar. */
export async function loadBookableOption(db, vendorSlug, optionSlug) {
    const vendor = await db.vendor.findFirst({
        where: { slug: vendorSlug, status: 'PUBLISHED' },
        select: {
            id: true,
            slug: true,
            name: true,
            category: true,
            currency: true,
            timezone: true,
            workingDays: true,
            leadTimeDays: true,
            city: true,
            region: true,
            images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } },
            services: { where: { slug: optionSlug, active: true }, include: VENDOR_OPTION_INCLUDE },
        },
    });
    const option = vendor?.services[0];
    if (!vendor || !option)
        throw Errors.notFound('Vendor option');
    return { vendor, option, mode: BOOKING_MODES[vendor.category] };
}
/** The periods this option is booked in: the category's periods, narrowed to the ones the supplier offers. */
export function offeredPeriods(mode, own) {
    if (mode.kind !== 'PERIOD')
        return [];
    return own.length ? mode.periods.filter((p) => own.includes(p)) : [...mode.periods];
}
/** Blocked dates and booked slots of one option between two dates (inclusive). */
export async function loadCalendar(db, b, from, to, now) {
    // One statement, so that a booking's transaction sees one moment and makes one round trip.
    const rows = await db.$queryRaw(Prisma.sql `
    SELECT date::text, NULL AS slot FROM vendor_blackouts WHERE vendor_id = ${b.vendor.id}::uuid AND date BETWEEN ${from}::date AND ${to}::date
    UNION ALL
    SELECT date::text, NULL FROM vendor_service_blackouts WHERE service_id = ${b.option.id}::uuid AND date BETWEEN ${from}::date AND ${to}::date
    UNION ALL
    SELECT date::text, slot FROM vendor_booking_slots WHERE service_id = ${b.option.id}::uuid AND date BETWEEN ${from}::date AND ${to}::date`);
    const closed = new Set();
    const taken = new Map();
    for (const r of rows) {
        if (r.slot === null)
            closed.add(r.date);
        else
            taken.set(r.date, (taken.get(r.date) ?? new Set()).add(r.slot));
    }
    return {
        today: localDateOf(now, b.vendor.timezone),
        closed,
        taken,
    };
}
/** Whether a date can be booked, and which periods are still free on it. */
export function dayStatus(b, cal, date) {
    const none = (status) => ({ date, status, freePeriods: [] });
    if (date < cal.today)
        return none('PAST');
    if (date < addDays(cal.today, b.vendor.leadTimeDays) || date > addDays(cal.today, BOOKING_HORIZON_DAYS))
        return none('TOO_SOON');
    if (!b.vendor.workingDays.includes(dayOfWeekOfDate(date)) || cal.closed.has(date))
        return none('CLOSED');
    const taken = cal.taken.get(date) ?? new Set();
    if (b.mode.kind !== 'PERIOD')
        return taken.size ? none('BOOKED') : { date, status: 'AVAILABLE', freePeriods: [] };
    const free = offeredPeriods(b.mode, b.option.periods).filter((p) => periodFree(b.mode, p, taken));
    if (free.length === 0)
        return none('BOOKED');
    return { date, status: taken.size ? 'PARTLY_BOOKED' : 'AVAILABLE', freePeriods: free };
}
export function calendarFor(b, cal, from, days) {
    const out = [];
    for (let i = 0; i < days; i += 1)
        out.push(dayStatus(b, cal, addDays(from, i)));
    return {
        today: cal.today,
        category: b.vendor.category,
        mode: b.mode.kind,
        periods: offeredPeriods(b.mode, b.option.periods),
        maxDays: b.mode.kind === 'DAYS' ? b.mode.maxDays : null,
        days: out,
    };
}
/** The (date, slot) rows a booking occupies; the unique index on them makes double booking impossible. */
export function slotRows(b, dates, period) {
    const slots = slotsForPeriod(b.mode, period);
    return dates.flatMap((d) => slots.map((slot) => ({ serviceId: b.option.id, date: dbDate(d), slot })));
}
//# sourceMappingURL=vendor-calendar.js.map