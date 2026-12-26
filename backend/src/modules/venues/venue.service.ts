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
import { VENUE_DETAIL_INCLUDE, VENUE_SUMMARY_SELECT, toVenueDetail, toVenueSummary } from './venue.mapper.js';

type SearchQuery = z.output<typeof venueSearchQuerySchema>;

/** Escapes LIKE wildcards so user input is matched literally. */
const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

export class VenueService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
  ) {}

  private async ratingAverages(venueIds: string[]): Promise<Map<string, number | null>> {
    if (venueIds.length === 0) return new Map();
    const rows = await this.prisma.venueReview.groupBy({
      by: ['venueId'],
      where: { venueId: { in: venueIds } },
      _avg: { rating: true },
    });
    return new Map(rows.map((r) => [r.venueId, r._avg.rating]));
  }

  /**
   * Discovery search. The page of ids is computed in one parameterised SQL statement so the plan stays
   * predictable at 100k+ venues (PERF-04):
   *  - with a location term, all filters run in a MATERIALIZED CTE (pg_trgm GIN bitmap scan), then the
   *    matches are sorted — a selective term never degenerates into walking the whole ordered index;
   *  - without a term, `venues_listing_order_idx` serves ORDER BY featured DESC, name, id directly;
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
      filters.push(
        Prisma.sql`EXISTS (SELECT 1 FROM venue_opening_hours oh WHERE oh.venue_id = v.id AND oh.day_of_week = ${dayOfWeek})`,
      );
    }
    if (q.cursor) {
      filters.push(Prisma.sql`EXISTS (SELECT 1 FROM venues c WHERE c.id = ${q.cursor}::uuid AND (
        v.featured < c.featured
        OR (v.featured = c.featured AND (v.name > c.name OR (v.name = c.name AND v.id > c.id)))))`);
    }

    const order = Prisma.sql`ORDER BY featured DESC, name ASC, id ASC LIMIT ${q.limit + 1}`;
    let page: { id: string }[];
    if (q.location) {
      const pattern = `%${escapeLike(q.location)}%`;
      filters.push(
        Prisma.sql`(v.city ILIKE ${pattern} OR v.region ILIKE ${pattern} OR v.country ILIKE ${pattern} OR v.name ILIKE ${pattern})`,
      );
    }
    if (q.location && q.location.length >= 3) {
      // MATERIALIZED keeps the planner from walking the ordered index hoping to meet LIMIT early.
      // (Terms under 3 characters have no trigrams; they are broad, so the ordered walk below wins.)
      page = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`WITH matches AS MATERIALIZED (
          SELECT v.id, v.featured, v.name FROM venues v WHERE ${Prisma.join(filters, ' AND ')}
        ) SELECT id FROM matches ${order}`);
    } else {
      page = await this.prisma.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT v.id, v.featured, v.name FROM venues v WHERE ${Prisma.join(filters, ' AND ')} ${order}`,
      );
    }

    const { items: ids, nextCursor } = toPage(page, q.limit);
    if (ids.length === 0) return { items: [], nextCursor: null };
    const rows = await this.prisma.venue.findMany({ where: { id: { in: ids.map((r) => r.id) } }, select: VENUE_SUMMARY_SELECT });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = ids.map((r) => byId.get(r.id)).filter((r): r is NonNullable<typeof r> => r !== undefined);
    const ratings = await this.ratingAverages(ordered.map((v) => v.id)); // one batched query, no N+1
    return { items: ordered.map((v) => toVenueSummary(v, ratings.get(v.id) ?? null)), nextCursor };
  }

  async getBySlug(slug: string): Promise<VenueDetail> {
    if (slug.length > 160) throw Errors.notFound('Venue');
    const venue = await this.prisma.venue.findFirst({ where: { slug, status: 'PUBLISHED' }, include: VENUE_DETAIL_INCLUDE });
    if (!venue) throw Errors.notFound('Venue');
    const ratings = await this.ratingAverages([venue.id]);
    return toVenueDetail(venue, ratings.get(venue.id) ?? null);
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
