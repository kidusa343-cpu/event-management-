import {
  addDays,
  localTimeToUtc,
  openingWindowsForDate,
  type DayAvailability,
  type QuoteResponse,
  type VenueDetail,
  type VenueSummary,
  type venueSearchQuerySchema,
} from '@event-platform/shared';
import type { z } from 'zod';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import { toPage } from '../../lib/http.js';
import { Prisma, type PrismaClient } from '../../lib/prisma.js';
import { evaluateSchedule, loadBusyBlocks, loadSchedulingVenue, type ScheduleInput } from './scheduling.js';
import { VENUE_DETAIL_INCLUDE, VENUE_SUMMARY_SELECT, toVenueDetail, toVenueSummary, type VenueRating } from './venue.mapper.js';

type SearchQuery = z.output<typeof venueSearchQuerySchema>;

/** Escapes LIKE wildcards so user input is matched literally. */
const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Every place with published venues (optionally of one country), each found by one step along `venues_place_order_idx`. */
export const placesIn = (condition: Prisma.Sql) => Prisma.sql`WITH RECURSIVE places AS (
          (SELECT v.country, v.region, v.city FROM venues v WHERE v.status = 'PUBLISHED' ${condition} ORDER BY v.country, v.region, v.city LIMIT 1)
          UNION ALL
          SELECT n.country, n.region, n.city FROM places p CROSS JOIN LATERAL (
            SELECT v.country, v.region, v.city FROM venues v
            WHERE v.status = 'PUBLISHED' ${condition} AND (v.country, v.region, v.city) > (p.country, p.region, p.city)
            ORDER BY v.country, v.region, v.city LIMIT 1
          ) n
        )`;

