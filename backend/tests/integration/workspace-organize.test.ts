import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { RECOMMENDATIONS, guestListSchema, ideaSchema, scheduleEntrySchema, taskSchema } from '@event-platform/shared';
import { createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { WS, createWorkspace, workspaceWithTeam } from '../helpers/workspace-factory.js';

const clock = controllableClock(new Date('2027-02-01T00:00:00Z'));

async function setup() {
  const ctx = createTestApp({ clock });
  const team = await workspaceWithTeam(ctx.app, ctx.prisma, { name: 'Abeba’s 40th', eventType: 'BIRTHDAY', startDate: '2027-03-20' });
  return { ...ctx, ...team };
}

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const PDF = Buffer.from('%PDF-1.4\n%âãÏÓ\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF', 'latin1');
const upload = (s: LoggedIn, wsId: string, body: Buffer, type: string, name = 'photo.png') =>
  s.agent.post(`${WS}/${wsId}/files`).set(withCsrf(s)).set('Content-Type', type).set('X-File-Name', name).send(body);

describe('WS-SCHED schedule', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('WS-SCHED-01 the owner builds a multi-day timeline with locations; times must be in order', async () => {
    const { ws, owner } = await setup();
    const add = (body: object) => owner.agent.post(`${WS}/${ws.id}/schedule`).set(withCsrf(owner)).send(body);
    expect((await add({ title: 'Setup', kind: 'SETUP', startsAt: '2027-03-19T15:00:00.000Z', endsAt: '2027-03-19T18:00:00.000Z', location: 'Garden' })).status).toBe(201);
    expect((await add({ title: 'Party', kind: 'ACTIVITY', startsAt: '2027-03-20T17:00:00.000Z' })).status).toBe(201);
    expect((await add({ title: 'Bad', kind: 'ACTIVITY', startsAt: '2027-03-20T17:00:00.000Z', endsAt: '2027-03-20T16:00:00.000Z' })).status).toBe(400);
    expect((await add({ title: 'Bad', kind: 'ACTIVITY', startsAt: '2027-03-20T17:00:00.000Z', itemId: crypto.randomUUID() })).status).toBe(400);
    const list = (await owner.agent.get(`${WS}/${ws.id}/schedule`)).body.data.map((e: unknown) => scheduleEntrySchema.parse(e));
    expect(list.map((e: { title: string }) => e.title)).toEqual(['Setup', 'Party']);
  });

  it('WS-SCHED-02 changes are versioned and undoable; only the owner edits the official schedule', async () => {
    const { ws, owner, admin, editor } = await setup();
    const e = (await owner.agent.post(`${WS}/${ws.id}/schedule`).set(withCsrf(owner)).send({ title: 'Party', kind: 'ACTIVITY', startsAt: '2027-03-20T17:00:00.000Z' })).body.data;
    for (const m of [admin, editor]) {
      expect((await m.s.agent.post(`${WS}/${ws.id}/schedule`).set(withCsrf(m.s)).send({ title: 'x', kind: 'ACTIVITY', startsAt: '2027-03-20T17:00:00.000Z' })).status).toBe(403);
    }
    const moved = await owner.agent.patch(`${WS}/${ws.id}/schedule/${e.id}`).set(withCsrf(owner)).send({ startsAt: '2027-03-20T18:00:00.000Z', version: 1 });
    expect(moved.body.data).toMatchObject({ startsAt: '2027-03-20T18:00:00.000Z', version: 2 });
    expect((await owner.agent.patch(`${WS}/${ws.id}/schedule/${e.id}`).set(withCsrf(owner)).send({ title: 'old', version: 1 })).status).toBe(409);
    expect((await owner.agent.delete(`${WS}/${ws.id}/schedule/${e.id}`).set(withCsrf(owner)).send({})).status).toBe(204);
    expect((await owner.agent.get(`${WS}/${ws.id}/schedule`)).body.data).toHaveLength(0);
    expect((await owner.agent.post(`${WS}/${ws.id}/schedule/${e.id}/restore`).set(withCsrf(owner)).send({})).status).toBe(200);
    expect((await owner.agent.get(`${WS}/${ws.id}/schedule`)).body.data).toHaveLength(1);
  });
});

