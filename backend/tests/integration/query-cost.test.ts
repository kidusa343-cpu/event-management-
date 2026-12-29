import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOrganizationWithMember, createUser, loginAs, withCsrf } from '../helpers/factories.js';
import { createTestApp } from '../helpers/test-app.js';
import { createVendor } from '../helpers/vendor-factory.js';
import { createVenue } from '../helpers/venue-factory.js';
import { WS, createWorkspace, workspaceWithTeam } from '../helpers/workspace-factory.js';

/**
 * What a page costs the database. Times in a test say little; what is asked does: a page must read its own
 * rows, however many guests, bookings and reviews everybody else on the platform has.
 */
const { app, prisma } = createTestApp();

/** The SQL sent to PostgreSQL while `run` runs. */
async function sqlOf(run: () => Promise<unknown>): Promise<string[]> {
  const sent: string[] = [];
  const original = pg.Client.prototype.query as (...args: unknown[]) => unknown;
  const spy = vi.spyOn(pg.Client.prototype, 'query').mockImplementation(function (this: pg.Client, ...args: unknown[]) {
    const q = args[0] as string | { text: string };
    sent.push((typeof q === 'string' ? q : q.text).replaceAll('"public".', ''));
    return original.apply(this, args);
  } as never);
  try {
    await run();
  } finally {
    spy.mockRestore();
  }
  expect(sent.length).toBeGreaterThan(0);
  return sent;
}

/**
 * Prisma's `_count` joins `(SELECT parent, COUNT(*) FROM child GROUP BY parent)`. PostgreSQL narrows that to
 * one parent only when the row is looked up by its id; otherwise the whole child table is added up first.
 */
