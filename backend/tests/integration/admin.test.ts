import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createUser, loginAs } from '../helpers/factories.js';
import { createTestApp } from '../helpers/test-app.js';

describe('ADM-01 / SEC-AUTHZ-04 admin audit logs', () => {
  it('401 without a session, 403 for regular users', async () => {
    const { app, prisma } = createTestApp();
    expect((await request(app).get('/api/v1/admin/audit-logs')).status).toBe(401);
    const user = await createUser(prisma);
    const s = await loginAs(app, user.email);
    const res = await s.agent.get('/api/v1/admin/audit-logs');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('admins can page through audit entries newest first', async () => {
    const { app, prisma } = createTestApp();
    const admin = await createUser(prisma, { platformRole: 'ADMIN' });
    const s = await loginAs(app, admin.email); // writes auth.login.succeeded
    await request(app).post('/api/v1/auth/login').send({ email: 'ghost@example.com', password: 'whatever pw' });
    await request(app).post('/api/v1/auth/login').send({ email: 'ghost@example.com', password: 'whatever pw' });

    const page1 = await s.agent.get('/api/v1/admin/audit-logs?limit=2');
    expect(page1.status).toBe(200);
    expect(page1.body.data.map((e: { action: string }) => e.action)).toEqual(['auth.login.failed', 'auth.login.failed']);
    expect(page1.body.data[0]).not.toHaveProperty('metadata');
    const page2 = await s.agent.get(`/api/v1/admin/audit-logs?limit=2&cursor=${page1.body.page.nextCursor}`);
    expect(page2.body.data.map((e: { action: string }) => e.action)).toEqual(['auth.login.succeeded']);
    expect(page2.body.page.nextCursor).toBeNull();
  });
});
