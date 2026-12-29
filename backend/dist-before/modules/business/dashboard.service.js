import { bookingWhenLabel } from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import { Prisma } from '../../lib/prisma.js';
import { bookedOption } from '../bookings/booked-option.js';
import { profileComplete } from './profile.service.js';
const MONTHS = 6;
const RECENT = 6;
const LISTING_ACTIONS = {
    'listing.created': 'Draft started',
    'listing.published': 'Listing published',
    'listing.unpublished': 'Listing unpublished',
    'listing.price_changed': 'Prices updated',
    'listing.deleted': 'Listing deleted',
};
/** The last six calendar months, oldest first ("2026-07" … "2026-12"). */
export function recentMonths(now, count = MONTHS) {
    return Array.from({ length: count }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - i), 1)).toISOString().slice(0, 7));
}
function toActivity(r) {
    const at = r.at.toISOString();
    if (r.kind === 'LISTING') {
        return { id: `l-${r.id}`, kind: r.kind, title: LISTING_ACTIONS[r.source], detail: r.name, at, href: r.customer && `/vendor/listings/${r.customer}` };
    }
    const vendor = r.source === 'VENDOR';
    const what = vendor ? bookedOption(r.configuration, { name: r.name }).name : r.name;
    const title = r.kind === 'REQUEST' ? `${r.customer} asked for ${what}`
        : r.kind === 'BOOKING' ? `${r.customer} booked ${what}`
            : !r.by_us ? `${r.customer} cancelled ${what}`
                : vendor ? `You cancelled ${what}` : `You cancelled a booking at ${what}`;
    const prefix = { BOOKING: 'b', CANCELLATION: 'c', REQUEST: 'r' }[r.kind];
    return { id: `${prefix}-${r.id}`, kind: r.kind, title, detail: bookingWhenLabel(r.start, r.end, r.period), at, href: `/vendor/bookings/${r.source.toLowerCase()}/${r.id}` };
}
/** What a business needs to see first: what is live, what is coming, what needs an answer. */
export class DashboardService {
    prisma;
    clock;
    desk;
    constructor(prisma, clock, desk) {
        this.prisma = prisma;
        this.clock = clock;
        this.desk = desk;
    }
    async get(organizationId, canSeeMoney) {
        const [overview, { total, ...counts }, next, requests, activity, performance] = await Promise.all([
            this.overview(organizationId),
            this.desk.counts(organizationId),
            this.desk.items(organizationId, 'confirmed', 3),
            this.desk.items(organizationId, 'new', 3),
            this.activity(organizationId),
            canSeeMoney ? this.performance(organizationId) : null,
        ]);
        if (!overview)
            throw Errors.notFound('Business');
        const { active, listings, reviews, stars, ...org } = overview;
        return {
            business: { name: org.name, coverUrl: org.coverUrl, profileComplete: profileComplete(org) },
            listings: { active, drafts: listings - active },
            // Every booking customers made, whatever became of it; requests are counted on their own.
            bookings: { ...counts, total },
            rating: { average: reviews ? Math.round((stars / reviews) * 10) / 10 : null, reviews },
            next,
            requests,
            activity,
            performance,
        };
    }
    /** The business itself with its listings and reviews counted, in one statement. */
    async overview(organizationId) {
        const [row] = await this.prisma.$queryRaw(Prisma.sql `
      SELECT o.name, o.cover_url AS "coverUrl", o.about, o.city, o.contact_email AS "contactEmail", o.contact_phone AS "contactPhone", l.*
      FROM organizations o CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE x.live)::int AS active, count(*)::int AS listings,
               COALESCE(sum(x.reviews), 0)::int AS reviews, COALESCE(sum(x.stars), 0)::int AS stars
        FROM (
          SELECT v.status = 'PUBLISHED' AS live, r.reviews, r.stars FROM vendors v
            CROSS JOIN LATERAL (SELECT count(*) AS reviews, sum(rating) AS stars FROM vendor_reviews WHERE vendor_id = v.id) r
           WHERE v.organization_id = o.id
          UNION ALL
          SELECT v.status = 'PUBLISHED', r.reviews, r.stars FROM venues v
            CROSS JOIN LATERAL (SELECT count(*) AS reviews, sum(rating) AS stars FROM venue_reviews WHERE venue_id = v.id) r
           WHERE v.organization_id = o.id
        ) x) l
      WHERE o.id = ${organizationId}::uuid`);
        return row;
    }
    /** The latest bookings, cancellations, open requests and listing changes: the newest few of each, then of all. */
    async activity(organizationId) {
        const mine = Prisma.sql `v.organization_id = ${organizationId}::uuid`;
        /** The newest few of each listing first (one short index scan each), so a long history costs nothing. */
        const newestOfVendors = (kind, at, only) => Prisma.sql `
      (SELECT 'VENDOR' AS source, ${Prisma.raw(`'${kind}'`)} AS kind, b.at, b.by_us, b.id, u.display_name AS customer, s.name, b.configuration, b.start_date::text AS start, b.end_date::text AS end, b.period::text AS period
         FROM vendors v CROSS JOIN LATERAL (
           SELECT x.*, x.${Prisma.raw(at)} AS at, x.cancelled_by_supplier AS by_us FROM vendor_bookings x
            WHERE x.vendor_id = v.id ${Prisma.raw(only)} ORDER BY x.${Prisma.raw(at)} DESC LIMIT ${RECENT}) b
         JOIN vendor_services s ON s.id = b.service_id JOIN users u ON u.id = b.customer_id
        WHERE ${mine} ORDER BY b.at DESC LIMIT ${RECENT})`;
        const venueDay = (at, zone) => Prisma.sql `(${at} AT TIME ZONE ${zone})::date::text`;
        const rows = await this.prisma.$queryRaw(Prisma.sql `
      ${newestOfVendors('BOOKING', 'confirmed_at', '')}
      UNION ALL
      ${newestOfVendors('CANCELLATION', 'cancelled_at', "AND x.status = 'CANCELLED' AND x.cancelled_at IS NOT NULL")}
      UNION ALL
      (SELECT 'VENUE', 'BOOKING', b.confirmed_at, false, b.id, u.display_name, v.name, NULL, ${venueDay(Prisma.sql `b.starts_at`, Prisma.sql `v.timezone`)}, NULL, b.period::text
         FROM bookings b JOIN venues v ON v.id = b.venue_id JOIN users u ON u.id = b.customer_id
        WHERE ${mine} ORDER BY b.confirmed_at DESC LIMIT ${RECENT})
      UNION ALL
      (SELECT 'VENUE', 'CANCELLATION', b.cancelled_at, b.cancelled_by_supplier, b.id, u.display_name, v.name, NULL, ${venueDay(Prisma.sql `b.starts_at`, Prisma.sql `v.timezone`)}, NULL, b.period::text
         FROM bookings b JOIN venues v ON v.id = b.venue_id JOIN users u ON u.id = b.customer_id
        WHERE ${mine} AND b.status = 'CANCELLED' AND b.cancelled_at IS NOT NULL ORDER BY b.cancelled_at DESC LIMIT ${RECENT})
      UNION ALL
      (SELECT 'REQUEST', 'REQUEST', r.created_at, false, r.id, u.display_name, v.name, NULL, ${venueDay(Prisma.sql `r.starts_at`, Prisma.sql `r.timezone`)}, NULL, NULL
         FROM booking_requests r JOIN venues v ON v.id = r.venue_id JOIN users u ON u.id = r.customer_id
        WHERE ${mine} AND r.status = 'PENDING' ORDER BY r.created_at DESC LIMIT ${RECENT})
      UNION ALL
      (SELECT a.action, 'LISTING', a.created_at, false, a.id, COALESCE(
                (SELECT v.id::text FROM vendors v WHERE v.id = a.target_id::uuid), (SELECT v.id::text FROM venues v WHERE v.id = a.target_id::uuid)),
              COALESCE(a.metadata ->> 'name', ''), NULL, NULL, NULL, NULL
         FROM audit_logs a WHERE a.organization_id = ${organizationId}::uuid AND a.action IN (${Prisma.join(Object.keys(LISTING_ACTIONS))})
        ORDER BY a.created_at DESC LIMIT ${RECENT})`);
        return rows
            .map(toActivity)
            .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
            .slice(0, RECENT);
    }
    /** Value of confirmed bookings by the month they were made. Currencies are never added together. */
    async performance(organizationId) {
        const months = recentMonths(this.clock());
        const since = new Date(`${months[0]}-01T00:00:00Z`);
        // One statement: bookings and value per month and currency, and (month null) the listing booked most, ever.
        const found = await this.prisma.$queryRaw(Prisma.sql `
      WITH confirmed AS (
        SELECT v.id, v.name, b.confirmed_at AS at, b.currency, b.total_minor AS total FROM vendors v JOIN vendor_bookings b ON b.vendor_id = v.id
         WHERE v.organization_id = ${organizationId}::uuid AND b.status = 'CONFIRMED'
        UNION ALL
        SELECT v.id, v.name, b.confirmed_at, b.currency, b.total_minor FROM venues v JOIN bookings b ON b.venue_id = v.id
         WHERE v.organization_id = ${organizationId}::uuid AND b.status = 'CONFIRMED'
      )
      (SELECT to_char(at AT TIME ZONE 'UTC', 'YYYY-MM') AS month, currency, NULL::uuid AS id, NULL AS name, count(*)::int AS bookings, sum(total)::bigint AS value
         FROM confirmed WHERE at >= ${since} GROUP BY 1, 2)
      UNION ALL
      (SELECT NULL, NULL, id, name, count(*)::int, 0 FROM confirmed GROUP BY id, name ORDER BY 5 DESC, name ASC LIMIT 1)`);
        const rows = found.flatMap((r) => (r.month === null ? [] : [{ ...r, month: r.month }]));
        const top = found.find((r) => r.month === null);
        const perCurrency = new Map();
        for (const r of rows)
            perCurrency.set(r.currency, (perCurrency.get(r.currency) ?? 0) + r.bookings);
        const [main] = [...perCurrency].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        const currency = main?.[0] ?? (await this.listingCurrency(organizationId));
        const byMonth = new Map(rows.filter((r) => r.currency === currency).map((r) => [r.month, r]));
        return {
            currency,
            months: months.map((month) => ({ month, bookings: byMonth.get(month)?.bookings ?? 0, valueMinor: Number(byMonth.get(month)?.value ?? 0) })),
            otherCurrencyBookings: rows.filter((r) => r.currency !== currency).reduce((n, r) => n + r.bookings, 0),
            topListing: top ? { id: top.id, name: top.name, bookings: top.bookings } : null,
        };
    }
    async listingCurrency(organizationId) {
        const pick = { where: { organizationId }, orderBy: { createdAt: 'asc' }, select: { currency: true } };
        return (await this.prisma.vendor.findFirst(pick))?.currency ?? (await this.prisma.venue.findFirst(pick))?.currency ?? 'ETB';
    }
}
//# sourceMappingURL=dashboard.service.js.map