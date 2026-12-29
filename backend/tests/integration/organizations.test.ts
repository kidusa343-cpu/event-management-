import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createOrganizationWithMember, createUser, loginAs, withCsrf } from '../helpers/factories.js';
import { createTestApp } from '../helpers/test-app.js';

const MISSING_ID = '00000000-0000-4000-8000-000000000000';

describe('ORG-01 create organization', () => {
  it('creates the org with the creator as OWNER, atomically, with an audit entry', async () => {
    const { app, prisma } = createTestApp();
    const user = await createUser(prisma);
    const s = await loginAs(app, user.email);
    const res = await s.agent.post('/api/v1/organizations').set(withCsrf(s)).send({ name: 'Grand Hall Ltd', kind: 'VENUE_OPERATOR' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: 'Grand Hall Ltd', kind: 'VENUE_OPERATOR', myRole: 'OWNER' });
    expect(res.body.data.slug).toMatch(/^grand-hall-ltd-[0-9a-f]{8}$/);
    const membership = await prisma.membership.findFirstOrThrow({ where: { organizationId: res.body.data.id } });
    expect(membership).toMatchObject({ userId: user.id, role: 'OWNER' });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'organization.created' } });
    expect(audit).toMatchObject({ actorUserId: user.id, organizationId: res.body.data.id });
  });

  it('requires authentication (401) and CSRF (403)', async () => {
    const { app, prisma } = createTestApp();
    const body = { name: 'Acme', kind: 'VENDOR' };
    expect((await request(app).post('/api/v1/organizations').send(body)).status).toBe(401);

    const verified = await createUser(prisma);
    const s = await loginAs(app, verified.email);
    const noCsrf = await s.agent.post('/api/v1/organizations').send(body);
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe('CSRF_FAILED');

    expect(await prisma.organization.count()).toBe(0);
  });

  it('VP-01 a vendor starts right after registering: no mail, no confirmation, no approval', async () => {
    const { app, prisma, mailer } = createTestApp();
    const account = { email: 'new.vendor@example.com', password: 'a very strong passphrase', displayName: 'Selam Vendor', forBusiness: true };
    await request(app).post('/api/v1/auth/register').send(account).expect(202);
    expect(mailer.messages).toEqual([]);
    const s = await loginAs(app, account.email, account.password);
    const org = (await s.agent.post('/api/v1/organizations').set(withCsrf(s)).send({ name: 'Selam Cars', kind: 'VENDOR' }).expect(201)).body.data as { id: string };
    const listing = { category: 'TRANSPORTATION', name: 'Selam Cars', city: 'Addis Ababa', country: 'Ethiopia', timezone: 'Africa/Addis_Ababa', currency: 'ETB' };
    await s.agent.post(`/api/v1/organizations/${org.id}/listings`).set(withCsrf(s)).send(listing).expect(201);
    // Nothing claims that the address was confirmed: it was not.
    expect((await prisma.user.findUniqueOrThrow({ where: { email: account.email } })).emailVerifiedAt).toBeNull();
  });

  it.each([
    [{ name: 'A', kind: 'VENDOR' }, 'name'],
    [{ name: 'Acme', kind: 'BANK' }, 'kind'],
    [{ name: 'Acme', kind: 'VENDOR', id: MISSING_ID }, '(root)'],
  ])('rejects invalid body %j', async (body, path) => {
    const { app, prisma } = createTestApp();
    const user = await createUser(prisma);
    const s = await loginAs(app, user.email);
    const res = await s.agent.post('/api/v1/organizations').set(withCsrf(s)).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(path);
  });
});

