import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bookingRequestDto, requestInit, requestUrl, sampleUser, stubFetch, venueSummary } from '../helpers';

let sid: string | undefined = 'opaque-session';
let forwardedFor: string | undefined;
vi.mock('next/headers', () => ({ 
  headers: async () => new Headers(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}),
  cookies: async () => ({ get: (name: string) => (name === 'sid' && sid ? { name, value: sid } : undefined) }),
}));

const api = await import('@/lib/server-api');
const API = 'http://127.0.0.1:4000/api/v1';

describe('SSR-API server-side API access', () => {
  beforeEach(() => {
    sid = 'opaque-session';
  });

  it('forwards only the session cookie and validates the response', async () => {
    const fetchMock = stubFetch({ status: 200, body: { data: sampleUser } });
    expect(await api.getCurrentUser()).toEqual(sampleUser);
    expect(requestUrl(fetchMock)).toBe(`${API}/auth/me`);
    expect(requestInit(fetchMock).headers).toEqual({ Accept: 'application/json', Cookie: 'sid=opaque-session' });
    expect(requestInit(fetchMock).cache).toBe('no-store');
  });

  it('returns null when the session is over, and does not even ask for visitors without one', async () => {
    const fetchMock = stubFetch({ status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' } } });
    expect(await api.getCurrentUser()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    sid = undefined;
    expect(await api.getCurrentUser()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('RATE-WEB-06 says which visitor a page is for', async () => {
    vi.stubEnv('WEB_API_KEY', 'web-tier-key-for-tests-0123456789abcdef');
    vi.stubEnv('WEB_TRUSTED_PROXIES', '1');
    forwardedFor = '6.6.6.6, 203.0.113.7';
    const fetchMock = stubFetch({ status: 404, body: {} });
    await api.getVenue('nope');
    expect(requestInit(fetchMock).headers).toEqual({ Accept: 'application/json', 'x-web-key': 'web-tier-key-for-tests-0123456789abcdef', 'x-client-address': '203.0.113.7' });
    forwardedFor = undefined;
    vi.unstubAllEnvs();
  });

  it('propagates unexpected failures and rejects contract drift', async () => {
    stubFetch({ status: 500, body: {} });
    await expect(api.getCurrentUser()).rejects.toMatchObject({ status: 500 });
    stubFetch({ status: 200, body: { data: { id: 'not-a-user' } } });
    await expect(api.getCurrentUser()).rejects.toMatchObject({ status: 502 });
  });

  it('searches venues anonymously, dropping empty filters', async () => {
    const fetchMock = stubFetch({ status: 200, body: { data: [venueSummary(1)], page: { nextCursor: null, limit: 12 } } });
    const page = await api.searchVenues({ location: 'Vienna', guests: '', limit: '12' });
    expect(page.data).toHaveLength(1);
    expect(requestUrl(fetchMock)).toBe(`${API}/venues?location=Vienna&limit=12`);
    expect(requestInit(fetchMock).headers).toEqual({ Accept: 'application/json' });
    stubFetch({ status: 200, body: { data: [], page: { nextCursor: null, limit: 12 } } });
    await api.searchVenues({});
  });

  it('maps missing venues and events to null', async () => {
    stubFetch({ status: 404, body: {} }, { status: 400, body: {} }, { status: 404, body: {} });
    expect(await api.getVenue('nope')).toBeNull();
    expect(await api.getEvent('bad-id')).toBeNull();
    expect(await api.getEvent('3b9f3f7e-8a8e-4c55-9d0c-0d6f2f8f1a01')).toBeNull();
    stubFetch({ status: 500, body: {} }, { status: 500, body: {} });
    await expect(api.getVenue('x')).rejects.toMatchObject({ status: 500 });
    await expect(api.getEvent('x')).rejects.toMatchObject({ status: 500 });
  });

  it('loads planning data for the signed-in user', async () => {
    const fetchMock = stubFetch(
      { status: 200, body: { data: [] } },
      { status: 200, body: { data: [bookingRequestDto()] } },
      { status: 200, body: { data: [] } },
      { status: 200, body: { data: [] } },
      { status: 200, body: { data: [], page: { nextCursor: null, limit: 100 } } },
    );
    expect(await api.getSelections()).toEqual([]);
    expect(await api.getBookingRequests()).toHaveLength(1);
    expect(await api.getBookings()).toEqual([]);
    expect(await api.getEvents()).toEqual([]);
    expect(await api.getOrganizations()).toEqual([]);
    expect(fetchMock.mock.calls.map((c) => String(c[0]).replace(API, ''))).toEqual([
      '/me/selections',
      '/booking-requests',
      '/bookings',
      '/events',
      '/organizations?limit=100',
    ]);
  });
});
