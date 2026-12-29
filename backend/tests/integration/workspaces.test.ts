import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { workspaceCardSchema, workspaceOverviewSchema, workspaceSchema } from '@event-platform/shared';
import { createUser, loginAs, withCsrf } from '../helpers/factories.js';
import { createTestApp } from '../helpers/test-app.js';
import { WS, createWorkspace, workspaceWithTeam } from '../helpers/workspace-factory.js';

async function signedIn() {
  const ctx = createTestApp();
  const user = await createUser(ctx.prisma, { displayName: 'Liya' });
  const s = await loginAs(ctx.app, user.email);
  return { ...ctx, user, s };
}

describe('WS-CRUD creating and managing workspaces', () => {
  it('WS-CRUD-01 only a name and an event type are required; the creator is the owner', async () => {
    const { s, prisma, user } = await signedIn();
    const res = await s.agent.post(WS).set(withCsrf(s)).send({ name: 'Sara turns 30', eventType: 'BIRTHDAY' });
    expect(res.status).toBe(201);
    const ws = workspaceSchema.parse(res.body.data);
    expect(ws).toMatchObject({
      name: 'Sara turns 30',
      eventType: 'BIRTHDAY',
      locationKind: 'UNDECIDED',
      startDate: null,
      guestEstimate: null,
      budgetMinor: null,
      currency: 'ETB',
      role: 'OWNER',
      status: 'ACTIVE',
      version: 1,
      owner: { id: user.id, displayName: 'Liya' },
    });
    expect(ws.actions).toContain('suggestions:decide');
    expect(await prisma.workspaceMember.findMany({ where: { workspaceId: ws.id } })).toEqual([
      expect.objectContaining({ userId: user.id, role: 'OWNER' }),
    ]);
  });

  it('WS-CRUD-02 accepts every optional detail, including "other place" without naming it', async () => {
    const { s } = await signedIn();
    const ws = await createWorkspace(s, {
      eventType: 'TRIP',
      name: 'Lalibela trip',
      locationKind: 'OTHER',
      startDate: '2027-04-01',
      endDate: '2027-04-04',
      guestEstimate: 6,
      budgetMinor: 15_000_000,
      currency: 'ETB',
    });
    expect(ws).toMatchObject({ locationKind: 'OTHER', locationNote: null, startDate: '2027-04-01', endDate: '2027-04-04', guestEstimate: 6, budgetMinor: 15_000_000 });
  });

  it('WS-CRUD-14 each card says when this person last planned the event; two events never share selections', async () => {
    const { s } = await signedIn();
    const [first, second] = [await createWorkspace(s, { name: 'First' }), await createWorkspace(s, { name: 'Second' })];
    const item = { source: 'CUSTOM', category: 'DECORATION_SETUP', title: 'Paper lanterns', amountMinor: 120_000, status: 'SELECTED' };
    const added = await s.agent.post(`${WS}/${first.id}/items`).set(withCsrf(s)).send(item);
    expect(added.status).toBe(201);
    const cards = workspaceCardSchema.array().parse((await s.agent.get(WS)).body.data);
    const at = (id: string) => Date.parse(cards.find((c) => c.id === id)!.lastPlannedAt!);
    expect(at(first.id)).toBeGreaterThan(at(second.id));

    const plan = async (id: string) => (await s.agent.get(`${WS}/${id}/items`)).body.data;
    expect((await plan(first.id)).budget.selected[0]).toMatchObject({ currency: 'ETB', totalMinor: 120_000 });
    expect(await plan(second.id)).toMatchObject({ items: [], budget: { selected: [], awaitingCount: 0 } });
    // An item of one event cannot be changed through another.
    expect((await s.agent.patch(`${WS}/${second.id}/items/${added.body.data.id}`).set(withCsrf(s)).send({ version: 1, status: 'SAVED' })).status).toBe(404);
    // Maybe leaves the total.
    expect((await s.agent.patch(`${WS}/${first.id}/items/${added.body.data.id}`).set(withCsrf(s)).send({ version: added.body.data.version, status: 'SAVED' })).status).toBe(200);
    expect((await plan(first.id)).budget).toMatchObject({ selected: [], saved: { count: 1 } });
  });

  it('WS-CRUD-03 validates input and refuses unknown fields', async () => {
    const { s } = await signedIn();
    for (const body of [
      { eventType: 'WEDDING' },
      { name: 'x', eventType: 'DESTINATION' },
      { name: 'x', eventType: 'WEDDING', locationKind: 'DESTINATION' },
      { name: 'x', eventType: 'WEDDING', startDate: '2027-04-02', endDate: '2027-04-01' },
      { name: 'x', eventType: 'WEDDING', ownerId: crypto.randomUUID() },
      { name: 'x', eventType: 'WEDDING', coverImage: 'https://evil.example/x.jpg' },
    ]) {
      expect((await s.agent.post(WS).set(withCsrf(s)).send(body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it('WS-CRUD-04 requires sign-in and CSRF', async () => {
    const { app, s } = await signedIn();
    expect((await request(app).get(WS)).status).toBe(401);
    expect((await s.agent.post(WS).send({ name: 'x', eventType: 'WEDDING' })).status).toBe(403);
  });

  it('WS-CRUD-05 lists my workspaces as cards (owned and shared), newest first, never others’', async () => {
    const { app, prisma, s } = await signedIn();
    const a = await createWorkspace(s, { name: 'A' });
    const b = await createWorkspace(s, { name: 'B', eventType: 'CORPORATE' });
    const other = await loginAs(app, (await createUser(prisma)).email);
    await createWorkspace(other, { name: 'Not mine' });
    const res = await s.agent.get(WS);
    expect(res.status).toBe(200);
    const cards = res.body.data.map((c: unknown) => workspaceCardSchema.parse(c));
    expect(cards.map((c: { name: string }) => c.name)).toEqual(['B', 'A']);
    expect(cards[0]).toMatchObject({ progress: { done: 0, total: 6 }, preview: [], selectedCount: 0, memberCount: 1 });
    expect(cards.map((c: { id: string }) => c.id)).toEqual([b.id, a.id]);
  });

  it('WS-CRUD-06 non-members get 404 for every workspace route (no existence oracle)', async () => {
    const { app, prisma } = createTestApp();
    const team = await workspaceWithTeam(app, prisma);
    const o = team.outsider;
    expect((await o.agent.get(`${WS}/${team.ws.id}`)).status).toBe(404);
    expect((await o.agent.get(`${WS}/${team.ws.id}/overview`)).status).toBe(404);
    expect((await o.agent.patch(`${WS}/${team.ws.id}`).set(withCsrf(o)).send({ name: 'x', version: 1 })).status).toBe(404);
    expect((await o.agent.delete(`${WS}/${team.ws.id}`).set(withCsrf(o)).send({ version: 1 })).status).toBe(404);
    expect((await o.agent.get(`${WS}/${crypto.randomUUID()}`)).status).toBe(404);
    expect((await o.agent.get(`${WS}/not-a-uuid`)).status).toBe(400);
  });

  it('WS-CRUD-07 only the owner edits details; updates are versioned (409 on a stale version)', async () => {
    const { app, prisma } = createTestApp();
    const { ws, owner, admin, editor, viewer } = await workspaceWithTeam(app, prisma);
    for (const m of [admin, editor, viewer]) {
      expect((await m.s.agent.patch(`${WS}/${ws.id}`).set(withCsrf(m.s)).send({ name: 'Hijack', version: 1 })).status).toBe(403);
    }
    const ok = await owner.agent.patch(`${WS}/${ws.id}`).set(withCsrf(owner)).send({ name: 'Renamed', guestEstimate: 120, version: 1 });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ name: 'Renamed', guestEstimate: 120, version: 2 });
    const stale = await owner.agent.patch(`${WS}/${ws.id}`).set(withCsrf(owner)).send({ name: 'Stale', version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    const cleared = await owner.agent.patch(`${WS}/${ws.id}`).set(withCsrf(owner)).send({ guestEstimate: null, version: 2 });
    expect(cleared.body.data.guestEstimate).toBeNull();
  });

  it('WS-CRUD-08 concurrent edits with the same version: exactly one wins', async () => {
    const { s } = await signedIn();
    const ws = await createWorkspace(s);
    const results = await Promise.all(
      ['One', 'Two', 'Three', 'Four'].map((name) => s.agent.patch(`${WS}/${ws.id}`).set(withCsrf(s)).send({ name, version: 1 })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
    expect((await s.agent.get(`${WS}/${ws.id}`)).body.data.version).toBe(2);
  });

  it('WS-CRUD-09 archive makes a workspace read-only and moves it to the archived list; restore brings it back', async () => {
    const { s } = await signedIn();
    const ws = await createWorkspace(s);
    const archived = await s.agent.post(`${WS}/${ws.id}/archive`).set(withCsrf(s)).send({ version: 1 });
    expect(archived.status).toBe(200);
    expect(archived.body.data.status).toBe('ARCHIVED');
    expect((await s.agent.get(WS)).body.data).toHaveLength(0);
    expect((await s.agent.get(`${WS}?status=ARCHIVED`)).body.data).toHaveLength(1);
    const edit = await s.agent.patch(`${WS}/${ws.id}`).set(withCsrf(s)).send({ name: 'x', version: 2 });
    expect(edit.status).toBe(409);
    expect(edit.body.error.code).toBe('INVALID_STATE_TRANSITION');
    const task = await s.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(s)).send({ title: 'x' });
    expect(task.status).toBe(409);
    const restored = await s.agent.post(`${WS}/${ws.id}/restore`).set(withCsrf(s)).send({ version: 2 });
    expect(restored.body.data).toMatchObject({ status: 'ACTIVE', version: 3 });
  });

  it('WS-CRUD-10 duplicate copies the plan, schedule, tasks and guests into a new workspace I own', async () => {
    const { s, prisma } = await signedIn();
    const ws = await createWorkspace(s, { startDate: '2027-06-01' });
    await s.agent.post(`${WS}/${ws.id}/items`).set(withCsrf(s)).send({ source: 'CUSTOM', category: 'FOOD_CATERING', title: 'Family cooks', amountMinor: 500_000, status: 'SELECTED' });
    await s.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(s)).send({ title: 'Call the band' });
    await s.agent.post(`${WS}/${ws.id}/guests`).set(withCsrf(s)).send({ name: 'Abebe', rsvp: 'ATTENDING' });
    await s.agent.post(`${WS}/${ws.id}/schedule`).set(withCsrf(s)).send({ title: 'Ceremony', kind: 'ACTIVITY', startsAt: '2027-06-01T08:00:00.000Z' });
    const copy = await s.agent.post(`${WS}/${ws.id}/duplicate`).set(withCsrf(s)).send({});
    expect(copy.status).toBe(201);
    expect(copy.body.data).toMatchObject({ name: 'Copy of Our wedding', role: 'OWNER', startDate: '2027-06-01' });
    const id = copy.body.data.id as string;
    expect(await prisma.planItem.count({ where: { workspaceId: id } })).toBe(1);
    expect(await prisma.workspaceTask.count({ where: { workspaceId: id, suggestedKey: null } })).toBe(1); // next to the checklist (CHK-API-14)
    expect(await prisma.scheduleEntry.count({ where: { workspaceId: id } })).toBe(1);
    const guest = await prisma.guest.findFirstOrThrow({ where: { workspaceId: id } });
    expect(guest).toMatchObject({ name: 'Abebe', rsvp: 'PENDING' });
  });

  it('WS-CRUD-11 only the owner deletes; deleting removes everything in it', async () => {
    const { app, prisma } = createTestApp();
    const { ws, owner, admin } = await workspaceWithTeam(app, prisma);
    expect((await admin.s.agent.delete(`${WS}/${ws.id}`).set(withCsrf(admin.s)).send({ version: 1 })).status).toBe(403);
    expect((await owner.agent.delete(`${WS}/${ws.id}`).set(withCsrf(owner)).send({ version: 1 })).status).toBe(204);
    expect(await prisma.workspace.count()).toBe(0);
    expect(await prisma.workspaceMember.count()).toBe(0);
  });

  it('WS-OVR-01 the overview gathers the dashboard in one response, without empty counters', async () => {
    const { s } = await signedIn();
    const ws = await createWorkspace(s);
    const res = await s.agent.get(`${WS}/${ws.id}/overview`);
    expect(res.status).toBe(200);
    const o = workspaceOverviewSchema.parse(res.body.data);
    expect(o.selected).toEqual([]);
    expect(o.budget.selected).toEqual([]);
    expect(o.nextSteps.map((n) => n.key)).toEqual(expect.arrayContaining(['date', 'place']));
    expect(o.nextSteps.length).toBeLessThanOrEqual(4);
  });
});
