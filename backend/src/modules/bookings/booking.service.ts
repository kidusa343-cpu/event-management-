import { createHash } from 'node:crypto';
import {
  blockPeriod,
  bookingWhenLabel,
  localDateOf,
  type BookingDto,
  type BookingRequestDto,
  type CreateBookingRequest,
  type EventWorkspace,
  type QuoteDto,
  type TimeRange,
} from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import { Errors, isExclusionViolation, prismaErrorCode } from '../../lib/errors.js';
import { holdVenueForBooking } from '../../lib/listing-lock.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { recordAudit } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { evaluateSchedule, loadSchedulingVenue } from '../venues/scheduling.js';
import { VENUE_REF_SELECT, toVenueRef } from '../venues/venue.mapper.js';
import { notify } from '../workspaces/journal.js';
import { SUPPLIER_CONTACT_SELECT, supplierContact } from './supplier-contact.js';

/** Attempts for an accept that loses a deadlock/serialization race (P2034) before giving up. */
const ACCEPT_MAX_ATTEMPTS = 3;

const REQUEST_SELECT = {
  id: true,
  status: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  guestCount: true,
  eventType: true,
  notes: true,
  quote: true,
  requestHash: true,
  createdAt: true,
  respondedAt: true,
  declineReason: true,
  venue: { select: VENUE_REF_SELECT },
  customer: { select: { displayName: true, email: true } },
  booking: { select: { id: true, event: { select: { id: true } } } },
} satisfies Prisma.BookingRequestSelect;

type RequestRow = Prisma.BookingRequestGetPayload<{ select: typeof REQUEST_SELECT }>;

const EVENT_TYPE_LABEL: Record<string, string> = {
  WEDDING: 'Wedding',
  CORPORATE: 'Corporate event',
  BIRTHDAY: 'Birthday',
  GALA: 'Gala',
  CONFERENCE: 'Conference',
  PRIVATE_DINNER: 'Private dinner',
  PRODUCT_LAUNCH: 'Product launch',
  CELEBRATION: 'Celebration',
};

const PLANNING_MODULES: EventWorkspace['planningModules'] = (
  ['CHECKLIST', 'VENDORS', 'GUESTS', 'SCHEDULE', 'SEATING', 'BUDGET'] as const
).map((key) => ({ key, status: 'NOT_AVAILABLE_YET' as const }));

function toRequestDto(r: RequestRow, includeCustomer: boolean): BookingRequestDto {
  return {
    id: r.id,
    status: r.status,
    venue: toVenueRef(r.venue),
    ...(includeCustomer ? { customer: r.customer } : {}),
    startsAt: r.startsAt.toISOString(),
    endsAt: r.endsAt.toISOString(),
    timezone: r.timezone,
    guestCount: r.guestCount,
    eventType: r.eventType,
    notes: r.notes,
    quote: r.quote as unknown as QuoteDto,
    createdAt: r.createdAt.toISOString(),
    respondedAt: r.respondedAt?.toISOString() ?? null,
    declineReason: r.declineReason,
    bookingId: r.booking?.id ?? null,
    eventId: r.booking?.event?.id ?? null,
  };
}

