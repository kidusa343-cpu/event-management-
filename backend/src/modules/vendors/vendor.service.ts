import {
  BOOKING_MODES,
  periodFree,
  VENDOR_CATEGORIES,
  addDays,
  dayOfWeekOfDate,
  localDateOf,
  type VendorCategory,
  type VendorCategoryOverview,
  type VendorDetail,
  type VendorSummary,
  type vendorSearchQuerySchema,
} from '@event-platform/shared';
import type { z } from 'zod';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import { toPage } from '../../lib/http.js';
import { Prisma, type PrismaClient } from '../../lib/prisma.js';
import { offeredPeriods } from '../bookings/vendor-calendar.js';
import { VENDOR_DETAIL_INCLUDE, VENDOR_SUMMARY_SELECT, toVendorDetail, toVendorSummary } from './vendor.mapper.js';

type SearchQuery = z.output<typeof vendorSearchQuerySchema>;

/** Escapes LIKE wildcards so user input is matched literally. */
const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

/** How far ahead a vendor's booked dates are published. */
const AVAILABILITY_HORIZON_DAYS = 365;

/**
 * Sort orders. Each is a leading key plus name and id as tiebreaks — also the keyset used for
 * pagination. Keys are fixed SQL (never user input); vendors without a price or rating sort last.
 */
const SORTS = {
  recommended: { key: Prisma.raw('v.featured'), cursorKey: Prisma.raw('c.featured'), dir: 'DESC' },
  price: {
    key: Prisma.raw('COALESCE(v.starting_price_minor, 2147483647)'),
    cursorKey: Prisma.raw('COALESCE(c.starting_price_minor, 2147483647)'),
    dir: 'ASC',
  },
  rating: { key: Prisma.raw('COALESCE(v.rating_average, -1)'), cursorKey: Prisma.raw('COALESCE(c.rating_average, -1)'), dir: 'DESC' },
} as const;