describe('ORG-02 list my organizations (SEC-AUTHZ-07 tenant isolation)', () => {
  it('returns only the caller’s organizations with cursor pagination', async () => {
    const { app, prisma } = createTestApp();
    const me = await createUser(prisma);
    const other = await createUser(prisma);
    const mine = [];
    for (const name of ['One', 'Two', 'Three']) mine.push(await createOrganizationWithMember(prisma, me.id, 'STAFF', name));
    await createOrganizationWithMember(prisma, other.id, 'OWNER', 'Not Mine');

    const s = await loginAs(app, me.email);
    const page1 = await s.agent.get('/api/v1/organizations?limit=2');
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.page.limit).toBe(2);
    expect(page1.body.page.nextCursor).toEqual(expect.any(String));

    const page2 = await s.agent.get(`/api/v1/organizations?limit=2&cursor=${page1.body.page.nextCursor}`);
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.page.nextCursor).toBeNull();

    const names = [...page1.body.data, ...page2.body.data].map((o: { name: string }) => o.name).sort();
    expect(names).toEqual(['One', 'Three', 'Two']);
    expect(names).not.toContain('Not Mine');
  });
});

describe('ORG-03 / ORG-04 object-level authorization', () => {
  async function scenario() {
    const ctx = createTestApp();
    const owner = await createUser(ctx.prisma);
    const org = await createOrganizationWithMember(ctx.prisma, owner.id, 'OWNER', 'Tenant A');
    const users: Record<string, Awaited<ReturnType<typeof loginAs>>> = {};
    users.OWNER = await loginAs(ctx.app, owner.email);
    for (const role of ['MANAGER', 'STAFF'] as const) {
      const u = await createUser(ctx.prisma);
      await ctx.prisma.membership.create({ data: { organizationId: org.id, userId: u.id, role } });
      users[role] = await loginAs(ctx.app, u.email);
    }
    const outsider = await createUser(ctx.prisma);
    await createOrganizationWithMember(ctx.prisma, outsider.id, 'OWNER', 'Tenant B');
    users.OUTSIDER = await loginAs(ctx.app, outsider.email);
    return { ...ctx, org, users };
  }

  it('members can read the organization with their role', async () => {
    const { org, users } = await scenario();
    for (const role of ['OWNER', 'MANAGER', 'STAFF']) {
      const res = await users[role]!.agent.get(`/api/v1/organizations/${org.id}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ id: org.id, name: 'Tenant A', myRole: role });
    }
  });

  it('SEC-AUTHZ-02 non-members get 404 (indistinguishable from a missing org)', async () => {
    const { org, users } = await scenario();
    const res = await users.OUTSIDER!.agent.get(`/api/v1/organizations/${org.id}`);
    const missing = await users.OUTSIDER!.agent.get(`/api/v1/organizations/${MISSING_ID}`);
    expect(res.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(res.body.error.message).toBe(missing.body.error.message);
  });

  it('rejects malformed ids with 400 before querying', async () => {
    const { users } = await scenario();
    const res = await users.OWNER!.agent.get('/api/v1/organizations/1%20OR%201=1');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('SEC-AUTHZ-03 member listing: OWNER/MANAGER allowed, STAFF 403, outsider 404', async () => {
    const { org, users } = await scenario();
    const owner = await users.OWNER!.agent.get(`/api/v1/organizations/${org.id}/members`);
    expect(owner.status).toBe(200);
    expect(owner.body.data.map((m: { role: string }) => m.role)).toEqual(['OWNER', 'MANAGER', 'STAFF']);
    expect(owner.body.data[0]).not.toHaveProperty('passwordHash');
    expect((await users.MANAGER!.agent.get(`/api/v1/organizations/${org.id}/members`)).status).toBe(200);
    const staff = await users.STAFF!.agent.get(`/api/v1/organizations/${org.id}/members`);
    expect(staff.status).toBe(403);
    expect(staff.body.error.code).toBe('FORBIDDEN');
    expect((await users.OUTSIDER!.agent.get(`/api/v1/organizations/${org.id}/members`)).status).toBe(404);
  });

  it('SEC-AUTHZ-01 unauthenticated access is 401', async () => {
    const { app, org } = await scenario();
    expect((await request(app).get(`/api/v1/organizations/${org.id}`)).status).toBe(401);
    expect((await request(app).get('/api/v1/organizations')).status).toBe(401);
  });
});
