import { beforeEach, describe, expect, it } from 'vitest';
import { RECOMMENDATIONS, taskSchema, workspaceCardSchema, workspaceOverviewSchema, type Task } from '@event-platform/shared';
import type { PrismaClient } from '../../src/lib/prisma.js';
import { createOrganizationWithMember, createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { createVendor, createVendorOrganization, type VendorOverrides } from '../helpers/vendor-factory.js';
import { createVenue } from '../helpers/venue-factory.js';
import { WS, createWorkspace, workspaceWithTeam } from '../helpers/workspace-factory.js';

/**
 * CHK-API: the checklist of an event. The recommendations for its kind are there from the start, every
 * event has a list of its own, and items tick themselves off when they are arranged on the platform.
 */
const clock = controllableClock(new Date('2027-02-01T00:00:00Z'));
beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));
let seq = 0;

async function setup() {
  const ctx = createTestApp({ clock });
  const user = await createUser(ctx.prisma, { displayName: 'Liya' });
  return { ...ctx, user, s: await loginAs(ctx.app, user.email) };
}

const send = (s: LoggedIn, method: 'post' | 'patch' | 'delete', path: string, body: object = {}) => s.agent[method](path).set(withCsrf(s)).send(body);
const list = async (s: LoggedIn, id: string): Promise<Task[]> => {
  const res = await s.agent.get(`${WS}/${id}/tasks`);
  expect(res.status).toBe(200);
  return taskSchema.array().parse(res.body.data);
};
const item = async (s: LoggedIn, id: string, key: string) => (await list(s, id)).find((t) => t.suggestedKey === key);
const overview = async (s: LoggedIn, id: string) => workspaceOverviewSchema.parse((await s.agent.get(`${WS}/${id}/overview`)).body.data);
const change = (s: LoggedIn, id: string, t: Pick<Task, 'id' | 'version'>, body: object) => send(s, 'patch', `${WS}/${id}/tasks/${t.id}`, { version: t.version, ...body });

async function vendorOption(prisma: PrismaClient, o: VendorOverrides) {
  const vendor = await createVendor(prisma, (await createVendorOrganization(prisma)).id, o);
  const option = await prisma.vendorService.findFirstOrThrow({ where: { vendorId: vendor.id }, include: { packages: { orderBy: { position: 'asc' } } } });
  return { vendor, option };
}
/** Puts a supplier's option in My Choices (or Maybe) and returns the plan item. */
async function choose(s: LoggedIn, id: string, { vendor, option }: Awaited<ReturnType<typeof vendorOption>>, status = 'SELECTED') {
  const res = await send(s, 'post', `${WS}/${id}/items`, { source: 'VENDOR_OPTION', vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id, status });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data as { id: string; version: number };
}

