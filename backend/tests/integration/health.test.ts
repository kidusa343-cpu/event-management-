import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createPrismaClient } from '../../src/lib/prisma.js';
import { createTestApp } from '../helpers/test-app.js';

describe('FND-HLT health checks', () => {
  it('FND-HLT-01 liveness returns ok without touching the database', async () => {
    const { app } = createTestApp();
    for (const path of ['/health/live', '/api/v1/health/live']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('ok');
      expect(res.body.data.uptimeSeconds).toBeGreaterThanOrEqual(0);
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  it('FND-HLT-02 readiness returns ok when the database answers', async () => {
    const { app } = createTestApp();
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { status: 'ok', checks: { database: 'ok' } } });
  });

  it('FND-HLT-02 readiness returns 503 when the database is unreachable', async () => {
    const unreachable = createPrismaClient({
      databaseUrl: 'postgresql://nobody:nothing@127.0.0.1:1/none_test',
      dbPoolMax: 1,
      dbStatementTimeoutMs: 1000,
    });
    const { app } = createTestApp({ prisma: unreachable });
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ data: { status: 'unavailable', checks: { database: 'fail' } } });
    await unreachable.$disconnect();
  });

  it('liveness still works when the database is down', async () => {
    const unreachable = createPrismaClient({
      databaseUrl: 'postgresql://nobody:nothing@127.0.0.1:1/none_test',
      dbPoolMax: 1,
      dbStatementTimeoutMs: 1000,
    });
    const { app } = createTestApp({ prisma: unreachable });
    expect((await request(app).get('/health/live')).status).toBe(200);
    await unreachable.$disconnect();
  });
});
