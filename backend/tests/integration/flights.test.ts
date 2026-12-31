import { SAMPLE_FLIGHT_NOTE, bookingWhenLabel, flightBookingSchema, flightOffersSchema, flightServiceSchema, planItemSchema, type FlightOffer, type PlanItem } from '@event-platform/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FlightProvider, ProviderOffer } from '../../src/modules/flights/provider.js';
import { SampleFlightProvider } from '../../src/modules/flights/sample-provider.js';
import { createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { WS, addMember, createWorkspace } from '../helpers/workspace-factory.js';

const START = new Date('2027-03-01T08:00:00Z');
const clock = controllableClock(START);
let seq = 0;
const key = () => `flight-key-${Date.now()}-${++seq}-abcdef`;
const WHEN = bookingWhenLabel('2027-06-10', '2027-06-14', null);
const TRIP = { from: 'ADD', to: 'MXP', departOn: '2027-06-10', returnOn: '2027-06-14', passengers: '2' };

async function setup(options: Parameters<typeof createTestApp>[0] = {}) {
  const ctx = createTestApp({ clock, ...options });
  const customer = await createUser(ctx.prisma, { displayName: 'Customer One' });
  const s = await loginAs(ctx.app, customer.email);
  const ws = await createWorkspace(s, { name: 'Wedding in Milan', eventType: 'WEDDING' });
  return { ...ctx, customer, s, ws, plan: `${WS}/${ws.id}` };
}

const search = (s: LoggedIn, q: object = {}) => s.agent.get('/api/v1/flights/offers').query({ ...TRIP, ...q });
const offersOf = async (s: LoggedIn, q: object = {}): Promise<FlightOffer[]> => {
  const res = await search(s, q);
  expect([res.status, res.body.error]).toEqual([200, undefined]);
  return flightOffersSchema.parse(res.body.data).offers;
};
const save = (s: LoggedIn, plan: string, offerId: string, status = 'SAVED') => s.agent.post(`${plan}/items`).set(withCsrf(s)).send({ source: 'FLIGHT', offerId, status });
const book = (s: LoggedIn, workspaceId: string, offer: FlightOffer, o: { key?: string; body?: object } = {}) =>
  s.agent.post('/api/v1/bookings/flight').set(withCsrf(s)).set('Idempotency-Key', o.key ?? key()).send({ workspaceId, offerId: offer.id, expectedTotalMinor: offer.price.totalMinor, ...o.body });
const itemsOf = async (s: LoggedIn, plan: string): Promise<PlanItem[]> => {
  const res = await s.agent.get(`${plan}/items`);
  expect(res.status).toBe(200);
  return (res.body.data.items as unknown[]).map((i) => planItemSchema.parse(i));
};

beforeEach(() => clock.set(START));

describe('FLT-API searching', () => {
  it('FLT-API-01 says who flies and that its flights are samples; the offers are for people who signed in', async () => {
    const { app, s } = await setup();
    const status = await s.agent.get('/api/v1/flights');
    expect(flightServiceSchema.parse(status.body.data)).toEqual({ available: true, airline: 'Ethiopian Airlines', sample: true, discountPercent: 10 });
    const offers = await offersOf(s);
    expect(offers.length).toBeGreaterThanOrEqual(3);
    expect(offers.every((o) => o.sample && o.airline === 'Ethiopian Airlines' && o.passengers === 2)).toBe(true);
    const { default: request } = await import('supertest');
    const visitor = await request(app).get('/api/v1/flights');
    expect(visitor.status).toBe(200);
    expect(visitor.body.data).toEqual(status.body.data);
    expect((await request(app).get('/api/v1/flights/offers?from=ADD&to=MXP&departOn=2027-06-10')).status).toBe(401);
  });

  it('FLT-API-02 takes the partner discount off the fare, as set for the platform', async () => {
    const [offer] = await offersOf((await setup()).s);
    expect(offer!.price.discountMinor).toBe(Math.round(offer!.price.fareMinor / 2 / 10) * 2);
    expect(offer!.price.totalMinor).toBe(offer!.price.fareMinor - offer!.price.discountMinor + offer!.price.taxesMinor);
    const [without] = await offersOf((await setup({ env: { FLIGHT_DISCOUNT_PERCENT: '0' } })).s);
    expect(without!.price).toMatchObject({ fareMinor: offer!.price.fareMinor, discountPercent: 0, discountMinor: 0 });
  });

  it('FLT-API-03 explains what is wrong with a search, at the field it belongs to', async () => {
    const { s } = await setup();
    const problem = async (q: object) => {
      const res = await search(s, q);
      expect(res.status).toBe(400);
      return res.body.error.details[0];
    };
    expect(await problem({ departOn: '2027-02-28' })).toEqual({ path: 'departOn', message: 'That date has passed.' });
    expect(await problem({ departOn: '2028-02-28', returnOn: '2028-03-02' })).toEqual({ path: 'departOn', message: 'Flights can be searched up to 330 days ahead.' });
    expect(await problem({ returnOn: '2028-03-02' })).toEqual({ path: 'returnOn', message: 'Flights can be searched up to 330 days ahead.' });
    expect(await problem({ to: 'KEF' })).toEqual({ path: 'to', message: 'Choose an airport from the list.' });
  });
});

describe('FLT-API flights in the plan of an event', () => {
  it('FLT-API-04 saves a flight with the event’s transport, priced by the server and labelled as a sample everywhere', async () => {
    const { s, plan, prisma } = await setup();
    const [offer] = await offersOf(s);
    const res = await save(s, plan, offer!.id);
    expect(res.status).toBe(201);
    const item = planItemSchema.parse(res.body.data);
    expect(item).toMatchObject({
      category: 'TRANSPORTATION', source: 'FLIGHT', status: 'SAVED', providerName: 'Ethiopian Airlines',
      title: 'Sample flight: Addis Ababa to Milan and back',
      subtitle: `${WHEN} · Economy · 2 passengers`,
      price: { status: 'LISTED', currency: 'USD', totalMinor: offer!.price.totalMinor, note: SAMPLE_FLIGHT_NOTE },
      booking: null, listingState: 'AVAILABLE', flight: { offerId: offer!.id, sample: true },
    });
    expect(item.price.lines.map((l) => l.kind)).toEqual(['BASE', 'DISCOUNT', 'TAX']);
    expect(item.details[0]).toBe(SAMPLE_FLIGHT_NOTE);
    expect(item.details[1]).toMatch(/^Out: 10 Jun, \d\d:\d\d Addis Ababa → 10 Jun, \d\d:\d\d Milan · ET TEST \d{3}$/);
    expect(item.href).toBe('/flights?from=ADD&to=MXP&departOn=2027-06-10&returnOn=2027-06-14&passengers=2');

    // Reading the plan again asks nobody for a new price and changes nothing.
    const [again] = await itemsOf(s, plan);
    expect(again).toMatchObject({ version: item.version, price: item.price, listingState: 'AVAILABLE' });
    const twice = await save(s, plan, offer!.id);
    expect([twice.status, twice.body.error.message]).toEqual([409, 'That flight is already in this event.']);
    expect(await prisma.planItem.count()).toBe(1);
  });

  it('FLT-API-05 takes nobody’s word for a price or an offer', async () => {
    const { s, plan } = await setup();
    const [offer] = await offersOf(s);
    const claimed = await s.agent.post(`${plan}/items`).set(withCsrf(s)).send({ source: 'FLIGHT', offerId: offer!.id, amountMinor: 1 });
    expect(claimed.status).toBe(400);
    const madeUp = await save(s, plan, 'made-up');
    expect([madeUp.status, madeUp.body.error.message]).toEqual([422, 'That flight is no longer offered. Search again for what is available now.']);
  });

  it('FLT-API-06 respects who may do what in an event', async () => {
    const { app, prisma, s, ws, plan } = await setup();
    const [offer] = await offersOf(s);
    const admin = (await addMember(app, prisma, ws.id, 'ADMIN')).s;
    const editor = (await addMember(app, prisma, ws.id, 'EDITOR')).s;
    const viewer = (await addMember(app, prisma, ws.id, 'VIEWER')).s;
    for (const who of [editor, viewer]) expect((await save(who, plan, offer!.id)).status).toBe(403);
    expect((await save(admin, plan, offer!.id, 'SELECTED')).status).toBe(403); // choosing is the owner’s
    expect((await save(admin, plan, offer!.id)).status).toBe(201);
    expect((await book(admin, ws.id, offer!)).status).toBe(403); // only the owner books
    const stranger = await loginAs(app, (await createUser(prisma)).email);
    expect((await save(stranger, plan, offer!.id)).status).toBe(404);
    expect((await book(stranger, ws.id, offer!)).status).toBe(404);
    expect(await prisma.flightBooking.count()).toBe(0);
  });

  it('FLT-API-07 a flight does not settle the cars, and never takes a car’s place', async () => {
    const { s, plan } = await setup();
    const cars = async () => ((await s.agent.get(`${plan}/tasks`)).body.data as { suggestedKey: string; status: string }[]).find((t) => t.suggestedKey === 'transport')!.status;
    const [offer] = await offersOf(s);
    const flight = planItemSchema.parse((await save(s, plan, offer!.id, 'SELECTED')).body.data);
    expect(await cars()).toBe('TODO');
    const car = (await s.agent.post(`${plan}/items`).set(withCsrf(s)).send({ source: 'CUSTOM', category: 'TRANSPORTATION', title: 'Uncle’s car', status: 'SAVED' })).body.data as PlanItem;
    const swap = await s.agent.post(`${plan}/items/${flight.id}/replace`).set(withCsrf(s)).send({ replacementId: car.id, version: flight.version });
    expect([swap.status, swap.body.error.details[0].message]).toEqual([400, 'A flight can only be replaced by another flight.']);
  });
});

describe('FLT-API booking', () => {
  it('FLT-API-08 confirms at once, puts the flight into My Choices with its record, and never pretends a ticket exists', async () => {
    const { s, ws, plan, prisma } = await setup();
    const [offer] = await offersOf(s);
    const res = await book(s, ws.id, offer!);
    expect(res.status).toBe(201);
    const booking = flightBookingSchema.parse(res.body.data);
    expect(booking).toMatchObject({ status: 'CONFIRMED', sample: true, passengers: 2, workspaceId: ws.id, price: offer!.price, outbound: offer!.outbound, inbound: offer!.inbound });
    expect(booking.reference).toMatch(/^TEST-/);
    const [item] = await itemsOf(s, plan);
    expect(item).toMatchObject({
      id: booking.planItemId, status: 'SELECTED', title: 'Sample flight: Addis Ababa to Milan and back',
      price: { status: 'BOOKED', totalMinor: offer!.price.totalMinor, note: SAMPLE_FLIGHT_NOTE, lines: [{ kind: 'BOOKED', label: 'Test booking', detail: `${booking.reference} · ${WHEN}`, amountMinor: offer!.price.totalMinor }] },
      booking: { id: booking.id, kind: 'FLIGHT', status: 'CONFIRMED', label: WHEN, period: null },
    });
    const record = await prisma.workspaceRecord.findFirstOrThrow({ where: { itemId: item!.id } });
    expect(record).toMatchObject({ kind: 'BOOKING_CONFIRMATION', title: 'Test booking: Sample flight: Addis Ababa to Milan and back' });
    expect(record.note).toContain(SAMPLE_FLIGHT_NOTE);
    expect(await prisma.auditLog.findFirst({ where: { action: 'flight_booking.confirmed', targetId: booking.id } })).not.toBeNull();
  });

  it('FLT-API-09 a flight saved before is confirmed where it is, not added twice', async () => {
    const { s, ws, plan } = await setup();
    const [offer] = await offersOf(s);
    const saved = (await save(s, plan, offer!.id)).body.data as PlanItem;
    expect((await book(s, ws.id, offer!)).body.data.planItemId).toBe(saved.id);
    expect((await itemsOf(s, plan)).map((i) => [i.id, i.status])).toEqual([[saved.id, 'SELECTED']]);
    const again = await book(s, ws.id, offer!);
    expect([again.status, again.body.error.message]).toEqual([409, 'That flight is already booked for this event.']);
  });

  it('FLT-API-10 pressing twice, even at the same moment, books once; a key cannot be used for something else', async () => {
    const { s, ws, plan, prisma } = await setup();
    const offers = await offersOf(s);
    const k = key();
    const answers = await Promise.all([1, 2, 3].map(() => book(s, ws.id, offers[0]!, { key: k })));
    expect(answers.map((a) => a.status)).toEqual([201, 201, 201]);
    expect(new Set(answers.map((a) => a.body.data.id)).size).toBe(1);
    expect((await itemsOf(s, plan)).length).toBe(1);
    expect(await prisma.flightBooking.count()).toBe(1);
    expect((await book(s, ws.id, offers[1]!, { key: k })).body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect((await s.agent.post('/api/v1/bookings/flight').set(withCsrf(s)).send({ workspaceId: ws.id, offerId: offers[0]!.id, expectedTotalMinor: 1 })).status).toBe(400);
  });

  it('FLT-API-10b two orders for the same flight at the same moment, from two windows, keep one', async () => {
    const { s, ws, plan, prisma } = await setup();
    const [offer] = await offersOf(s);
    const answers = await Promise.all([book(s, ws.id, offer!), book(s, ws.id, offer!)]);
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409]);
    expect((await itemsOf(s, plan)).length).toBe(1);
    expect(await prisma.flightBooking.count()).toBe(1);
  });

  it('FLT-API-11 books only at the price that was shown', async () => {
    const { s, ws, prisma } = await setup();
    const [offer] = await offersOf(s);
    const res = await book(s, ws.id, offer!, { body: { expectedTotalMinor: offer!.price.totalMinor - 1 } });
    expect([res.status, res.body.error.code]).toEqual([409, 'PRICE_CHANGED']);
    expect(await prisma.flightBooking.count()).toBe(0);
  });

  it('FLT-API-12 the customer can cancel before departure; the flight stays in the plan, no longer booked', async () => {
    const { app, prisma, customer, s, ws, plan } = await setup();
    const [offer] = await offersOf(s);
    const booking = (await book(s, ws.id, offer!)).body.data;
    const cancel = (who: LoggedIn, id = booking.id) => who.agent.post(`/api/v1/bookings/flight/${id}/cancel`).set(withCsrf(who)).send({});
    expect((await cancel(await loginAs(app, (await createUser(prisma)).email))).status).toBe(404);
    const res = await cancel(s);
    expect([res.status, res.body.data.status]).toEqual([200, 'CANCELLED']);
    expect((await cancel(s)).status).toBe(200); // asking again changes nothing
    const [item] = await itemsOf(s, plan);
    expect(item).toMatchObject({ booking: null, status: 'SELECTED', price: { status: 'LISTED', totalMinor: offer!.price.totalMinor, note: SAMPLE_FLIGHT_NOTE } });
    // It can be booked again, in the same place.
    expect((await book(s, ws.id, offer!)).body.data.planItemId).toBe(item!.id);

    const second = (await prisma.flightBooking.findFirstOrThrow({ where: { status: 'CONFIRMED' } })).id;
    clock.set(new Date('2027-06-11T08:00:00Z'));
    const late = await cancel(await loginAs(app, customer.email), second); // months later: signed in again
    expect([late.status, late.body.error.message]).toEqual([409, 'This flight has left and can no longer be cancelled here.']);
  });

  it('FLT-API-13 the database itself refuses a sample booking that looks like a real one, and sums that do not add up', async () => {
    const { s, ws, prisma } = await setup();
    const [offer] = await offersOf(s);
    const { id } = (await book(s, ws.id, offer!)).body.data;
    const change = (data: object) => prisma.flightBooking.update({ where: { id }, data });
    await expect(change({ reference: 'ABC123' })).rejects.toThrow();
    await expect(change({ isSample: false })).rejects.toThrow();
    await expect(change({ totalMinor: 1 })).rejects.toThrow();
    await expect(change({ passengers: 0 })).rejects.toThrow();
  });
});

