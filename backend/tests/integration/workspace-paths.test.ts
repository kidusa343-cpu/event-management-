import { beforeEach, describe, expect, it, vi } from 'vitest';
import { planSchema, suggestionDetailSchema, workspaceOverviewSchema } from '@event-platform/shared';
import { withCsrf, type LoggedIn } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { createVendor, createVendorOrganization } from '../helpers/vendor-factory.js';
import { WS, workspaceWithTeam } from '../helpers/workspace-factory.js';

/**
 * The less-travelled paths of the workspace: every suggestion kind applied exactly as proposed,
 * revising and withdrawing, item reconfiguration and its refusals, replace/accept-price guards,
 * date rules, duplicate fidelity and the role-specific dashboard.
 */
const clock = controllableClock(new Date('2027-02-01T00:00:00Z'));

async function setup() {
  const ctx = createTestApp({ clock });
  const vendorOrg = await createVendorOrganization(ctx.prisma);
  const vendor = await createVendor(ctx.prisma, vendorOrg.id, { name: 'Feast Co', prices: [3_500_000, 6_500_000] });
  const option = await ctx.prisma.vendorService.findFirstOrThrow({ where: { vendorId: vendor.id }, include: { packages: { orderBy: { position: 'asc' } }, extras: true } });
  const team = await workspaceWithTeam(ctx.app, ctx.prisma, { name: 'Hanna & Dawit', startDate: '2027-03-20' });
  return { ...ctx, ...team, vendor, option };
}

type Ctx = Awaited<ReturnType<typeof setup>>;
const itemsUrl = (wsId: string) => `${WS}/${wsId}/items`;
const post = (s: LoggedIn, url: string, body: Record<string, unknown>) => s.agent.post(url).set(withCsrf(s)).send(body);
const patch = (s: LoggedIn, url: string, body: Record<string, unknown>) => s.agent.patch(url).set(withCsrf(s)).send(body);

async function vendorItem(c: Ctx, pkg: 0 | 1, status: 'SAVED' | 'SELECTED') {
  const res = await post(c.owner, itemsUrl(c.ws.id), { source: 'VENDOR_OPTION', vendorSlug: c.vendor.slug, optionSlug: c.option.slug, packageId: c.option.packages[pkg]!.id, status });
  expect(res.status).toBe(201);
  return res.body.data as { id: string; version: number };
}

async function suggest(c: Ctx, body: Record<string, unknown>) {
  return post(c.editor.s, `${WS}/${c.ws.id}/suggestions`, { kind: 'GENERAL', title: 'Idea', ...body });
}

async function approve(c: Ctx, s: { id: string; version: number }) {
  return post(c.owner, `${WS}/${c.ws.id}/suggestions/${s.id}/decision`, { decision: 'APPROVE', version: s.version });
}

