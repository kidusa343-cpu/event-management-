import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createOrganizationWithMember, createUser, loginAs, withCsrf } from '../helpers/factories.js';
import { createTestApp } from '../helpers/test-app.js';
import { createVenue } from '../helpers/venue-factory.js';

async function setup() {
  const ctx = createTestApp();
  const owner = await createUser(ctx.prisma);
  const org = await createOrganizationWithMember(ctx.prisma, owner.id, 'OWNER');
  const venue = await createVenue(ctx.prisma, org.id, { name: 'Saved Hall' });
  const user = await createUser(ctx.prisma);
  const s = await loginAs(ctx.app, user.email);
  return { ...ctx, venue, s, user };
}

describe('SEL My Choices / Maybe selections', () => {
  it('SEL-01/03 saves to MAYBE, moves to MY_CHOICES keeping a single row', async () => {
    const { prisma, venue, s, user } = await setup();
    const maybe = await s.agent.put(`/api/v1/me/selections/${venue.id}`).set(withCsrf(s)).send({ list: 'MAYBE' });
    expect(maybe.status).toBe(200);
    expect(maybe.body.data).toMatchObject({ list: 'MAYBE', venue: { id: venue.id, name: 'Saved Hall' } });
    const moved = await s.agent.put(`/api/v1/me/selections/${venue.id}`).set(withCsrf(s)).send({ list: 'MY_CHOICES' });
    expect(moved.body.data.list).toBe('MY_CHOICES');
    expect(await prisma.selection.count({ where: { userId: user.id } })).toBe(1);
  });

  it('SEL-02 repeating the same save is idempotent, also concurrently', async () => {
    const { prisma, venue, s } = await setup();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => s.agent.put(`/api/v1/me/selections/${venue.id}`).set(withCsrf(s)).send({ list: 'MAYBE' })),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(await prisma.selection.count()).toBe(1);
  });

  it('SEL-04 selections never create bookings or requests', async () => {
    const { prisma, venue, s } = await setup();
    await s.agent.put(`/api/v1/me/selections/${venue.id}`).set(withCsrf(s)).send({ list: 'MY_CHOICES' });
    expect(await prisma.bookingRequest.count()).toBe(0);
    expect(await prisma.booking.count()).toBe(0);
  });

  it('SEL-05 lists and deletes only the caller’s own selections', async () => {
    const { app, prisma, venue, s } = await setup();
    await s.agent.put(`/api/v1/me/selections/${venue.id}`).set(withCsrf(s)).send({ list: 'MAYBE' });
    const other = await createUser(prisma);
    const o = await loginAs(app, other.email);
    expect((await o.agent.get('/api/v1/me/selections')).body.data).toEqual([]);
    expect((await o.agent.delete(`/api/v1/me/selections/${venue.id}`).set(withCsrf(o))).status).toBe(404);
    const mine = await s.agent.get('/api/v1/me/selections');
    expect(mine.body.data).toHaveLength(1);
    expect((await s.agent.delete(`/api/v1/me/selections/${venue.id}`).set(withCsrf(s))).status).toBe(204);
    expect(await prisma.selection.count()).toBe(0);
  });

  it('requires auth and CSRF; validates list and venue', async () => {
    const { app, venue, s } = await setup();
    expect((await request(app).get('/api/v1/me/selections')).status).toBe(401);
    expect((await s.agent.put(`/api/v1/me/selections/${venue.id}`).send({ list: 'MAYBE' })).status).toBe(403);
    expect((await s.agent.put(`/api/v1/me/selections/${venue.id}`).set(withCsrf(s)).send({ list: 'BOOKED' })).status).toBe(400);
    expect((await s.agent.put('/api/v1/me/selections/00000000-0000-4000-8000-000000000000').set(withCsrf(s)).send({ list: 'MAYBE' })).status).toBe(404);
  });

  it('cannot save unpublished venues', async () => {
    const { prisma, venue, s } = await setup();
    await prisma.venue.update({ where: { id: venue.id }, data: { status: 'DRAFT' } });
    expect((await s.agent.put(`/api/v1/me/selections/${venue.id}`).set(withCsrf(s)).send({ list: 'MAYBE' })).status).toBe(404);
  });
});
