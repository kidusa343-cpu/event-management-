import { beforeEach, describe, expect, it, vi } from 'vitest';
import { budgetSummarySchema, planItemSchema, planSchema } from '@event-platform/shared';
import { createOrganizationWithMember, createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { createVendor, createVendorOrganization } from '../helpers/vendor-factory.js';
import { createVenue } from '../helpers/venue-factory.js';
import { WS, createWorkspace, workspaceWithTeam } from '../helpers/workspace-factory.js';

const clock = controllableClock(new Date('2027-02-01T00:00:00Z'));
// Saturday 2027-02-06 16:00–20:00 UTC at the factory venue → quote total 270_250 (see venues.test.ts)
const SLOT = { date: '2027-02-06', startTime: '16:00', endTime: '20:00', guestCount: 120 };

async function setup() {
  const ctx = createTestApp({ clock });
  const vendorOrg = await createVendorOrganization(ctx.prisma);
  const vendor = await createVendor(ctx.prisma, vendorOrg.id, { name: 'Feast Co', prices: [3_500_000, 6_500_000] });
  const option = await ctx.prisma.vendorService.findFirstOrThrow({ where: { vendorId: vendor.id }, include: { packages: { orderBy: { position: 'asc' } }, extras: true } });
  const venueOrg = await createOrganizationWithMember(ctx.prisma, (await createUser(ctx.prisma)).id, 'OWNER');
  const venue = await createVenue(ctx.prisma, venueOrg.id, { name: 'Garden Hall' });
  const team = await workspaceWithTeam(ctx.app, ctx.prisma);
  return { ...ctx, ...team, vendor, option, venue, venueOrg };
}

const items = (_s: LoggedIn, wsId: string) => `${WS}/${wsId}/items`;
const addVendorItem = (s: LoggedIn, wsId: string, body: Record<string, unknown>) => s.agent.post(items(s, wsId)).set(withCsrf(s)).send({ source: 'VENDOR_OPTION', ...body });

describe('WS-PLAN Planning Studio items and exact pricing', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('WS-PLAN-01 adds the exact vendor option and package, priced by the server from the listing; extras shown separately', async () => {
    const { ws, owner, vendor, option } = await setup();
    const res = await addVendorItem(owner, ws.id, {
      vendorSlug: vendor.slug,
      optionSlug: option.slug,
      packageId: option.packages[1]!.id,
      extras: [{ id: option.extras[0]!.id, quantity: 10 }],
      status: 'SELECTED',
    });
    expect(res.status).toBe(201);
    const item = planItemSchema.parse(res.body.data);
    expect(item).toMatchObject({
      category: 'FOOD_CATERING',
      status: 'SELECTED',
      source: 'VENDOR_OPTION',
      title: option.name,
      providerName: 'Feast Co',
      href: `/vendors/${vendor.slug}/${option.slug}`,
      vendor: { packageId: option.packages[1]!.id, extras: [{ id: option.extras[0]!.id, quantity: 10 }] },
      price: { status: 'LISTED', currency: 'ETB', totalMinor: 6_500_000 + 10 * 60_000 },
      listingState: 'AVAILABLE',
    });
    expect(item.price.lines.map((l) => [l.kind, l.amountMinor])).toEqual([
      ['BASE', 6_500_000],
      ['EXTRA', 600_000],
    ]);
    const budget = budgetSummarySchema.parse((await owner.agent.get(`${WS}/${ws.id}/budget`)).body.data);
    expect(budget.selected).toEqual([{ currency: 'ETB', listedMinor: 6_500_000, extrasMinor: 600_000, customMinor: 0, bookedMinor: 0, totalMinor: 7_100_000 }]);
  });

  it('WS-PLAN-02 a price sent by the client is refused; a package or extra from another listing is refused', async () => {
    const { ws, owner, vendor, option, prisma, vendorOrg } = await setup().then(async (c) => ({ ...c, vendorOrg: await createVendorOrganization(c.prisma) }));
    expect((await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, totalMinor: 1 })).status).toBe(400);
    const other = await createVendor(prisma, vendorOrg.id);
    const otherPkg = await prisma.vendorPackage.findFirstOrThrow({ where: { service: { vendorId: other.id } } });
    expect((await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: otherPkg.id })).status).toBe(400);
    expect((await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: 'no-such-option' })).status).toBe(404);
    expect((await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id, extras: [{ id: option.extras[0]!.id, quantity: 101 }] })).status).toBe(400);
  });

  it('WS-PLAN-03 without a chosen package (several offered) the price awaits confirmation and is never counted', async () => {
    const { ws, owner, vendor, option } = await setup();
    const res = await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, status: 'SELECTED' });
    expect(res.body.data.price).toMatchObject({ status: 'AWAITING', totalMinor: null, currency: null });
    const budget = (await owner.agent.get(`${WS}/${ws.id}/budget`)).body.data;
    expect(budget).toMatchObject({ selected: [], awaitingCount: 1 });
  });

  it('WS-PLAN-04 venues are priced by the venue’s own quote once date, times and guests are known', async () => {
    const { ws, owner, venue } = await setup();
    const noDate = await owner.agent.post(items(owner, ws.id)).set(withCsrf(owner)).send({ source: 'VENUE', venueId: venue.id, status: 'SAVED' });
    expect(noDate.status).toBe(201);
    expect(noDate.body.data).toMatchObject({ category: 'VENUES', price: { status: 'AWAITING' }, href: `/venues/${venue.slug}` });
    const priced = await owner.agent.patch(`${items(owner, ws.id)}/${noDate.body.data.id}`).set(withCsrf(owner)).send({ venue: { schedule: SLOT }, version: 1 });
    expect(priced.status).toBe(200);
    expect(priced.body.data.price).toMatchObject({ status: 'LISTED', currency: 'USD', totalMinor: 270_250 });
  });

  it('WS-PLAN-05 custom and externally arranged items are identified; saved alternatives never count in the chosen total; currencies are never mixed', async () => {
    const { ws, owner, venue, vendor, option } = await setup();
    await owner.agent.post(items(owner, ws.id)).set(withCsrf(owner)).send({ source: 'CUSTOM', category: 'DECORATION_SETUP', title: 'Aunt’s flowers', amountMinor: 250_000, status: 'SELECTED' });
    await owner.agent.post(items(owner, ws.id)).set(withCsrf(owner)).send({ source: 'CUSTOM', category: 'OTHER_SERVICES', title: 'Henna artist', status: 'SELECTED' });
    await owner.agent.post(items(owner, ws.id)).set(withCsrf(owner)).send({ source: 'VENUE', venueId: venue.id, schedule: SLOT, status: 'SELECTED' });
    await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id, status: 'SAVED' });
    const plan = planSchema.parse((await owner.agent.get(items(owner, ws.id))).body.data);
    expect(plan.items).toHaveLength(4);
    expect(plan.budget.selected).toEqual([
      { currency: 'ETB', listedMinor: 0, extrasMinor: 0, customMinor: 250_000, bookedMinor: 0, totalMinor: 250_000 },
      { currency: 'USD', listedMinor: 270_250, extrasMinor: 0, customMinor: 0, bookedMinor: 0, totalMinor: 270_250 },
    ]);
    expect(plan.budget.awaitingCount).toBe(1);
    expect(plan.budget.saved).toEqual({ count: 1, totals: [{ currency: 'ETB', totalMinor: 3_500_000 }] });
  });

  it('WS-PLAN-06 several places and services can be chosen at once (never a single forced venue)', async () => {
    const { ws, owner, venue, venueOrg, prisma } = await setup();
    const second = await createVenue(prisma, venueOrg.id, { name: 'Rooftop' });
    for (const v of [venue, second]) {
      expect((await owner.agent.post(items(owner, ws.id)).set(withCsrf(owner)).send({ source: 'VENUE', venueId: v.id, status: 'SELECTED' })).status).toBe(201);
    }
    const plan = (await owner.agent.get(items(owner, ws.id))).body.data;
    expect(plan.items.filter((i: { status: string }) => i.status === 'SELECTED')).toHaveLength(2);
  });

  it('WS-PLAN-07 roles: admin saves alternatives but cannot choose; editors and viewers cannot change the plan', async () => {
    const { ws, admin, editor, viewer, vendor, option } = await setup();
    const body = { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id };
    expect((await addVendorItem(admin.s, ws.id, { ...body, status: 'SELECTED' })).status).toBe(403);
    const saved = await addVendorItem(admin.s, ws.id, { ...body, status: 'SAVED' });
    expect(saved.status).toBe(201);
    expect((await admin.s.agent.patch(`${items(admin.s, ws.id)}/${saved.body.data.id}`).set(withCsrf(admin.s)).send({ status: 'SELECTED', version: 1 })).status).toBe(403);
    expect((await admin.s.agent.patch(`${items(admin.s, ws.id)}/${saved.body.data.id}`).set(withCsrf(admin.s)).send({ notes: 'Lovely menu', version: 1 })).status).toBe(200);
    for (const m of [editor, viewer]) {
      expect((await addVendorItem(m.s, ws.id, { ...body, status: 'SAVED' })).status).toBe(403);
      expect((await m.s.agent.patch(`${items(m.s, ws.id)}/${saved.body.data.id}`).set(withCsrf(m.s)).send({ notes: 'x', version: 2 })).status).toBe(403);
    }
  });

  it('WS-PLAN-08 remove is undoable; replace swaps a chosen item for a saved alternative in the same category', async () => {
    const { ws, owner, vendor, option } = await setup();
    const a = (await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id, status: 'SELECTED' })).body.data;
    const b = (await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[1]!.id, status: 'SAVED' })).body.data;
    const replaced = await owner.agent.post(`${items(owner, ws.id)}/${a.id}/replace`).set(withCsrf(owner)).send({ replacementId: b.id, version: a.version });
    expect(replaced.status).toBe(200);
    const status = Object.fromEntries(replaced.body.data.items.map((i: { id: string; status: string }) => [i.id, i.status]));
    expect(status).toEqual({ [a.id]: 'SAVED', [b.id]: 'SELECTED' });
    expect((await owner.agent.delete(`${items(owner, ws.id)}/${a.id}`).set(withCsrf(owner)).send({ version: a.version + 1 })).status).toBe(204);
    expect((await owner.agent.get(items(owner, ws.id))).body.data.items).toHaveLength(1);
    expect((await owner.agent.post(`${items(owner, ws.id)}/${a.id}/restore`).set(withCsrf(owner)).send({})).status).toBe(200);
    expect((await owner.agent.get(items(owner, ws.id))).body.data.items).toHaveLength(2);
  });

  it('WS-PLAN-09 concurrent edits of one item with the same version: exactly one wins', async () => {
    const { ws, owner, vendor, option } = await setup();
    const a = (await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id, status: 'SELECTED' })).body.data;
    const results = await Promise.all(['one', 'two', 'three'].map((notes) => owner.agent.patch(`${items(owner, ws.id)}/${a.id}`).set(withCsrf(owner)).send({ notes, version: 1 })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it('WS-PLAN-10 imports the customer’s saved venues (Maybe / My Choices) as saved alternatives, once', async () => {
    const { ws, owner, ownerUser, venue, prisma } = await setup();
    await prisma.selection.create({ data: { userId: ownerUser.id, venueId: venue.id, list: 'MY_CHOICES' } });
    const first = await owner.agent.post(`${items(owner, ws.id)}/import-selections`).set(withCsrf(owner)).send({});
    expect(first.body.data).toEqual({ added: 1 });
    expect((await owner.agent.post(`${items(owner, ws.id)}/import-selections`).set(withCsrf(owner)).send({})).body.data).toEqual({ added: 0 });
  });

  it('WS-PLAN-11 importing saved venues respects the plan’s item limit', async () => {
    const { ws, owner, ownerUser, venue, venueOrg, prisma } = await setup();
    const second = await createVenue(prisma, venueOrg.id, { name: 'River Terrace' });
    await prisma.selection.createMany({ data: [venue, second].map((v) => ({ userId: ownerUser.id, venueId: v.id, list: 'MAYBE' as const })) });
    await prisma.planItem.createMany({
      data: Array.from({ length: 299 }, (_, i) => ({ workspaceId: ws.id, category: 'OTHER_SERVICES' as const, status: 'SAVED' as const, source: 'CUSTOM' as const, title: `Item ${i}`, priceStatus: 'AWAITING' as const })),
    });
    const res = await owner.agent.post(`${items(owner, ws.id)}/import-selections`).set(withCsrf(owner)).send({});
    expect(res.body.data).toEqual({ added: 1 });
    expect(await prisma.planItem.count({ where: { workspaceId: ws.id, deletedAt: null } })).toBe(300);
  });
});

