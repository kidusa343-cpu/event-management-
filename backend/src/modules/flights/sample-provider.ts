import { createHash } from 'node:crypto';
import {
  CABINS,
  airportByCode,
  flightSearchQuerySchema,
  localTimeToUtc,
  type Airport,
  type Cabin,
  type FlightJourney,
  type FlightSearch,
} from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import type { FlightProvider, ProviderOffer } from './provider.js';

const HUB = 'ADD';
const HOUR = 3_600_000;
const CONNECTION_MS = 2 * HOUR;
/** Two departures a day, in the airport's own time. */
const DEPARTURES = [9 * 60 + 30, 22 * 60 + 45] as const;
const NEAR_EAST = new Set(['Asia/Dubai', 'Asia/Qatar', 'Asia/Riyadh', 'Asia/Beirut']);

/** Roughly how long the flight from Addis Ababa takes; enough for a sample. */
function hoursFromHub(a: Airport): number {
  if (a.country === 'Ethiopia') return 1;
  if (NEAR_EAST.has(a.timezone)) return 4;
  if (a.timezone.startsWith('America/')) return 15;
  if (a.timezone.startsWith('Europe/')) return 7;
  if (a.timezone.startsWith('Asia/')) return 9;
  return 4;
}

/**
 * Made-up flights and prices, so that the whole path can be built and tested before the airline's service is
 * connected. The same search always gives the same answer. Nothing here is Ethiopian Airlines' schedule or
 * fare, and nothing leaves the platform: flight numbers and references say TEST.
 */
export class SampleFlightProvider implements FlightProvider {
  readonly name = 'sample';
  readonly sample = true;

  constructor(private readonly clock: Clock) {}

  async search(q: FlightSearch): Promise<ProviderOffer[]> {
    return CABINS.flatMap((cabin) => DEPARTURES.map((_, slot) => this.offer(q, cabin, slot))).filter((o) => this.stillSold(o));
  }

  async price(offerId: string): Promise<ProviderOffer | null> {
    const parts = offerId.split('.');
    const [from, to, departOn, returnOn, passengers, cabin, slot] = parts;
    const q = flightSearchQuerySchema.safeParse({ from, to, departOn, ...(returnOn === '0' ? {} : { returnOn }), passengers });
    if (parts.length !== 7 || !q.success || !CABINS.includes(cabin as Cabin) || !['0', '1'].includes(slot!)) return null;
    const offer = this.offer(q.data, cabin as Cabin, Number(slot));
    return offer.id === offerId && this.stillSold(offer) ? offer : null;
  }

  async book(offerId: string, idempotencyKey: string): Promise<{ reference: string }> {
    return { reference: `TEST-${createHash('sha256').update(`${offerId}|${idempotencyKey}`).digest('hex').slice(0, 6).toUpperCase()}` };
  }

  async cancel(): Promise<void> {
    // There is no order anywhere to cancel.
  }

  private stillSold(o: ProviderOffer): boolean {
    return Date.parse(o.outbound.departsAt) > this.clock().getTime();
  }

  private offer(q: FlightSearch, cabin: Cabin, slot: number): ProviderOffer {
    const [from, to] = [airportByCode(q.from)!, airportByCode(q.to)!];
    const hours = (q.from === HUB ? 0 : hoursFromHub(from)) + (q.to === HUB ? 0 : hoursFromHub(to));
    const directions = q.returnOn ? 2 : 1;
    // A little different from day to day, always the same for a day.
    const day = Number(q.departOn.slice(8)) % 5;
    const economy = (6_000 + hours * 4_000 + day * 700 + slot * 1_500) * directions;
    return {
      id: [q.from, q.to, q.departOn, q.returnOn ?? '0', q.passengers, cabin, slot].join('.'),
      cabin,
      passengers: q.passengers,
      outbound: journey(from, to, q.departOn, slot, 101),
      inbound: q.returnOn ? journey(to, from, q.returnOn, slot, 201) : null,
      currency: 'USD',
      farePerPassengerMinor: cabin === 'BUSINESS' ? economy * 3 : economy,
      taxesPerPassengerMinor: (4_000 + hours * 500) * directions,
    };
  }
}

/** One direction, through Addis Ababa unless it starts or ends there. */
function journey(from: Airport, to: Airport, date: string, slot: number, firstNumber: number): FlightJourney {
  const departs = localTimeToUtc(date, DEPARTURES[slot]!, from.timezone).getTime();
  const legs: [Airport, Airport, number][] =
    from.code === HUB || to.code === HUB
      ? [[from, to, hoursFromHub(from.code === HUB ? to : from)]]
      : [[from, airportByCode(HUB)!, hoursFromHub(from)], [airportByCode(HUB)!, to, hoursFromHub(to)]];
  let at = departs;
  const segments = legs.map(([a, b, hours], i) => {
    const departsAt = new Date(at).toISOString();
    const arrives = at + hours * HOUR;
    at = arrives + CONNECTION_MS;
    return { flightNumber: `ET TEST ${firstNumber + slot * 10 + i}`, from: a.code, to: b.code, departsAt, arrivesAt: new Date(arrives).toISOString() };
  });
  return { from: from.code, to: to.code, departsAt: segments[0]!.departsAt, arrivesAt: segments.at(-1)!.arrivesAt, segments };
}