describe('WS-TASK tasks', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  // WS-TASK-01 (suggested tasks) is now the checklist: CHK-API-01 and CHK-API-03 in checklist.test.ts.

  it('WS-TASK-02 statuses, priority, due dates, subtasks and completion', async () => {
    const { ws, owner } = await setup();
    const t = taskSchema.parse((await owner.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(owner)).send({ title: 'Book a DJ', priority: 'HIGH', dueDate: '2027-03-01' })).body.data);
    const sub = await owner.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(owner)).send({ title: 'Shortlist three', parentId: t.id });
    expect(sub.body.data.parentId).toBe(t.id);
    expect((await owner.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(owner)).send({ title: 'Too deep', parentId: sub.body.data.id })).status).toBe(400);
    const done = await owner.agent.patch(`${WS}/${ws.id}/tasks/${t.id}`).set(withCsrf(owner)).send({ status: 'DONE', version: 1 });
    expect(done.body.data).toMatchObject({ status: 'DONE', completedAt: '2027-02-01T00:00:00.000Z' });
    const skip = await owner.agent.patch(`${WS}/${ws.id}/tasks/${sub.body.data.id}`).set(withCsrf(owner)).send({ status: 'NOT_NEEDED', version: 1 });
    expect(skip.body.data.status).toBe('NOT_NEEDED');
    expect((await owner.agent.delete(`${WS}/${ws.id}/tasks/${t.id}`).set(withCsrf(owner)).send({})).status).toBe(204);
    // Subtasks go with their parent; the recommendations of the checklist are not touched.
    const left = (await owner.agent.get(`${WS}/${ws.id}/tasks`)).body.data as { suggestedKey: string | null }[];
    expect(left.filter((x) => x.suggestedKey === null)).toHaveLength(0);
    expect(left).toHaveLength(RECOMMENDATIONS.BIRTHDAY.length);
  });

  it('WS-TASK-03 editors work only on tasks assigned to them (status and own subtasks); viewers cannot be assigned', async () => {
    const { ws, owner, admin, editor, viewer } = await setup();
    const mine = (await admin.s.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(admin.s)).send({ title: 'Collect RSVPs', assigneeId: editor.user.id })).body.data;
    const theirs = (await owner.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(owner)).send({ title: 'Pay deposit' })).body.data;
    expect((await owner.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(owner)).send({ title: 'x', assigneeId: viewer.user.id })).status).toBe(400);
    expect((await editor.s.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(editor.s)).send({ title: 'New task' })).status).toBe(403);
    expect((await editor.s.agent.patch(`${WS}/${ws.id}/tasks/${mine.id}`).set(withCsrf(editor.s)).send({ status: 'IN_PROGRESS', version: 1 })).status).toBe(200);
    expect((await editor.s.agent.patch(`${WS}/${ws.id}/tasks/${mine.id}`).set(withCsrf(editor.s)).send({ title: 'Renamed', version: 2 })).status).toBe(403);
    expect((await editor.s.agent.patch(`${WS}/${ws.id}/tasks/${theirs.id}`).set(withCsrf(editor.s)).send({ status: 'DONE', version: 1 })).status).toBe(403);
    expect((await editor.s.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(editor.s)).send({ title: 'Call aunties', parentId: mine.id })).status).toBe(201);
    expect((await viewer.s.agent.patch(`${WS}/${ws.id}/tasks/${mine.id}`).set(withCsrf(viewer.s)).send({ status: 'DONE', version: 2 })).status).toBe(403);
  });
});