describe('WS-SUG proposals of every kind', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('WS-SUG-08 each kind of proposal is described from server data and applied exactly when the owner approves', async () => {
    const c = await setup();
    const chosen = await vendorItem(c, 0, 'SELECTED');
    const saved = await vendorItem(c, 1, 'SAVED');
    const idea = (await post(c.editor.s, `${WS}/${c.ws.id}/ideas`, { kind: 'NOTE', title: 'Gold and ivory', note: 'Warm tones' })).body.data;

    const created = {
      remove: await suggest(c, { proposal: { type: 'REMOVE_ITEM', itemId: chosen.id } }),
      select: await suggest(c, { kind: 'VENDOR', proposal: { type: 'SELECT_ITEM', itemId: saved.id } }),
      budget: await suggest(c, { kind: 'BUDGET', proposal: { type: 'BUDGET', budgetMinor: 50_000_000, currency: 'ETB' } }),
      idea: await suggest(c, { kind: 'INSPIRATION', proposal: { type: 'IDEA', ideaId: idea.id } }),
      entry: await suggest(c, { kind: 'SCHEDULE', proposal: { type: 'SCHEDULE_ENTRY', entry: { title: 'Lunch', kind: 'ACTIVITY', startsAt: '2027-03-20T12:00:00.000Z', itemId: saved.id } } }),
      task: await suggest(c, { kind: 'TASK', proposal: { type: 'TASK', task: { title: 'Taste the menu', dueDate: '2027-03-01' } } }),
    };
    for (const r of Object.values(created)) expect(r.status).toBe(201);
    const subject = (k: keyof typeof created) => suggestionDetailSchema.parse(created[k].body.data).subject;
    expect(subject('remove')).toMatchObject({ title: c.option.name, category: 'FOOD_CATERING' });
    expect(created.select.body.data.price).toMatchObject({ status: 'LISTED', currency: 'ETB', totalMinor: 6_500_000 });
    expect(subject('idea')).toMatchObject({ title: 'Gold and ivory', subtitle: 'Warm tones' });
    expect(subject('task')).toMatchObject({ title: 'Taste the menu', subtitle: 'Due 2027-03-01' });

    for (const r of Object.values(created)) expect((await approve(c, r.body.data)).status).toBe(200);

    const { prisma, ws } = c;
    expect((await prisma.planItem.findUniqueOrThrow({ where: { id: chosen.id } })).deletedAt).not.toBeNull();
    expect((await prisma.planItem.findUniqueOrThrow({ where: { id: saved.id } })).status).toBe('SELECTED');
    expect(await prisma.workspace.findUniqueOrThrow({ where: { id: ws.id } })).toMatchObject({ budgetMinor: 50_000_000, currency: 'ETB' });
    expect((await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).status).toBe('SELECTED');
    expect(await prisma.scheduleEntry.findFirstOrThrow({ where: { workspaceId: ws.id } })).toMatchObject({ title: 'Lunch', itemId: saved.id });
    expect(await prisma.workspaceTask.findMany({ where: { workspaceId: ws.id, suggestedKey: null } })).toEqual([expect.objectContaining({ title: 'Taste the menu' })]);
    expect(await prisma.booking.count()).toBe(0);
  });

  it('WS-SUG-09 proposals must point at things in this workspace, and approval re-checks that they still exist', async () => {
    const c = await setup();
    const chosen = await vendorItem(c, 0, 'SELECTED');
    const missing = '00000000-0000-4000-8000-000000000000';
    expect((await suggest(c, { proposal: { type: 'SELECT_ITEM', itemId: chosen.id } })).status).toBe(400); // already chosen
    expect((await suggest(c, { proposal: { type: 'REMOVE_ITEM', itemId: missing } })).status).toBe(400);
    expect((await suggest(c, { proposal: { type: 'IDEA', ideaId: missing } })).status).toBe(400);
    expect((await suggest(c, { proposal: { type: 'SCHEDULE_ENTRY', entry: { title: 'X', kind: 'ACTIVITY', startsAt: '2027-03-20T10:00:00.000Z', itemId: missing } } })).status).toBe(400);
    expect((await suggest(c, { attachmentIds: [missing] })).status).toBe(400);

    // Someone removes the item while the suggestion waits: approving it now is refused, nothing changes.
    const remove = (await suggest(c, { proposal: { type: 'REMOVE_ITEM', itemId: chosen.id } })).body.data;
    expect((await c.owner.agent.delete(`${itemsUrl(c.ws.id)}/${chosen.id}`).set(withCsrf(c.owner)).send({ version: chosen.version })).status).toBe(204);
    const late = await approve(c, remove);
    expect(late.status).toBe(409);
    expect((await c.prisma.suggestion.findUniqueOrThrow({ where: { id: remove.id } })).status).toBe('PENDING');
  });

  it('WS-SUG-10 the author revises after "changes requested" (back to pending) or withdraws; stale versions are refused', async () => {
    const c = await setup();
    const saved = await vendorItem(c, 1, 'SAVED');
    const s = (await suggest(c, { title: 'Bigger menu', proposal: { type: 'SELECT_ITEM', itemId: saved.id } })).body.data;
    const asked = await post(c.owner, `${WS}/${c.ws.id}/suggestions/${s.id}/decision`, { decision: 'REQUEST_CHANGES', note: 'Say why', version: s.version });
    expect(asked.body.data.status).toBe('CHANGES_REQUESTED');
    const url = `${WS}/${c.ws.id}/suggestions/${s.id}`;
    expect((await patch(c.editor.s, url, { reason: 'Guests', version: s.version })).status).toBe(409);
    const revised = await patch(c.editor.s, url, { title: 'Bigger menu, please', description: 'For 150', reason: 'More guests', proposal: null, version: asked.body.data.version });
    expect(revised.status).toBe(200);
    expect(revised.body.data).toMatchObject({ status: 'PENDING', title: 'Bigger menu, please', description: 'For 150', reason: 'More guests', proposal: null, subject: null });
    expect((await patch(c.admin.s, url, { reason: 'x', version: revised.body.data.version })).status).toBe(403); // only the author

    const withdrawn = await post(c.editor.s, `${url}/withdraw`, { version: revised.body.data.version });
    expect(withdrawn.body.data.status).toBe('WITHDRAWN');
    expect((await post(c.editor.s, `${url}/withdraw`, { version: withdrawn.body.data.version })).status).toBe(409);
    expect((await approve(c, withdrawn.body.data)).status).toBe(409);
    const list = await c.owner.agent.get(`${WS}/${c.ws.id}/suggestions?status=WITHDRAWN`);
    expect(list.body.data.map((x: { id: string }) => x.id)).toEqual([s.id]);
    expect((await c.owner.agent.get(`${WS}/${c.ws.id}/suggestions/00000000-0000-4000-8000-000000000000`)).status).toBe(404);
  });
});

