import { flightSearchQuerySchema, localDateOf } from '@event-platform/shared';
import { describe, expect, it } from 'vitest';
import { SampleFlightProvider } from '../../src/modules/flights/sample-provider.js';

const NOW = new Date('2027-03-01T08:00:00Z');
const provider = new SampleFlightProvider(() => NOW);
const search = (o: object = {}) => provider.search(flightSearchQuerySchema.parse({ from: 'ADD', to: 'MXP', departOn: '2027-06-10', returnOn: '2027-06-14', passengers: 2, ...o }));

describe('FLT-SAMPLE sample flights', () => {
  it('is marked as sample, and looks like it: test flight numbers and test references', async () => {
    expect(provider.sample).toBe(true);
    const offers = await search();
    for (const s of offers.flatMap((o) => [...o.outbound.segments, ...o.inbound!.segments])) expect(s.flightNumber).toMatch(/^ET TEST \d{3}$/);
    expect((await provider.book(offers[0]!.id, 'key-1')).reference).toMatch(/^TEST-[0-9A-F]{6}$/);
  });

  it('gives the same offers for the same search, each with its own id, in both cabins', async () => {
    const [a, b] = [await search(), await search()];
    expect(a).toEqual(b);
    expect(new Set(a.map((o) => o.id)).size).toBe(a.length);
    expect(new Set(a.map((o) => o.cabin))).toEqual(new Set(['ECONOMY', 'BUSINESS']));
    for (const o of a) {
      expect(o.farePerPassengerMinor).toBeGreaterThan(0);
      expect(o.passengers).toBe(2);
      expect(o.currency).toBe('USD');
    }
  });

  it('leaves on the chosen dates in the airport’s own time, and always arrives after it left', async () => {
    for (const [from, to, tz, back] of [['ADD', 'MXP', 'Africa/Addis_Ababa', 'Europe/Rome'], ['OSL', 'NRT', 'Europe/Oslo', 'Asia/Tokyo'], ['LLI', 'ADD', 'Africa/Addis_Ababa', 'Africa/Addis_Ababa']] as const) {
      for (const o of await search({ from, to })) {
        expect(localDateOf(new Date(o.outbound.departsAt), tz)).toBe('2027-06-10');
        expect(localDateOf(new Date(o.inbound!.departsAt), back)).toBe('2027-06-14');
        for (const j of [o.outbound, o.inbound!]) {
          expect(j.segments[0]!.departsAt).toBe(j.departsAt);
          expect(j.segments.at(-1)!.arrivesAt).toBe(j.arrivesAt);
          let last = 0;
          for (const s of j.segments) {
            expect(Date.parse(s.departsAt)).toBeGreaterThan(last);
            last = Date.parse(s.arrivesAt);
            expect(last).toBeGreaterThan(Date.parse(s.departsAt));
          }
        }
      }
    }
  });

  it('travels through Addis Ababa unless the trip starts or ends there', async () => {
    expect((await search())[0]!.outbound.segments.map((s) => [s.from, s.to])).toEqual([['ADD', 'MXP']]);
    expect((await search({ from: 'CDG', to: 'JNB' }))[0]!.outbound.segments.map((s) => [s.from, s.to])).toEqual([['CDG', 'ADD'], ['ADD', 'JNB']]);
    expect((await search({ returnOn: undefined }))[0]!.inbound).toBeNull();
  });

  it('prices an offer again from its id alone, and knows when it is gone or made up', async () => {
    for (const o of await search()) expect(await provider.price(o.id)).toEqual(o);
    const [offer] = await search();
    expect(await new SampleFlightProvider(() => new Date('2027-06-11T08:00:00Z')).price(offer!.id)).toBeNull();
    for (const id of ['nonsense', offer!.id.replace('MXP', 'KEF'), offer!.id.replace('2027-06-10', '2027-02-31'), offer!.id.replace(/\.2\./, '.99.'), `${offer!.id}.x`]) expect([id, await provider.price(id)]).toEqual([id, null]);
  });

  it('books once per key, however often it is asked', async () => {
    const [o] = await search();
    expect(await provider.book(o!.id, 'same')).toEqual(await provider.book(o!.id, 'same'));
    expect((await provider.book(o!.id, 'same')).reference).not.toBe((await provider.book(o!.id, 'other')).reference);
  });
});