describe('CHK-API recommendations', () => {
  it('CHK-API-01 a new event starts with what its kind commonly needs, in order, with nothing decided for the customer', async () => {
    const { s, prisma, user } = await setup();
    const ws = await createWorkspace(s, { eventType: 'WEDDING', startDate: '2027-08-14' });
    const items = await list(s, ws.id);
    expect(items.map((t) => t.suggestedKey)).toEqual(RECOMMENDATIONS.WEDDING.map((r) => r.key));
    expect(items.map((t) => t.title).slice(0, 3)).toEqual(['Venue', 'Food & drinks', 'Cake']);
    for (const t of items) expect(t).toMatchObject({ status: 'TODO', completedBy: null, dueDate: null, remindAt: null, assignee: null, parentId: null, version: 1 });
    // Nobody is told about, or reminded of, things they did not ask for.
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(0);
    expect((await prisma.workspaceActivity.findMany({ where: { workspaceId: ws.id } })).map((a) => a.action)).toEqual(['workspace.created']);
  });

  it('CHK-API-02 every kind of event can be created with its own list; no venue when the place is known', async () => {
    const { s } = await setup();
    for (const [eventType, recommended] of Object.entries(RECOMMENDATIONS)) {
      const ws = await createWorkspace(s, { eventType, name: eventType });
      expect((await list(s, ws.id)).map((t) => t.suggestedKey), eventType).toEqual(recommended.map((r) => r.key));
    }
    const home = await createWorkspace(s, { eventType: 'GRADUATION', locationKind: 'HOME' });
    const keys = (await list(s, home.id)).map((t) => t.suggestedKey);
    expect(keys).not.toContain('venue');
    expect(keys).toEqual(RECOMMENDATIONS.GRADUATION.map((r) => r.key).filter((k) => k !== 'venue'));
  });

  it('CHK-API-03 a removed recommendation stays away, can be undone, and can be put back later exactly as it was', async () => {
    const { s, prisma } = await setup();
    const ws = await createWorkspace(s, { eventType: 'BIRTHDAY' });
    const cake = (await item(s, ws.id, 'cake'))!;
    expect((await change(s, ws.id, cake, { notes: 'Lemon, for Hana' })).status).toBe(200);
    const removed = () => send(s, 'delete', `${WS}/${ws.id}/tasks/${cake.id}`);
    expect((await removed()).status).toBe(204);
    expect(await item(s, ws.id, 'cake')).toBeUndefined();
    expect((await overview(s, ws.id)).checklist.left).not.toContain('Cake');

    expect((await send(s, 'post', `${WS}/${ws.id}/tasks/${cake.id}/restore`)).status).toBeLessThan(300); // Undo
    expect(await item(s, ws.id, 'cake')).toMatchObject({ id: cake.id, notes: 'Lemon, for Hana' });

    await removed();
    const offered = (await s.agent.get(`${WS}/${ws.id}/tasks/suggestions`)).body.data as { key: string; title: string }[];
    expect(offered.map((o) => o.key)).toEqual(['cake']);
    const back = await send(s, 'post', `${WS}/${ws.id}/tasks/suggestions`, { keys: ['cake', 'cake', 'unknown'] });
    expect(back.status).toBe(201);
    expect(back.body.data).toHaveLength(1);
    expect(await item(s, ws.id, 'cake')).toMatchObject({ id: cake.id, notes: 'Lemon, for Hana', status: 'TODO' });
    expect(await prisma.workspaceTask.count({ where: { workspaceId: ws.id, suggestedKey: 'cake' } })).toBe(1);
    expect((await send(s, 'post', `${WS}/${ws.id}/tasks/suggestions`, { keys: ['cake'] })).status).toBe(400);
  });

  it('CHK-API-03b putting an item back brings the steps it had, not one that was removed earlier', async () => {
    const { s } = await setup();
    const ws = await createWorkspace(s, { eventType: 'BIRTHDAY' });
    const cake = (await item(s, ws.id, 'cake'))!;
    const step = async (title: string) => (await send(s, 'post', `${WS}/${ws.id}/tasks`, { title, parentId: cake.id })).body.data as Task;
    const steps = async () => (await list(s, ws.id)).filter((t) => t.parentId === cake.id).map((t) => t.title);
    const url = (id: string) => `${WS}/${ws.id}/tasks/${id}`;
    const dropped = await step('Ask for a tasting');
    await step('Choose the flavour');
    await send(s, 'delete', url(dropped.id));
    clock.set(new Date('2027-02-01T00:05:00Z'));
    await send(s, 'delete', url(cake.id));
    await send(s, 'delete', url(cake.id)); // a second click changes nothing
    await send(s, 'post', `${url(cake.id)}/restore`);
    expect(await steps()).toEqual(['Choose the flavour']);

    clock.set(new Date('2027-02-01T00:10:00Z'));
    await send(s, 'delete', url(cake.id));
    await send(s, 'post', `${WS}/${ws.id}/tasks/suggestions`, { keys: ['cake'] });
    expect(await steps()).toEqual(['Choose the flavour']);
    await send(s, 'post', `${url(dropped.id)}/restore`); // on its own it can still come back
    expect(await steps()).toEqual(['Ask for a tasting', 'Choose the flavour']);
  });

  it('CHK-API-04 own items are added, ticked by hand and removed like any other', async () => {
    const { s } = await setup();
    const ws = await createWorkspace(s, { eventType: 'PRIVATE_PARTY' });
    const own = taskSchema.parse((await send(s, 'post', `${WS}/${ws.id}/tasks`, { title: 'Borrow the long table' })).body.data);
    expect(own).toMatchObject({ suggestedKey: null, completedBy: null });
    expect((await list(s, ws.id)).at(-1)).toMatchObject({ id: own.id });
    const done = taskSchema.parse((await change(s, ws.id, own, { status: 'DONE' })).body.data);
    expect(done).toMatchObject({ status: 'DONE', completedBy: null });
    expect((await overview(s, ws.id)).checklist).toEqual({ total: 6, done: ['Borrow the long table'], left: ['Venue', 'Food & drinks', 'Music & entertainment', 'Decoration & flowers', 'Guest list'] });
    expect((await send(s, 'delete', `${WS}/${ws.id}/tasks/${own.id}`)).status).toBe(204);
    expect((await overview(s, ws.id)).checklist.total).toBe(5);
  });

  it('CHK-API-05 each event has a list of its own', async () => {
    const { s, prisma } = await setup();
    const [a, b] = [await createWorkspace(s, { name: 'Hana & Dawit' }), await createWorkspace(s, { name: 'Sara & Yonas' })];
    await choose(s, a.id, await vendorOption(prisma, { category: 'PHOTOGRAPHY_MEDIA', name: 'Light Studio' }));
    const [venueOfA] = [(await item(s, a.id, 'venue'))!];
    await change(s, a.id, venueOfA, { status: 'DONE' });
    await send(s, 'delete', `${WS}/${a.id}/tasks/${(await item(s, a.id, 'cake'))!.id}`);
    const other = await list(s, b.id);
    expect(other).toHaveLength(RECOMMENDATIONS.WEDDING.length);
    expect(other.every((t) => t.status === 'TODO')).toBe(true);
    // An item of one event is not found through another.
    expect((await change(s, b.id, venueOfA, { status: 'TODO' })).status).toBe(404);
    expect((await send(s, 'delete', `${WS}/${b.id}/tasks/${venueOfA.id}`)).status).toBe(404);
  });
});

