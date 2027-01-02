import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { guestInvitationSchema, type GuestInvitation } from '@event-platform/shared';
import { createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';
import { WS, workspaceWithTeam } from '../helpers/workspace-factory.js';

const clock = controllableClock(new Date('2027-02-01T00:00:00Z'));
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');

async function setup(event: Record<string, unknown> = {}) {
  const ctx = createTestApp({ clock });
  const team = await workspaceWithTeam(ctx.app, ctx.prisma, { name: 'Selam & Dawit', eventType: 'WEDDING', startDate: '2027-03-20', locationKind: 'HOME', locationNote: 'Bole, house 12', ...event });
  return { ...ctx, ...team };
}
const NOTHING = { title: null, intro: null, greeting: null, message: null, time: null, place: null };
const read = async (s: LoggedIn, id: string) => guestInvitationSchema.parse((await s.agent.get(`${WS}/${id}/guest-invitation`)).body.data);
const save = (s: LoggedIn, id: string, body: object) => s.agent.put(`${WS}/${id}/guest-invitation`).set(withCsrf(s)).send({ design: 'garden-vows', ...NOTHING, pictureId: null, maxPlusOnes: 1, askDietary: true, version: 0, ...body });
const upload = async (s: LoggedIn, id: string, body = PNG, type = 'image/png') => (await s.agent.post(`${WS}/${id}/files`).set(withCsrf(s)).set('Content-Type', type).set('X-File-Name', 'us.png').send(body)).body.data as { id: string };

beforeEach(() => clock.set(new Date('2027-02-01T00:00:00Z')));

describe('INV-API the invitation of an event', () => {
  it('INV-API-01 is ready before anyone has touched it: the kind, the words and the facts come from the event', async () => {
    const { ws, owner } = await setup();
    expect(await read(owner, ws.id)).toMatchObject({
      kind: 'WEDDING',
      design: 'cathedral-veil',
      own: NOTHING,
      automatic: { title: 'Selam & Dawit', greeting: 'Dear', time: null, place: 'Bole, house 12' },
      startDate: '2027-03-20',
      picture: null,
      maxPlusOnes: 1,
      askDietary: true,
      openToken: null,
      version: 0,
    } satisfies Partial<Record<keyof GuestInvitation, unknown>>);
  });

  it('INV-API-02 the chosen venue and its booked period are the place and the time', async () => {
    const { ws, owner, prisma } = await setup({ locationNote: null });
    await prisma.planItem.create({ data: { workspaceId: ws.id, category: 'VENUES', status: 'SELECTED', source: 'CUSTOM', title: 'Rosewood Garden Estate', subtitle: 'Garden in Addis Ababa', configuration: { schedule: { date: '2027-03-20', period: 'DINNER', guestCount: 80 } }, location: 'Addis Ababa', priceStatus: 'CUSTOM', priceCurrency: 'ETB', priceTotalMinor: 5_000_000, priceLines: [] } });
    expect((await read(owner, ws.id)).automatic).toMatchObject({ place: 'Rosewood Garden Estate, Addis Ababa', time: 'Dinner' });
  });

  it('INV-API-03 saves the planner’s words and design, and changes them again; a stale version is refused', async () => {
    const { ws, owner } = await setup();
    const first = await save(owner, ws.id, { design: 'moonlit-waltz', message: 'Dance with us.\nPlease.', time: '18:00', maxPlusOnes: 2, askDietary: false });
    expect(first.status).toBe(200);
    expect(guestInvitationSchema.parse(first.body.data)).toMatchObject({ design: 'moonlit-waltz', own: { ...NOTHING, message: 'Dance with us.\nPlease.', time: '18:00' }, maxPlusOnes: 2, askDietary: false, version: 1 });
    expect((await save(owner, ws.id, { version: 1, message: null })).body.data).toMatchObject({ own: NOTHING, version: 2 });
    expect((await save(owner, ws.id, { version: 1, message: 'old tab' })).status).toBe(409);
    expect((await save(owner, ws.id, { version: 0, message: 'first again' })).status).toBe(409);
    expect((await read(owner, ws.id)).own.message).toBeNull();
  });

  it('INV-API-04 follows the event when it changes, also to a design of the new kind', async () => {
    const { ws, owner } = await setup();
    await save(owner, ws.id, { design: 'moonlit-waltz' });
    const changed = await owner.agent.patch(`${WS}/${ws.id}`).set(withCsrf(owner)).send({ name: 'Liya turns seven', eventType: 'BIRTHDAY', version: ws.version });
    expect(changed.status).toBe(200);
    expect(await read(owner, ws.id)).toMatchObject({ kind: 'BIRTHDAY', design: 'make-a-wish', automatic: { title: 'Liya turns seven' } });
  });

  it('INV-API-05 a custom event is recognised by what it is called', async () => {
    const { ws, owner } = await setup({ name: 'Friday night', eventType: 'CUSTOM', customTypeLabel: 'Jazz concert' });
    expect((await read(owner, ws.id)).kind).toBe('CONCERT');
    const named = await setup({ name: 'Hana’s graduation', eventType: 'CUSTOM' });
    expect((await read(named.owner, named.ws.id)).kind).toBe('GRADUATION');
  });

  it('INV-API-06 owner and admin edit it, editors and viewers only look, others do not know it exists', async () => {
    const { app, prisma, ws, owner, admin, editor, viewer } = await setup();
    expect((await save(admin.s, ws.id, { message: 'From the admin' })).status).toBe(200);
    for (const m of [editor, viewer]) {
      expect((await read(m.s, ws.id)).own.message).toBe('From the admin');
      expect((await save(m.s, ws.id, { version: 1 })).status).toBe(403);
    }
    const stranger = await createUser(prisma, { email: 'stranger@example.com' });
    expect((await (await loginAs(app, stranger.email)).agent.get(`${WS}/${ws.id}/guest-invitation`)).status).toBe(404);
    expect((await request(app).get(`${WS}/${ws.id}/guest-invitation`)).status).toBe(401);
    expect((await owner.agent.post(`${WS}/${ws.id}/archive`).set(withCsrf(owner)).send({ version: ws.version })).status).toBe(200);
    expect((await save(owner, ws.id, { version: 1 })).status).toBe(409);
  });

  it('INV-API-07 the picture is an image of this event; the one it replaces is not kept', async () => {
    const { ws, owner, prisma } = await setup();
    const a = await upload(owner, ws.id);
    expect((await save(owner, ws.id, { pictureId: a.id })).body.data.picture).toMatchObject({ id: a.id, mimeType: 'image/png' });
    const pdf = await upload(owner, ws.id, Buffer.from('%PDF-1.4\n%%EOF', 'latin1'), 'application/pdf');
    expect((await save(owner, ws.id, { version: 1, pictureId: pdf.id })).status).toBe(400);
    const other = await setup();
    const theirs = await upload(other.owner, other.ws.id);
    expect((await save(owner, ws.id, { version: 1, pictureId: theirs.id })).status).toBe(400);

    const b = await upload(owner, ws.id);
    expect((await save(owner, ws.id, { version: 1, pictureId: b.id })).status).toBe(200);
    expect(await prisma.workspaceFile.count({ where: { id: a.id } })).toBe(0);
    expect((await save(owner, ws.id, { version: 2, pictureId: null })).body.data.picture).toBeNull();
    expect(await prisma.workspaceFile.count({ where: { id: b.id } })).toBe(0);
  });

  it('INV-API-08 a picture that is also filed elsewhere stays there', async () => {
    const { ws, owner, prisma } = await setup();
    const a = await upload(owner, ws.id);
    await owner.agent.post(`${WS}/${ws.id}/ideas`).set(withCsrf(owner)).send({ kind: 'UPLOAD', fileId: a.id });
    await save(owner, ws.id, { pictureId: a.id });
    expect((await save(owner, ws.id, { version: 1, pictureId: null })).status).toBe(200);
    expect(await prisma.workspaceFile.count({ where: { id: a.id } })).toBe(1);
  });

  it('INV-API-09 a copy of the event keeps the design and the words, not the picture or the links', async () => {
    const { ws, owner, prisma } = await setup();
    const a = await upload(owner, ws.id);
    await owner.agent.post(`${WS}/${ws.id}/guests`).set(withCsrf(owner)).send({ name: 'Meron' });
    await save(owner, ws.id, { design: 'gilded-wreath', message: 'Ours', pictureId: a.id, maxPlusOnes: 3 });
    const copy = (await owner.agent.post(`${WS}/${ws.id}/duplicate`).set(withCsrf(owner)).send({})).body.data;
    expect(await read(owner, copy.id)).toMatchObject({ design: 'gilded-wreath', own: { message: 'Ours' }, picture: null, openToken: null, maxPlusOnes: 3 });
    const tokens = await prisma.guest.findMany({ where: { name: 'Meron' }, select: { inviteToken: true } });
    expect(tokens).toHaveLength(2);
    expect(tokens[0]!.inviteToken).toMatch(/^[0-9a-f]{32}$/);
    expect(tokens[0]!.inviteToken).not.toBe(tokens[1]!.inviteToken);
  });
});
