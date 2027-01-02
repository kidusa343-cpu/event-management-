import { pino } from 'pino';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { guestInvitationSchema, guestListSchema, invitationAnswerSchema, publicInvitationSchema, type Guest } from '@event-platform/shared';
import { createApp } from '../../src/app.js';
import { MemoryMailer } from '../../src/modules/auth/mailer.js';
import { withCsrf, type LoggedIn } from '../helpers/factories.js';
import { TEST_ORIGIN, controllableClock, createTestApp, testConfig } from '../helpers/test-app.js';
import { WS, workspaceWithTeam } from '../helpers/workspace-factory.js';

const NOW = new Date('2027-02-01T00:00:00Z');
const clock = controllableClock(NOW);
const RSVP = '/api/v1/rsvp';
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const NOTHING = { title: null, intro: null, greeting: null, message: null, time: null, place: null };

async function setup(env: Record<string, string> = {}) {
  const ctx = createTestApp({ clock, env });
  const team = await workspaceWithTeam(ctx.app, ctx.prisma, { name: 'Selam & Dawit', eventType: 'WEDDING', startDate: '2027-03-20', locationKind: 'HOME', locationNote: 'Bole, house 12' });
  const { ws, owner } = team;
  const add = async (body: object) => {
    const guest = (await owner.agent.post(`${WS}/${ws.id}/guests`).set(withCsrf(owner)).send(body)).body.data as Guest;
    const { inviteToken } = await ctx.prisma.guest.findUniqueOrThrow({ where: { id: guest.id }, select: { inviteToken: true } });
    return { ...guest, token: inviteToken };
  };
  const design = (body: object) => owner.agent.put(`${WS}/${ws.id}/guest-invitation`).set(withCsrf(owner)).send({ design: 'garden-vows', ...NOTHING, pictureId: null, maxPlusOnes: 1, askDietary: true, version: 0, ...body });
  /** A guest's browser: no account, no cookies. */
  const see = (token: string) => request(ctx.app).get(`${RSVP}/${token}`);
  const answer = (token: string, body: object) => request(ctx.app).post(`${RSVP}/${token}`).set('Origin', TEST_ORIGIN).send(body);
  const list = async (s: LoggedIn = owner) => guestListSchema.parse((await s.agent.get(`${WS}/${ws.id}/guests`)).body.data);
  const link = async (on: boolean, version: number, s: LoggedIn = owner) => s.agent.put(`${WS}/${ws.id}/guest-invitation/link`).set(withCsrf(s)).send({ on, version });
  return { ...ctx, ...team, add, design, see, answer, list, link };
}

beforeEach(() => clock.set(NOW));