/** What a connected airline looks like from here: its own offers, prices that move, orders, and outages. */
class AirlineStub implements FlightProvider {
  readonly name = 'airline-stub';
  readonly sample = false;
  private readonly inner = new SampleFlightProvider(clock);
  extra = 0;
  gone = false;
  readonly orders: string[] = [];
  readonly cancelled: string[] = [];
  book = vi.fn(async (offerId: string, idempotencyKey: string) => {
    void offerId;
    const reference = `ORD${idempotencyKey.length}${this.orders.length}`;
    this.orders.push(reference);
    return { reference };
  });
  async search(q: Parameters<FlightProvider['search']>[0]) {
    return (await this.inner.search(q)).map((o) => this.now(o));
  }
  async price(offerId: string) {
    const o = this.gone ? null : await this.inner.price(offerId);
    return o && this.now(o);
  }
  async cancel(reference: string) {
    this.cancelled.push(reference);
  }
  private now = (o: ProviderOffer): ProviderOffer => ({ ...o, farePerPassengerMinor: o.farePerPassengerMinor + this.extra });
}

describe('FLT-API a connected airline (stand-in)', () => {
  it('FLT-API-14 its flights carry no sample label, and its price is asked for again before booking', async () => {
    const airline = new AirlineStub();
    const { s, ws, plan } = await setup({ flights: airline });
    const [offer] = await offersOf(s);
    expect(offer!.sample).toBe(false);
    const saved = planItemSchema.parse((await save(s, plan, offer!.id)).body.data);
    expect(saved.title).toBe('Flight: Addis Ababa to Milan and back');
    expect(saved.flight).toEqual({ offerId: offer!.id, sample: false });
    expect(JSON.stringify({ ...saved, flight: null })).not.toMatch(/sample|test booking/i);
    expect(saved.price.note).toBe('The price when you saved it. Flight prices change: search again before you book.');

    airline.extra = 500;
    expect((await book(s, ws.id, offer!)).body.error.code).toBe('PRICE_CHANGED');
    airline.extra = 0;
    airline.gone = true;
    expect((await book(s, ws.id, offer!)).body.error).toMatchObject({ code: 'NOT_AVAILABLE', message: 'That flight is no longer offered. Search again for what is available now.' });
    expect(airline.book).not.toHaveBeenCalled();

    airline.gone = false;
    const done = await book(s, ws.id, offer!);
    expect(done.body.data).toMatchObject({ sample: false, reference: airline.orders[0] });
    expect((await itemsOf(s, plan))[0]!.price).toMatchObject({ note: null, lines: [{ label: 'Confirmed booking' }] });
  });

  it('FLT-API-15 when the airline does not answer, the customer is told so and nothing is saved', async () => {
    const airline = new AirlineStub();
    const { s, ws, plan, prisma } = await setup({ flights: airline });
    const [offer] = await offersOf(s);
    airline.book.mockRejectedValueOnce(new Error('timeout'));
    const res = await book(s, ws.id, offer!);
    expect([res.status, res.body.error.code, res.body.error.message]).toEqual([503, 'SERVICE_UNAVAILABLE', 'Ethiopian Airlines did not answer. Nothing was booked; try again in a moment.']);
    expect([await prisma.flightBooking.count(), (await itemsOf(s, plan)).length]).toEqual([0, 0]);
  });

  it('FLT-API-16 an order the platform could not keep is cancelled with the airline', async () => {
    const airline = new AirlineStub();
    const { s, ws, prisma } = await setup({ flights: airline });
    const [offer] = await offersOf(s);
    // The event is deleted while the airline is answering.
    airline.book.mockImplementationOnce(async () => {
      await prisma.workspace.delete({ where: { id: ws.id } });
      return { reference: 'ORD-LOST' };
    });
    expect((await book(s, ws.id, offer!)).status).toBeGreaterThanOrEqual(400);
    expect(airline.cancelled).toEqual(['ORD-LOST']);
    expect(await prisma.flightBooking.count()).toBe(0);
  });
});

describe('FLT-API without an airline', () => {
  it('FLT-API-17 says that flights are not available yet, and leaves plans that hold one readable', async () => {
    const { s, plan, ws, prisma, customer } = await setup();
    const [offer] = await offersOf(s);
    await save(s, plan, offer!.id);
    const off = createTestApp({ clock, prisma, env: { FLIGHT_PROVIDER: 'off' } });
    const o = await loginAs(off.app, customer.email);
    expect((await o.agent.get('/api/v1/flights')).body.data).toMatchObject({ available: false, sample: false, discountPercent: 0 });
    for (const res of [await search(o), await save(o, plan, offer!.id), await book(o, ws.id, offer!)]) {
      expect([res.status, res.body.error.message]).toEqual([503, 'Flights cannot be booked here yet.']);
    }
    expect((await itemsOf(o, plan)).map((i) => i.source)).toEqual(['FLIGHT']);
  });
});