export class VenueService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
  ) {}

  /** Average and number of reviews together, read through the index for just these venues. */
  private async ratings(venueIds: string[]): Promise<Map<string, VenueRating>> {
    if (venueIds.length === 0) return new Map();
    const rows = await this.prisma.venueReview.groupBy({
      by: ['venueId'],
      where: { venueId: { in: venueIds } },
      _avg: { rating: true },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.venueId, { average: r._avg.rating, count: r._count._all }]));
  }

  /**
   * Discovery search. The page of ids is computed in one parameterised SQL statement so the plan stays
   * predictable at 100k+ venues (PERF-04):
   *  - with a location term, the distinct places (country, region, city) are read off the first columns of
   *    `venues_place_order_idx`, and each matching place gives its first venues in listing order from the same
   *    index: a page costs a few rows per place, not every venue there. Venues named like the term come from
   *    the trigram index; that part is MATERIALIZED, so it never walks the whole ordered index instead;
   *  - a destination (country, city) narrows those places down first; with a term as well, the places that are
   *    left are searched for it;
   *  - without either, `venues_listing_order_idx` serves ORDER BY featured DESC, name, id directly (as for
   *    terms under 3 characters, which have no trigrams and match so much that a walk soon fills the page);
   *  - pagination is keyset on that same order (cursor = last id of the previous page).
   * Every value is bound as a parameter; no user input is concatenated into SQL.
   */
  async search(q: SearchQuery): Promise<{ items: VenueSummary[]; nextCursor: string | null }> {
    const filters: Prisma.Sql[] = [Prisma.sql`v.status = 'PUBLISHED'`];
    if (q.category) filters.push(Prisma.sql`v.category = ${q.category}::"VenueCategory"`);
    if (q.eventType) filters.push(Prisma.sql`${q.eventType}::"EventType" = ANY (v.event_types)`);
    if (q.guests) filters.push(Prisma.sql`v.max_capacity >= ${q.guests}`);
    if (q.featured !== undefined) filters.push(Prisma.sql`v.featured = ${q.featured}`);
    if (q.date) {
      // The weekday of a calendar date is the same in every time zone.
      const dayOfWeek = new Date(`${q.date}T00:00:00Z`).getUTCDay();
      filters.push(Prisma.sql`(v.open_days & ${1 << dayOfWeek}::int) <> 0`);
    }
    if (q.cursor) {
      filters.push(Prisma.sql`EXISTS (SELECT 1 FROM venues c WHERE c.id = ${q.cursor}::uuid AND (
        v.featured < c.featured
        OR (v.featured = c.featured AND (v.name > c.name OR (v.name = c.name AND v.id > c.id)))))`);
    }

    const where = Prisma.join(filters, ' AND ');
    const first = Prisma.sql`ORDER BY featured DESC, name ASC, id ASC LIMIT ${q.limit + 1}`;
    const like = q.location ? `%${escapeLike(q.location)}%` : '';
    let query: Prisma.Sql;
    if (q.country || q.city) {
      // Only that country's part of the index is walked, one step per city.
      const inCountry = q.country ? Prisma.sql`AND v.country = ${q.country}` : Prisma.empty;
      const inCity = q.city ? Prisma.sql`WHERE lower(p.city) = lower(${q.city})` : Prisma.empty;
      const matching = q.location
        ? Prisma.sql`AND (v.city ILIKE ${like} OR v.region ILIKE ${like} OR v.country ILIKE ${like} OR v.name ILIKE ${like})`
        : Prisma.empty;
      query = Prisma.sql`${placesIn(inCountry)}, found AS (
          SELECT there.id, there.featured, there.name FROM places p CROSS JOIN LATERAL (
            SELECT v.id, v.featured, v.name FROM venues v
            WHERE ${where} AND v.country = p.country AND v.region = p.region AND v.city = p.city ${matching} ${first}
          ) there ${inCity}
        ) SELECT id FROM found ${first}`;
    } else if (!q.location) {
      query = Prisma.sql`SELECT v.id, v.featured, v.name FROM venues v WHERE ${where} ${first}`;
    } else if (q.location.length < 3) {
      query = Prisma.sql`SELECT v.id, v.featured, v.name FROM venues v
        WHERE ${where} AND (v.city ILIKE ${like} OR v.region ILIKE ${like} OR v.country ILIKE ${like} OR v.name ILIKE ${like}) ${first}`;
    } else {
      query = Prisma.sql`${placesIn(Prisma.empty)}, named AS MATERIALIZED (
          SELECT v.id, v.featured, v.name FROM venues v WHERE ${where} AND v.name ILIKE ${like}
        ), found AS (
          SELECT there.id, there.featured, there.name FROM places p CROSS JOIN LATERAL (
            SELECT v.id, v.featured, v.name FROM venues v
            WHERE ${where} AND v.country = p.country AND v.region = p.region AND v.city = p.city ${first}
          ) there
          WHERE p.city ILIKE ${like} OR p.region ILIKE ${like} OR p.country ILIKE ${like}
          UNION
          SELECT id, featured, name FROM named
        ) SELECT id FROM found ${first}`;
    }
    const page = await this.prisma.$queryRaw<{ id: string }[]>(query);

    const { items: ids, nextCursor } = toPage(page, q.limit);
    if (ids.length === 0) return { items: [], nextCursor: null };
    const rows = await this.prisma.venue.findMany({ where: { id: { in: ids.map((r) => r.id) } }, select: VENUE_SUMMARY_SELECT });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = ids.map((r) => byId.get(r.id)).filter((r): r is NonNullable<typeof r> => r !== undefined);
    const ratings = await this.ratings(ordered.map((v) => v.id)); // one batched query, no N+1
    return { items: ordered.map((v) => toVenueSummary(v, ratings.get(v.id))), nextCursor };
  }

  async getBySlug(slug: string): Promise<VenueDetail> {
    if (slug.length > 160) throw Errors.notFound('Venue');
    const venue = await this.prisma.venue.findFirst({ where: { slug, status: 'PUBLISHED' }, include: VENUE_DETAIL_INCLUDE });
    if (!venue) throw Errors.notFound('Venue');
    const ratings = await this.ratings([venue.id]);
    return toVenueDetail(venue, ratings.get(venue.id));
  }

  async dayAvailability(venueId: string, date: string): Promise<DayAvailability> {
    const venue = await loadSchedulingVenue(this.prisma, venueId);
    const from = localTimeToUtc(date, 0, venue.timezone);
    const to = localTimeToUtc(addDays(date, 1), 0, venue.timezone);
    const windows = openingWindowsForDate(date, venue.timezone, venue.openingHours);
    const busy = await loadBusyBlocks(this.prisma, venue.id, from, windows.reduce((max, w) => (w.end > max ? w.end : max), to));
    return {
      date,
      timezone: venue.timezone,
      openingWindows: windows.map((w) => ({ start: w.start.toISOString(), end: w.end.toISOString() })),
      busy: busy.map((b) => ({ start: b.start.toISOString(), end: b.end.toISOString(), kind: b.kind })),
    };
  }

  async quote(venueId: string, input: ScheduleInput): Promise<QuoteResponse> {
    const venue = await loadSchedulingVenue(this.prisma, venueId);
    const result = await evaluateSchedule(this.prisma, venue, input, this.clock());
    return {
      available: result.available,
      issues: result.issues,
      startsAt: result.range.start.toISOString(),
      endsAt: result.range.end.toISOString(),
      timezone: venue.timezone,
      quote: result.quote,
      isDemo: venue.isDemo,
    };
  }
}
