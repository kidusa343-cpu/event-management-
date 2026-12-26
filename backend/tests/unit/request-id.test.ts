import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { requestId } from '../../src/middleware/request-id.js';

const app = express();
app.use(requestId);
app.get('/', (req, res) => {
  res.json({ id: req.requestId });
});

describe('FND-LOG-01 request id middleware', () => {
  it('generates a UUID when none is supplied and echoes it in the header', async () => {
    const res = await request(app).get('/');
    expect(res.body.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(res.headers['x-request-id']).toBe(res.body.id);
  });

  it.each([
    ['accepts 8-char ids', 'abcd1234', true],
    ['accepts 128-char ids', 'a'.repeat(128), true],
    ['rejects 7-char ids', 'abc1234', false],
    ['rejects 129-char ids', 'a'.repeat(129), false],
    ['rejects spaces/injection', 'abc def ghi', false],
  ])('%s', async (_label, inbound, accepted) => {
    const res = await request(app).get('/').set('X-Request-Id', inbound);
    expect(res.body.id === inbound).toBe(accepted);
  });
});
