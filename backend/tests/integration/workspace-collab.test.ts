import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createdInvitationSchema, notificationListSchema, suggestionDetailSchema } from '@event-platform/shared';
import { createUser, loginAs, withCsrf } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { createVendor, createVendorOrganization } from '../helpers/vendor-factory.js';
import { WS, workspaceWithTeam } from '../helpers/workspace-factory.js';

const clock = controllableClock(new Date('2027-02-01T00:00:00Z'));

async function setup() {
  const ctx = createTestApp({ clock });
  const team = await workspaceWithTeam(ctx.app, ctx.prisma, { name: 'Hanna & Dawit', startDate: '2027-03-20' });
  return { ...ctx, ...team };
}

const tokenOf = (link: string) => link.split('/invite/')[1]!;

describe('WS-INV invitations', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('WS-INV-01 a link invitation admits one person once; the token is stored only as a hash', async () => {
    const { app, prisma, ws, owner } = await setup();
    const res = await owner.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(owner)).send({ channel: 'LINK', role: 'EDITOR' });
    expect(res.status).toBe(201);
    const inv = createdInvitationSchema.parse(res.body.data);
    const token = tokenOf(inv.link);
    expect(inv.link).toMatch(/^http:\/\/localhost:3000\/invite\/[A-Za-z0-9_-]{43}$/);
    const stored = await prisma.workspaceInvitation.findUniqueOrThrow({ where: { id: inv.id } });
    expect(stored.tokenHash).not.toContain(token);
    const preview = await request(app).get(`/api/v1/invitations/${token}`);
    expect(preview.body.data).toMatchObject({ workspaceName: 'Hanna & Dawit', role: 'EDITOR', invitedBy: 'Olivia Owner' });
    const [a, b] = await Promise.all([createUser(prisma), createUser(prisma)]);
    const [sa, sb] = await Promise.all([loginAs(app, a.email), loginAs(app, b.email)]);
    const results = await Promise.all([sa, sb].map((s) => s.agent.post('/api/v1/invitations/accept').set(withCsrf(s)).send({ token })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await prisma.workspaceMember.count({ where: { workspaceId: ws.id, role: 'EDITOR' } })).toBe(2); // the team’s editor + one newcomer
  });

  it('WS-INV-02 expired and revoked invitations cannot be used', async () => {
    const { app, prisma, ws, owner } = await setup();
    const a = (await owner.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(owner)).send({ channel: 'LINK', role: 'VIEWER' })).body.data;
    const b = (await owner.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(owner)).send({ channel: 'LINK', role: 'VIEWER' })).body.data;
    expect((await owner.agent.delete(`${WS}/${ws.id}/invitations/${b.id}`).set(withCsrf(owner)).send({})).status).toBe(204);
    clock.advance(15 * 86_400_000);
    const s = await loginAs(app, (await createUser(prisma)).email);
    for (const inv of [a, b]) {
      expect((await s.agent.post('/api/v1/invitations/accept').set(withCsrf(s)).send({ token: tokenOf(inv.link) })).status).toBe(400);
    }
    expect((await request(app).get(`/api/v1/invitations/${'x'.repeat(43)}`)).status).toBe(400);
  });

  it('WS-INV-03 account invitations: only that account accepts; the reply never reveals whether an email has an account', async () => {
    const { app, prisma, ws, owner } = await setup();
    const friend = await createUser(prisma, { email: 'friend@example.com' });
    const known = await owner.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(owner)).send({ channel: 'ACCOUNT', email: 'Friend@Example.com', role: 'ADMIN' });
    const unknown = await owner.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(owner)).send({ channel: 'ACCOUNT', email: 'nobody@example.com', role: 'ADMIN' });
    expect(known.status).toBe(201);
    expect(unknown.status).toBe(201);
    expect(Object.keys(known.body.data).sort()).toEqual(Object.keys(unknown.body.data).sort());
    const stranger = await loginAs(app, (await createUser(prisma)).email);
    expect((await stranger.agent.post('/api/v1/invitations/accept').set(withCsrf(stranger)).send({ token: tokenOf(known.body.data.link) })).status).toBe(400);
    const f = await loginAs(app, friend.email);
    const mine = await f.agent.get('/api/v1/me/invitations');
    expect(mine.body.data).toEqual([expect.objectContaining({ workspaceId: ws.id, role: 'ADMIN', invitedBy: 'Olivia Owner' })]);
    expect((await f.agent.post('/api/v1/invitations/accept').set(withCsrf(f)).send({ invitationId: known.body.data.id })).body.data).toEqual({ workspaceId: ws.id });
    expect((await f.agent.get(`${WS}/${ws.id}`)).body.data.role).toBe('ADMIN');
  });

  it('WS-INV-03b an account that has not confirmed the address learns nothing of the invitation and cannot use it; once confirmed it can', async () => {
    const { app, prisma, ws, owner } = await setup();
    const claimed = await createUser(prisma, { email: 'claimed@example.com', verified: false });
    const inv = (await owner.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(owner)).send({ channel: 'ACCOUNT', email: 'claimed@example.com', role: 'EDITOR' })).body.data;
    const c = await loginAs(app, claimed.email);
    const accept = (body: object) => c.agent.post('/api/v1/invitations/accept').set(withCsrf(c)).send(body);
    expect((await c.agent.get('/api/v1/me/invitations')).body.data).toEqual([]);
    expect(await prisma.notification.count({ where: { userId: claimed.id } })).toBe(0);
    for (const body of [{ invitationId: inv.id }, { token: tokenOf(inv.link) }]) {
      const res = await accept(body);
      expect([res.status, res.body.error.code]).toEqual([403, 'EMAIL_NOT_VERIFIED']);
    }
    expect((await c.agent.get(`${WS}/${ws.id}`)).status).toBe(404);

    await prisma.user.update({ where: { id: claimed.id }, data: { emailVerifiedAt: new Date() } });
    expect((await c.agent.get('/api/v1/me/invitations')).body.data).toHaveLength(1);
    expect((await accept({ invitationId: inv.id })).body.data).toEqual({ workspaceId: ws.id });
  });

  it('WS-INV-04 phone invitations record the number and return a link (no SMS is sent)', async () => {
    const { ws, owner } = await setup();
    const res = await owner.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(owner)).send({ channel: 'PHONE', phone: '+251 911 22 33 44', role: 'VIEWER' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ channel: 'PHONE', target: '+251911223344', status: 'PENDING' });
    expect(res.body.data.link).toContain('/invite/');
  });

  it('WS-INV-05 admins invite editors and viewers but not admins; editors and viewers cannot invite', async () => {
    const { ws, admin, editor, viewer } = await setup();
    expect((await admin.s.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(admin.s)).send({ channel: 'LINK', role: 'ADMIN' })).status).toBe(403);
    expect((await admin.s.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(admin.s)).send({ channel: 'LINK', role: 'EDITOR' })).status).toBe(201);
    for (const m of [editor, viewer]) {
      expect((await m.s.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(m.s)).send({ channel: 'LINK', role: 'VIEWER' })).status).toBe(403);
    }
    expect((await admin.s.agent.post(`${WS}/${ws.id}/invitations`).set(withCsrf(admin.s)).send({ channel: 'LINK', role: 'OWNER' })).status).toBe(400);
  });

  it('WS-INV-06 only the owner changes roles or removes people; removal revokes access immediately; members may leave', async () => {
    const { ws, owner, ownerUser, admin, editor, viewer } = await setup();
    expect((await admin.s.agent.patch(`${WS}/${ws.id}/members/${editor.user.id}`).set(withCsrf(admin.s)).send({ role: 'ADMIN' })).status).toBe(403);
    expect((await owner.agent.patch(`${WS}/${ws.id}/members/${ownerUser.id}`).set(withCsrf(owner)).send({ role: 'VIEWER' })).status).toBe(409);
    expect((await owner.agent.patch(`${WS}/${ws.id}/members/${editor.user.id}`).set(withCsrf(owner)).send({ role: 'ADMIN' })).status).toBe(200);
    expect((await editor.s.agent.get(`${WS}/${ws.id}`)).body.data.role).toBe('ADMIN');
    expect((await owner.agent.delete(`${WS}/${ws.id}/members/${admin.user.id}`).set(withCsrf(owner)).send({})).status).toBe(204);
    expect((await admin.s.agent.get(`${WS}/${ws.id}`)).status).toBe(404);
    expect((await viewer.s.agent.post(`${WS}/${ws.id}/leave`).set(withCsrf(viewer.s)).send({})).status).toBe(204);
    expect((await owner.agent.post(`${WS}/${ws.id}/leave`).set(withCsrf(owner)).send({})).status).toBe(409);
  });
});

