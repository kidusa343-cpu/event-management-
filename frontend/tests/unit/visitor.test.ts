// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { visitorHeaders } from '@/lib/visitor';
import { config, proxy } from '@/proxy';

const KEY = 'web-tier-key-for-tests-0123456789abcdef';
const behind = (proxies: string, key = KEY) => {
  vi.stubEnv('WEB_API_KEY', key);
  vi.stubEnv('WEB_TRUSTED_PROXIES', proxies);
};
/** What the API receives: Next applies the headers the proxy overrides before it forwards a request. */
const passedOn = (request: NextRequest) => {
  const response = proxy(request);
  const names = (response.headers.get('x-middleware-override-headers') ?? '').split(',');
  return new Headers(names.map((name): [string, string] => [name, response.headers.get(`x-middleware-request-${name}`) ?? '']));
};

afterEach(() => vi.unstubAllEnvs());

describe('RATE-WEB telling the API which visitor a request is for', () => {
  it('RATE-WEB-01 reads the address the nearest trusted proxy saw, never what the visitor claims', () => {
    behind('1');
    expect(visitorHeaders('6.6.6.6, 203.0.113.7')).toEqual({ 'x-web-key': KEY, 'x-client-address': '203.0.113.7' });
    behind('2');
    expect(visitorHeaders('6.6.6.6, 203.0.113.7, 10.0.0.2')).toEqual({ 'x-web-key': KEY, 'x-client-address': '203.0.113.7' });
    expect(visitorHeaders('2001:db8::7 , 10.0.0.2')).toEqual({ 'x-web-key': KEY, 'x-client-address': '2001:db8::7' });
  });

  it('RATE-WEB-02 names nobody when it cannot know: no trusted proxy, no header, or a list that is too short', () => {
    behind('0');
    expect(visitorHeaders('203.0.113.7')).toEqual({ 'x-web-key': KEY });
    behind('');
    expect(visitorHeaders('203.0.113.7')).toEqual({ 'x-web-key': KEY });
    behind('not a number');
    expect(visitorHeaders('203.0.113.7')).toEqual({ 'x-web-key': KEY });
    behind('2');
    expect(visitorHeaders('203.0.113.7')).toEqual({ 'x-web-key': KEY });
    expect(visitorHeaders(null)).toEqual({ 'x-web-key': KEY });
  });

  it('RATE-WEB-03 without a key (development) it says nothing at all', () => {
    behind('1', '');
    expect(visitorHeaders('203.0.113.7')).toEqual({});
  });

  it('RATE-WEB-04 browser calls get the same treatment, and what a browser sends under these names is thrown away', () => {
    const call = (headers: Record<string, string>) => new NextRequest('http://localhost:3000/api/v1/vendors', { headers });
    const forged = { 'x-web-key': 'guess', 'x-client-address': '6.6.6.6', 'x-forwarded-for': '6.6.6.6, 203.0.113.7', cookie: 'sid=abc' };
    behind('1');
    const known = passedOn(call(forged));
    expect([known.get('x-web-key'), known.get('x-client-address'), known.get('cookie')]).toEqual([KEY, '203.0.113.7', 'sid=abc']);
    behind('0');
    const unknown = passedOn(call(forged));
    expect([unknown.get('x-web-key'), unknown.has('x-client-address')]).toEqual([KEY, false]);
    behind('1', '');
    const none = passedOn(call(forged));
    expect([none.has('x-web-key'), none.has('x-client-address')]).toEqual([false, false]);
  });

  it('RATE-WEB-05 the key never travels back to the browser, and pages keep their security policy', () => {
    behind('1');
    const api = proxy(new NextRequest('http://localhost:3000/api/v1/vendors'));
    expect(api.headers.get('x-web-key')).toBeNull();
    expect(api.headers.get('content-security-policy')).toBeNull();
    const page = proxy(new NextRequest('http://localhost:3000/explore'));
    expect(page.headers.get('x-web-key')).toBeNull();
    expect(page.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(config.matcher.map((m) => m.source)).toContain('/api/:path*');
  });
});