describe('WS-IDEA ideas & inspiration', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('WS-IDEA-01 saves marketplace photos, links and notes into collections, attached to plan categories', async () => {
    const { ws, owner } = await setup();
    const col = (await owner.agent.post(`${WS}/${ws.id}/collections`).set(withCsrf(owner)).send({ name: 'Table styling' })).body.data;
    const photo = await owner.agent
      .post(`${WS}/${ws.id}/ideas`)
      .set(withCsrf(owner))
      .send({ kind: 'MARKETPLACE_PHOTO', imageUrl: '/vendors/test/options/1/1.jpg', sourceHref: '/vendors/feast-co/wedding-feast', category: 'DECORATION_SETUP', collectionId: col.id, status: 'CONSIDERING' });
    expect(photo.status).toBe(201);
    expect(ideaSchema.parse(photo.body.data)).toMatchObject({ kind: 'MARKETPLACE_PHOTO', status: 'CONSIDERING', collectionId: col.id });
    expect((await owner.agent.post(`${WS}/${ws.id}/ideas`).set(withCsrf(owner)).send({ kind: 'LINK', linkUrl: 'http://insecure.example' })).status).toBe(400);
    expect((await owner.agent.post(`${WS}/${ws.id}/ideas`).set(withCsrf(owner)).send({ kind: 'NOTE', note: 'Gold and ivory' })).status).toBe(201);
    const board = (await owner.agent.get(`${WS}/${ws.id}/ideas`)).body.data;
    expect(board.ideas).toHaveLength(2);
    expect(board.collections).toEqual([{ id: col.id, name: 'Table styling', ideaCount: 1 }]);
  });

  it('WS-IDEA-02 editors add ideas and change only their own; viewers cannot add', async () => {
    const { ws, owner, editor, viewer } = await setup();
    const ownerIdea = (await owner.agent.post(`${WS}/${ws.id}/ideas`).set(withCsrf(owner)).send({ kind: 'NOTE', note: 'Owner’s idea' })).body.data;
    const mine = (await editor.s.agent.post(`${WS}/${ws.id}/ideas`).set(withCsrf(editor.s)).send({ kind: 'NOTE', note: 'Editor’s idea' })).body.data;
    expect((await editor.s.agent.patch(`${WS}/${ws.id}/ideas/${mine.id}`).set(withCsrf(editor.s)).send({ status: 'CONSIDERING', version: 1 })).status).toBe(200);
    expect((await editor.s.agent.patch(`${WS}/${ws.id}/ideas/${ownerIdea.id}`).set(withCsrf(editor.s)).send({ status: 'SELECTED', version: 1 })).status).toBe(403);
    expect((await editor.s.agent.delete(`${WS}/${ws.id}/ideas/${ownerIdea.id}`).set(withCsrf(editor.s)).send({})).status).toBe(403);
    expect((await viewer.s.agent.post(`${WS}/${ws.id}/ideas`).set(withCsrf(viewer.s)).send({ kind: 'NOTE', note: 'x' })).status).toBe(403);
  });

  it('WS-IDEA-03 uploaded images become ideas; files from another workspace cannot be used', async () => {
    const { app, prisma, ws, owner } = await setup();
    const file = (await upload(owner, ws.id, PNG, 'image/png')).body.data;
    expect((await owner.agent.post(`${WS}/${ws.id}/ideas`).set(withCsrf(owner)).send({ kind: 'UPLOAD', fileId: file.id })).body.data.imageUrl).toBe(file.url);
    const other = await loginAs(app, (await createUser(prisma)).email);
    const otherWs = await createWorkspace(other);
    expect((await other.agent.post(`${WS}/${otherWs.id}/ideas`).set(withCsrf(other)).send({ kind: 'UPLOAD', fileId: file.id })).status).toBe(400);
  });
});

