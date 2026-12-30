import { describe, expect, it } from 'vitest';
import {
  AIRLINE,
  AIRPORTS,
  FLIGHT_COUNTRIES,
  addPlanItemSchema,
  airportByCode,
  airportTime,
  createFlightBookingSchema,
  flightPrice,
  flightPriceLines,
  flightSearchQuerySchema,
  isValidTimeZone,
  priceLineSchema,
  suggestionProposalSchema,
} from '../src/index.js';

const search = (o: object = {}) => flightSearchQuerySchema.safeParse({ from: 'ADD', to: 'MXP', departOn: '2027-06-10', passengers: '2', ...o });
const problem = (o: object) => search(o).error?.issues.map((i) => [i.path.join('.'), i.message]);

describe('FLT-SHARED airports', () => {
  it('lists each airport once, with a time zone, by country', () => {
    expect(new Set(AIRPORTS.map((a) => a.code)).size).toBe(AIRPORTS.length);
    for (const a of AIRPORTS) expect([a.code, /^[A-Z]{3}$/.test(a.code), isValidTimeZone(a.timezone)]).toEqual([a.code, true, true]);
    expect(airportByCode('MXP')).toMatchObject({ city: 'Milan', country: 'Italy' });
    expect(airportByCode('XXX')).toBeUndefined();
    expect(FLIGHT_COUNTRIES[0]).toBe('Ethiopia'); // the airline's home comes first, the rest by name
    expect([...FLIGHT_COUNTRIES.slice(1)]).toEqual([...FLIGHT_COUNTRIES.slice(1)].sort());
  });

  it('knows the example destinations, and does not claim a flight to Iceland', () => {
    for (const country of ['Italy', 'France', 'Norway']) expect(FLIGHT_COUNTRIES).toContain(country);
    expect(FLIGHT_COUNTRIES).not.toContain('Iceland');
  });
});

describe('FLT-SHARED searching', () => {
  it('takes one way or return, for one to nine passengers', () => {
    expect(search().data).toEqual({ from: 'ADD', to: 'MXP', departOn: '2027-06-10', passengers: 2 });
    expect(search({ from: 'add', returnOn: '2027-06-10' }).data).toMatchObject({ from: 'ADD', returnOn: '2027-06-10' });
    expect(flightSearchQuerySchema.parse({ from: 'ADD', to: 'OSL', departOn: '2027-06-10' }).passengers).toBe(1);
  });

  it('says what is wrong in words, at the field it belongs to', () => {
    expect(problem({ to: 'ADD' })).toEqual([['to', 'Choose a destination other than the departure airport.']]);
    expect(problem({ to: 'KEF' })).toEqual([['to', 'Choose an airport from the list.']]);
    expect(problem({ returnOn: '2027-06-09' })).toEqual([['returnOn', 'The return must be on or after the departure.']]);
    for (const passengers of ['0', '10', '1.5', 'two']) expect(problem({ passengers })?.[0]?.[0]).toBe('passengers');
    expect(problem({ airline: 'other' })).toHaveLength(1); // there is one airline; nothing to choose
  });
});

describe('FLT-SHARED prices', () => {
  const fare = { currency: 'USD', farePerPassengerMinor: 50_005, taxesPerPassengerMinor: 12_000, passengers: 3 };

  it('takes the partner discount off the fare, never off the taxes, per passenger in whole cents', () => {
    expect(flightPrice({ ...fare, discountPercent: 10 })).toEqual({
      currency: 'USD', fareMinor: 150_015, discountPercent: 10, discountMinor: 15_003, taxesMinor: 36_000, totalMinor: 171_012,
    });
    expect(flightPrice({ ...fare, discountPercent: 0 })).toMatchObject({ discountMinor: 0, totalMinor: 186_015 });
  });

  it('explains the total line by line, and the lines add up to it', () => {
    const price = flightPrice({ ...fare, discountPercent: 10 });
    const lines = flightPriceLines(price, 3);
    expect(lines).toEqual([
      { kind: 'BASE', label: 'Fare', detail: '3 passengers', amountMinor: 150_015 },
      { kind: 'DISCOUNT', label: 'Partner discount (10 %)', detail: 'On the fare', amountMinor: -15_003 },
      { kind: 'TAX', label: 'Taxes and charges', detail: '3 passengers', amountMinor: 36_000 },
    ]);
    expect(lines.reduce((sum, l) => sum + l.amountMinor, 0)).toBe(price.totalMinor);
    for (const l of lines) priceLineSchema.parse(l);
    expect(flightPriceLines(flightPrice({ ...fare, passengers: 1, discountPercent: 0 }), 1).map((l) => [l.kind, l.detail])).toEqual([['BASE', '1 passenger'], ['TAX', '1 passenger']]);
  });
});

describe('FLT-SHARED times', () => {
  it('are those of the airport, whatever the visitor’s own time zone', () => {
    expect(airportTime('2027-06-10T21:30:00.000Z', 'ADD')).toEqual({ date: '2027-06-11', time: '00:30' });
    expect(airportTime('2027-06-10T21:30:00.000Z', 'MXP')).toEqual({ date: '2027-06-10', time: '23:30' });
    expect(airportTime('2027-01-10T21:30:00.000Z', 'EWR')).toEqual({ date: '2027-01-10', time: '16:30' });
  });
});

describe('FLT-SHARED what a customer may send', () => {
  const workspaceId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

  it('an offer is named, never described: no price of the client’s own, no other airline', () => {
    expect(AIRLINE).toBe('Ethiopian Airlines');
    expect(addPlanItemSchema.parse({ source: 'FLIGHT', offerId: 'abc_-1' })).toEqual({ source: 'FLIGHT', offerId: 'abc_-1', status: 'SAVED' });
    for (const extra of [{ amountMinor: 1 }, { airline: 'x' }, { category: 'VENUES' }]) expect(addPlanItemSchema.safeParse({ source: 'FLIGHT', offerId: 'abc', ...extra }).success).toBe(false);
    expect(createFlightBookingSchema.safeParse({ workspaceId, offerId: 'abc', expectedTotalMinor: 100 }).success).toBe(true);
    for (const offerId of ['', 'a b', '<script>', 'x'.repeat(601)]) expect(createFlightBookingSchema.safeParse({ workspaceId, offerId, expectedTotalMinor: 100 }).success).toBe(false);
  });

  it('flights are saved by the people planning the event, not proposed as a suggestion', () => {
    const flight = suggestionProposalSchema.safeParse({ type: 'ADD_ITEM', item: { source: 'FLIGHT', offerId: 'ADD.MXP', status: 'SAVED' } });
    expect(flight.error?.issues[0]?.message).toBe('Flights are saved or booked from the event itself.');
    expect(suggestionProposalSchema.safeParse({ type: 'ADD_ITEM', item: { source: 'CUSTOM', category: 'TRANSPORTATION', title: 'A car', status: 'SAVED' } }).success).toBe(true);
  });
});
