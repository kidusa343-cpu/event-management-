import { destinationSchema } from '@event-platform/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createOrganizationWithMember, createUser, loginAs, withCsrf } from '../helpers/factories.js';
import { createTestApp } from '../helpers/test-app.js';
import { createVendor, createVendorOrganization } from '../helpers/vendor-factory.js';
import { createVenue } from '../helpers/venue-factory.js';

const { app, prisma } = createTestApp();

const get = (path: string) => request(app).get(`/api/v1${path}`);
const names = async (path: string) => {
  const res = await get(path);
  expect([path, res.status]).toEqual([path, 200]);
  return (res.body.data as { name: string }[]).map((v) => v.name);
};

async function venues() {
  const org = await createOrganizationWithMember(prisma, (await createUser(prisma)).id, 'OWNER');
  const add = (name: string, city: string, country: string, o = {}) => createVenue(prisma, org.id, { name, city, country, ...o });
  await add('Addis Hall', 'Addis Ababa', 'Ethiopia');
  await add('Milan Loft', 'Milan', 'Italy', { category: 'LOFT', maxCapacity: 90 });
  await add('Milan Palace', 'Milan', 'Italy', { featured: true, maxCapacity: 400 });
  await add('Rome Terrace', 'Rome', 'Italy', { category: 'TERRACE' });
  await add('Rome Draft', 'Rome', 'Italy', { status: 'DRAFT' });
  await add('Paris Salon', 'Paris', 'France');
  await add('Little Italy Diner', 'New York', 'United States');
}

async function vendors() {
  const org = await createVendorOrganization(prisma);
  const add = (name: string, city: string, country: string, o = {}) => createVendor(prisma, org.id, { name, city, country, ...o });
  await add('Addis Kitchen', 'Addis Ababa', 'Ethiopia');
  await add('Milan Table', 'Milan', 'Italy');
  await add('Roman Feasts', 'Rome', 'Italy', { serviceAreas: ['Rome', 'Milan'] });
  await add('Roman Lens', 'Rome', 'Italy', { category: 'PHOTOGRAPHY_MEDIA', tags: ['service:photography'] });
  await add('Hidden Kitchen', 'Naples', 'Italy', { status: 'DRAFT' });
  await add('Oslo Kitchen', 'Oslo', 'Norway');
}

describe('DST-API a destination for the whole marketplace', () => {
  it('DST-API-01 without a destination every venue is listed as before; a country, then a city, narrows them', async () => {
    await venues();
    expect(await names('/venues')).toEqual(['Milan Palace', 'Addis Hall', 'Little Italy Diner', 'Milan Loft', 'Paris Salon', 'Rome Terrace']);
    // The country itself, not a name or city that merely contains the word.
    expect(await names('/venues?country=Italy')).toEqual(['Milan Palace', 'Milan Loft', 'Rome Terrace']);
    expect(await names('/venues?country=italy&city=milano')).toEqual(['Milan Palace', 'Milan Loft']);
    expect(await names('/venues?city=Rome')).toEqual(['Rome Terrace']);
    expect(await names('/venues?country=France&city=Milan')).toEqual([]);
    expect(await names('/venues?country=Iceland')).toEqual([]);
  });

  it('DST-API-02 the destination works together with every other venue filter, page by page', async () => {
    await venues();
    expect(await names('/venues?country=Italy&category=LOFT')).toEqual(['Milan Loft']);
    expect(await names('/venues?country=Italy&guests=300')).toEqual(['Milan Palace']);
    expect(await names('/venues?country=Italy&featured=true')).toEqual(['Milan Palace']);
    expect(await names('/venues?country=Italy&location=rome')).toEqual(['Rome Terrace']);
    expect(await names('/venues?country=Italy&location=terrace')).toEqual(['Rome Terrace']);
    expect(await names('/venues?country=Italy&location=mi')).toEqual(['Milan Palace', 'Milan Loft']);
    expect(await names('/venues?country=Italy&location=paris')).toEqual([]);
    const found: string[] = [];
    for (let cursor: string | null = ''; cursor !== null; ) {
      const page = await get(`/venues?country=Italy&limit=1${cursor ? `&cursor=${cursor}` : ''}`);
      found.push(...page.body.data.map((v: { name: string }) => v.name));
      cursor = page.body.page.nextCursor as string | null;
    }
    expect(found).toEqual(['Milan Palace', 'Milan Loft', 'Rome Terrace']);
  });

  it('DST-API-03 vendors of every category are filtered the same way, and a city finds those who serve it', async () => {
    await vendors();
    expect(await names('/vendors')).toEqual(['Addis Kitchen', 'Milan Table', 'Oslo Kitchen', 'Roman Feasts', 'Roman Lens']);
    expect(await names('/vendors?country=Italy')).toEqual(['Milan Table', 'Roman Feasts', 'Roman Lens']);
    expect(await names('/vendors?country=Italy&city=Milan')).toEqual(['Milan Table', 'Roman Feasts']);
    expect(await names('/vendors?category=PHOTOGRAPHY_MEDIA&country=Italy')).toEqual(['Roman Lens']);
    expect(await names('/vendors?category=PHOTOGRAPHY_MEDIA&country=Italy&city=Milan')).toEqual([]);
    expect(await names('/vendors?category=FOOD_CATERING&country=Italy&city=Rome&guests=100&sort=price')).toEqual(['Roman Feasts']);
    expect(await names('/vendors?country=Norway&city=Milan')).toEqual([]);
  });

  it('DST-API-04 the category overview counts what a destination has', async () => {
    await vendors();
    const counts = async (query: string) => {
      const res = await get(`/vendors/categories${query}`);
      return Object.fromEntries((res.body.data as { category: string; vendorCount: number }[]).filter((c) => c.vendorCount).map((c) => [c.category, c.vendorCount]));
    };
    expect(await counts('')).toEqual({ FOOD_CATERING: 4, PHOTOGRAPHY_MEDIA: 1 });
    expect(await counts('?country=Italy')).toEqual({ FOOD_CATERING: 2, PHOTOGRAPHY_MEDIA: 1 });
    expect(await counts('?country=Italy&city=Milan')).toEqual({ FOOD_CATERING: 2 });
    expect(await counts('?country=Iceland')).toEqual({});
  });

  it('DST-API-05 offers the countries and cities that have something published, in order', async () => {
    await venues();
    await vendors();
    const res = await get('/destinations');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(destinationSchema.array().parse(res.body.data)).toEqual([
      { country: 'Ethiopia', cities: ['Addis Ababa'] },
      { country: 'France', cities: ['Paris'] },
      { country: 'Italy', cities: ['Milan', 'Rome'] }, // Naples has only a draft
      { country: 'Norway', cities: ['Oslo'] },
      { country: 'United States', cities: ['New York'] },
    ]);
  });

  it('DST-API-05b the cheapest-first order never compares amounts of different currencies, on any page', async () => {
    const org = await createVendorOrganization(prisma);
    const add = (name: string, currency: string, prices: number[]) => createVendor(prisma, org.id, { name, currency, prices });
    await add('Birr High', 'ETB', [900_000]);
    await add('Euro High', 'EUR', [500_000]);
    await add('Krone', 'NOK', [700_000]);
    await add('Euro Low', 'EUR', [90_000]); // a smaller number than any amount in birr, but not a lower price
    await add('Birr Low', 'ETB', [320_000]);
    const unpriced = await add('Unpriced', 'CHF', [100]);
    await prisma.vendor.update({ where: { id: unpriced.id }, data: { startingPriceMinor: null, startingPriceUnit: null } });
    const inOrder = ['Birr Low', 'Birr High', 'Euro Low', 'Euro High', 'Krone', 'Unpriced'];
    expect(await names('/vendors?sort=price')).toEqual(inOrder);

    const paged: string[] = [];
    let cursor: string | null = null;
    do {
      const { body } = await get(`/vendors?sort=price&limit=1${cursor ? `&cursor=${cursor}` : ''}`);
      paged.push(...(body.data as { name: string }[]).map((v) => v.name));
      cursor = body.page.nextCursor;
    } while (cursor && paged.length < 10);
    expect(paged).toEqual(inOrder);
  });

  it('DST-API-06 a destination is data, never SQL, and nonsense is refused', async () => {
    await venues();
    await vendors();
    for (const path of ['/venues', '/vendors', '/vendors/categories']) {
      expect((await get(`${path}?country=${encodeURIComponent("' OR 1=1 --")}`)).status).toBe(200);
      expect((await get(`${path}?country=`)).status).toBe(400);
      expect((await get(`${path}?country=Italy&planet=Mars`)).status).toBe(400);
    }
    expect(await names(`/venues?country=${encodeURIComponent("' OR 1=1 --")}`)).toEqual([]);
    expect(await names('/venues?country=%25')).toEqual([]);
    expect(await names('/vendors?country=Italy&city=%25')).toEqual([]);
  });
});