describe('WS-GUEST guests', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('WS-GUEST-01 groups, RSVP, plus-ones, dietary needs and expected attendance', async () => {
    const { ws, owner } = await setup();
    const add = (body: object) => owner.agent.post(`${WS}/${ws.id}/guests`).set(withCsrf(owner)).send(body);
    await add({ name: 'Abebe', group: 'Family', rsvp: 'ATTENDING', plusOnes: 2, dietary: 'Fasting' });
    await add({ name: 'Sara', group: 'Friends', rsvp: 'DECLINED' });
    await add({ name: 'Liya', group: 'Colleagues', invitationStatus: 'INVITED' });
    const list = guestListSchema.parse((await owner.agent.get(`${WS}/${ws.id}/guests`)).body.data);
    await add({ name: 'Noah', rsvp: 'MAYBE' });
    expect(list.summary).toEqual({ invited: 1, attending: 1, declined: 1, maybe: 0, awaiting: 1, pending: 1, expectedAttendance: 3, total: 3 });
    const later = guestListSchema.parse((await owner.agent.get(`${WS}/${ws.id}/guests`)).body.data);
    expect(later.summary).toMatchObject({ maybe: 1, awaiting: 1, pending: 2, total: 4 });
    expect(list.groups).toEqual(['Colleagues', 'Family', 'Friends']);
  });

  it('WS-GUEST-02 imports CSV (skipping duplicates, reporting bad rows) and exports CSV safe from formula injection', async () => {
    const { ws, owner } = await setup();
    await owner.agent.post(`${WS}/${ws.id}/guests`).set(withCsrf(owner)).send({ name: 'Abebe', email: 'abebe@example.com' });
    const csv = 'Name,Email,Group,Plus ones\nAbebe K,ABEBE@example.com,Family,1\n=HYPERLINK("http://evil"),x@example.com,Friends,0\n,missing@example.com,,\nHanna,hanna@example.com,Family,1\n';
    const res = await owner.agent.post(`${WS}/${ws.id}/guests/import`).set(withCsrf(owner)).send({ csv });
    expect(res.body.data).toMatchObject({ added: 2, skipped: 1, errors: [{ line: 4, message: 'Missing a name.' }] });
    const exported = await owner.agent.get(`${WS}/${ws.id}/guests/export.csv`);
    expect(exported.headers['content-type']).toContain('text/csv');
    expect(exported.headers['content-disposition']).toContain('attachment');
    expect(exported.text).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(exported.text).not.toMatch(/(^|,)=HYPERLINK/m);
  });

  it('WS-GUEST-05 a guest’s link is given to those who may invite, and to nobody else who helps planning', async () => {
    const { ws, owner, admin, editor, viewer } = await setup();
    const url = `${WS}/${ws.id}/guests`;
    const added = (await owner.agent.post(url).set(withCsrf(owner)).send({ name: 'Abebe' })).body.data;
    expect(added).toMatchObject({ inviteToken: expect.stringMatching(/^[0-9a-f]{32}$/), respondedAt: null, joinedByLink: false });
    for (const s of [owner, admin.s]) expect((await s.agent.get(url)).body.data.guests[0].inviteToken).toBe(added.inviteToken);
    for (const s of [editor.s, viewer.s]) {
      const res = await s.agent.get(url);
      expect(guestListSchema.parse(res.body.data).guests[0]).toMatchObject({ name: 'Abebe', inviteToken: null });
      expect(res.text).not.toContain(added.inviteToken);
    }
  });

  it('WS-GUEST-04 puts people chosen from a contact list on the list once, in the group the planner gave them', async () => {
    const { ws, owner, editor } = await setup();
    const url = `${WS}/${ws.id}/guests/contacts`;
    await owner.agent.post(`${WS}/${ws.id}/guests`).set(withCsrf(owner)).send({ name: 'Abebe', phone: '0911 22 33 44', group: 'Colleagues' });
    const res = await owner.agent.post(url).set(withCsrf(owner)).send({
      contacts: [
        { name: 'Abebe Work', phone: '+251911223344', group: 'Friends' }, // the same line, written another way
        { name: 'Sara', phone: '+251 922 33 44 55', group: 'Family' },
        { name: 'Sara again', phone: '0922334455', group: 'Friends' },
        { name: 'Liya', phone: null, group: 'Other' },
        { name: 'liya', phone: null, group: 'Other' },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ added: 2, already: ['Abebe Work', 'Sara again', 'liya'] });
    const list = guestListSchema.parse((await owner.agent.get(`${WS}/${ws.id}/guests`)).body.data);
    expect(list.guests.map((g) => [g.name, g.phone, g.group, g.rsvp, g.invitationStatus])).toEqual([
      ['Abebe', '0911 22 33 44', 'Colleagues', 'PENDING', 'NOT_INVITED'],
      ['Liya', null, 'Other', 'PENDING', 'NOT_INVITED'],
      ['Sara', '+251 922 33 44 55', 'Family', 'PENDING', 'NOT_INVITED'],
    ]);
    expect((await editor.s.agent.post(url).set(withCsrf(editor.s)).send({ contacts: [{ name: 'x', phone: null, group: 'Other' }] })).status).toBe(403);
    expect((await owner.agent.post(url).set(withCsrf(owner)).send({ contacts: [{ name: 'x', phone: null, group: 'Other', birthday: '1990-01-01' }] })).status).toBe(400);
  });

  it('WS-GUEST-03 editors and viewers see the list but cannot change or export it', async () => {
    const { ws, owner, editor, viewer } = await setup();
    const g = (await owner.agent.post(`${WS}/${ws.id}/guests`).set(withCsrf(owner)).send({ name: 'Abebe' })).body.data;
    for (const m of [editor, viewer]) {
      expect((await m.s.agent.get(`${WS}/${ws.id}/guests`)).status).toBe(200);
      expect((await m.s.agent.post(`${WS}/${ws.id}/guests`).set(withCsrf(m.s)).send({ name: 'x' })).status).toBe(403);
      expect((await m.s.agent.patch(`${WS}/${ws.id}/guests/${g.id}`).set(withCsrf(m.s)).send({ rsvp: 'ATTENDING', version: 1 })).status).toBe(403);
      expect((await m.s.agent.get(`${WS}/${ws.id}/guests/export.csv`)).status).toBe(403);
    }
  });
});