describe('CHK-API ticking itself off', () => {
  it('CHK-API-06 choosing a service ticks its item; moving it to Maybe or removing it opens the item again', async () => {
    const { s, prisma } = await setup();
    const ws = await createWorkspace(s);
    const photo = await vendorOption(prisma, { category: 'PHOTOGRAPHY_MEDIA', name: 'Light Studio' });
    const saved = await choose(s, ws.id, photo, 'SAVED');
    expect(await item(s, ws.id, 'photography')).toMatchObject({ status: 'TODO', completedBy: null }); // Maybe is not a choice yet
    const plan = (body: object) => send(s, 'patch', `${WS}/${ws.id}/items/${saved.id}`, body);
    const chosen = (await plan({ version: saved.version, status: 'SELECTED' })).body.data;
    expect(await item(s, ws.id, 'photography')).toMatchObject({ status: 'DONE', completedBy: { kind: 'CHOSEN', names: ['Light Studio'] } });
    expect((await list(s, ws.id)).filter((t) => t.status === 'DONE')).toHaveLength(1);
    expect((await overview(s, ws.id)).checklist).toMatchObject({ total: 11, done: ['Photography & video'] });

    const maybe = (await plan({ version: chosen.version, status: 'SAVED' })).body.data;
    expect(await item(s, ws.id, 'photography')).toMatchObject({ status: 'TODO', completedBy: null });
    const again = (await plan({ version: maybe.version, status: 'SELECTED' })).body.data;
    expect((await item(s, ws.id, 'photography'))!.status).toBe('DONE');
    expect((await send(s, 'delete', `${WS}/${ws.id}/items/${saved.id}`, { version: again.version })).status).toBeLessThan(300);
    expect((await item(s, ws.id, 'photography'))!.status).toBe('TODO');
  });

  it('CHK-API-07 booking a venue ticks it as booked; after a cancellation it is a choice that is not booked', async () => {
    const { s, prisma, app } = await setup();
    const ws = await createWorkspace(s);
    const org = await createOrganizationWithMember(prisma, (await createUser(prisma)).id, 'OWNER');
    const venue = await createVenue(prisma, org.id, { name: 'Azure Cove' });
    const day = (await s.agent.get(`/api/v1/venues/${venue.id}/periods`).query({ date: '2027-02-06' })).body.data;
    const total = day.periods.find((p: { period: string }) => p.period === 'DINNER').quote.totalMinor;
    const booked = await s.agent.post('/api/v1/bookings/venue').set(withCsrf(s)).set('Idempotency-Key', `checklist-${Date.now()}-${++seq}-abcdef`)
      .send({ venueId: venue.id, date: '2027-02-06', period: 'DINNER', guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: total, workspaceId: ws.id });
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    expect(await item(s, ws.id, 'venue')).toMatchObject({ status: 'DONE', completedBy: { kind: 'BOOKED', names: ['Azure Cove'] } });
    expect((await list(s, ws.id)).filter((t) => t.status === 'DONE')).toHaveLength(1);

    // Cancelled by the customer: read from the list first, before My Planning has been opened.
    expect((await send(s, 'post', `/api/v1/bookings/venue/${booked.body.data.bookingId}/cancel`)).status).toBe(200);
    expect(await item(s, ws.id, 'venue')).toMatchObject({ status: 'DONE', completedBy: { kind: 'CHOSEN', names: ['Azure Cove'] } });
    expect(app).toBeDefined();
  });

  it('CHK-API-07b unticked while it was only chosen, it is ticked by the booking', async () => {
    const { s, prisma } = await setup();
    const ws = await createWorkspace(s);
    const org = await createOrganizationWithMember(prisma, (await createUser(prisma)).id, 'OWNER');
    const venue = await createVenue(prisma, org.id, { name: 'Azure Cove' });
    const saved = await send(s, 'post', `${WS}/${ws.id}/items`, { source: 'VENUE', venueId: venue.id, status: 'SELECTED' });
    expect(saved.status, JSON.stringify(saved.body)).toBe(201);
    await change(s, ws.id, (await item(s, ws.id, 'venue'))!, { status: 'TODO' }); // "not before it is booked"
    expect((await item(s, ws.id, 'venue'))!.status).toBe('TODO');
    const day = (await s.agent.get(`/api/v1/venues/${venue.id}/periods`).query({ date: '2027-02-06' })).body.data;
    const total = day.periods.find((p: { period: string }) => p.period === 'DINNER').quote.totalMinor;
    const booked = await s.agent.post('/api/v1/bookings/venue').set(withCsrf(s)).set('Idempotency-Key', `checklist-${Date.now()}-${++seq}-abcdef`)
      .send({ venueId: venue.id, date: '2027-02-06', period: 'DINNER', guestCount: 80, eventType: 'WEDDING', expectedTotalMinor: total, workspaceId: ws.id, planItemId: saved.body.data.id });
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    expect(await item(s, ws.id, 'venue')).toMatchObject({ status: 'DONE', completedBy: { kind: 'BOOKED', names: ['Azure Cove'] } });
  });

  it('CHK-API-07c a choice that has been taken off the marketplace does not count, also where My Planning was not opened since', async () => {
    const { s, prisma } = await setup();
    const ws = await createWorkspace(s);
    const photo = await vendorOption(prisma, { category: 'PHOTOGRAPHY_MEDIA', name: 'Light Studio' });
    const cars = await vendorOption(prisma, { category: 'TRANSPORTATION', name: 'Zemen Cars' });
    const org = await createOrganizationWithMember(prisma, (await createUser(prisma)).id, 'OWNER');
    const venue = await createVenue(prisma, org.id, { name: 'Azure Cove' });
    await choose(s, ws.id, photo);
    await choose(s, ws.id, cars);
    await send(s, 'post', `${WS}/${ws.id}/items`, { source: 'VENUE', venueId: venue.id, status: 'SELECTED' });
    const done = async () => (await list(s, ws.id)).filter((t) => t.status === 'DONE').map((t) => t.suggestedKey).sort();
    expect(await done()).toEqual(['photography', 'transport', 'venue']);
    await prisma.vendor.update({ where: { id: photo.vendor.id }, data: { status: 'DRAFT' } });
    await prisma.vendorService.update({ where: { id: cars.option.id }, data: { active: false } });
    await prisma.venue.update({ where: { id: venue.id }, data: { status: 'DRAFT' } });
    expect(await done()).toEqual([]);
  });

  it('CHK-API-07d the checklist itself notices that a chosen package is gone, or that a listing is back', async () => {
    const { s, prisma } = await setup();
    const ws = await createWorkspace(s);
    const photo = await vendorOption(prisma, { category: 'PHOTOGRAPHY_MEDIA', name: 'Light Studio' });
    const cars = await vendorOption(prisma, { category: 'TRANSPORTATION', name: 'Zemen Cars' });
    await choose(s, ws.id, photo);
    await choose(s, ws.id, cars);
    await prisma.vendor.update({ where: { id: cars.vendor.id }, data: { status: 'DRAFT' } });
    expect((await s.agent.get(`${WS}/${ws.id}/items`)).status).toBe(200); // My Planning remembers that the cars are gone
    await prisma.vendor.update({ where: { id: cars.vendor.id }, data: { status: 'PUBLISHED' } });
    await prisma.vendorPackage.delete({ where: { id: photo.option.packages[0]!.id } });
    expect((await list(s, ws.id)).filter((t) => t.status === 'DONE').map((t) => t.suggestedKey)).toEqual(['transport']);
  });

  it('CHK-API-08 make-up is ticked by a make-up artist, not by any other service', async () => {
    const { s, prisma } = await setup();
    const ws = await createWorkspace(s, { eventType: 'ENGAGEMENT' });
    await choose(s, ws.id, await vendorOption(prisma, { category: 'OTHER_SERVICES', name: 'Day Planners', tags: ['service:planning'] }));
    expect((await item(s, ws.id, 'makeup'))!.status).toBe('TODO');
    await choose(s, ws.id, await vendorOption(prisma, { category: 'OTHER_SERVICES', name: 'Glow', tags: ['service:makeup', 'service:hair'] }));
    expect(await item(s, ws.id, 'makeup')).toMatchObject({ status: 'DONE', completedBy: { kind: 'CHOSEN', names: ['Glow'] } });
  });

  it('CHK-API-09 the guest list and the budget tick themselves off too; so does something arranged elsewhere', async () => {
    const { s } = await setup();
    const ws = await createWorkspace(s);
    expect((await send(s, 'post', `${WS}/${ws.id}/guests`, { name: 'Abebe' })).status).toBe(201);
    expect((await send(s, 'patch', `${WS}/${ws.id}`, { budgetMinor: 40_000_000, version: ws.version })).status).toBe(200);
    expect((await send(s, 'post', `${WS}/${ws.id}/items`, { source: 'CUSTOM', category: 'TRANSPORTATION', title: 'Uncle’s car', status: 'SELECTED' })).status).toBe(201);
    const by = Object.fromEntries((await list(s, ws.id)).filter((t) => t.completedBy).map((t) => [t.suggestedKey, t.completedBy]));
    expect(by).toEqual({ transport: { kind: 'OWN', names: ['Uncle’s car'] }, 'guest-list': { kind: 'GUESTS', names: [] }, 'set-budget': { kind: 'BUDGET', names: [] } });
  });

  it('CHK-API-17 the agenda is done once something is on the schedule, and open again when it is taken off', async () => {
    const { s } = await setup();
    const ws = await createWorkspace(s, { eventType: 'CORPORATE' });
    expect((await item(s, ws.id, 'agenda'))!.status).toBe('TODO');
    const added = await send(s, 'post', `${WS}/${ws.id}/schedule`, { title: 'Welcome coffee', kind: 'ACTIVITY', startsAt: '2027-08-14T06:00:00.000Z' });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    expect(await item(s, ws.id, 'agenda')).toMatchObject({ status: 'DONE', completedBy: { kind: 'SCHEDULE', names: [] } });
    expect((await send(s, 'delete', `${WS}/${ws.id}/schedule/${added.body.data.id}`)).status).toBeLessThan(300);
    expect(await item(s, ws.id, 'agenda')).toMatchObject({ status: 'TODO', completedBy: null });
  });

  it('CHK-API-10 the customer has the last word: unticked stays open until something new is chosen, ticked by hand stays done', async () => {
    const { s, prisma } = await setup();
    const ws = await createWorkspace(s);
    const first = await choose(s, ws.id, await vendorOption(prisma, { category: 'PHOTOGRAPHY_MEDIA', name: 'Light Studio' }));
    const ticked = (await item(s, ws.id, 'photography'))!;
    const opened = await change(s, ws.id, ticked, { status: 'TODO' }); // "I still want a film-maker"
    expect(opened.body.data).toMatchObject({ status: 'TODO', completedBy: null });
    expect((await item(s, ws.id, 'photography'))!.status).toBe('TODO');
    expect((await prisma.workspaceActivity.findFirst({ where: { workspaceId: ws.id }, orderBy: { createdAt: 'desc' } }))!.summary).toBe('Reopened “Photography & video”');

    await choose(s, ws.id, await vendorOption(prisma, { category: 'PHOTOGRAPHY_MEDIA', name: 'Frame Films' }));
    expect(await item(s, ws.id, 'photography')).toMatchObject({ status: 'DONE', completedBy: { names: ['Frame Films'] } });

    // Ticked by hand, then chosen and un-chosen: it was done before and stays so.
    const music = (await item(s, ws.id, 'entertainment'))!;
    await change(s, ws.id, music, { status: 'DONE' });
    const dj = await choose(s, ws.id, await vendorOption(prisma, { category: 'ENTERTAINMENT', name: 'Pulse' }));
    expect(await item(s, ws.id, 'entertainment')).toMatchObject({ status: 'DONE', completedBy: { names: ['Pulse'] } });
    await send(s, 'delete', `${WS}/${ws.id}/items/${dj.id}`, { version: dj.version });
    expect(await item(s, ws.id, 'entertainment')).toMatchObject({ status: 'DONE', completedBy: null });
    // Not needed is a decision as well.
    const cake = (await item(s, ws.id, 'cake'))!;
    await change(s, ws.id, cake, { status: 'NOT_NEEDED' });
    expect((await overview(s, ws.id)).checklist).toMatchObject({ total: 10 });
    expect(first.id).toBeTruthy();
  });
});

