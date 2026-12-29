import { describe, expect, it, vi } from 'vitest';
import { requestInit, requestUrl, stubFetch, vendorDetail, vendorSummary } from '../helpers';

vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => ({ name: 'sid', value: 'opaque-session' }) }) }));

const api = await import('@/lib/server-api');
const API = 'http://127.0.0.1:4000/api/v1';

describe('EXP-SSR vendor marketplace API access', () => {
  it('searches vendors anonymously, dropping empty filters and joining tags', async () => {
    const fetchMock = stubFetch({ status: 200, body: { data: [vendorSummary(1)], page: { nextCursor: null, limit: 12 } } });
    const page = await api.searchVendors({ category: 'FOOD_CATERING', location: '', tags: ['cuisine:ethiopian', 'service:buffet'], sort: 'price' });
    expect(page.data[0]!.name).toBe('Vendor 1');
    expect(requestUrl(fetchMock)).toBe(`${API}/vendors?category=FOOD_CATERING&tags=cuisine%3Aethiopian%2Cservice%3Abuffet&sort=price`);
    expect(requestInit(fetchMock).headers).toEqual({ Accept: 'application/json' });
  });

  it('loads a vendor, or null when it does not exist', async () => {
    stubFetch({ status: 200, body: { data: vendorDetail() } });
    expect((await api.getVendor('vendor-1'))!.services).toHaveLength(2);
    stubFetch({ status: 404, body: {} });
    expect(await api.getVendor('missing')).toBeNull();
    stubFetch({ status: 503, body: {} });
    await expect(api.getVendor('vendor-1')).rejects.toMatchObject({ status: 503 });
  });

  it('loads category counts and rejects contract drift', async () => {
    const fetchMock = stubFetch({ status: 200, body: { data: [{ category: 'TRANSPORTATION', vendorCount: 3, coverImage: null }] } });
    expect(await api.getVendorCategories()).toEqual([{ category: 'TRANSPORTATION', vendorCount: 3, coverImage: null }]);
    expect(requestUrl(fetchMock)).toBe(`${API}/vendors/categories`);
    stubFetch({ status: 200, body: { data: [{ category: 'SPACESHIPS', vendorCount: 1, coverImage: null }] } });
    await expect(api.getVendorCategories()).rejects.toMatchObject({ status: 502 });
  });
});
