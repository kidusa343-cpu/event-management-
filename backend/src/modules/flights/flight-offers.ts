import {
  AIRLINE,
  CABIN_LABELS,
  FLIGHT_HORIZON_DAYS,
  SAMPLE_FLIGHT_NOTE,
  addDays,
  airportByCode,
  airportTime,
  bookingWhenLabel,
  flightOfferSchema,
  flightPrice,
  flightPriceLines,
  localDateOf,
  passengerCount,
  type FlightJourney,
  type FlightOffer,
  type FlightOffers,
  type FlightSearch,
  type FlightService,
} from '@event-platform/shared';
import { z } from 'zod';
import type { Clock } from '../../lib/clock.js';
import { AppError, Errors } from '../../lib/errors.js';
import type { Logger } from '../../lib/logger.js';
import type { PriceSnapshot } from '../workspaces/pricing.js';
import type { FlightProvider, ProviderOffer } from './provider.js';

export const flightsUnavailable = () => new AppError(503, 'SERVICE_UNAVAILABLE', 'Flights cannot be booked here yet.');
const gone = () => new AppError(422, 'NOT_AVAILABLE', 'That flight is no longer offered. Search again for what is available now.');
const noAnswer = (then: string) => new AppError(503, 'SERVICE_UNAVAILABLE', `${AIRLINE} did not answer. ${then}`);

/** What a FLIGHT plan item keeps: the offer as it was saved. */
export const storedFlightSchema = z.object({ offer: flightOfferSchema });

export interface FlightDates {
  departOn: string;
  returnOn: string | null;
  label: string;
}

/** The days a trip leaves, each in the airport's own calendar. */
export function flightDates(o: Pick<FlightOffer, 'outbound' | 'inbound'>): FlightDates {
  const departOn = airportTime(o.outbound.departsAt, o.outbound.from).date;
  const returnOn = o.inbound ? airportTime(o.inbound.departsAt, o.inbound.from).date : null;
  return { departOn, returnOn, label: bookingWhenLabel(departOn, returnOn, null) };
}

const city = (code: string) => airportByCode(code)?.city ?? code;
/** Sample flights say so in their very name: a title travels to budgets, records and notifications on its own. */
export const flightTitle = (o: FlightOffer) => `${o.sample ? 'Sample flight' : 'Flight'}: ${city(o.outbound.from)} to ${city(o.outbound.to)}${o.inbound ? ' and back' : ''}`;

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
function journeyLine(direction: string, j: FlightJourney): string {
  const at = (iso: string, code: string) => {
    const t = airportTime(iso, code);
    return `${DAY.format(new Date(`${t.date}T00:00:00Z`))}, ${t.time} ${city(code)}`;
  };
  return `${direction}: ${at(j.departsAt, j.from)} → ${at(j.arrivesAt, j.to)} · ${j.segments.map((s) => s.flightNumber).join(', ')}`;
}

export function flightDetails(o: FlightOffer): string[] {
  return [
    ...(o.sample ? [SAMPLE_FLIGHT_NOTE] : []),
    journeyLine('Out', o.outbound),
    ...(o.inbound ? [journeyLine('Back', o.inbound)] : []),
    ...(o.outbound.segments.length > 1 ? [`One stop in ${city(o.outbound.segments[0]!.to)}`] : ['Direct']),
  ];
}

/** The price a saved flight shows while it is not booked. */
export const savedFlightPrice = (o: FlightOffer): PriceSnapshot => ({
  status: 'LISTED',
  currency: o.price.currency,
  lines: flightPriceLines(o.price, o.passengers),
  totalMinor: o.price.totalMinor,
  note: o.sample ? SAMPLE_FLIGHT_NOTE : 'The price when you saved it. Flight prices change: search again before you book.',
});

/** The search that finds a saved flight again, as a page of the event. */
export function flightHref(o: FlightOffer): string {
  const { departOn, returnOn } = flightDates(o);
  return `/flights?${new URLSearchParams({ from: o.outbound.from, to: o.outbound.to, departOn, ...(returnOn ? { returnOn } : {}), passengers: String(o.passengers) }).toString()}`;
}

/**
 * Flight offers of the one airline, Ethiopian Airlines, with the platform's partner discount taken off the fare.
 * Without a provider there are none, and the platform says so.
 */
export class FlightDesk {
  constructor(
    private readonly provider: FlightProvider | null,
    private readonly discountPercent: number,
    private readonly clock: Clock,
    private readonly logger: Logger,
  ) {}

  service(): FlightService {
    return { available: this.provider !== null, airline: AIRLINE, sample: this.provider?.sample ?? false, discountPercent: this.provider ? this.discountPercent : 0 };
  }

  get providerName(): string {
    return this.connected().name;
  }

  async search(q: FlightSearch): Promise<FlightOffers> {
    const provider = this.connected();
    const now = this.clock();
    const today = localDateOf(now, airportByCode(q.from)!.timezone);
    const last = addDays(today, FLIGHT_HORIZON_DAYS);
    const tooFar = `Flights can be searched up to ${FLIGHT_HORIZON_DAYS} days ahead.`;
    if (q.departOn < today) throw Errors.validation([{ path: 'departOn', message: 'That date has passed.' }]);
    if (q.departOn > last) throw Errors.validation([{ path: 'departOn', message: tooFar }]);
    if (q.returnOn && q.returnOn > last) throw Errors.validation([{ path: 'returnOn', message: tooFar }]);
    const offers = await this.ask('search', () => provider.search(q), 'Try again in a moment.');
    return { sample: provider.sample, searchedAt: now.toISOString(), offers: offers.map((o) => this.priced(o)) };
  }

  /** The offer as the airline sells it right now. */
  async offer(offerId: string): Promise<FlightOffer> {
    const provider = this.connected();
    const found = await this.ask('price', () => provider.price(offerId), 'Try again in a moment.');
    if (!found) throw gone();
    return this.priced(found);
  }

  async order(offerId: string, idempotencyKey: string): Promise<{ reference: string }> {
    const provider = this.connected();
    return this.ask('book', () => provider.book(offerId, idempotencyKey), 'Nothing was booked; try again in a moment.');
  }

  async cancelOrder(reference: string): Promise<void> {
    const provider = this.connected();
    await this.ask('cancel', () => provider.cancel(reference), 'The booking is unchanged; try again in a moment.');
  }

  private connected(): FlightProvider {
    if (!this.provider) throw flightsUnavailable();
    return this.provider;
  }

  private async ask<T>(step: string, call: () => Promise<T>, then: string): Promise<T> {
    try {
      return await call();
    } catch (error) {
      this.logger.error({ err: error, provider: this.provider?.name, step }, 'flight provider failed');
      throw noAnswer(then);
    }
  }

  private priced(o: ProviderOffer): FlightOffer {
    return {
      id: o.id,
      airline: AIRLINE,
      sample: this.connected().sample,
      cabin: o.cabin,
      passengers: o.passengers,
      outbound: o.outbound,
      inbound: o.inbound,
      price: flightPrice({ ...o, discountPercent: this.discountPercent }),
    };
  }
}

/** A flight as a plan item: with the event's transport, next to the cars. */
export const flightItem = (o: FlightOffer) => ({
  category: 'TRANSPORTATION' as const,
  source: 'FLIGHT' as const,
  title: flightTitle(o),
  subtitle: `${flightDates(o).label} · ${CABIN_LABELS[o.cabin]} · ${passengerCount(o.passengers)}`,
  providerName: AIRLINE,
  details: flightDetails(o),
});
