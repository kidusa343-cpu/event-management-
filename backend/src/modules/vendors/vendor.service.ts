import {
  BOOKING_MODES,
  DAY_SLOT,
  periodFree,
  VENDOR_CATEGORIES,
  WHOLE_DAY_PERIODS,
  dayOfWeekOfDate,
  localDateOf,
  type VendorCategory,
  type VendorCategoryOverview,
  type VendorDetail,
  type VendorSummary,
  type vendorCategoriesQuerySchema,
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
type DestinationQuery = Pick<z.output<typeof vendorCategoriesQuerySchema>, 'country' | 'city'>;

/** Escapes LIKE wildcards so user input is matched literally. */
const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Vendors of a destination: based in its city, or serving it from another city of the country. */
function inDestination({ country, city }: DestinationQuery): Prisma.Sql[] {
  return [
    ...(country ? [Prisma.sql`v.country = ${country}`] : []),
    ...(city ? [Prisma.sql`(lower(v.city) = lower(${city}) OR EXISTS (SELECT 1 FROM unnest(v.service_areas) AS area WHERE lower(area) = lower(${city})))`] : []),
  ];
}

/** How far ahead a vendor's booked dates are published. */
const AVAILABILITY_HORIZON_DAYS = 365;

/**
 * Sort orders. Each is a leading key plus name and id as tiebreaks — also the keyset used for
 * pagination. Keys are fixed SQL (never user input); vendors without a price or rating sort last.
 * Prices are ordered within each currency: there is no exchange rate here, and 90 euros are not
 * cheaper than 320 birr because the number is smaller.
 */
const SORTS = {
  recommended: { key: Prisma.raw('v.featured'), cursorKey: Prisma.raw('c.featured'), dir: 'DESC' },
  price: {
    key: Prisma.raw('(v.starting_price_minor IS NULL, v.currency, COALESCE(v.starting_price_minor, 0))'),
    cursorKey: Prisma.raw('(c.starting_price_minor IS NULL, c.currency, COALESCE(c.starting_price_minor, 0))'),
    dir: 'ASC',
  },
  rating: { key: Prisma.raw('COALESCE(v.rating_average, -1)'), cursorKey: Prisma.raw('COALESCE(c.rating_average, -1)'), dir: 'DESC' },
} as const;

/** What can be booked on one date, per category, when an option does not narrow it: parts of the day, or the day itself. */
const BOOKED_IN = Prisma.raw(
  `CASE v.category ${VENDOR_CATEGORIES.flatMap((c) => {
    const mode = BOOKING_MODES[c];
    return mode.kind === 'PERIOD' ? [`WHEN '${c}' THEN ARRAY[${mode.periods.map((p) => `'${p}'`).join(', ')}]`] : [];
  }).join(' ')} ELSE ARRAY['${DAY_SLOT}'] END`,
);
const WHOLE_DAY = Prisma.raw([...WHOLE_DAY_PERIODS].map((p) => `'${p}'`).join(', '));

/** Whether option `s` of vendor `v` can still be booked on `date`: not switched off, and something it offers is free. */
const optionFree = (date: string) => Prisma.sql`NOT EXISTS (
    SELECT 1 FROM vendor_service_blackouts sb WHERE sb.service_id = s.id AND sb.date = ${date}::date)
  AND EXISTS (
    SELECT 1 FROM unnest(CASE WHEN cardinality(s.periods) > 0 THEN s.periods::text[] ELSE ${BOOKED_IN} END) AS offered(slot)
    WHERE NOT EXISTS (
      SELECT 1 FROM vendor_booking_slots taken
      WHERE taken.service_id = s.id AND taken.date = ${date}::date AND (offered.slot IN (${WHOLE_DAY}) OR taken.slot = offered.slot)))`;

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
    const filters: Prisma.Sql[] = [Prisma.sql`v.status = 'PUBLISHED'`, ...inDestination(q)];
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
        OR EXISTS (SELECT 1 FROM vendor_services s WHERE s.vendor_id = v.id AND s.active AND ${optionFree(q.date)}))`);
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
    const now = this.clock();
    const [vendor, days] = await Promise.all([
      this.prisma.vendor.findFirst({ where: { slug, status: 'PUBLISHED' }, include: VENDOR_DETAIL_INCLUDE }),
      this.takenDays(slug, now),
    ]);
    if (!vendor) throw Errors.notFound('Vendor');
    const today = localDateOf(now, vendor.timezone);
    const optionDates = new Map<string, string[]>();
    for (const d of days) if (d.service_id && !d.slot) optionDates.set(d.service_id, [...(optionDates.get(d.service_id) ?? []), d.date]);
    // A date is taken for an option once no offered period is left free on it.
    const mode = BOOKING_MODES[vendor.category];
    const taken = new Map<string, Set<string>>();
    for (const d of days) {
      if (!d.service_id || !d.slot) continue;
      const key = `${d.service_id}|${d.date}`;
      taken.set(key, (taken.get(key) ?? new Set()).add(d.slot));
    }
    for (const [key, set] of taken) {
      const [serviceId, date] = key.split('|') as [string, string];
      const service = vendor.services.find((x) => x.id === serviceId);
      if (!service) continue;
      const full = mode.kind === 'PERIOD' ? offeredPeriods(mode, service.periods).every((p) => !periodFree(mode, p, set)) : true;
      if (full) optionDates.set(serviceId, [...(optionDates.get(serviceId) ?? []), date]);
    }
    return toVendorDetail(vendor, { today, unavailableDates: days.filter((d) => !d.service_id).map((d) => d.date), optionDates });
  }

  /**
   * Every closed or booked date of a published vendor for the next year, in one statement: without a
   * service the whole vendor is closed, without a slot that option is, otherwise that part of the day is booked.
   */
  private takenDays(slug: string, now: Date): Promise<{ service_id: string | null; date: string; slot: string | null }[]> {
    return this.prisma.$queryRaw(Prisma.sql`
      WITH vendor AS (
        SELECT v.id, d.today, d.today + ${AVAILABILITY_HORIZON_DAYS}::int AS until
          FROM vendors v CROSS JOIN LATERAL (SELECT (${now}::timestamptz AT TIME ZONE v.timezone)::date AS today) d
         WHERE v.slug = ${slug} AND v.status = 'PUBLISHED')
      SELECT NULL::uuid AS service_id, b.date::text, NULL AS slot FROM vendor v JOIN vendor_blackouts b ON b.vendor_id = v.id AND b.date BETWEEN v.today AND v.until
      UNION ALL
      SELECT s.id, b.date::text, NULL FROM vendor v JOIN vendor_services s ON s.vendor_id = v.id JOIN vendor_service_blackouts b ON b.service_id = s.id AND b.date BETWEEN v.today AND v.until
      UNION ALL
      SELECT s.id, b.date::text, b.slot FROM vendor v JOIN vendor_services s ON s.vendor_id = v.id JOIN vendor_booking_slots b ON b.service_id = s.id AND b.date BETWEEN v.today AND v.until
      ORDER BY 2`);
  }

  /** Published vendors per category (every category listed) with the first one's cover, optionally in one destination. */
  async categories(destination: DestinationQuery = {}): Promise<VendorCategoryOverview[]> {
    const where = Prisma.join([Prisma.sql`v.status = 'PUBLISHED'`, ...inDestination(destination)], ' AND ');
    const [counts, covers] = await Promise.all([
      this.prisma.$queryRaw<{ category: VendorCategory; vendors: number }[]>(Prisma.sql`
        SELECT v.category::text AS category, count(*)::int AS vendors FROM vendors v WHERE ${where} GROUP BY v.category`),
      this.prisma.$queryRaw<{ category: VendorCategory; url: string; alt: string; credit: string | null }[]>(Prisma.sql`
        SELECT DISTINCT ON (v.category) v.category::text AS category, img.url, img.alt, img.credit
        FROM vendors v
        JOIN LATERAL (SELECT url, alt, credit FROM vendor_images WHERE vendor_id = v.id ORDER BY position LIMIT 1) img ON true
        WHERE ${where}
        ORDER BY v.category, v.featured DESC, v.name, v.id`),
    ]);
    const count = new Map(counts.map((c) => [c.category, c.vendors]));
    const cover = new Map(covers.map((c) => [c.category, { url: c.url, alt: c.alt, credit: c.credit }]));
    return VENDOR_CATEGORIES.map((category) => ({
      category,
      vendorCount: count.get(category) ?? 0,
      coverImage: cover.get(category) ?? null,
    }));
  }
}