describe('WS-PRICE listing changes never silently change the plan', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('WS-PRICE-01 a changed listed price is kept aside: snapshot unchanged, owner notified once, record written; only the owner accepts', async () => {
    const { ws, owner, admin, vendor, option, prisma, ownerUser } = await setup();
    const a = (await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id, status: 'SELECTED' })).body.data;
    await prisma.vendorPackage.update({ where: { id: option.packages[0]!.id }, data: { priceMinor: 3_900_000 } });
    const reads = await Promise.all([1, 2, 3].map(() => owner.agent.get(items(owner, ws.id))));
    for (const r of reads) expect(r.status).toBe(200);
    const plan = (await owner.agent.get(items(owner, ws.id))).body.data;
    expect(plan.items[0]).toMatchObject({ listingState: 'CHANGED', price: { totalMinor: 3_500_000 }, pendingPrice: { totalMinor: 3_900_000 } });
    expect(plan.budget.selected[0].totalMinor).toBe(3_500_000);
    expect(await prisma.notification.count({ where: { userId: ownerUser.id, kind: 'PRICE_CHANGE' } })).toBe(1);
    expect(await prisma.workspaceRecord.count({ where: { workspaceId: ws.id, kind: 'PRICE_CHANGE' } })).toBe(1);
    expect((await admin.s.agent.post(`${items(admin.s, ws.id)}/${a.id}/accept-price`).set(withCsrf(admin.s)).send({ version: 1 })).status).toBe(403);
    const accepted = await owner.agent.post(`${items(owner, ws.id)}/${a.id}/accept-price`).set(withCsrf(owner)).send({ version: 1 });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data).toMatchObject({ listingState: 'AVAILABLE', pendingPrice: null, price: { totalMinor: 3_900_000 } });
  });

  it('WS-PRICE-06 opening the plan reads it once while nothing changed; a change is in the very same answer, on every page', async () => {
    const { ws, owner, vendor, option, prisma } = await setup();
    const get = async (page: string) => {
      const res = await owner.agent.get(`${WS}/${ws.id}/${page}`);
      expect(res.status).toBe(200);
      return res.body.data;
    };
    await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id, status: 'SELECTED' });
    const reads = vi.spyOn(prisma.planItem, 'findMany');
    try {
      await get('items');
      expect(reads).toHaveBeenCalledTimes(1);
      reads.mockClear();
      await get('overview');
      expect(reads).toHaveBeenCalledTimes(1); // what ticks the checklist off is one small query of its own
    } finally {
      reads.mockRestore();
    }

    await prisma.vendorPackage.update({ where: { id: option.packages[0]!.id }, data: { priceMinor: 3_900_000 } });
    const changed = await get('overview');
    expect(changed).toMatchObject({ priceAlerts: 1, selected: [{ listingState: 'CHANGED', pendingPrice: { totalMinor: 3_900_000 } }], checklist: { done: ['Food & drinks'] } });
    // The listing goes: its item on the checklist is open again in the same answer.
    await prisma.vendor.update({ where: { id: vendor.id }, data: { status: 'SUSPENDED' } });
    expect(await get('overview')).toMatchObject({ selected: [{ listingState: 'UNAVAILABLE' }], checklist: { done: [] } });
  });

  it('WS-PRICE-02 a removed listing marks the item unavailable, keeps its last price, and nothing is replaced', async () => {
    const { ws, owner, vendor, option, prisma } = await setup();
    await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id, status: 'SELECTED' });
    await prisma.vendor.update({ where: { id: vendor.id }, data: { status: 'SUSPENDED' } });
    const plan = (await owner.agent.get(items(owner, ws.id))).body.data;
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0]).toMatchObject({ listingState: 'UNAVAILABLE', title: option.name, price: { totalMinor: 3_500_000 } });
    expect(plan.budget.unavailableCount).toBe(1);
  });

  it('WS-PRICE-03 a vendor re-publishing its options (new ids, same names) does not break the plan', async () => {
    const { ws, owner, vendor, option, prisma } = await setup();
    const a = (await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[1]!.id, status: 'SELECTED' })).body.data;
    const pkg = option.packages[1]!;
    await prisma.vendorPackage.delete({ where: { id: pkg.id } });
    const fresh = await prisma.vendorPackage.create({ data: { serviceId: option.id, name: pkg.name, priceMinor: pkg.priceMinor, unit: pkg.unit, includes: [], position: 9 } });
    const plan = (await owner.agent.get(items(owner, ws.id))).body.data;
    expect(plan.items[0]).toMatchObject({ id: a.id, listingState: 'AVAILABLE', vendor: { packageId: fresh.id }, price: { totalMinor: pkg.priceMinor } });
  });

  it('WS-PRICE-04 a confirmed booking keeps its agreed price; only the owner’s own confirmed booking of that venue can be linked', async () => {
    const { ws, owner, ownerUser, venue, prisma, app } = await setup();
    const item = (await owner.agent.post(items(owner, ws.id)).set(withCsrf(owner)).send({ source: 'VENUE', venueId: venue.id, schedule: SLOT, status: 'SELECTED' })).body.data;
    const mkBooking = async (customerId: string) => {
      const req = await prisma.bookingRequest.create({
        data: {
          venueId: venue.id,
          customerId,
          eventType: 'WEDDING',
          guestCount: 120,
          startsAt: new Date('2027-02-06T16:00:00Z'),
          endsAt: new Date('2027-02-06T20:00:00Z'),
          timezone: 'UTC',
          currency: 'USD',
          totalMinor: 260_000,
          depositMinor: 78_000,
          quote: {},
          idempotencyKey: `k-${customerId}-${Date.now()}`,
          requestHash: 'x'.repeat(64),
          status: 'ACCEPTED',
        },
      });
      return prisma.booking.create({
        data: {
          bookingRequestId: req.id,
          venueId: venue.id,
          customerId,
          startsAt: req.startsAt,
          endsAt: req.endsAt,
          blockStartsAt: req.startsAt,
          blockEndsAt: req.endsAt,
          currency: 'USD',
          totalMinor: 260_000,
          depositMinor: 78_000,
        },
      });
    };
    const strangerBooking = await mkBooking((await createUser(prisma)).id);
    expect((await owner.agent.patch(`${items(owner, ws.id)}/${item.id}`).set(withCsrf(owner)).send({ bookingId: strangerBooking.id, version: 1 })).status).toBe(404);
    await prisma.booking.delete({ where: { id: strangerBooking.id } });
    const mine = await mkBooking(ownerUser.id);
    const linked = await owner.agent.patch(`${items(owner, ws.id)}/${item.id}`).set(withCsrf(owner)).send({ bookingId: mine.id, version: 1 });
    expect(linked.status).toBe(200);
    expect(linked.body.data).toMatchObject({ price: { status: 'BOOKED', totalMinor: 260_000 }, booking: { id: mine.id, status: 'CONFIRMED' } });
    const budget = (await owner.agent.get(`${WS}/${ws.id}/budget`)).body.data;
    expect(budget.selected).toEqual([{ currency: 'USD', listedMinor: 0, extrasMinor: 0, customMinor: 0, bookedMinor: 260_000, totalMinor: 260_000 }]);
    const records = (await owner.agent.get(`${WS}/${ws.id}/records`)).body.data;
    expect(records).toEqual([expect.objectContaining({ kind: 'BOOKING_CONFIRMATION', bookingId: mine.id, system: true })]);
    expect((await owner.agent.patch(`${items(owner, ws.id)}/${item.id}`).set(withCsrf(owner)).send({ venue: { schedule: { ...SLOT, guestCount: 10 } }, version: 2 })).status).toBe(409);
    const other = await loginAs(app, (await createUser(prisma)).email);
    const otherWs = await createWorkspace(other);
    expect((await other.agent.get(`${WS}/${otherWs.id}/bookings`)).body.data).toEqual([]);
    expect((await owner.agent.get(`${WS}/${ws.id}/bookings`)).body.data).toHaveLength(1);
  });

  it('WS-PRICE-05 items from another workspace cannot be touched through mine (IDOR)', async () => {
    const { ws, owner, vendor, option, app, prisma } = await setup();
    const a = (await addVendorItem(owner, ws.id, { vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id, status: 'SELECTED' })).body.data;
    const other = await loginAs(app, (await createUser(prisma)).email);
    const otherWs = await createWorkspace(other);
    expect((await other.agent.patch(`${WS}/${otherWs.id}/items/${a.id}`).set(withCsrf(other)).send({ notes: 'x', version: 1 })).status).toBe(404);
    expect((await other.agent.delete(`${WS}/${otherWs.id}/items/${a.id}`).set(withCsrf(other)).send({ version: 1 })).status).toBe(404);
  });
});