describe('RSVP-API a guest’s own link', () => {
  it('RSVP-API-01 shows the whole invitation with the guest’s name, and nothing else about the event or its guests', async () => {
    const { add, see, ws, prisma } = await setup();
    const { ownerId } = await prisma.workspace.findUniqueOrThrow({ where: { id: ws.id }, select: { ownerId: true } });
    await add({ name: 'Sara Bekele', phone: '+251911000001', email: 'sara@example.com', group: 'Family', notes: 'Owes me money' });
    const meron = await add({ name: 'Meron Alemu', phone: '+251911000002', email: 'meron@example.com', group: 'Friends', notes: 'Seat her away from Abel' });
    const res = await see(meron.token);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(publicInvitationSchema.strict().parse(res.body.data)).toMatchObject({
      kind: 'WEDDING', design: 'cathedral-veil', title: 'Selam & Dawit', greeting: 'Dear Meron Alemu,', question: 'Will you be there when we say yes?',
      startDate: '2027-03-20', place: 'Bole, house 12', picture: null, guest: { name: 'Meron Alemu', rsvp: 'PENDING', plusOnes: 0, dietary: null, mayRename: false }, plusOnesAllowed: 1, askDietary: true, closed: false,
    });
    expect(Object.keys(res.body.data.guest).sort()).toEqual(['dietary', 'mayRename', 'name', 'plusOnes', 'rsvp']);
    for (const secret of ['Sara', '+2519', '@example.com', 'Seat her', 'Friends', ws.id, ownerId]) expect(res.text, secret).not.toContain(secret);
  });

  it('RSVP-API-02 accepting, with somebody along and dietary needs, is on the planner’s list at once', async () => {
    const { add, answer, list } = await setup();
    const meron = await add({ name: 'Meron' });
    const res = await answer(meron.token, { answer: 'ATTENDING', plusOnes: 1, dietary: 'Fasting food' });
    expect(res.status).toBe(200);
    expect(invitationAnswerSchema.parse(res.body.data)).toMatchObject({ token: meron.token, invitation: { guest: { name: 'Meron', rsvp: 'ATTENDING', plusOnes: 1, dietary: 'Fasting food' } } });
    const l = await list();
    expect(l.guests[0]).toMatchObject({ name: 'Meron', rsvp: 'ATTENDING', plusOnes: 1, dietary: 'Fasting food', invitationStatus: 'INVITED' });
    expect(l.guests[0]!.respondedAt).toBe(NOW.toISOString());
    expect(l.summary).toMatchObject({ attending: 1, awaiting: 0, expectedAttendance: 2 });
  });

  it('RSVP-API-03 the answer can be changed as often as needed; who declines brings nobody', async () => {
    const { add, answer, see, list } = await setup();
    const meron = await add({ name: 'Meron' });
    await answer(meron.token, { answer: 'ATTENDING', plusOnes: 1, dietary: 'Vegan' });
    await answer(meron.token, { answer: 'DECLINED', plusOnes: 1, dietary: 'Vegan' });
    expect((await list()).guests[0]).toMatchObject({ rsvp: 'DECLINED', plusOnes: 0, dietary: null });
    await answer(meron.token, { answer: 'MAYBE' });
    expect((await see(meron.token)).body.data.guest).toMatchObject({ rsvp: 'MAYBE', plusOnes: 0 });
    expect((await list()).guests).toHaveLength(1);
  });

  it('RSVP-API-04 nobody brings more people than allowed: the event’s number, or the planner’s own for this guest', async () => {
    const { add, answer, see, design } = await setup();
    await design({ maxPlusOnes: 1 });
    const meron = await add({ name: 'Meron' });
    expect((await answer(meron.token, { answer: 'ATTENDING', plusOnes: 2 })).status).toBe(400);
    const family = await add({ name: 'The Bekele family', plusOnes: 4 });
    expect((await see(family.token)).body.data).toMatchObject({ plusOnesAllowed: 4, guest: { plusOnes: 4 } });
    expect((await answer(family.token, { answer: 'ATTENDING', plusOnes: 2 })).status).toBe(200);
    expect((await see(family.token)).body.data).toMatchObject({ plusOnesAllowed: 4, guest: { plusOnes: 2 } }); // they may still all come
    expect((await answer(family.token, { answer: 'ATTENDING', plusOnes: 4 })).status).toBe(200);
    expect((await answer(family.token, { answer: 'ATTENDING', plusOnes: 5 })).status).toBe(400);
    for (const bad of [{}, { answer: 'PENDING' }, { answer: 'ATTENDING', plusOnes: -1 }, { answer: 'ATTENDING', name: 'Meron', notes: 'x' }]) expect((await answer(meron.token, bad)).status).toBe(400);
  });

  it('RSVP-API-05 a personal link cannot rename its guest, and dietary needs are kept only when asked for', async () => {
    const { add, answer, design, list } = await setup();
    await design({ askDietary: false });
    const meron = await add({ name: 'Meron', dietary: 'Nuts' });
    await answer(meron.token, { answer: 'ATTENDING', name: 'Somebody else', dietary: 'Everything' });
    expect((await list()).guests[0]).toMatchObject({ name: 'Meron', dietary: 'Nuts' });
  });

  it('RSVP-API-06 a wrong, removed or archived invitation is simply not found', async () => {
    const { add, see, answer, ws, owner } = await setup();
    const meron = await add({ name: 'Meron' });
    const gone = await add({ name: 'Abel' });
    await owner.agent.delete(`${WS}/${ws.id}/guests/${gone.id}`).set(withCsrf(owner));
    for (const token of [gone.token, 'f'.repeat(32), 'short', meron.token.toUpperCase(), ws.id]) {
      expect((await see(token)).status, token).toBe(404);
      expect((await answer(token, { answer: 'ATTENDING' })).status, token).toBe(404);
    }
    await owner.agent.post(`${WS}/${ws.id}/archive`).set(withCsrf(owner)).send({ version: ws.version });
    expect((await see(meron.token)).status).toBe(404);
    expect((await answer(meron.token, { answer: 'ATTENDING' })).status).toBe(404);
  });

  it('RSVP-API-07 after the event the invitation can be read, not answered', async () => {
    const { add, see, answer, list } = await setup();
    const meron = await add({ name: 'Meron' });
    clock.set(new Date('2027-03-22T12:00:00Z'));
    expect((await see(meron.token)).body.data.closed).toBe(true);
    const late = await answer(meron.token, { answer: 'ATTENDING' });
    expect(late.status).toBe(409);
    clock.set(NOW);
    expect((await list()).guests[0]!.rsvp).toBe('PENDING');
  });

  it('RSVP-API-08 the picture is served to who holds a link, and to nobody else', async () => {
    const { app, add, see, design, owner, ws } = await setup();
    const meron = await add({ name: 'Meron' });
    expect((await see(`${meron.token}/picture`)).status).toBe(404);
    const file = (await owner.agent.post(`${WS}/${ws.id}/files`).set(withCsrf(owner)).set('Content-Type', 'image/png').set('X-File-Name', 'us.png').send(PNG)).body.data as { id: string; url: string };
    await design({ pictureId: file.id });
    expect((await see(meron.token)).body.data.picture).toEqual(expect.any(String));
    const res = await see(`${meron.token}/picture`);
    expect(res.status).toBe(200);
    expect(res.headers).toMatchObject({ 'content-type': 'image/png', 'x-content-type-options': 'nosniff', 'content-disposition': 'inline' });
    expect(res.headers['content-security-policy']).toContain('sandbox');
    expect(Buffer.compare(res.body as Buffer, PNG)).toBe(0);
    expect((await see(`${'f'.repeat(32)}/picture`)).status).toBe(404);
    expect((await request(app).get(file.url)).status).toBe(401);
  });

  it('RSVP-API-09 answers are limited per visitor, and need this site’s own page', async () => {
    const { app, add, answer } = await setup();
    const meron = await add({ name: 'Meron' });
    expect((await request(app).post(`${RSVP}/${meron.token}`).set('Origin', 'https://evil.example').send({ answer: 'DECLINED' })).status).toBe(403);
    const codes: number[] = [];
    for (let i = 0; i < 70; i += 1) codes.push((await answer(meron.token, { answer: 'MAYBE' })).status);
    expect(codes.slice(0, 50).every((c) => c === 200)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });

  it('RSVP-API-10 the key in a link never reaches the log', async () => {
    const { prisma, add } = await setup();
    const meron = await add({ name: 'Meron' });
    const lines: string[] = [];
    const app = createApp({ config: testConfig(), prisma, mailer: new MemoryMailer(), clock, logger: pino({ level: 'info' }, { write: (l: string) => void lines.push(l) }) });
    await request(app).get(`${RSVP}/${meron.token}`);
    await request(app).get(`${RSVP}/${meron.token}/picture`);
    await request(app).get('/api/v1/invitations/some-secret-key');
    const log = lines.join('\n');
    expect(log).toContain('/api/v1/rsvp/[key]');
    expect(log).toContain('/api/v1/rsvp/[key]/picture');
    expect(log).not.toContain(meron.token);
    expect(log).not.toContain('some-secret-key');
  });
});

describe('RSVP-API the one link for everybody', () => {
  it('RSVP-API-11 is off until the planner turns it on, and stops working when it is turned off or renewed', async () => {
    const { see, link, editor } = await setup();
    expect((await link(true, 0, editor.s)).status).toBe(403);
    const on = guestInvitationSchema.parse((await link(true, 0)).body.data);
    expect(on.openToken).toMatch(/^[0-9a-f]{32}$/);
    expect((await see(on.openToken!)).body.data).toMatchObject({ greeting: 'Dear guest,', guest: null, closed: false });
    expect((await link(true, 0)).status).toBe(409); // somebody else’s change is not overwritten
    const renewed = guestInvitationSchema.parse((await link(true, on.version)).body.data);
    expect(renewed.openToken).not.toBe(on.openToken);
    expect((await see(on.openToken!)).status).toBe(404);
    const off = guestInvitationSchema.parse((await link(false, renewed.version)).body.data);
    expect(off.openToken).toBeNull();
    expect((await see(renewed.openToken!)).status).toBe(404);
  });

  it('RSVP-API-12 who answers there gives a name, is added once, and gets a link of their own for changes', async () => {
    const { add, answer, see, link, list } = await setup();
    await add({ name: 'Meron', phone: '+251911000002' });
    const { openToken, version } = guestInvitationSchema.parse((await link(true, 0)).body.data);
    const unnamed = await answer(openToken!, { answer: 'ATTENDING' });
    expect(unnamed.status).toBe(400);
    expect(unnamed.body.error.details).toEqual([{ path: 'name', message: 'Please tell us your name' }]);
    const first = await answer(openToken!, { answer: 'ATTENDING', name: ' Meron ', plusOnes: 1 });
    const { token, invitation } = invitationAnswerSchema.parse(first.body.data);
    expect(token).not.toBe(openToken);
    expect(invitation).toMatchObject({ greeting: 'Dear Meron,', guest: { name: 'Meron', rsvp: 'ATTENDING', plusOnes: 1 } });
    expect(first.text).not.toContain('+251911000002'); // a name alone opens nobody else’s details
    expect((await answer(token, { answer: 'DECLINED', name: 'Meron T.' })).status).toBe(200);
    expect((await see(openToken!)).body.data.guest).toBeNull();
    const l = await list();
    expect(l.guests.map((g) => `${g.name}: ${g.rsvp}`).sort()).toEqual(['Meron T.: DECLINED', 'Meron: PENDING']);
    expect(l.guests.map((g) => g.joinedByLink).sort()).toEqual([false, true]);
    // Turning the shared link off does not take anybody's own link away.
    await link(false, version);
    expect((await see(token)).status).toBe(200);
  });

  it('RSVP-API-13 a shared link that got out cannot fill the list without end', async () => {
    const { prisma, ws, answer, link } = await setup();
    const { openToken } = guestInvitationSchema.parse((await link(true, 0)).body.data);
    await prisma.guest.createMany({ data: Array.from({ length: 1000 }, (_, i) => ({ workspaceId: ws.id, name: `Visitor ${i}`, joinedByLink: true })) });
    const res = await answer(openToken!, { answer: 'ATTENDING', name: 'One more' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('ask the host');
  });
});
