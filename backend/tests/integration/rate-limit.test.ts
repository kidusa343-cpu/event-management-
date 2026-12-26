import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/test-app.js';

describe('SEC-API-03 rate limiting', () => {
  it('limits auth endpoints per IP and returns the 429 envelope with RateLimit headers', async () => {
    const { app } = createTestApp({ env: { AUTH_RATE_LIMIT_MAX: '3' } });
    const attempt = () => request(app).post('/api/v1/auth/login').send({ email: 'x@example.com', password: 'pw' });
    for (let i = 0; i < 3; i += 1) expect((await attempt()).status).toBe(401);
    const limited = await attempt();
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(limited.headers.ratelimit ?? limited.headers['ratelimit-policy']).toBeDefined();
  });

  it('applies a global API limit but never limits health probes', async () => {
    const { app } = createTestApp({ env: { RATE_LIMIT_MAX: '2' } });
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(429);
    for (let i = 0; i < 5; i += 1) {
      expect((await request(app).get('/api/v1/health/live')).status).toBe(200);
      expect((await request(app).get('/health/ready')).status).toBe(200);
    }
  });
});
