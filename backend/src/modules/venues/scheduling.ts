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
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { toPolicy, toPricing, type SchedulingVenue } from './venue.mapper.js';

type Db = PrismaClient | Prisma.TransactionClient;

export const SCHEDULING_INCLUDE = {
  pricingRules: true,
  fees: { orderBy: { position: 'asc' } },
  openingHours: true,
} satisfies Prisma.VenueInclude;

export async function loadSchedulingVenue(db: Db, venueId: string): Promise<SchedulingVenue> {
  const venue = await db.venue.findFirst({ where: { id: venueId, status: 'PUBLISHED' }, include: SCHEDULING_INCLUDE });
  if (!venue) throw Errors.notFound('Venue');
  return venue;
}

/** Confirmed booking blocks and blackouts overlapping [from, to). */
export async function loadBusyBlocks(db: Db, venueId: string, from: Date, to: Date): Promise<BusyBlock[]> {
  const [bookings, blackouts] = await Promise.all([
    db.booking.findMany({
      where: { venueId, status: 'CONFIRMED', blockStartsAt: { lt: to }, blockEndsAt: { gt: from } },
      select: { blockStartsAt: true, blockEndsAt: true },
      orderBy: { blockStartsAt: 'asc' },
    }),
    db.venueBlackout.findMany({
      where: { venueId, startsAt: { lt: to }, endsAt: { gt: from } },
      select: { startsAt: true, endsAt: true },
      orderBy: { startsAt: 'asc' },
    }),
  ]);
  return [
    ...bookings.map((b) => ({ start: b.blockStartsAt, end: b.blockEndsAt, kind: 'BOOKED' as const })),
    ...blackouts.map((b) => ({ start: b.startsAt, end: b.endsAt, kind: 'BLACKOUT' as const })),
  ];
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
