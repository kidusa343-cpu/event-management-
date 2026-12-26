import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { healthRouter } from '../../src/modules/health/health.routes.js';
import type { Logger } from '../../src/lib/logger.js';

const logger = { warn: vi.fn() } as unknown as Logger;

function appWith(pingDatabase: () => Promise<unknown>, readinessTimeoutMs?: number) {
  const app = express();
  app.use('/health', healthRouter({ pingDatabase, logger, ...(readinessTimeoutMs === undefined ? {} : { readinessTimeoutMs }) }));
  return app;
}

describe('FND-HLT health router (PERF-01 optimisations)', () => {
  it('liveness sends JSON with no-store and a correct Content-Length, without an ETag', async () => {
    const res = await request(appWith(() => Promise.resolve())).get('/health/live');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['etag']).toBeUndefined();
    expect(Number(res.headers['content-length'])).toBe(Buffer.byteLength(res.text));
    expect(res.body.data.status).toBe('ok');
  });

  it('concurrent readiness probes share one in-flight database ping', async () => {
    let release!: () => void;
    const ping = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    const app = appWith(ping);
    const pending = Promise.all([1, 2, 3].map(() => request(app).get('/health/ready').then((r) => r)));
    await vi.waitFor(() => expect(ping).toHaveBeenCalledTimes(1));
    // Give the other two requests time to arrive while the first ping is still pending.
    await new Promise((r) => setTimeout(r, 50));
    release();
    const responses = await pending;
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it('does not cache a settled result: the next probe pings again and sees a failure', async () => {
    const ping = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('db down'));
    const app = appWith(ping);
    expect((await request(app).get('/health/ready')).status).toBe(200);
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ data: { status: 'unavailable', checks: { database: 'fail' } } });
    expect(ping).toHaveBeenCalledTimes(2);
  });

  it('a ping that exceeds the timeout reports unavailable', async () => {
    const app = appWith(() => new Promise(() => undefined), 20);
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(503);
  });
});
