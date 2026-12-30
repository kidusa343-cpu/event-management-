import { createHash } from 'node:crypto';
import { AIRLINE, SAMPLE_FLIGHT_NOTE, flightBookingSchema, type CancelBookingResult, type CreateFlightBooking, type FlightBookingDto, type FlightOffer } from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import type { Logger } from '../../lib/logger.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { recordAudit } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { loadOwnEvent } from '../workspaces/access.js';
import type { PlanService } from '../workspaces/plan.service.js';
import { flightDates, type FlightDesk } from './flight-offers.js';

const TX_OPTIONS = { maxWait: 10_000, timeout: 15_000 };
const day = (date: string) => new Date(`${date}T00:00:00Z`);

const SELECT = {
  id: true, status: true, reference: true, isSample: true, passengers: true, itinerary: true, currency: true, fareMinor: true, discountPercent: true,
  discountMinor: true, taxesMinor: true, totalMinor: true, confirmedAt: true, workspaceId: true, requestHash: true,
  planItems: { select: { id: true }, where: { deletedAt: null }, take: 1 },
} satisfies Prisma.FlightBookingSelect;

function toDto(b: Prisma.FlightBookingGetPayload<{ select: typeof SELECT }>): FlightBookingDto {
  const { fareMinor, discountPercent, discountMinor, taxesMinor, totalMinor, currency } = b;
  return flightBookingSchema.parse({
    ...(b.itinerary as object),
    id: b.id,
    status: b.status,
    reference: b.reference,
    airline: AIRLINE,
    sample: b.isSample,
    passengers: b.passengers,
    price: { currency, fareMinor, discountPercent, discountMinor, taxesMinor, totalMinor },
    confirmedAt: b.confirmedAt.toISOString(),
    workspaceId: b.workspaceId,
    planItemId: b.planItems[0]?.id ?? null,
  });
}

/**
 * Booking a flight for an event, confirmed at once like every other booking. The airline is asked for the price
 * again and books outside the database transaction: it may take seconds, and what it has sold cannot be rolled
 * back. An order the platform could not keep is cancelled with the airline instead.
 */
