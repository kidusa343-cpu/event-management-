import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, api, apiRequest, readCookie, userMessageFor } from '@/lib/api-client';
import { requestInit, requestUrl, sampleUser, stubFetch } from '../helpers';

describe('FND-FE-02 API client', () => {
  it('readCookie parses and decodes cookies, returning undefined when absent', () => {
    expect(readCookie('csrf_token', 'a=1; csrf_token=abc%3D; b=2')).toBe('abc=');
    expect(readCookie('missing', 'a=1')).toBeUndefined();
    expect(readCookie('a', '')).toBeUndefined();
  });

  it('calls the versioned same-origin path and returns validated data', async () => {
    const fetchMock = stubFetch({ status: 200, body: { data: sampleUser } });
    await expect(api.me()).resolves.toEqual(sampleUser);
    expect(requestUrl(fetchMock)).toBe('/api/v1/auth/me');
    const init = requestInit(fetchMock);
    expect(init.credentials).toBe('same-origin');
    expect(init.method).toBe('GET');
    expect(init.headers['x-csrf-token']).toBeUndefined();
  });

  it('sends JSON and the CSRF header from the cookie on unsafe methods', async () => {
    document.cookie = 'csrf_token=tok123; path=/';
    const fetchMock = stubFetch({ status: 202, body: { data: { message: 'ok' } } });
    await api.register({ email: 'a@b.co', password: 'x'.repeat(12), displayName: 'A' });
    const init = requestInit(fetchMock);
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.headers['x-csrf-token']).toBe('tok123');
    expect(JSON.parse(String(init.body))).toEqual({ email: 'a@b.co', password: 'x'.repeat(12), displayName: 'A' });
  });

  it('omits the CSRF header when no csrf cookie exists', async () => {
    const fetchMock = stubFetch({ status: 204 });
    await expect(api.logout()).resolves.toBeUndefined();
    expect(requestInit(fetchMock).headers['x-csrf-token']).toBeUndefined();
  });

  it('throws a typed ApiError from the error envelope', async () => {
    stubFetch({
      status: 400,
      body: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          requestId: 'req-1',
          details: [{ path: 'email', message: 'bad' }],
        },
      },
    });
    const error = await api.login({ email: 'a@b.co', password: 'x' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', requestId: 'req-1' });
    expect((error as ApiError).details).toEqual([{ path: 'email', message: 'bad' }]);
  });

  it('rejects responses that violate the contract (INVALID_RESPONSE)', async () => {
    stubFetch({ status: 200, body: { data: { ...sampleUser, id: 42 } } });
    await expect(api.me()).rejects.toMatchObject({ code: 'INVALID_RESPONSE', status: 200 });
  });

  it('maps non-envelope error bodies to INVALID_RESPONSE', async () => {
    stubFetch({ status: 502, body: '<html>bad gateway</html>' });
    await expect(api.me()).rejects.toMatchObject({ code: 'INVALID_RESPONSE', status: 502 });
  });

  it('maps unparseable JSON bodies to INVALID_RESPONSE', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json', { status: 500 })));
    await expect(apiRequest('GET', '/x', { schema: z.string() })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('maps network failures to NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(api.me()).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });

  it('accepts a 503 readiness body as data', async () => {
    stubFetch({ status: 503, body: { data: { status: 'unavailable', checks: { database: 'fail' } } } });
    await expect(api.readiness()).resolves.toEqual({ status: 'unavailable', checks: { database: 'fail' } });
  });

  it('verifyEmail and resendVerification call their endpoints', async () => {
    const fetchMock = stubFetch(
      { status: 200, body: { data: { message: 'Email verified' } } },
      { status: 202, body: { data: { message: 'sent' } } },
    );
    await api.verifyEmail('t'.repeat(43));
    await api.resendVerification();
    expect(requestUrl(fetchMock, 0)).toBe('/api/v1/auth/email/verify');
    expect(requestUrl(fetchMock, 1)).toBe('/api/v1/auth/email/resend');
  });

  it.each([
    ['INVALID_CREDENTIALS', 'Email or password is incorrect.'],
    ['RATE_LIMITED', 'Too many attempts. Please wait a minute and try again.'],
    ['VALIDATION_ERROR', 'Please check the highlighted fields.'],
    ['INVALID_OR_EXPIRED_TOKEN', 'This link is invalid or has expired.'],
    ['INTERNAL_ERROR', 'Something went wrong. Please try again.'],
  ] as const)('userMessageFor(%s)', (code, message) => {
    expect(userMessageFor(new ApiError(400, code, 'server text'))).toBe(message);
  });

  it('userMessageFor hides non-API errors and shows network messages', () => {
    expect(userMessageFor(new Error('secret internals'))).toBe('Something went wrong. Please try again.');
    expect(userMessageFor(new ApiError(0, 'NETWORK_ERROR', 'Unable to reach'))).toBe('Unable to reach');
  });
});
