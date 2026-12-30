import { airportByCode } from '../catalog/airports.js';
import type { PriceLine } from './workspace.js';
import { formatLocalDate, formatMinuteOfDay, zonedParts } from './zoned-time.js';

export const MAX_FLIGHT_PASSENGERS = 9;
/** How far ahead flights can be searched; airlines publish their schedule for about eleven months. */
export const FLIGHT_HORIZON_DAYS = 330;

export const CABINS = ['ECONOMY', 'BUSINESS'] as const;
export type Cabin = (typeof CABINS)[number];
export const CABIN_LABELS: Readonly<Record<Cabin, string>> = { ECONOMY: 'Economy', BUSINESS: 'Business' };

/** On everything that comes from the sample provider, wherever it is shown. */
export const SAMPLE_FLIGHT_NOTE = 'Sample flight for testing. Not a real offer: no real price, seat or ticket.';

export interface FlightPrice {
  currency: string;
  fareMinor: number;
  discountPercent: number;
  discountMinor: number;
  taxesMinor: number;
  totalMinor: number;
}

/** The price for everybody travelling. The partner discount comes off the fare, never off taxes and charges. */
export function flightPrice(f: { currency: string; farePerPassengerMinor: number; taxesPerPassengerMinor: number; passengers: number; discountPercent: number }): FlightPrice {
  const fareMinor = f.farePerPassengerMinor * f.passengers;
  const discountMinor = Math.round((f.farePerPassengerMinor * f.discountPercent) / 100) * f.passengers;
  const taxesMinor = f.taxesPerPassengerMinor * f.passengers;
  return { currency: f.currency, fareMinor, discountPercent: f.discountPercent, discountMinor, taxesMinor, totalMinor: fareMinor - discountMinor + taxesMinor };
}

export const passengerCount = (n: number): string => `${n} ${n === 1 ? 'passenger' : 'passengers'}`;

/** The same price as the lines of a plan item. */
export function flightPriceLines(p: FlightPrice, passengers: number): PriceLine[] {
  return [
    { kind: 'BASE', label: 'Fare', detail: passengerCount(passengers), amountMinor: p.fareMinor },
    ...(p.discountMinor > 0 ? [{ kind: 'DISCOUNT', label: `Partner discount (${p.discountPercent} %)`, detail: 'On the fare', amountMinor: -p.discountMinor } as const] : []),
    { kind: 'TAX', label: 'Taxes and charges', detail: passengerCount(passengers), amountMinor: p.taxesMinor },
  ];
}

/** What the clock and the calendar at an airport say at a moment; flights are always shown in local time. */
export function airportTime(iso: string, code: string): { date: string; time: string } {
  const p = zonedParts(new Date(iso), airportByCode(code)?.timezone ?? 'UTC');
  return { date: formatLocalDate(p), time: formatMinuteOfDay(p.minuteOfDay) };
}