describe('DST-LIST vendors choose where they work', () => {
  it('DST-LIST-01 a listing is stored under the one name of its city, from the first draft and after every change', async () => {
    const user = await createUser(prisma);
    const org = await createVendorOrganization(prisma);
    await prisma.membership.create({ data: { organizationId: org.id, userId: user.id, role: 'OWNER' } });
    const s = await loginAs(app, user.email);
    const url = `/api/v1/organizations/${org.id}/listings`;
    const draft = { category: 'FOOD_CATERING', name: 'Tavola Milano', city: 'milano', country: 'Italy', timezone: 'Europe/Rome', currency: 'EUR' };

    const refused = await s.agent.post(url).set(withCsrf(s)).send({ ...draft, country: 'Atlantis' });
    expect(refused.status).toBe(400);
    expect(refused.body.error.details).toEqual([{ path: 'country', message: 'Choose the country from the list.' }]);

    const created = await s.agent.post(url).set(withCsrf(s)).send(draft);
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;
    expect(await prisma.vendor.findUnique({ where: { id }, select: { city: true, country: true, serviceAreas: true } })).toEqual({ city: 'Milan', country: 'Italy', serviceAreas: ['Milan'] });

    const change = (body: object) => s.agent.patch(`${url}/${id}`).set(withCsrf(s)).send(body);
    expect((await change({ city: 'roma', serviceAreas: ['roma', 'Firenze', 'Lake Garda'] })).status).toBe(200);
    expect(await prisma.vendor.findUnique({ where: { id }, select: { city: true, serviceAreas: true } })).toEqual({ city: 'Rome', serviceAreas: ['Rome', 'Florence', 'Lake Garda'] });
    // Moved to another country: the city is read as one of that country's.
    expect((await change({ country: 'Iceland', city: 'Reykjavík' })).status).toBe(200);
    expect(await prisma.vendor.findUnique({ where: { id }, select: { city: true, country: true } })).toEqual({ city: 'Reykjavik', country: 'Iceland' });

    const venue = await s.agent.post(url).set(withCsrf(s)).send({ ...draft, category: 'VENUES', name: 'Villa Roma', city: 'ROMA' });
    expect(venue.status).toBe(201);
    expect((await s.agent.patch(`${url}/${venue.body.data.id}`).set(withCsrf(s)).send({ city: 'venezia' })).status).toBe(200);
    expect(await prisma.venue.findUnique({ where: { id: venue.body.data.id }, select: { city: true } })).toEqual({ city: 'Venice' });
  });
});
