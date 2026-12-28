// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/photos/[id]/route';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const ask = (id: string, headers: Record<string, string> = {}) => GET(new Request(`http://site.test/photos/${id}`, { headers }), { params: Promise.resolve({ id }) });
const upstream = (status: number, headers: Record<string, string> = {}, body: string | null = null) => {
  const mock = vi.fn(async () => new Response(body, { status, headers }));
  vi.stubGlobal('fetch', mock);
  return mock;
};

describe('VW-PH photos vendors uploaded', () => {
  it('VW-PH-01 passes the photo on with its protective headers and nothing else', async () => {
    const mock = upstream(200, { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable', etag: '"abc"', 'x-content-type-options': 'nosniff', 'set-cookie': 'sid=leak', 'x-internal': 'api-1' }, 'jpeg-bytes');
    const answer = await ask(ID);
    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe('jpeg-bytes');
    expect(Object.fromEntries(answer.headers)).toEqual({ 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable', etag: '"abc"', 'x-content-type-options': 'nosniff' });
    expect(mock).toHaveBeenCalledWith(`http://127.0.0.1:4000/api/v1/photos/${ID}`, { cache: 'no-store', headers: {} });
  });

  it('VW-PH-02 a photo the browser already has is not sent again', async () => {
    const mock = upstream(304, { etag: '"abc"' });
    expect((await ask(ID, { 'if-none-match': '"abc"' })).status).toBe(304);
    expect(mock).toHaveBeenCalledWith(expect.any(String), { cache: 'no-store', headers: { 'If-None-Match': '"abc"' } });
  });

  it('VW-PH-03 only photo ids reach the API; its failures are not shown as photos', async () => {
    const mock = upstream(200);
    expect((await ask('..%2Fauth%2Fme')).status).toBe(404);
    expect(mock).not.toHaveBeenCalled();
    upstream(404);
    expect((await ask(ID)).status).toBe(404);
    upstream(500);
    expect((await ask(ID)).status).toBe(502);
  });
});