describe('WS-FILE files and records', () => {
  beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

  it('WS-FILE-01 accepts real images and PDFs; content must match the declared type; size and type are limited', async () => {
    const { ws, owner } = await setup();
    const png = await upload(owner, ws.id, PNG, 'image/png', '../../etc/passwd.png');
    expect(png.status).toBe(201);
    expect(png.body.data).toMatchObject({ name: 'passwd.png', mimeType: 'image/png', sizeBytes: PNG.length });
    expect((await upload(owner, ws.id, PDF, 'application/pdf', 'contract.pdf')).status).toBe(201);
    const spoof = await upload(owner, ws.id, Buffer.from('<script>alert(1)</script>'), 'image/png');
    expect(spoof.status).toBe(422);
    expect(spoof.body.error.code).toBe('FILE_REJECTED');
    const svg = await upload(owner, ws.id, Buffer.from('<svg/>'), 'image/svg+xml'); // scriptable format: never accepted
    expect(svg.status).toBe(422);
    expect(svg.body.error.message).toBe('Upload a JPEG, PNG or WebP image, or a PDF.');
    expect((await upload(owner, ws.id, Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'image/png')).status).toBe(413);
  });

  it('WS-FILE-02 files are served only to members, with safe headers', async () => {
    const { app, prisma, ws, owner, viewer } = await setup();
    const file = (await upload(owner, ws.id, PDF, 'application/pdf', 'contract.pdf')).body.data;
    const res = await viewer.s.agent.get(file.url);
    expect(res.status).toBe(200);
    expect(res.headers).toMatchObject({ 'content-type': 'application/pdf', 'x-content-type-options': 'nosniff' });
    expect(res.headers['content-disposition']).toMatch(/^attachment;/);
    expect(res.headers['content-security-policy']).toContain('sandbox');
    const outsider = await loginAs(app, (await createUser(prisma)).email);
    expect((await outsider.agent.get(file.url)).status).toBe(404);
    expect((await request(app).get(file.url)).status).toBe(401);
  });

  it('WS-FILE-03 uploads require CSRF and a role that may upload; viewers cannot upload', async () => {
    const { ws, owner, viewer, editor } = await setup();
    expect((await owner.agent.post(`${WS}/${ws.id}/files`).set('Content-Type', 'image/png').send(PNG)).status).toBe(403);
    expect((await upload(viewer.s, ws.id, PNG, 'image/png')).status).toBe(403);
    expect((await upload(editor.s, ws.id, PNG, 'image/png')).status).toBe(201);
  });

  it('WS-REC-01 My Records: owners and admins file documents linked to items; platform records cannot be deleted', async () => {
    const { ws, owner, admin, editor, prisma } = await setup();
    const file = (await upload(owner, ws.id, PDF, 'application/pdf', 'invoice.pdf')).body.data;
    const rec = await admin.s.agent.post(`${WS}/${ws.id}/records`).set(withCsrf(admin.s)).send({ kind: 'INVOICE', title: 'Caterer invoice', fileId: file.id, date: '2027-02-10' });
    expect(rec.status).toBe(201);
    expect(rec.body.data).toMatchObject({ kind: 'INVOICE', system: false, file: { name: 'invoice.pdf' } });
    expect((await editor.s.agent.post(`${WS}/${ws.id}/records`).set(withCsrf(editor.s)).send({ kind: 'RECEIPT', title: 'x' })).status).toBe(403);
    expect((await owner.agent.post(`${WS}/${ws.id}/records`).set(withCsrf(owner)).send({ kind: 'BOOKING_CONFIRMATION', title: 'Fake booking' })).status).toBe(400);
    const sys = await prisma.workspaceRecord.create({ data: { workspaceId: ws.id, kind: 'PRICE_CHANGE', title: 'Price change', system: true } });
    expect((await owner.agent.delete(`${WS}/${ws.id}/records/${sys.id}`).set(withCsrf(owner)).send({})).status).toBe(409);
    expect((await owner.agent.delete(`${WS}/${ws.id}/records/${rec.body.data.id}`).set(withCsrf(owner)).send({})).status).toBe(204);
  });

  it('WS-ACT-01 activity history records who did what, newest first', async () => {
    const { ws, owner } = await setup();
    await owner.agent.post(`${WS}/${ws.id}/guests`).set(withCsrf(owner)).send({ name: 'Abebe' });
    await owner.agent.post(`${WS}/${ws.id}/tasks`).set(withCsrf(owner)).send({ title: 'Book a DJ' });
    const act = (await owner.agent.get(`${WS}/${ws.id}/activity`)).body.data;
    expect(act[0]).toMatchObject({ action: 'task.added', summary: 'Added the task “Book a DJ”', actor: { displayName: 'Olivia Owner' } });
    expect(act.at(-1)).toMatchObject({ action: 'workspace.created' });
  });
});
