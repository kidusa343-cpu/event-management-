import { bookingWhenLabel, localDateOf, type BusinessActivity, type BusinessDashboard, type BusinessPerformance } from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import { Prisma, type PrismaClient } from '../../lib/prisma.js';
import { bookedOption } from '../bookings/booked-option.js';
import { isoDate } from '../bookings/vendor-calendar.js';
import type { BookingDeskService } from './booking-desk.service.js';
import { profileComplete } from './profile.service.js';

const MONTHS = 6;
const RECENT = 6;

const LISTING_ACTIONS: Readonly<Record<string, string>> = {
  'listing.created': 'Draft started',
  'listing.published': 'Listing published',
  'listing.unpublished': 'Listing unpublished',
  'listing.price_changed': 'Prices updated',
  'listing.deleted': 'Listing deleted',
};

/** The last six calendar months, oldest first ("2026-07" … "2026-12"). */
export function recentMonths(now: Date, count = MONTHS): string[] {
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - i), 1)).toISOString().slice(0, 7));
}

/** What a business needs to see first: what is live, what is coming, what needs an answer. */
export class DashboardService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly desk: BookingDeskService,
  ) {}

  async get(organizationId: string, canSeeMoney: boolean): Promise<BusinessDashboard> {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true, coverUrl: true, about: true, city: true, contactEmail: true, contactPhone: true } });
    if (!org) throw Errors.notFound('Business');
    const own = { organizationId };
    const [vendors, venues, counts, next, requests, vendorReviews, venueReviews, activity, performance] = await Promise.all([
      this.prisma.vendor.groupBy({ by: ['status'], where: own, _count: { _all: true } }),
      this.prisma.venue.groupBy({ by: ['status'], where: own, _count: { _all: true } }),
      this.desk.counts(organizationId),
      this.desk.items(organizationId, 'confirmed', 3),
      this.desk.items(organizationId, 'new', 3),
      this.prisma.vendorReview.aggregate({ where: { vendor: own }, _sum: { rating: true }, _count: { _all: true } }),
      this.prisma.venueReview.aggregate({ where: { venue: own }, _sum: { rating: true }, _count: { _all: true } }),
      this.activity(organizationId),
      canSeeMoney ? this.performance(organizationId) : null,
    ]);
    const statuses = [...vendors, ...venues];
    const total = statuses.reduce((n, s) => n + s._count._all, 0);
    const active = statuses.filter((s) => s.status === 'PUBLISHED').reduce((n, s) => n + s._count._all, 0);
    const reviews = vendorReviews._count._all + venueReviews._count._all;
    const stars = (vendorReviews._sum.rating ?? 0) + (venueReviews._sum.rating ?? 0);
    return {
      business: { name: org.name, coverUrl: org.coverUrl, profileComplete: profileComplete(org) },
      listings: { active, drafts: total - active },
      // Every booking customers made, whatever became of it; requests are counted on their own.
      bookings: { ...counts, total: await this.totalBookings(organizationId) },
      rating: { average: reviews ? Math.round((stars / reviews) * 10) / 10 : null, reviews },
      next,
      requests,
      activity,
      performance,
    };
  }

  private async totalBookings(organizationId: string): Promise<number> {
    const [vendor, venue] = await Promise.all([this.prisma.vendorBooking.count({ where: { vendor: { organizationId } } }), this.prisma.booking.count({ where: { venue: { organizationId } } })]);
    return vendor + venue;
  }

  private async activity(organizationId: string): Promise<BusinessActivity[]> {
    const customer = { select: { displayName: true } } as const;
    const [vendor, vendorCancelled, venue, venueCancelled, requests, listings] = await Promise.all([
      this.prisma.vendorBooking.findMany({ where: { vendor: { organizationId } }, orderBy: { confirmedAt: 'desc' }, take: RECENT, select: { id: true, confirmedAt: true, startDate: true, endDate: true, period: true, configuration: true, customer, service: { select: { name: true } } } }),
      this.prisma.vendorBooking.findMany({ where: { vendor: { organizationId }, status: 'CANCELLED', cancelledAt: { not: null } }, orderBy: { cancelledAt: 'desc' }, take: RECENT, select: { id: true, cancelledAt: true, cancelledBySupplier: true, startDate: true, endDate: true, period: true, configuration: true, customer, service: { select: { name: true } } } }),
      this.prisma.booking.findMany({ where: { venue: { organizationId } }, orderBy: { confirmedAt: 'desc' }, take: RECENT, select: { id: true, confirmedAt: true, startsAt: true, period: true, customer, venue: { select: { name: true, timezone: true } } } }),
      this.prisma.booking.findMany({ where: { venue: { organizationId }, status: 'CANCELLED', cancelledAt: { not: null } }, orderBy: { cancelledAt: 'desc' }, take: RECENT, select: { id: true, cancelledAt: true, cancelledBySupplier: true, startsAt: true, period: true, customer, venue: { select: { name: true, timezone: true } } } }),
      this.prisma.bookingRequest.findMany({ where: { venue: { organizationId }, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, take: RECENT, select: { id: true, createdAt: true, startsAt: true, timezone: true, customer, venue: { select: { name: true } } } }),
      this.prisma.auditLog.findMany({ where: { organizationId, action: { in: Object.keys(LISTING_ACTIONS) } }, orderBy: { createdAt: 'desc' }, take: RECENT, select: { id: true, action: true, targetId: true, metadata: true, createdAt: true } }),
    ]);
    const vendorWhen = (b: (typeof vendor)[number] | (typeof vendorCancelled)[number]) => bookingWhenLabel(isoDate(b.startDate), isoDate(b.endDate), b.period);
    const venueWhen = (b: (typeof venue)[number] | (typeof venueCancelled)[number]) => bookingWhenLabel(localDateOf(b.startsAt, b.venue.timezone), null, b.period);
    const entries: BusinessActivity[] = [
      ...vendor.map((b) => ({ id: `b-${b.id}`, kind: 'BOOKING' as const, title: `${b.customer.displayName} booked ${bookedOption(b.configuration, b.service).name}`, detail: vendorWhen(b), at: b.confirmedAt.toISOString(), href: `/vendor/bookings/vendor/${b.id}` })),
      ...vendorCancelled.map((b) => ({ id: `c-${b.id}`, kind: 'CANCELLATION' as const, title: `${b.cancelledBySupplier ? 'You' : b.customer.displayName} cancelled ${bookedOption(b.configuration, b.service).name}`, detail: vendorWhen(b), at: b.cancelledAt!.toISOString(), href: `/vendor/bookings/vendor/${b.id}` })),
      ...venue.map((b) => ({ id: `b-${b.id}`, kind: 'BOOKING' as const, title: `${b.customer.displayName} booked ${b.venue.name}`, detail: venueWhen(b), at: b.confirmedAt.toISOString(), href: `/vendor/bookings/venue/${b.id}` })),
      ...venueCancelled.map((b) => ({ id: `c-${b.id}`, kind: 'CANCELLATION' as const, title: b.cancelledBySupplier ? `You cancelled a booking at ${b.venue.name}` : `${b.customer.displayName} cancelled ${b.venue.name}`, detail: venueWhen(b), at: b.cancelledAt!.toISOString(), href: `/vendor/bookings/venue/${b.id}` })),
      ...requests.map((r) => ({ id: `r-${r.id}`, kind: 'REQUEST' as const, title: `${r.customer.displayName} asked for ${r.venue.name}`, detail: bookingWhenLabel(localDateOf(r.startsAt, r.timezone), null, null), at: r.createdAt.toISOString(), href: `/vendor/bookings/request/${r.id}` })),
      ...listings.map((l) => {
        const name = (l.metadata as { name?: unknown } | null)?.name;
        return { id: `l-${l.id}`, kind: 'LISTING' as const, title: LISTING_ACTIONS[l.action]!, detail: typeof name === 'string' ? name : '', at: l.createdAt.toISOString(), href: l.action === 'listing.deleted' || !l.targetId ? null : `/vendor/listings/${l.targetId}` };
      }),
    ];
    return entries.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)).slice(0, RECENT);
  }

  /** Value of confirmed bookings by the month they were made. Currencies are never added together. */
  private async performance(organizationId: string): Promise<BusinessPerformance> {
    const months = recentMonths(this.clock());
    const since = new Date(`${months[0]}-01T00:00:00Z`);
    const [rows, top] = await Promise.all([
      this.prisma.$queryRaw<{ month: string; currency: string; bookings: number; value: bigint }[]>(Prisma.sql`
        SELECT to_char(x.at AT TIME ZONE 'UTC', 'YYYY-MM') AS month, x.currency, count(*)::int AS bookings, sum(x.total)::bigint AS value
        FROM (
          SELECT b.confirmed_at AS at, b.currency, b.total_minor AS total FROM vendor_bookings b JOIN vendors v ON v.id = b.vendor_id
            WHERE v.organization_id = ${organizationId}::uuid AND b.status = 'CONFIRMED' AND b.confirmed_at >= ${since}
          UNION ALL
          SELECT b.confirmed_at, b.currency, b.total_minor FROM bookings b JOIN venues v ON v.id = b.venue_id
            WHERE v.organization_id = ${organizationId}::uuid AND b.status = 'CONFIRMED' AND b.confirmed_at >= ${since}
        ) x GROUP BY 1, 2`),
      this.prisma.$queryRaw<{ id: string; name: string; bookings: number }[]>(Prisma.sql`
        SELECT x.id, x.name, count(*)::int AS bookings FROM (
          SELECT v.id, v.name FROM vendor_bookings b JOIN vendors v ON v.id = b.vendor_id WHERE v.organization_id = ${organizationId}::uuid AND b.status = 'CONFIRMED'
          UNION ALL
          SELECT v.id, v.name FROM bookings b JOIN venues v ON v.id = b.venue_id WHERE v.organization_id = ${organizationId}::uuid AND b.status = 'CONFIRMED'
        ) x GROUP BY 1, 2 ORDER BY 3 DESC, 2 ASC LIMIT 1`),
    ]);
    const perCurrency = new Map<string, number>();
    for (const r of rows) perCurrency.set(r.currency, (perCurrency.get(r.currency) ?? 0) + r.bookings);
    const [main] = [...perCurrency].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const currency = main?.[0] ?? (await this.listingCurrency(organizationId));
    const byMonth = new Map(rows.filter((r) => r.currency === currency).map((r) => [r.month, r]));
    return {
      currency,
      months: months.map((month) => ({ month, bookings: byMonth.get(month)?.bookings ?? 0, valueMinor: Number(byMonth.get(month)?.value ?? 0) })),
      otherCurrencyBookings: rows.filter((r) => r.currency !== currency).reduce((n, r) => n + r.bookings, 0),
      topListing: top[0] ?? null,
    };
  }

  private async listingCurrency(organizationId: string): Promise<string> {
    const pick = { where: { organizationId }, orderBy: { createdAt: 'asc' }, select: { currency: true } } as const;
    return (await this.prisma.vendor.findFirst(pick))?.currency ?? (await this.prisma.venue.findFirst(pick))?.currency ?? 'ETB';
  }
}