export class VendorDiscoveryService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
  ) {}

  /**
   * Public vendor search. One parameterised SQL statement computes the page of ids (every value is a
   * bound parameter); the rows are then loaded with their cover image and top services.
   */
  async search(q: SearchQuery): Promise<{ items: VendorSummary[]; nextCursor: string | null }> {
    const filters: Prisma.Sql[] = [Prisma.sql`v.status = 'PUBLISHED'`];
    if (q.category) filters.push(Prisma.sql`v.category = ${q.category}::"VendorCategory"`);
    if (q.featured !== undefined) filters.push(Prisma.sql`v.featured = ${q.featured}`);
    if (q.guests) filters.push(Prisma.sql`v.max_capacity >= ${q.guests}`);
    if (q.tags?.length) filters.push(Prisma.sql`v.tags @> ${q.tags}::text[]`);
    if (q.location) {
      const p = `%${escapeLike(q.location)}%`;
      filters.push(Prisma.sql`(v.city ILIKE ${p} OR v.region ILIKE ${p} OR v.country ILIKE ${p} OR v.name ILIKE ${p}
        OR EXISTS (SELECT 1 FROM unnest(v.service_areas) AS area WHERE area ILIKE ${p}))`);
    }
    if (q.date) {
      // Lead time counts from the vendor's own "today"; a past date fails the same test.
      const now = this.clock();
      filters.push(Prisma.sql`${q.date}::date >= (${now}::timestamptz AT TIME ZONE v.timezone)::date + v.lead_time_days`);
      filters.push(Prisma.sql`${dayOfWeekOfDate(q.date)}::int = ANY (v.working_days)`);
      filters.push(Prisma.sql`NOT EXISTS (SELECT 1 FROM vendor_blackouts b WHERE b.vendor_id = v.id AND b.date = ${q.date}::date)`);
      // A vendor stays bookable while at least one of its options (vehicle, room…) is free that day.
      filters.push(Prisma.sql`(NOT EXISTS (SELECT 1 FROM vendor_services s WHERE s.vendor_id = v.id AND s.active)
        OR EXISTS (SELECT 1 FROM vendor_services s WHERE s.vendor_id = v.id AND s.active AND NOT EXISTS (
          SELECT 1 FROM vendor_service_blackouts sb WHERE sb.service_id = s.id AND sb.date = ${q.date}::date)))`);
    }

    const sort = SORTS[q.sort];
    const ahead = Prisma.raw(sort.dir === 'DESC' ? '<' : '>');
    if (q.cursor) {
      filters.push(Prisma.sql`EXISTS (SELECT 1 FROM vendors c WHERE c.id = ${q.cursor}::uuid AND (
        ${sort.key} ${ahead} ${sort.cursorKey}
        OR (${sort.key} = ${sort.cursorKey} AND (v.name > c.name OR (v.name = c.name AND v.id > c.id)))))`);
    }
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT v.id FROM vendors v WHERE ${Prisma.join(filters, ' AND ')}
      ORDER BY ${sort.key} ${Prisma.raw(sort.dir)}, v.name ASC, v.id ASC
      LIMIT ${q.limit + 1}`);

    const { items: ids, nextCursor } = toPage(rows, q.limit);
    if (ids.length === 0) return { items: [], nextCursor: null };
    const found = await this.prisma.vendor.findMany({ where: { id: { in: ids.map((r) => r.id) } }, select: VENDOR_SUMMARY_SELECT });
    const byId = new Map(found.map((v) => [v.id, v]));
    const ordered = ids.map((r) => byId.get(r.id)).filter((v): v is NonNullable<typeof v> => v !== undefined);
    return { items: ordered.map(toVendorSummary), nextCursor };
  }

  async getBySlug(slug: string): Promise<VendorDetail> {
    if (slug.length > 160) throw Errors.notFound('Vendor');
    const vendor = await this.prisma.vendor.findFirst({ where: { slug, status: 'PUBLISHED' }, include: VENDOR_DETAIL_INCLUDE });
    if (!vendor) throw Errors.notFound('Vendor');
    const today = localDateOf(this.clock(), vendor.timezone);
    const window = { gte: new Date(`${today}T00:00:00Z`), lte: new Date(`${addDays(today, AVAILABILITY_HORIZON_DAYS)}T00:00:00Z`) };
    const [blackouts, optionBlackouts, slots] = await Promise.all([
      this.prisma.vendorBlackout.findMany({ where: { vendorId: vendor.id, date: window }, orderBy: { date: 'asc' }, select: { date: true } }),
      this.prisma.vendorServiceBlackout.findMany({
        where: { service: { vendorId: vendor.id }, date: window },
        orderBy: { date: 'asc' },
        select: { serviceId: true, date: true },
      }),
      this.prisma.vendorBookingSlot.findMany({ where: { service: { vendorId: vendor.id }, date: window }, select: { serviceId: true, date: true, slot: true } }),
    ]);
    const isoDate = (d: Date) => d.toISOString().slice(0, 10);
    const optionDates = new Map<string, string[]>();
    for (const b of optionBlackouts) optionDates.set(b.serviceId, [...(optionDates.get(b.serviceId) ?? []), isoDate(b.date)]);
    // A date is taken for an option once no offered period is left free on it.
    const mode = BOOKING_MODES[vendor.category];
    const taken = new Map<string, Set<string>>();
    for (const s of slots) {
      const key = `${s.serviceId}|${isoDate(s.date)}`;
      taken.set(key, (taken.get(key) ?? new Set()).add(s.slot));
    }
    for (const [key, set] of taken) {
      const [serviceId, date] = key.split('|') as [string, string];
      const service = vendor.services.find((x) => x.id === serviceId);
      if (!service) continue;
      const full = mode.kind === 'PERIOD' ? offeredPeriods(mode, service.periods).every((p) => !periodFree(mode, p, set)) : true;
      if (full) optionDates.set(serviceId, [...(optionDates.get(serviceId) ?? []), date]);
    }
    return toVendorDetail(vendor, { today, unavailableDates: blackouts.map((b) => isoDate(b.date)), optionDates });
  }

  /** Published vendor count per category (every category listed) with the first vendor's cover. */
  async categories(): Promise<VendorCategoryOverview[]> {
    const [counts, covers] = await Promise.all([
      this.prisma.vendor.groupBy({ by: ['category'], where: { status: 'PUBLISHED' }, _count: { _all: true } }),
      this.prisma.$queryRaw<{ category: VendorCategory; url: string; alt: string; credit: string | null }[]>(Prisma.sql`
        SELECT DISTINCT ON (v.category) v.category::text AS category, img.url, img.alt, img.credit
        FROM vendors v
        JOIN LATERAL (SELECT url, alt, credit FROM vendor_images WHERE vendor_id = v.id ORDER BY position LIMIT 1) img ON true
        WHERE v.status = 'PUBLISHED'
        ORDER BY v.category, v.featured DESC, v.name, v.id`),
    ]);
    const count = new Map(counts.map((c) => [c.category, c._count._all]));
    const cover = new Map(covers.map((c) => [c.category, { url: c.url, alt: c.alt, credit: c.credit }]));
    return VENDOR_CATEGORIES.map((category) => ({
      category,
      vendorCount: count.get(category) ?? 0,
      coverImage: cover.get(category) ?? null,
    }));
  }
}
