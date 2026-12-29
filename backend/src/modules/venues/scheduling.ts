import {
  InvalidLocalTimeError,
  blockPeriod,
  calculateQuote,
  evaluateAvailability,
  rangeFromLocal,
  type AvailabilityIssue,
  type BusyBlock,
  type Quote,
  type TimeRange,
} from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import { Prisma, type PrismaClient } from '../../lib/prisma.js';
import { toPolicy, toPricing, type SchedulingVenue } from './venue.mapper.js';

type Db = PrismaClient | Prisma.TransactionClient;

export const SCHEDULING_INCLUDE = {
  pricingRules: true,
  fees: { orderBy: { position: 'asc' } },
  openingHours: true,
} satisfies Prisma.VenueInclude;

export async function loadSchedulingVenue(db: Db, venueId: string): Promise<SchedulingVenue & { name: string }> {
  const venue = await db.venue.findFirst({ where: { id: venueId, status: 'PUBLISHED' }, include: SCHEDULING_INCLUDE });
  if (!venue) throw Errors.notFound('Venue');
  return venue;
}

/** Confirmed booking blocks and blackouts overlapping [from, to). */
export async function loadBusyBlocks(db: Db, venueId: string, from: Date, to: Date): Promise<BusyBlock[]> {
  const rows = await db.$queryRaw<{ start: Date; end: Date; kind: BusyBlock['kind'] }[]>(Prisma.sql`
    SELECT block_starts_at AS start, block_ends_at AS end, 'BOOKED' AS kind FROM bookings
     WHERE venue_id = ${venueId}::uuid AND status = 'CONFIRMED' AND block_starts_at < ${to} AND block_ends_at > ${from}
    UNION ALL
    SELECT starts_at, ends_at, 'BLACKOUT' FROM venue_blackouts WHERE venue_id = ${venueId}::uuid AND starts_at < ${to} AND ends_at > ${from}
    ORDER BY kind DESC, start`);
  return rows;
}

export interface ScheduleInput {
  date: string;
  startTime: string;
  endTime: string;
  guestCount: number;
}

export interface ScheduleEvaluation {
  range: TimeRange;
  available: boolean;
  issues: AvailabilityIssue[];
  quote: Quote;
}

export function toRange(venue: SchedulingVenue, input: ScheduleInput): TimeRange {
  try {
    return rangeFromLocal(input.date, input.startTime, input.endTime, venue.timezone);
  } catch (error) {
    if (error instanceof InvalidLocalTimeError) throw Errors.validation([{ path: 'startTime', message: error.message }]);
    throw error;
  }
}

/** Server-side availability + price for a customer-chosen local date/start/end. */
export async function evaluateSchedule(db: Db, venue: SchedulingVenue, input: ScheduleInput, now: Date): Promise<ScheduleEvaluation> {
  const range = toRange(venue, input);
  const policy = toPolicy(venue);
  const block = blockPeriod(range, policy);
  const busy = await loadBusyBlocks(db, venue.id, block.start, block.end);
  const { available, issues } = evaluateAvailability({
    range,
    timeZone: venue.timezone,
    rules: venue.openingHours,
    policy,
    busy,
    now,
    guestCount: input.guestCount,
  });
  const quote = calculateQuote(toPricing(venue), range, venue.timezone, venue.slotStepMinutes);
  return { range, available, issues, quote };
}