/** Stable hash of the semantically relevant request fields (idempotency comparison). */
function hashRequest(input: CreateBookingRequest): string {
  const canonical = JSON.stringify([
    input.venueId,
    input.date,
    input.startTime,
    input.endTime,
    input.guestCount,
    input.eventType,
    input.notes ?? null,
    input.expectedTotalMinor,
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

export class BookingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
  ) {}

  private async findByIdempotencyKey(customerId: string, key: string) {
    return this.prisma.bookingRequest.findUnique({
      where: { customerId_idempotencyKey: { customerId, idempotencyKey: key } },
      select: REQUEST_SELECT,
    });
  }

  private replay(existing: RequestRow, hash: string): BookingRequestDto {
    if (existing.requestHash !== hash) throw Errors.idempotencyKeyReused();
    return toRequestDto(existing, false);
  }

  /** Customer submits a request. Price and availability are always recomputed on the server. */
  async createRequest(customerId: string, input: CreateBookingRequest, idempotencyKey: string, meta: RequestMeta) {
    const hash = hashRequest(input);
    const existing = await this.findByIdempotencyKey(customerId, idempotencyKey);
    if (existing) return this.replay(existing, hash);

    const venue = await loadSchedulingVenue(this.prisma, input.venueId);
    const result = await evaluateSchedule(this.prisma, venue, input, this.clock());
    if (!result.available) throw Errors.venueUnavailable(result.issues);
    if (result.quote.totalMinor !== input.expectedTotalMinor) throw Errors.priceChanged();

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.bookingRequest.create({
          data: {
            venueId: venue.id,
            customerId,
            startsAt: result.range.start,
            endsAt: result.range.end,
            timezone: venue.timezone,
            guestCount: input.guestCount,
            eventType: input.eventType,
            notes: input.notes || null,
            currency: result.quote.currency,
            totalMinor: result.quote.totalMinor,
            depositMinor: result.quote.depositMinor,
            quote: result.quote as unknown as Prisma.InputJsonValue,
            idempotencyKey,
            requestHash: hash,
          },
          select: REQUEST_SELECT,
        });
        await recordAudit(tx, {
          action: 'booking_request.created',
          actorUserId: customerId,
          targetType: 'booking_request',
          targetId: row.id,
          ipAddress: meta.ipAddress ?? null,
          requestId: meta.requestId,
        });
        return row;
      });
      return toRequestDto(created, false);
    } catch (error) {
      if (prismaErrorCode(error) === 'P2002') {
        // Concurrent duplicate with the same Idempotency-Key: return the winner's result.
        const winner = await this.findByIdempotencyKey(customerId, idempotencyKey);
        if (winner) return this.replay(winner, hash);
      }
      throw error;
    }
  }

  async listForCustomer(customerId: string): Promise<BookingRequestDto[]> {
    const rows = await this.prisma.bookingRequest.findMany({
      where: { customerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
      select: REQUEST_SELECT,
    });
    return rows.map((r) => toRequestDto(r, false));
  }

  async getForCustomer(customerId: string, id: string): Promise<BookingRequestDto> {
    const row = await this.prisma.bookingRequest.findFirst({ where: { id, customerId }, select: REQUEST_SELECT });
    if (!row) throw Errors.notFound('Booking request');
    return toRequestDto(row, false);
  }

  async withdraw(customerId: string, id: string, meta: RequestMeta): Promise<BookingRequestDto> {
    const owned = await this.prisma.bookingRequest.findFirst({ where: { id, customerId }, select: { id: true } });
    if (!owned) throw Errors.notFound('Booking request');
    const { count } = await this.prisma.bookingRequest.updateMany({
      where: { id, customerId, status: 'PENDING' },
      data: { status: 'WITHDRAWN', respondedAt: this.clock() },
    });
    if (count !== 1) throw Errors.invalidTransition();
    await recordAudit(this.prisma, { action: 'booking_request.withdrawn', actorUserId: customerId, targetType: 'booking_request', targetId: id, requestId: meta.requestId });
    return this.getForCustomer(customerId, id);
  }

  async listForOrganization(organizationId: string): Promise<BookingRequestDto[]> {
    const rows = await this.prisma.bookingRequest.findMany({
      where: { venue: { organizationId } },
      orderBy: [{ status: 'asc' }, { startsAt: 'asc' }, { id: 'asc' }],
      take: 200,
      select: REQUEST_SELECT,
    });
    return rows.map((r) => toRequestDto(r, true));
  }

  private async orgRequest(db: Prisma.TransactionClient | PrismaClient, organizationId: string, id: string) {
    const row = await db.bookingRequest.findFirst({
      where: { id, venue: { organizationId } }, // object-level scoping: the request must belong to this org's venue
      select: { id: true, status: true, startsAt: true, endsAt: true, timezone: true, guestCount: true, eventType: true, customerId: true, currency: true, totalMinor: true, depositMinor: true, venueId: true, venue: { select: { name: true, status: true, bufferBeforeMinutes: true, bufferAfterMinutes: true } } },
    });
    if (!row) throw Errors.notFound('Booking request');
    return row;
  }

  /** The time is taken when another confirmed booking of the venue touches it, setup and cleanup included. */
  private async assertSlotFree(db: Prisma.TransactionClient | PrismaClient, req: { id: string; venueId: string }, block: TimeRange): Promise<void> {
    const taken = await db.booking.findFirst({
      where: { venueId: req.venueId, status: 'CONFIRMED', blockStartsAt: { lt: block.end }, blockEndsAt: { gt: block.start }, bookingRequestId: { not: req.id } },
      select: { id: true },
    });
    if (taken) throw Errors.slotUnavailable();
  }

  /** The customer waited for this answer, so they hear it at once, whichever way it went. */
  private async tellCustomer(tx: Prisma.TransactionClient, req: { id: string; customerId: string; startsAt: Date; timezone: string }, actorId: string, title: string, reason?: string): Promise<void> {
    const when = bookingWhenLabel(localDateOf(req.startsAt, req.timezone), null, null);
    await notify(tx, [req.customerId], actorId, { kind: 'BOOKING', title, body: reason ? `${when}. ${reason}` : when, href: '/planning', dedupeKey: `request-answered:${req.id}` });
  }

  /**
   * Venue confirms a request. One transaction: CAS PENDING→ACCEPTED, insert the CONFIRMED booking,
   * create the event workspace, audit. Integrity comes from the `bookings_no_overlap` exclusion constraint (23P01 → 409).
   * Liveness under contention (PERF-06, 50 managers racing for one slot):
   *  - a per-venue transaction advisory lock is taken before any write, so competing accepts for the
   *    same venue queue instead of deadlocking on each other's uncommitted conflicting rows;
   *  - a deadlock/serialization failure that still slips through is retried a bounded number of times —
   *    the retry then sees the committed booking and returns 409 SLOT_UNAVAILABLE.
   */
  async accept(organizationId: string, id: string, actorId: string, meta: RequestMeta): Promise<BookingRequestDto> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.acceptOnce(organizationId, id, actorId, meta);
        break;
      } catch (error) {
        if (isExclusionViolation(error, 'bookings_no_overlap')) throw Errors.slotUnavailable();
        if (prismaErrorCode(error) === 'P2034' && attempt < ACCEPT_MAX_ATTEMPTS) continue;
        throw error;
      }
    }
    return this.getForOrganization(organizationId, id);
  }

  private async acceptOnce(organizationId: string, id: string, actorId: string, meta: RequestMeta): Promise<void> {
    // Everything that can be known before the lock is read first, on its own: whoever comes too late for a
    // time that is already booked is told so at once and takes neither a transaction nor a place in the queue.
    const req = await this.orgRequest(this.prisma, organizationId, id);
    if (req.status !== 'PENDING') throw Errors.invalidTransition();
    if (req.startsAt.getTime() <= this.clock().getTime()) throw Errors.invalidTransition('This request starts in the past');
    if (req.venue.status !== 'PUBLISHED') throw Errors.notFound('Venue');
    const block = blockPeriod({ start: req.startsAt, end: req.endsAt }, req.venue);
    await this.assertSlotFree(this.prisma, req, block);

    await this.prisma.$transaction(
      async (tx) => {
        // Serialise confirmations per venue (released automatically at COMMIT/ROLLBACK).
        await holdVenueForBooking(tx, req.venueId);
        // Whoever was ahead in the queue may have taken the time. `bookings_no_overlap` stays the final word.
        await this.assertSlotFree(tx, req, block);
        const now = this.clock();
        // CAS: the status may have changed while waiting for the lock.
        const { count } = await tx.bookingRequest.updateMany({
          where: { id, status: 'PENDING' },
          data: { status: 'ACCEPTED', respondedAt: now, respondedById: actorId },
        });
        if (count !== 1) throw Errors.invalidTransition();
        const booking = await tx.booking.create({
          data: {
            bookingRequestId: id,
            venueId: req.venueId,
            customerId: req.customerId,
            startsAt: req.startsAt,
            endsAt: req.endsAt,
            blockStartsAt: block.start,
            blockEndsAt: block.end,
            currency: req.currency,
            totalMinor: req.totalMinor,
            depositMinor: req.depositMinor,
            confirmedAt: now,
          },
          select: { id: true },
        });
        // Integration point for event planning: the workspace is created with venue/date/time populated.
        await tx.event.create({
          data: {
            bookingId: booking.id,
            ownerId: req.customerId,
            venueId: req.venueId,
            title: `${EVENT_TYPE_LABEL[req.eventType] ?? 'Event'} at ${req.venue.name}`,
            eventType: req.eventType,
            startsAt: req.startsAt,
            endsAt: req.endsAt,
            timezone: req.timezone,
            guestCount: req.guestCount,
          },
        });
        await recordAudit(tx, {
          action: 'booking_request.accepted',
          actorUserId: actorId,
          organizationId,
          targetType: 'booking',
          targetId: booking.id,
          ipAddress: meta.ipAddress ?? null,
          requestId: meta.requestId,
        });
        await this.tellCustomer(tx, req, actorId, `${req.venue.name} confirmed your booking`);
      },
      // Waiters queue on the venue lock; allow for that instead of Prisma's 2 s / 5 s defaults.
      { maxWait: 10_000, timeout: 15_000 },
    );
  }

  async decline(organizationId: string, id: string, actorId: string, reason: string | undefined, meta: RequestMeta) {
    const req = await this.orgRequest(this.prisma, organizationId, id);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.bookingRequest.updateMany({
        where: { id, status: 'PENDING', venue: { organizationId } },
        data: { status: 'DECLINED', respondedAt: this.clock(), respondedById: actorId, declineReason: reason || null },
      });
      if (count !== 1) throw Errors.invalidTransition();
      await recordAudit(tx, { action: 'booking_request.declined', actorUserId: actorId, organizationId, targetType: 'booking_request', targetId: id, requestId: meta.requestId });
      await this.tellCustomer(tx, req, actorId, `${req.venue.name} declined your request`, reason);
    });
    return this.getForOrganization(organizationId, id);
  }

  private async getForOrganization(organizationId: string, id: string): Promise<BookingRequestDto> {
    const row = await this.prisma.bookingRequest.findFirst({ where: { id, venue: { organizationId } }, select: REQUEST_SELECT });
    if (!row) throw Errors.notFound('Booking request');
    return toRequestDto(row, true);
  }

  async listBookings(customerId: string): Promise<BookingDto[]> {
    const rows = await this.prisma.booking.findMany({
      where: { customerId },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: 100,
      select: {
        id: true, status: true, startsAt: true, endsAt: true, currency: true, totalMinor: true, depositMinor: true, confirmedAt: true, cancelReason: true,
        venue: { select: { ...VENUE_REF_SELECT, organization: { select: SUPPLIER_CONTACT_SELECT } } },
        bookingRequest: { select: { timezone: true, guestCount: true } },
        event: { select: { id: true } },
        planItems: { where: { deletedAt: null }, select: { workspaceId: true }, take: 1 },
      },
    });
    return rows.map((b) => ({
      id: b.id,
      status: b.status,
      venue: toVenueRef(b.venue),
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      timezone: b.bookingRequest.timezone,
      guestCount: b.bookingRequest.guestCount,
      currency: b.currency,
      totalMinor: b.totalMinor,
      depositMinor: b.depositMinor,
      confirmedAt: b.confirmedAt.toISOString(),
      eventId: b.event?.id ?? null,
      workspaceId: b.planItems[0]?.workspaceId ?? null,
      cancelReason: b.cancelReason,
      contact: b.status === 'CONFIRMED' ? supplierContact(b.venue.organization) : null,
    }));
  }

  private static readonly EVENT_SELECT = {
    id: true, title: true, status: true, eventType: true, startsAt: true, endsAt: true, timezone: true, guestCount: true, bookingId: true, createdAt: true,
    venue: { select: VENUE_REF_SELECT },
  } satisfies Prisma.EventSelect;

  private toEvent(e: Prisma.EventGetPayload<{ select: typeof BookingService.EVENT_SELECT }>): EventWorkspace {
    return {
      id: e.id,
      title: e.title,
      status: e.status,
      eventType: e.eventType,
      venue: toVenueRef(e.venue),
      startsAt: e.startsAt.toISOString(),
      endsAt: e.endsAt.toISOString(),
      timezone: e.timezone,
      guestCount: e.guestCount,
      bookingId: e.bookingId,
      createdAt: e.createdAt.toISOString(),
      planningModules: PLANNING_MODULES,
    };
  }

  async listEvents(ownerId: string): Promise<EventWorkspace[]> {
    const rows = await this.prisma.event.findMany({ where: { ownerId }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: 100, select: BookingService.EVENT_SELECT });
    return rows.map((e) => this.toEvent(e));
  }

  async getEvent(ownerId: string, id: string): Promise<EventWorkspace> {
    const row = await this.prisma.event.findFirst({ where: { id, ownerId }, select: BookingService.EVENT_SELECT });
    if (!row) throw Errors.notFound('Event');
    return this.toEvent(row);
  }
}