describe('WS-PLAN item changes and their guards', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('WS-PLAN-12 choosing another package re-prices from the listing; custom items edit their own figures; listing details are read-only', async () => {
    const c = await setup();
    const item = await vendorItem(c, 0, 'SELECTED');
    const url = `${itemsUrl(c.ws.id)}/${item.id}`;
    const repriced = await patch(c.owner, url, { vendor: { packageId: c.option.packages[1]!.id }, version: item.version });
    expect(repriced.status).toBe(200);
    expect(repriced.body.data).toMatchObject({ vendor: { packageId: c.option.packages[1]!.id }, price: { status: 'LISTED', totalMinor: 6_500_000 } });
    expect((await patch(c.owner, url, { title: 'Cheaper feast', version: repriced.body.data.version })).status).toBe(400);
    expect((await patch(c.owner, url, { venue: { schedule: null }, version: repriced.body.data.version })).status).toBe(400);

    const custom = (await post(c.owner, itemsUrl(c.ws.id), { source: 'CUSTOM', category: 'DECORATION_SETUP', title: 'Flowers from aunt', status: 'SAVED' })).body.data;
    expect(custom.price).toMatchObject({ status: 'AWAITING' });
    const curl = `${itemsUrl(c.ws.id)}/${custom.id}`;
    expect((await patch(c.owner, curl, { vendor: { packageId: c.option.packages[0]!.id }, version: custom.version })).status).toBe(400);
    const edited = await patch(c.owner, curl, { title: 'Flowers (aunt Saba)', subtitle: 'Roses', amountMinor: 250_000, version: custom.version });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ title: 'Flowers (aunt Saba)', subtitle: 'Roses', price: { status: 'CUSTOM', currency: 'ETB', totalMinor: 250_000 } });
    const activity = await c.prisma.workspaceActivity.findMany({ where: { workspaceId: c.ws.id }, select: { action: true } });
    expect(activity.map((a) => a.action)).toContain('item.selected');
  });

  it('WS-PLAN-13 an unavailable listing cannot be chosen or re-configured, but can be moved back to saved', async () => {
    const c = await setup();
    const saved = await vendorItem(c, 0, 'SAVED');
    const chosen = await vendorItem(c, 1, 'SELECTED');
    await c.prisma.vendor.update({ where: { id: c.vendor.id }, data: { status: 'SUSPENDED' } });
    const plan = planSchema.parse((await c.owner.agent.get(itemsUrl(c.ws.id))).body.data);
    const v = Object.fromEntries(plan.items.map((i) => [i.id, i]));
    expect(v[saved.id]!.listingState).toBe('UNAVAILABLE');
    expect((await patch(c.owner, `${itemsUrl(c.ws.id)}/${saved.id}`, { status: 'SELECTED', version: v[saved.id]!.version })).status).toBe(409);
    expect((await patch(c.owner, `${itemsUrl(c.ws.id)}/${chosen.id}`, { vendor: { packageId: c.option.packages[0]!.id }, version: v[chosen.id]!.version })).status).toBe(409);
    const back = await patch(c.owner, `${itemsUrl(c.ws.id)}/${chosen.id}`, { status: 'SAVED', version: v[chosen.id]!.version });
    expect(back.status).toBe(200);
    expect(back.body.data.status).toBe('SAVED');
    // The owner is told once; the change is filed in My Records.
    expect(await c.prisma.notification.count({ where: { userId: c.ownerUser.id, kind: 'PRICE_CHANGE' } })).toBe(2);
    expect(await c.prisma.workspaceRecord.count({ where: { workspaceId: c.ws.id, kind: 'PRICE_CHANGE' } })).toBe(2);
    await c.owner.agent.get(itemsUrl(c.ws.id));
    expect(await c.prisma.notification.count({ where: { userId: c.ownerUser.id, kind: 'PRICE_CHANGE' } })).toBe(2);
  });

  it('WS-PLAN-14 replace and accept-price refuse what makes no sense; restoring a live item changes nothing', async () => {
    const c = await setup();
    const a = await vendorItem(c, 0, 'SELECTED');
    const b = await vendorItem(c, 1, 'SAVED');
    const other = (await post(c.owner, itemsUrl(c.ws.id), { source: 'CUSTOM', category: 'ENTERTAINMENT', title: 'Cousin’s band', status: 'SAVED' })).body.data;
    const replace = (id: string, replacementId: string, version: number) => post(c.owner, `${itemsUrl(c.ws.id)}/${id}/replace`, { replacementId, version });
    expect((await replace(b.id, a.id, b.version)).status).toBe(409); // b is not chosen
    expect((await replace(a.id, a.id, a.version)).status).toBe(400); // itself
    expect((await replace(a.id, other.id, a.version)).status).toBe(400); // another category
    expect((await post(c.owner, `${itemsUrl(c.ws.id)}/${a.id}/accept-price`, { version: a.version })).status).toBe(409); // nothing changed
    const restored = await post(c.owner, `${itemsUrl(c.ws.id)}/${a.id}/restore`, {});
    expect(restored.status).toBe(200);
    expect(restored.body.data).toMatchObject({ id: a.id, version: a.version, status: 'SELECTED' });
  });
});