describe('WS-SUG suggestions inbox — the owner decides', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  async function withVendor() {
    const ctx = await setup();
    const org = await createVendorOrganization(ctx.prisma);
    const vendor = await createVendor(ctx.prisma, org.id, { name: 'Ride Co', category: 'TRANSPORTATION', prices: [1_200_000, 2_000_000] });
    const option = await ctx.prisma.vendorService.findFirstOrThrow({ where: { vendorId: vendor.id }, include: { packages: { orderBy: { position: 'asc' } } } });
    return { ...ctx, vendor, option };
  }

  it('WS-SUG-01 an editor suggests an exact vendor option; the server records its listed price; the owner is notified', async () => {
    const { ws, editor, vendor, option, prisma, ownerUser } = await withVendor();
    const res = await editor.s.agent
      .post(`${WS}/${ws.id}/suggestions`)
      .set(withCsrf(editor.s))
      .send({
        kind: 'TRANSPORT',
        title: 'Classic car for the couple',
        reason: 'Fits the vintage theme',
        proposal: { type: 'ADD_ITEM', item: { source: 'VENDOR_OPTION', vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[1]!.id } },
      });
    expect(res.status).toBe(201);
    const s = suggestionDetailSchema.parse(res.body.data);
    expect(s).toMatchObject({ status: 'PENDING', author: { displayName: 'Edna Editor' }, price: { status: 'LISTED', currency: 'ETB', totalMinor: 2_000_000 }, subject: { title: option.name, category: 'TRANSPORTATION' } });
    expect(s.history.map((h) => h.kind)).toEqual(['CREATED']);
    expect(await prisma.planItem.count({ where: { workspaceId: ws.id } })).toBe(0); // separate until approved
    expect(await prisma.notification.count({ where: { userId: ownerUser.id, kind: 'SUGGESTION' } })).toBe(1);
  });

  it('WS-SUG-02 only the owner decides: admins, editors and viewers cannot approve; viewers cannot suggest', async () => {
    const { ws, owner, admin, editor, viewer } = await withVendor();
    const s = (await editor.s.agent.post(`${WS}/${ws.id}/suggestions`).set(withCsrf(editor.s)).send({ kind: 'GENERAL', title: 'Live band' })).body.data;
    for (const m of [admin, editor, viewer]) {
      expect((await m.s.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/decision`).set(withCsrf(m.s)).send({ decision: 'APPROVE', version: s.version })).status).toBe(403);
    }
    expect((await viewer.s.agent.post(`${WS}/${ws.id}/suggestions`).set(withCsrf(viewer.s)).send({ kind: 'GENERAL', title: 'x' })).status).toBe(403);
    const approved = await owner.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/decision`).set(withCsrf(owner)).send({ decision: 'APPROVE', note: 'Yes!', version: s.version });
    expect(approved.status).toBe(200);
    expect(approved.body.data).toMatchObject({ status: 'APPROVED', decidedBy: { displayName: 'Olivia Owner' }, decisionNote: 'Yes!' });
  });

  it('WS-SUG-03 approval transfers the proposal into the official plan and never creates a booking or payment', async () => {
    const { ws, owner, editor, vendor, option, prisma, editor: { user } } = await withVendor();
    const s = (
      await editor.s.agent
        .post(`${WS}/${ws.id}/suggestions`)
        .set(withCsrf(editor.s))
        .send({ kind: 'TRANSPORT', title: 'Car', proposal: { type: 'ADD_ITEM', item: { source: 'VENDOR_OPTION', vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id, status: 'SELECTED' } } })
    ).body.data;
    const res = await owner.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/decision`).set(withCsrf(owner)).send({ decision: 'APPROVE', version: s.version });
    expect(res.status).toBe(200);
    expect(res.body.data.appliedRef).toMatchObject({ type: 'PLAN_ITEM' });
    const item = await prisma.planItem.findUniqueOrThrow({ where: { id: res.body.data.appliedRef.id } });
    expect(item).toMatchObject({ status: 'SELECTED', priceTotalMinor: 1_200_000, addedById: user.id, bookingId: null });
    expect(await prisma.booking.count()).toBe(0);
    expect(await prisma.bookingRequest.count()).toBe(0);
    expect(await prisma.notification.count({ where: { userId: user.id, kind: 'DECISION' } })).toBe(1);
    expect((await owner.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/decision`).set(withCsrf(owner)).send({ decision: 'DECLINE', version: res.body.data.version })).status).toBe(409);

    // A proposal to save an alternative (the default) lands saved, exactly as the owner was shown — not chosen.
    const alt = (
      await editor.s.agent
        .post(`${WS}/${ws.id}/suggestions`)
        .set(withCsrf(editor.s))
        .send({ kind: 'TRANSPORT', title: 'Another car', proposal: { type: 'ADD_ITEM', item: { source: 'VENDOR_OPTION', vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[1]!.id } } })
    ).body.data;
    const altRes = await owner.agent.post(`${WS}/${ws.id}/suggestions/${alt.id}/decision`).set(withCsrf(owner)).send({ decision: 'APPROVE', version: alt.version });
    expect(altRes.status).toBe(200);
    expect((await prisma.planItem.findUniqueOrThrow({ where: { id: altRes.body.data.appliedRef.id } })).status).toBe('SAVED');
    expect(await prisma.booking.count()).toBe(0);
  });

  it('WS-SUG-04 if the listed price moved since suggesting, approval stops with PRICE_CHANGED and shows the new price', async () => {
    const { ws, owner, editor, vendor, option, prisma } = await withVendor();
    const s = (
      await editor.s.agent
        .post(`${WS}/${ws.id}/suggestions`)
        .set(withCsrf(editor.s))
        .send({ kind: 'TRANSPORT', title: 'Car', proposal: { type: 'ADD_ITEM', item: { source: 'VENDOR_OPTION', vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id } } })
    ).body.data;
    await prisma.vendorPackage.update({ where: { id: option.packages[0]!.id }, data: { priceMinor: 1_350_000 } });
    const stopped = await owner.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/decision`).set(withCsrf(owner)).send({ decision: 'APPROVE', version: s.version });
    expect(stopped.status).toBe(409);
    expect(stopped.body.error.code).toBe('PRICE_CHANGED');
    const fresh = (await owner.agent.get(`${WS}/${ws.id}/suggestions/${s.id}`)).body.data;
    expect(fresh).toMatchObject({ status: 'PENDING', price: { totalMinor: 1_350_000 } });
    expect(await prisma.planItem.count({ where: { workspaceId: ws.id } })).toBe(0);
    const ok = await owner.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/decision`).set(withCsrf(owner)).send({ decision: 'APPROVE', version: fresh.version });
    expect(ok.status).toBe(200);
  });

  it('WS-SUG-05 request changes → author revises → pending again; withdraw is the author’s alone; history records each step', async () => {
    const { ws, owner, admin, editor } = await withVendor();
    const s = (await editor.s.agent.post(`${WS}/${ws.id}/suggestions`).set(withCsrf(editor.s)).send({ kind: 'BUDGET', title: 'Raise the budget', proposal: { type: 'BUDGET', budgetMinor: 50_000_000, currency: 'ETB' } })).body.data;
    const asked = await owner.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/decision`).set(withCsrf(owner)).send({ decision: 'REQUEST_CHANGES', note: 'A bit lower?', version: 1 });
    expect(asked.body.data.status).toBe('CHANGES_REQUESTED');
    expect((await admin.s.agent.patch(`${WS}/${ws.id}/suggestions/${s.id}`).set(withCsrf(admin.s)).send({ title: 'x', version: 2 })).status).toBe(403);
    const revised = await editor.s.agent.patch(`${WS}/${ws.id}/suggestions/${s.id}`).set(withCsrf(editor.s)).send({ proposal: { type: 'BUDGET', budgetMinor: 40_000_000, currency: 'ETB' }, version: 2 });
    expect(revised.body.data).toMatchObject({ status: 'PENDING', price: { totalMinor: 40_000_000 } });
    expect((await admin.s.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/withdraw`).set(withCsrf(admin.s)).send({ version: 3 })).status).toBe(403);
    const withdrawn = await editor.s.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/withdraw`).set(withCsrf(editor.s)).send({ version: 3 });
    expect(withdrawn.body.data.status).toBe('WITHDRAWN');
    expect(withdrawn.body.data.history.map((h: { kind: string }) => h.kind)).toEqual(['CREATED', 'CHANGES_REQUESTED', 'REVISED', 'WITHDRAWN']);
  });

  it('WS-SUG-06 discussion: members comment and the others are notified; viewers cannot comment', async () => {
    const { ws, owner, ownerUser, admin, editor, viewer, prisma } = await withVendor();
    const s = (await editor.s.agent.post(`${WS}/${ws.id}/suggestions`).set(withCsrf(editor.s)).send({ kind: 'ACTIVITY', title: 'Coffee ceremony' })).body.data;
    expect((await admin.s.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/comments`).set(withCsrf(admin.s)).send({ body: 'Love it' })).status).toBe(201);
    expect((await viewer.s.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/comments`).set(withCsrf(viewer.s)).send({ body: 'Me too' })).status).toBe(403);
    const res = await owner.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/comments`).set(withCsrf(owner)).send({ body: 'Who would host it?' });
    expect(res.body.data.comments.map((c: { body: string }) => c.body)).toEqual(['Love it', 'Who would host it?']);
    expect(await prisma.notification.count({ where: { userId: editor.user.id, kind: 'COMMENT' } })).toBe(2);
    expect(await prisma.notification.count({ where: { userId: admin.user.id, kind: 'COMMENT' } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: ownerUser.id, kind: 'COMMENT' } })).toBe(1);
  });

  it('WS-SUG-07 approving a schedule, task or saved-item proposal applies exactly that', async () => {
    const { ws, owner, admin, editor, vendor, option, prisma } = await withVendor();
    const saved = (await admin.s.agent.post(`${WS}/${ws.id}/items`).set(withCsrf(admin.s)).send({ source: 'VENDOR_OPTION', vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0]!.id, status: 'SAVED' })).body.data;
    const proposals = [
      { kind: 'VENDOR', title: 'Choose the saved car', proposal: { type: 'SELECT_ITEM', itemId: saved.id } },
      { kind: 'SCHEDULE', title: 'Arrival', proposal: { type: 'SCHEDULE_ENTRY', entry: { title: 'Car arrives', kind: 'VENDOR_ARRIVAL', startsAt: '2027-03-20T08:00:00.000Z' } } },
      { kind: 'TASK', title: 'Confirm route', proposal: { type: 'TASK', task: { title: 'Confirm the route', assigneeId: editor.user.id } } },
    ];
    for (const p of proposals) {
      const s = (await admin.s.agent.post(`${WS}/${ws.id}/suggestions`).set(withCsrf(admin.s)).send(p)).body.data;
      expect((await owner.agent.post(`${WS}/${ws.id}/suggestions/${s.id}/decision`).set(withCsrf(owner)).send({ decision: 'APPROVE', version: s.version })).status).toBe(200);
    }
    expect((await prisma.planItem.findUniqueOrThrow({ where: { id: saved.id } })).status).toBe('SELECTED');
    expect(await prisma.scheduleEntry.count({ where: { workspaceId: ws.id, kind: 'VENDOR_ARRIVAL' } })).toBe(1);
    expect(await prisma.workspaceTask.count({ where: { workspaceId: ws.id, assigneeId: editor.user.id } })).toBe(1);
  });
});