describe('CHK-API the rest of the event', () => {
  it('CHK-API-11 another kind of event brings its recommendations; what the customer did, added or removed is kept', async () => {
    const { s } = await setup();
    const ws = await createWorkspace(s, { eventType: 'BIRTHDAY' });
    await send(s, 'post', `${WS}/${ws.id}/tasks`, { title: 'Call the aunties' });
    await change(s, ws.id, (await item(s, ws.id, 'decoration'))!, { status: 'DONE' });
    await change(s, ws.id, (await item(s, ws.id, 'cake'))!, { notes: 'No nuts' });
    await send(s, 'delete', `${WS}/${ws.id}/tasks/${(await item(s, ws.id, 'food'))!.id}`);

    const updated = await send(s, 'patch', `${WS}/${ws.id}`, { eventType: 'TRIP', locationKind: 'OTHER', version: ws.version });
    expect(updated.status).toBe(200);
    const trip = await list(s, ws.id);
    expect(trip.map((t) => t.title).sort()).toEqual(['Accommodation', 'Activities', 'Budget', 'Cake', 'Call the aunties', 'Decoration & flowers', 'Transportation', 'Travel documents']);
    // Back to a birthday at a venue: the removed one is still away, the untouched ones return.
    expect((await send(s, 'patch', `${WS}/${ws.id}`, { eventType: 'BIRTHDAY', locationKind: 'VENUE', version: updated.body.data.version })).status).toBe(200);
    const birthday = (await list(s, ws.id)).map((t) => t.title).sort();
    expect(birthday).toEqual(['Cake', 'Call the aunties', 'Decoration & flowers', 'Guest list', 'Music & entertainment', 'Photography & video', 'Venue']);
    // Any other change of details leaves the list alone.
    const version = updated.body.data.version + 1;
    const before = await list(s, ws.id);
    expect((await send(s, 'patch', `${WS}/${ws.id}`, { name: 'Sara turns 40', version })).status).toBe(200);
    expect(await list(s, ws.id)).toEqual(before);
  });

  it('CHK-API-11b another kind of event never takes away what somebody put there: suggested tasks from before, a copy with notes', async () => {
    const { s, prisma, user } = await setup();
    const ws = await createWorkspace(s, { eventType: 'WEDDING' });
    const id = ws.id;
    await prisma.workspaceTask.createMany({
      data: [
        { workspaceId: id, title: 'Reconfirm every vendor', suggestedKey: 'confirm-vendors', dueDate: new Date('2027-02-20'), createdById: user.id },
        { workspaceId: id, title: 'First steps', suggestedKey: 'first-steps' },
      ],
    });
    await change(s, id, (await item(s, id, 'cake'))!, { title: 'Cake from Hana', notes: 'No nuts' });
    await send(s, 'delete', `${WS}/${id}/tasks/${(await item(s, id, 'makeup'))!.id}`);
    await send(s, 'post', `${WS}/${id}/tasks/suggestions`, { keys: ['makeup'] }); // asked for again: it is wanted
    const copy = (await send(s, 'post', `${WS}/${id}/duplicate`)).body.data as { id: string; version: number };
    for (const event of [{ id, version: ws.version }, copy]) {
      const updated = await send(s, 'patch', `${WS}/${event.id}`, { eventType: 'TRIP', locationKind: 'OTHER', version: event.version });
      expect(updated.status, JSON.stringify(updated.body)).toBe(200);
      const titles = (await list(s, event.id)).map((t) => t.title);
      expect(titles).toEqual(expect.arrayContaining(['Reconfirm every vendor', 'First steps', 'Cake from Hana', 'Make-up & hair', 'Activities']));
      expect(titles).not.toContain('Food & drinks'); // nobody touched it, and a trip does not need it
      expect(titles).not.toContain('Venue');
    }
  });

  it('CHK-API-12 an event from before gets its list once when it is opened, next to the tasks it already has', async () => {
    const { s, prisma } = await setup();
    const ws = await createWorkspace(s, { eventType: 'WEDDING' });
    await prisma.workspaceTask.deleteMany({ where: { workspaceId: ws.id } });
    await prisma.workspace.update({ where: { id: ws.id }, data: { checklistStartedAt: null } });
    const own = await prisma.workspaceTask.create({ data: { workspaceId: ws.id, title: 'Choose a photographer', suggestedKey: 'photography', status: 'IN_PROGRESS', notes: 'Ask Meron' } });
    const before = await prisma.workspace.findUniqueOrThrow({ where: { id: ws.id } });

    // Nothing counts as "removed" before the list has been started: the page asks for both at once.
    expect((await s.agent.get(`${WS}/${ws.id}/tasks/suggestions`)).body.data).toEqual([]);
    const opened = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => (n % 2 ? list(s, ws.id) : overview(s, ws.id))));
    expect(opened).toHaveLength(6);
    const items = await list(s, ws.id);
    expect(items).toHaveLength(RECOMMENDATIONS.WEDDING.length);
    expect(items.filter((t) => t.suggestedKey === 'photography')).toEqual([expect.objectContaining({ id: own.id, title: 'Choose a photographer', status: 'IN_PROGRESS', notes: 'Ask Meron' })]);
    // Looking at an event does not count as changing it.
    const after = await prisma.workspace.findUniqueOrThrow({ where: { id: ws.id } });
    expect({ ...after, checklistStartedAt: null }).toEqual(before);
  });

  it('CHK-API-13 an archived event is left as it is', async () => {
    const { s, prisma } = await setup();
    const ws = await createWorkspace(s);
    await prisma.workspaceTask.deleteMany({ where: { workspaceId: ws.id } });
    await prisma.workspace.update({ where: { id: ws.id }, data: { checklistStartedAt: null, status: 'ARCHIVED', archivedAt: new Date() } });
    expect(await list(s, ws.id)).toEqual([]);
    expect((await overview(s, ws.id)).checklist).toEqual({ total: 0, done: [], left: [] });
    expect(await prisma.workspaceTask.count({ where: { workspaceId: ws.id } })).toBe(0);
  });

  it('CHK-API-14 a copy of an event has its own list: what was removed stays away, nothing is ticked by hand yet', async () => {
    const { s } = await setup();
    const ws = await createWorkspace(s);
    await send(s, 'delete', `${WS}/${ws.id}/tasks/${(await item(s, ws.id, 'cake'))!.id}`);
    await change(s, ws.id, (await item(s, ws.id, 'venue'))!, { status: 'DONE' });
    const copy = (await send(s, 'post', `${WS}/${ws.id}/duplicate`)).body.data as { id: string };
    const copied = await list(s, copy.id);
    expect(copied.map((t) => t.suggestedKey)).toEqual(RECOMMENDATIONS.WEDDING.map((r) => r.key).filter((k) => k !== 'cake'));
    expect(copied.every((t) => t.status === 'TODO')).toBe(true);
    await change(s, copy.id, copied[1]!, { status: 'DONE' });
    expect((await item(s, ws.id, 'food'))!.status).toBe('TODO');
  });

  it('CHK-API-14b what was removed stays away in the copy, whatever happens to it, and can be put back there too', async () => {
    const { s, prisma } = await setup();
    const ws = await createWorkspace(s, { eventType: 'BIRTHDAY' });
    const cake = (await item(s, ws.id, 'cake'))!;
    await change(s, ws.id, cake, { notes: 'Lemon, for Hana' });
    await send(s, 'delete', `${WS}/${ws.id}/tasks/${cake.id}`);
    const duplicate = async () => (await send(s, 'post', `${WS}/${ws.id}/duplicate`)).body.data as { id: string; version: number };
    const copy = await duplicate();
    await send(s, 'patch', `${WS}/${copy.id}`, { eventType: 'WEDDING', version: copy.version });
    expect(await item(s, copy.id, 'cake')).toBeUndefined();
    expect(((await s.agent.get(`${WS}/${copy.id}/tasks/suggestions`)).body.data as { key: string }[]).map((r) => r.key)).toEqual(['cake']);
    await send(s, 'post', `${WS}/${copy.id}/tasks/suggestions`, { keys: ['cake'] });
    expect(await item(s, copy.id, 'cake')).toMatchObject({ notes: 'Lemon, for Hana', status: 'TODO' });
    expect(await item(s, ws.id, 'cake')).toBeUndefined();
    // Also when the event is from before and its list has not been started yet.
    await prisma.workspace.update({ where: { id: ws.id }, data: { checklistStartedAt: null } });
    expect(await item(s, (await duplicate()).id, 'cake')).toBeUndefined();
  });

  it('CHK-API-15 the team sees one list: managers change it, helpers only what is theirs, others not at all', async () => {
    const ctx = createTestApp({ clock });
    const { ws, owner, admin, editor, viewer, outsider } = await workspaceWithTeam(ctx.app, ctx.prisma);
    const venue = (await item(admin.s, ws.id, 'venue'))!;
    for (const m of [editor.s, viewer.s]) {
      expect(await list(m, ws.id)).toHaveLength(11);
      expect((await change(m, ws.id, venue, { status: 'DONE' })).status).toBe(403);
      expect((await send(m, 'delete', `${WS}/${ws.id}/tasks/${venue.id}`)).status).toBe(403);
      expect((await send(m, 'post', `${WS}/${ws.id}/tasks/suggestions`, { keys: ['cake'] })).status).toBe(403);
    }
    expect((await outsider.agent.get(`${WS}/${ws.id}/tasks`)).status).toBe(404);
    const given = (await change(admin.s, ws.id, venue, { assigneeId: editor.user.id })).body.data as Task;
    expect((await change(editor.s, ws.id, given, { status: 'DONE' })).status).toBe(200);
    expect((await item(owner, ws.id, 'venue'))!.status).toBe('DONE');
    // Two people at once: the second is told instead of undoing the first.
    expect((await change(owner, ws.id, given, { status: 'TODO' })).status).toBe(409);
  });

  it('CHK-API-16 progress, "Coming up" and reminders know what is arranged', async () => {
    const { s, prisma, user } = await setup();
    const ws = await createWorkspace(s, { eventType: 'TRIP' });
    const step = (steps: { key: string; done: boolean }[]) => steps.find((x) => x.key === 'tasks')!.done;
    const card = async () => workspaceCardSchema.array().parse((await s.agent.get(WS)).body.data).find((c) => c.id === ws.id)!;
    expect((await overview(s, ws.id)).dueTasks).toEqual([]); // recommendations without a date are on the checklist, not "coming up"
    expect([step((await overview(s, ws.id)).progress.steps), step((await card()).progress.steps)]).toEqual([false, false]);

    const due = async (key: string) => change(s, ws.id, (await item(s, ws.id, key))!, { dueDate: '2027-02-03', remindAt: '2027-01-31T08:00:00.000Z' });
    await due('stay');
    await due('transport');
    await choose(s, ws.id, await vendorOption(prisma, { category: 'ACCOMMODATION', name: 'Lakeside' }));
    expect((await overview(s, ws.id)).dueTasks.map((t) => t.title)).toEqual(['Transportation']);
    expect((await s.agent.get('/api/v1/me/notifications')).status).toBe(200);
    const told = (await prisma.notification.findMany({ where: { userId: user.id, kind: 'DEADLINE' } })).map((n) => n.title).sort();
    expect(told).toEqual(['Due on 2027-02-03: Transportation', 'Reminder: Transportation']);

    for (const key of ['transport', 'activities', 'documents', 'set-budget']) await change(s, ws.id, (await item(s, ws.id, key))!, { status: 'DONE' });
    expect([step((await overview(s, ws.id)).progress.steps), step((await card()).progress.steps)]).toEqual([true, true]);
  });
});
