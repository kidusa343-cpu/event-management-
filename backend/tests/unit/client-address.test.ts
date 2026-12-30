import { HEADERS } from '@event-platform/shared';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { Logger } from '../../src/lib/logger.js';
import { clientAddress } from '../../src/middleware/client-address.js';

const KEY = 'k'.repeat(32);

function api(isProduction: boolean) {
  const warn = vi.fn<(message: string) => void>();
  const app = express();
  app.use(clientAddress({ webApiKey: KEY, isProduction }, { warn } as unknown as Logger));
  app.use((req, res) => { res.json({ address: req.clientAddress }); });
  return { app, said: () => warn.mock.calls.map(([message]) => message) };
}

/** A wrong setting on the web server breaks nothing at first: the site only turns visitors away once it is busy. */
describe('RATE-11 a web server that is not set up is noticed at once', () => {
  it.each([['no key', {}], ['another key', { [HEADERS.webKey]: 'x'.repeat(32) }]])('says so once when requests come with %s', async (_what, headers) => {
    const { app, said } = api(true);
    await request(app).get('/venues').set(headers);
    await request(app).get('/venues').set(headers);
    expect(said()).toHaveLength(1);
    expect(said()[0]).toMatch(/WEB_API_KEY/);
    expect(said()[0]).not.toContain('x'.repeat(32));
  });

  it('still says so when the visitor’s address is missing', async () => {
    const { app, said } = api(true);
    await request(app).get('/venues').set({ [HEADERS.webKey]: KEY });
    expect(said()).toHaveLength(1);
    expect(said()[0]).toMatch(/WEB_TRUSTED_PROXIES/);
  });

  it('is silent when all is well, and in development', async () => {
    const live = api(true);
    const res = await request(live.app).get('/venues').set({ [HEADERS.webKey]: KEY, [HEADERS.clientAddress]: '203.0.113.7' });
    expect(res.body).toEqual({ address: '203.0.113.7' });
    expect(live.said()).toEqual([]);
    const dev = api(false);
    await request(dev.app).get('/venues');
    expect(dev.said()).toEqual([]);
  });
});