describe('WS-NOT notifications', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('WS-NOT-01 lists, marks read, and respects preferences', async () => {
    const { ws, owner, editor } = await setup();
    await editor.s.agent.post(`${WS}/${ws.id}/suggestions`).set(withCsrf(editor.s)).send({ kind: 'GENERAL', title: 'One' });
    const list = notificationListSchema.parse((await owner.agent.get('/api/v1/me/notifications')).body.data);
    expect(list.unread).toBe(1);
    expect(list.notifications[0]).toMatchObject({ kind: 'SUGGESTION', href: expect.stringContaining(`/my-events/${ws.id}/people`) });
    expect((await owner.agent.post(`/api/v1/me/notifications/${list.notifications[0]!.id}/read`).set(withCsrf(owner)).send({})).status).toBe(204);
    expect((await owner.agent.get('/api/v1/me/notifications')).body.data.unread).toBe(0);
    const prefs = await owner.agent.put('/api/v1/me/notification-preferences').set(withCsrf(owner)).send({ SUGGESTION: false });
    expect(prefs.body.data).toMatchObject({ SUGGESTION: false, COMMENT: true });
    await editor.s.agent.post(`${WS}/${ws.id}/suggestions`).set(withCsrf(editor.s)).send({ kind: 'GENERAL', title: 'Two' });
    expect((await owner.agent.get('/api/v1/me/notifications')).body.data.unread).toBe(0);
  });

  it('WS-NOT-02 another person’s notification cannot be read or marked', async () => {
    const { ws, owner, editor } = await setup();
    await editor.s.agent.post(`${WS}/${ws.id}/suggestions`).set(withCsrf(editor.s)).send({ kind: 'GENERAL', title: 'One' });
    const id = (await owner.agent.get('/api/v1/me/notifications')).body.data.notifications[0].id;
    expect((await editor.s.agent.post(`/api/v1/me/notifications/${id}/read`).set(withCsrf(editor.s)).send({})).status).toBe(404);
  });

  it('WS-NOT-03 approaching deadlines notify the assignee once, however often they look', async () => {
    const { ws, owner, editor, prisma } = await setup();
    await owner.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(owner)).send({ title: 'Send invitations', dueDate: '2027-02-03', assigneeId: editor.user.id });
    await owner.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(owner)).send({ title: 'Far away', dueDate: '2027-03-01', assigneeId: editor.user.id });
    for (let i = 0; i < 3; i += 1) await editor.s.agent.get('/api/v1/me/notifications');
    const deadlines = await prisma.notification.findMany({ where: { userId: editor.user.id, kind: 'DEADLINE' } });
    expect(deadlines.map((d) => d.title)).toEqual(['Due on 2027-02-03: Send invitations']);
    expect(await prisma.notification.count({ where: { userId: editor.user.id, kind: 'TASK_ASSIGNED' } })).toBe(2);
  });
});