export class FlightBookingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly desk: FlightDesk,
    private readonly plan: PlanService,
    private readonly logger: Logger,
  ) {}

  private async replay(customerId: string, key: string, requestHash: string): Promise<FlightBookingDto | null> {
    const existing = await this.prisma.flightBooking.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey: key } }, select: SELECT });
    if (!existing) return null;
    if (existing.requestHash !== requestHash) throw Errors.idempotencyKeyReused();
    return toDto(existing);
  }

  async book(customerId: string, input: CreateFlightBooking, key: string, meta: RequestMeta): Promise<FlightBookingDto> {
    const requestHash = createHash('sha256').update(JSON.stringify(['flight', input.workspaceId, input.offerId, input.expectedTotalMinor])).digest('hex');
    const kept = () => this.replay(customerId, key, requestHash);
    const replay = await kept();
    if (replay) return replay;

    const access = await loadOwnEvent(this.prisma, input.workspaceId, customerId);
    const offer = await this.desk.offer(input.offerId);
    if (offer.price.totalMinor !== input.expectedTotalMinor) throw Errors.priceChanged();
    let reference: string | null = null;
    try {
      // What would stop the platform from keeping the order is settled before the airline is asked for one.
      await this.plan.roomForFlight(this.prisma, access, offer.id);
      ({ reference } = await this.desk.order(offer.id, `${customerId}:${key}`));
      return await this.keep(customerId, access, input, offer, reference, { key, requestHash }, meta);
    } catch (error) {
      // Pressed twice: the other press kept this very order, so it must not be cancelled.
      const winner = await kept();
      if (winner) return winner;
      if (reference) {
        await this.desk.cancelOrder(reference).catch((failure: unknown) => {
          this.logger.fatal({ err: failure, reference, offerId: offer.id }, 'a flight order was made but neither kept nor cancelled: cancel it with the airline by hand');
        });
      }
      throw error;
    }
  }

  private keep(customerId: string, access: Awaited<ReturnType<typeof loadOwnEvent>>, input: CreateFlightBooking, offer: FlightOffer, reference: string, once: { key: string; requestHash: string }, meta: RequestMeta) {
    const { departOn, returnOn, label } = flightDates(offer);
    return this.prisma.$transaction(async (tx) => {
      // One at a time for the same flight and event: of two windows pressing at once, the second finds it booked.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`flight:${input.workspaceId}:${offer.id}`}, 0))`;
      const planItemId = await this.plan.roomForFlight(tx, access, offer.id);
      const booking = await tx.flightBooking.create({
        data: {
          customerId,
          workspaceId: input.workspaceId,
          provider: this.desk.providerName,
          isSample: offer.sample,
          reference,
          offerId: offer.id,
          departOn: day(departOn),
          returnOn: returnOn ? day(returnOn) : null,
          departsAt: new Date(offer.outbound.departsAt),
          passengers: offer.passengers,
          itinerary: { cabin: offer.cabin, outbound: offer.outbound, inbound: offer.inbound },
          ...offer.price,
          idempotencyKey: once.key,
          requestHash: once.requestHash,
          confirmedAt: this.clock(),
        },
        select: { id: true },
      });
      await this.plan.attachBooking(tx, access, {
        planItemId,
        resolved: this.plan.flightItem(offer),
        link: { flightBookingId: booking.id },
        currency: offer.price.currency,
        totalMinor: offer.price.totalMinor,
        when: `${reference} · ${label}`,
        date: departOn,
        ...(offer.sample ? { sample: SAMPLE_FLIGHT_NOTE } : {}),
      });
      await recordAudit(tx, {
        action: 'flight_booking.confirmed',
        actorUserId: customerId,
        targetType: 'flight_booking',
        targetId: booking.id,
        metadata: { from: offer.outbound.from, to: offer.outbound.to, departOn, returnOn, sample: offer.sample },
        ipAddress: meta.ipAddress ?? null,
        requestId: meta.requestId,
      });
      return toDto(await tx.flightBooking.findUniqueOrThrow({ where: { id: booking.id }, select: SELECT }));
    }, TX_OPTIONS);
  }

  /** Cancels the customer's own flight that has not left; the plan keeps it, no longer booked. */
  async cancel(customerId: string, bookingId: string, meta: RequestMeta): Promise<CancelBookingResult> {
    const now = this.clock();
    const booking = await this.prisma.flightBooking.findFirst({
      where: { id: bookingId, customerId },
      select: { id: true, status: true, departsAt: true, reference: true, cancelledAt: true, workspaceId: true },
    });
    if (!booking) throw Errors.notFound('Booking');
    if (booking.cancelledAt) return { id: booking.id, status: 'CANCELLED', cancelledAt: booking.cancelledAt.toISOString() };
    if (booking.departsAt <= now) throw Errors.invalidTransition('This flight has left and can no longer be cancelled here.');
    await this.desk.cancelOrder(booking.reference);
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.flightBooking.updateMany({ where: { id: booking.id, status: 'CONFIRMED' }, data: { status: 'CANCELLED', cancelledAt: now } });
      if (changed.count === 0) return; // cancelled by another press at the same moment
      await recordAudit(tx, {
        action: 'flight_booking.cancelled_by_customer',
        actorUserId: customerId,
        targetType: 'flight_booking',
        targetId: booking.id,
        metadata: {},
        ipAddress: meta.ipAddress ?? null,
        requestId: meta.requestId,
      });
    }, TX_OPTIONS);
    if (booking.workspaceId) await this.plan.refresh(booking.workspaceId);
    return { id: booking.id, status: 'CANCELLED', cancelledAt: now.toISOString() };
  }
}
