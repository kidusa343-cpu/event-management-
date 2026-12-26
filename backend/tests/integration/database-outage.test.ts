import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '../../src/lib/prisma.js';
import { createTestApp } from '../helpers/test-app.js';

/**
 * Regression for the 2026-12-21 /venues outage: Postgres was stopped, the venue search (a raw query)
 * failed with Prisma P2010 and the API answered 500 INTERNAL_ERROR. A database outage must surface
 * as 503 SERVICE_UNAVAILABLE on every path, and readiness must report it.
 */
describe('FND-ERR-02 database unreachable', () => {
  // Port 1 on loopback refuses connections immediately: a real driver error, no mocks.
  const down = createPrismaClient({ databaseUrl: 'postgresql://nobody:nothing@127.0.0.1:1/none', dbPoolMax: 2, dbStatementTimeoutMs: 1_000 });
  const { app } = createTestApp({ prisma: down });
  afterAll(() => down.$disconnect());

  it.each([
    ['venue search (raw query)', '/api/v1/venues?limit=1'],
    ['featured venue search (raw query)', '/api/v1/venues?featured=true&limit=12'],
    ['venue detail (model query)', '/api/v1/venues/some-venue'],
  ])('%s answers 503 with the standard envelope, no internals', async (_name, path) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable', requestId: res.headers['x-request-id'] },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/5433|127\.0\.0\.1|P2010|P1001|reach database/i);
  });

  it('readiness reports the database as down', async () => {
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(503);
  });
});
