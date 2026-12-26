import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/test-app.js';

describe('FND-ERR-01 / SEC-API-05 error envelope over HTTP', () => {
  it('unknown routes return a 404 envelope whose requestId matches the header', async () => {
    const { app } = createTestApp();
    for (const path of ['/api/v1/nope', '/nope', '/api/v2/auth/me']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: { code: 'NOT_FOUND', message: 'Route not found', requestId: res.headers['x-request-id'] },
      });
    }
  });

  it('FND-LOG-01 propagates a well-formed inbound request id and replaces a malicious one', async () => {
    const { app } = createTestApp();
    const ok = await request(app).get('/health/live').set('X-Request-Id', 'trace-abc-12345');
    expect(ok.headers['x-request-id']).toBe('trace-abc-12345');
    const bad = await request(app).get('/health/live').set('X-Request-Id', '<script>alert(1)</script> "injected"');
    expect(bad.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