const countsEverything = (sql: string[]) => sql.filter((s) => s.includes('_aggr_count') && !/ WHERE \(?"\w+"\."id" = \$/.test(s));

afterEach(() => vi.restoreAllMocks());

describe('PERF-COUNT pages count their own rows only', () => {
  it('PERF-COUNT-01 My Events, the overview, suggestions and ideas', async () => {
    const { ws, owner, editor: { s: editor } } = await workspaceWithTeam(app, prisma);
    const second = await createWorkspace(owner, { name: 'Second event' });
    await prisma.guest.createMany({ data: ['Abel', 'Bethel', 'Chaltu'].map((name) => ({ workspaceId: ws.id, name })) });
    const send = (path: string, body: object, s = owner) => s.agent.post(`${WS}/${ws.id}${path}`).set(withCsrf(s)).send(body);
    expect((await send('/items', { source: 'CUSTOM', category: 'DECORATION_SETUP', title: 'Flowers from family', amountMinor: 500_000, status: 'SELECTED' })).status).toBe(201);
    const suggestion = await send('/suggestions', { kind: 'GENERAL', title: 'Start at four' }, editor);
    expect(suggestion.status).toBe(201);
    for (const body of ['Good idea', 'Agreed']) expect((await send(`/suggestions/${suggestion.body.data.id}/comments`, { body })).status).toBe(201);
    const collection = await send('/collections', { name: 'Table ideas' });
    await send('/collections', { name: 'Empty' });
    expect((await send('/ideas', { kind: 'NOTE', note: 'Candles', collectionId: collection.body.data.id })).status).toBe(201);

    const sql = await sqlOf(async () => {
      const list = await owner.agent.get(WS);
      const card = (id: string) => list.body.data.find((w: { id: string }) => w.id === id);
      expect(card(ws.id)).toMatchObject({ memberCount: 4, selectedCount: 1 });
      expect(card(second.id)).toMatchObject({ memberCount: 1, selectedCount: 0 });
      const overview = await owner.agent.get(`${WS}/${ws.id}/overview`);
      expect(overview.body.data).toMatchObject({ pendingSuggestions: [{ commentCount: 2 }] });
      const suggestions = await owner.agent.get(`${WS}/${ws.id}/suggestions`);
      expect(suggestions.body.data).toMatchObject([{ commentCount: 2 }]);
      const ideas = await owner.agent.get(`${WS}/${ws.id}/ideas`);
      expect(ideas.body.data.collections).toMatchObject([{ name: 'Empty', ideaCount: 0 }, { name: 'Table ideas', ideaCount: 1 }]);
      expect((await owner.agent.get(`${WS}/${ws.id}/tasks`)).status).toBe(200);
    });
    expect(countsEverything(sql)).toEqual([]);
  });

  it('PERF-COUNT-02 venue search and a venue’s page', async () => {
    const org = await createOrganizationWithMember(prisma, (await createUser(prisma)).id, 'OWNER');
    const reviewed = await createVenue(prisma, org.id, { name: 'Reviewed Hall' });
    await createVenue(prisma, org.id, { name: 'Unreviewed Hall' });
    await prisma.venueReview.deleteMany({ where: { venue: { organizationId: org.id } } });
    await prisma.venueReview.createMany({ data: [4, 5, 5].map((rating) => ({ venueId: reviewed.id, authorName: 'A guest', rating, title: 'Lovely', body: 'We had a good day.' })) });
    const { agent } = await loginAs(app, (await createUser(prisma)).email);
    const sql = await sqlOf(async () => {
      const list = await agent.get('/api/v1/venues');
      const found = (name: string) => list.body.data.find((v: { name: string }) => v.name === name);
      expect(found('Reviewed Hall')).toMatchObject({ reviewCount: 3, ratingAverage: 4.7 });
      expect(found('Unreviewed Hall')).toMatchObject({ reviewCount: 0, ratingAverage: null });
      expect((await agent.get(`/api/v1/venues/${reviewed.slug}`)).body.data).toMatchObject({ reviewCount: 3, ratingAverage: 4.7 });
    });
    expect(countsEverything(sql)).toEqual([]);
  });

  it('PERF-COUNT-03 a business’s listings and the listing editor', async () => {
    const user = await createUser(prisma);
    const org = await createOrganizationWithMember(prisma, user.id, 'OWNER');
    const venue = await createVenue(prisma, org.id, { name: 'Own Hall' });
    const vendor = await createVendor(prisma, org.id, { name: 'Own Kitchen' });
    const reviews = await prisma.venueReview.count({ where: { venueId: venue.id } });
    const spaces = await prisma.venueSpace.count({ where: { venueId: venue.id } });
    const { agent } = await loginAs(app, user.email);
    const sql = await sqlOf(async () => {
      const list = await agent.get(`/api/v1/organizations/${org.id}/listings`);
      expect(list.body.data.find((l: { id: string }) => l.id === venue.id)).toMatchObject({ reviewCount: reviews, optionCount: spaces });
      for (const id of [venue.id, vendor.id]) expect((await agent.get(`/api/v1/organizations/${org.id}/listings/${id}`)).body.data).toMatchObject({ bookingCount: 0 });
    });
    expect(countsEverything(sql)).toEqual([]);
  });
});

describe('PERF-PLAN an event reads what it shows', () => {
  async function planned() {
    const owner = await loginAs(app, (await createUser(prisma)).email);
    const ws = await createWorkspace(owner);
    const org = await createOrganizationWithMember(prisma, (await createUser(prisma)).id, 'OWNER');
    const vendor = await createVendor(prisma, org.id, { name: 'Large Kitchen' });
    const [chosen] = await prisma.vendorService.findMany({ where: { vendorId: vendor.id }, include: { packages: { orderBy: { position: 'asc' } } }, orderBy: { position: 'asc' } });
    await prisma.vendorService.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({ vendorId: vendor.id, slug: `other-${i}`, name: `Other ${i}`, subtitle: '', description: '', pricingModel: chosen!.pricingModel, position: 100 + i })),
    });
    const item = await owner.agent
      .post(`${WS}/${ws.id}/items`)
      .set(withCsrf(owner))
      .send({ source: 'VENDOR_OPTION', vendorSlug: vendor.slug, optionSlug: chosen!.slug, packageId: chosen!.packages[0]!.id, status: 'SELECTED' });
    expect(item.status).toBe(201);
    return { owner, ws, item: item.body.data as { id: string; version: number } };
  }

  it('PERF-PLAN-01 checking the prices reads the chosen options, not everything their vendors offer', async () => {
    const { owner, ws } = await planned();
    const vendors = vi.spyOn(prisma.vendor, 'findMany');
    expect((await owner.agent.get(`${WS}/${ws.id}/items`)).body.data.items).toMatchObject([{ listingState: 'AVAILABLE' }]);
    expect(vendors).toHaveBeenCalledTimes(1);
    const [read] = (await vendors.mock.results[0]!.value) as { services: unknown[] }[];
    expect(read!.services).toHaveLength(1);
  });

  it('PERF-PLAN-02 the overview reads the event once', async () => {
    const { owner, ws } = await planned();
    const sql = await sqlOf(async () => expect((await owner.agent.get(`${WS}/${ws.id}/overview`)).status).toBe(200));
    expect(sql.filter((q) => q.includes('FROM "workspaces"'))).toHaveLength(1);
  });

  it('PERF-PLAN-03 a note saved while typing writes first and reads the item once', async () => {
    const { owner, ws, item } = await planned();
    const sql = await sqlOf(async () => {
      const res = await owner.agent.patch(`${WS}/${ws.id}/items/${item.id}`).set(withCsrf(owner)).send({ version: item.version, notes: 'Ask about the cake' });
      expect(res.body.data).toMatchObject({ notes: 'Ask about the cake', version: item.version + 1 });
    });
    expect(sql.filter((q) => q.startsWith('SELECT') && q.includes('FROM "workspace_items"'))).toHaveLength(1);
  });
});

describe('PERF-AUTH who is asking', () => {
  it('PERF-AUTH-01 a signed-in request finds the session with its user, and the event with the role, in one query each', async () => {
    const owner = await loginAs(app, (await createUser(prisma)).email);
    const ws = await createWorkspace(owner);
    expect(await sqlOf(async () => expect((await owner.agent.get('/api/v1/auth/me')).status).toBe(200))).toHaveLength(1);
    // The guest list itself is one more.
    expect(await sqlOf(async () => expect((await owner.agent.get(`${WS}/${ws.id}/guests`)).status).toBe(200))).toHaveLength(3);
  });
});