describe('WS-CRUD details, duplicate fidelity and role dashboards', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('WS-CRUD-12 the end date cannot precede the start date; a date can be cleared', async () => {
    const c = await setup();
    const url = `${WS}/${c.ws.id}`;
    expect((await patch(c.owner, url, { endDate: '2027-03-19', version: c.ws.version })).status).toBe(400);
    const ok = await patch(c.owner, url, { endDate: '2027-03-22', version: c.ws.version });
    expect(ok.body.data).toMatchObject({ startDate: '2027-03-20', endDate: '2027-03-22' });
    const cleared = await patch(c.owner, url, { startDate: null, endDate: null, version: ok.body.data.version });
    expect(cleared.body.data).toMatchObject({ startDate: null, endDate: null });
  });

  it('WS-CRUD-13 duplicate keeps links inside the copy: subtasks under their copied parent, ideas in their copied collection, schedule linked to copied items', async () => {
    const c = await setup();
    const base = `${WS}/${c.ws.id}`;
    const item = await vendorItem(c, 0, 'SELECTED');
    const parent = (await post(c.owner, `${base}/tasks`, { title: 'Plan the food' })).body.data;
    await post(c.owner, `${base}/tasks`, { title: 'Book a tasting', parentId: parent.id });
    const col = (await post(c.owner, `${base}/collections`, { name: 'Table looks' })).body.data;
    await post(c.owner, `${base}/ideas`, { kind: 'NOTE', note: 'Low centrepieces', collectionId: col.id });
    await post(c.owner, `${base}/schedule`, { title: 'Dinner', kind: 'ACTIVITY', startsAt: '2027-03-20T18:00:00.000Z', itemId: item.id });

    const copy = await post(c.owner, `${base}/duplicate`, {});
    expect(copy.status).toBe(201);
    const id = copy.body.data.id as string;
    const tasks = await c.prisma.workspaceTask.findMany({ where: { workspaceId: id } });
    const copiedParent = tasks.find((t) => t.title === 'Plan the food')!;
    expect(tasks.find((t) => t.title === 'Book a tasting')!.parentId).toBe(copiedParent.id);
    const copiedCol = await c.prisma.ideaCollection.findFirstOrThrow({ where: { workspaceId: id } });
    expect(copiedCol.id).not.toBe(col.id);
    expect((await c.prisma.idea.findFirstOrThrow({ where: { workspaceId: id } })).collectionId).toBe(copiedCol.id);
    const copiedItem = await c.prisma.planItem.findFirstOrThrow({ where: { workspaceId: id } });
    expect((await c.prisma.scheduleEntry.findFirstOrThrow({ where: { workspaceId: id } })).itemId).toBe(copiedItem.id);
    expect(copiedItem.id).not.toBe(item.id);
  });

  it('WS-CRUD-15 an event that is deleted while My Events is being read is left out; the page still opens', async () => {
    const c = await setup();
    const other = (await post(c.owner, WS, { name: 'Selam turns 30', eventType: 'BIRTHDAY' })).body.data as { id: string };
    const read = c.prisma.workspaceMember.findMany.bind(c.prisma.workspaceMember);
    const spy = vi.spyOn(c.prisma.workspaceMember, 'findMany').mockImplementationOnce(((args: Parameters<typeof read>[0]) =>
      read(args).then(async (rows) => {
        await c.prisma.workspace.delete({ where: { id: other.id } });
        return rows;
      })) as unknown as typeof read);
    const res = await c.owner.agent.get(WS);
    spy.mockRestore();
    expect(res.status).toBe(200);
    expect(res.body.data.map((w: { name: string }) => w.name)).toEqual(['Hanna & Dawit']);
  });

  it('WS-OVR-02 the dashboard is personal: helpers get helper steps and only their own tasks; owners are prompted about waiting suggestions and listing changes', async () => {
    const c = await setup();
    const base = `${WS}/${c.ws.id}`;
    await post(c.owner, `${base}/tasks`, { title: 'Edna’s task', assigneeId: c.editor.user.id, dueDate: '2027-02-10' });
    await post(c.owner, `${base}/tasks`, { title: 'Owner’s task', dueDate: '2027-02-09' });
    await vendorItem(c, 0, 'SELECTED');
    await suggest(c, { title: 'Live music' });
    await c.prisma.vendor.update({ where: { id: c.vendor.id }, data: { status: 'SUSPENDED' } });

    const mine = workspaceOverviewSchema.parse((await c.editor.s.agent.get(`${base}/overview`)).body.data);
    expect(mine.dueTasks.map((t) => t.title)).toEqual(['Edna’s task']);
    expect(mine.nextSteps.map((s) => s.key)).toEqual(expect.arrayContaining(['suggest', 'ideas', 'tasks']));

    const viewer = workspaceOverviewSchema.parse((await c.viewer.s.agent.get(`${base}/overview`)).body.data);
    expect(viewer.nextSteps.map((s) => s.key)).not.toContain('suggest');

    const owner = workspaceOverviewSchema.parse((await c.owner.agent.get(`${base}/overview`)).body.data);
    expect(owner.dueTasks.map((t) => t.title)).toEqual(['Owner’s task', 'Edna’s task']);
    expect(owner.priceAlerts).toBe(1);
    expect(owner.nextSteps.map((s) => s.key)).toEqual(expect.arrayContaining(['prices', 'suggestions']));
    expect(owner.nextSteps.find((s) => s.key === 'suggestions')!.title).toBe('Review 1 suggestion');
    expect(owner.nextSteps.length).toBeLessThanOrEqual(4);
  });
});
