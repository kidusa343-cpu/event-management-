import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestUrl, sampleUser, sampleVenueRef, stubFetch } from '../helpers';
import { LISTING, OPTION, ORG, bookingFixture, calendarFixture, vendorListing } from '../vendor-fixtures';

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined) }) }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
  notFound: () => { throw new Error('NOT FOUND'); },
}));

const server = await import('@/lib/business-server');
const { SupplierContacts } = await import('@/components/planning/SupplierContacts');

const API = 'http://127.0.0.1:4000/api/v1';
const SECOND = '55555555-5555-4555-8555-555555555555';
const org = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `Business ${id.slice(0, 1)}`, slug: `business-${id.slice(0, 1)}`, kind: 'VENDOR', myRole: 'OWNER', createdAt: '2026-12-01T10:00:00.000Z', ...over });
const ok = (data: unknown) => ({ status: 200, body: { data } });
const orgs = (...data: unknown[]) => ({ status: 200, body: { data, page: { nextCursor: null, limit: 100 } } });
const signedOut = { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' } } };
/** The person and their businesses are asked for together, so each answer goes by its address. */
const signedInAs = (me: { status: number; body: unknown }, businesses: { status: number; body: unknown }) => {
  const answer = vi.fn(async (url: string) => {
    const { status, body } = url === `${API}/auth/me` ? me : url === `${API}/organizations?limit=100` ? businesses : { status: 500, body: `unexpected ${url}` };
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', answer);
  return answer;
};

beforeEach(() => {
  jar.clear();
  jar.set('sid', 'opaque-session');
});

describe('VW-SSR which business is open', () => {
  it('VW-SSR-01 opens the remembered business, but only one the person belongs to', async () => {
    jar.set('business', SECOND);
    signedInAs(ok(sampleUser), orgs(org(ORG), org(SECOND)));
    expect((await server.requireBusiness('/vendor/dashboard')).business.id).toBe(SECOND);
    jar.set('business', LISTING); // someone else's, or no longer theirs
    signedInAs(ok(sampleUser), orgs(org(ORG), org(SECOND)));
    const context = await server.requireBusiness('/vendor/dashboard');
    expect(context.business.id).toBe(ORG);
    expect(context.businesses).toHaveLength(2);
    expect(context.can).toEqual({ edit: true, respond: true, editProfile: true });
  });

  it('VW-SSR-02 a member of staff sees the pages but not the buttons that change them', async () => {
    signedInAs(ok(sampleUser), orgs(org(ORG, { myRole: 'STAFF' })));
    const { can } = await server.requireBusiness('/vendor/dashboard');
    expect([can.edit, can.editProfile]).toEqual([false, false]);
  });

  it('VW-SSR-03 signed-out visitors sign in first and come back; new vendors set up their business', async () => {
    signedInAs(signedOut, signedOut);
    await expect(server.requireBusiness('/vendor/listings?x=1')).rejects.toThrow('REDIRECT /vendor/login?next=%2Fvendor%2Flistings%3Fx%3D1');
    signedInAs(ok(sampleUser), orgs());
    await expect(server.requireBusiness('/vendor/listings')).rejects.toThrow('REDIRECT /vendor/setup');
    signedInAs({ status: 503, body: {} }, orgs(org(ORG)));
    await expect(server.requireBusiness('/vendor/listings')).rejects.toMatchObject({ status: 503 }); // never a silent sign-out
    signedInAs(ok(sampleUser), { status: 503, body: {} });
    await expect(server.requireBusiness('/vendor/listings')).rejects.toMatchObject({ status: 503 }); // nor "no business yet"
    jar.clear(); // no session: nothing to ask the API
    const fetchMock = stubFetch();
    await expect(server.requireBusiness('/vendor/listings')).rejects.toThrow('REDIRECT /vendor/login');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('VW-SSR-04 pages of another business are simply not found; real failures are not hidden', async () => {
    const fetchMock = stubFetch({ status: 404, body: {} }, { status: 400, body: {} }, { status: 404, body: {} }, { status: 500, body: {} });
    await expect(server.getListing(ORG, LISTING)).rejects.toThrow('NOT FOUND');
    await expect(server.getListing(ORG, 'not-an-id')).rejects.toThrow('NOT FOUND');
    await expect(server.getBusinessBooking(ORG, 'VENDOR', LISTING)).rejects.toThrow('NOT FOUND');
    await expect(server.getListing(ORG, LISTING)).rejects.toMatchObject({ status: 500 });
    expect(requestUrl(fetchMock)).toBe(`${API}/organizations/${ORG}/listings/${LISTING}`);
  });

  it('VW-SSR-05 loads a listing, a month and a list of bookings for this business only', async () => {
    const list = { bucket: 'upcoming', counts: { new: 0, confirmed: 1, upcoming: 1, completed: 0, cancelled: 0 }, items: [bookingFixture()], hasMore: false };
    const fetchMock = stubFetch(ok(vendorListing()), ok(calendarFixture()), ok(calendarFixture()), ok(list), ok(bookingFixture()), ok([]));
    expect((await server.getListing(ORG, LISTING)).name).toBe('Signature Motors');
    await server.getCalendar(ORG, 'option', OPTION, '2027-02');
    await server.getCalendar(ORG, 'listing', LISTING);
    expect((await server.getBusinessBookings(ORG, 'upcoming')).items).toHaveLength(1);
    expect((await server.getBusinessBooking(ORG, 'VENDOR', LISTING)).customer.name).toBe('Hana Bekele');
    expect(await server.getListings(ORG)).toEqual([]);
    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]).replace(`${API}/organizations/${ORG}`, ''));
    expect(urls).toEqual([`/listings/${LISTING}`, `/calendar/option/${OPTION}?month=2027-02`, `/calendar/listing/${LISTING}`, '/bookings?bucket=upcoming', `/bookings/VENDOR/${LISTING}`, '/listings']);
  });
});

describe('VW-SSR how customers reach the business they booked', () => {
  const contact = { business: 'Signature Events', email: 'hello@example.com', phone: '+251 911 000 000', website: 'https://example.com' };
  const EVENT = '12121212-1212-4212-8212-121212121212';
  const venueBooking = (over: Record<string, unknown>) => ({
    id: LISTING, status: 'CONFIRMED', venue: sampleVenueRef, startsAt: '2027-02-06T16:00:00.000Z', endsAt: '2027-02-06T20:00:00.000Z', timezone: 'UTC', guestCount: 120, eventType: 'WEDDING',
    totalMinor: 100, depositMinor: 30, currency: 'ETB', confirmedAt: '2027-01-01T00:00:00.000Z', eventId: null, workspaceId: EVENT, contact, ...over,
  });

  it('VW-SSR-06 shows contact details of confirmed bookings of this event only', async () => {
    stubFetch(ok([venueBooking({}), venueBooking({ id: OPTION, workspaceId: ORG }), venueBooking({ id: ORG, status: 'CANCELLED' })]), ok([]));
    render(await SupplierContacts({ workspaceId: EVENT }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('link', { name: '+251 911 000 000' })).toHaveAttribute('href', 'tel:+251911000000');
    expect(screen.getByRole('link', { name: 'hello@example.com' })).toHaveAttribute('href', 'mailto:hello@example.com');
    expect(screen.getByRole('link', { name: 'Website' })).toHaveAttribute('rel', 'noopener noreferrer nofollow');
  });

  it('VW-SSR-07 shows nothing while the business has left no details', async () => {
    stubFetch(ok([venueBooking({ contact: { ...contact, email: null, phone: null, website: null } })]), ok([]));
    expect(await SupplierContacts({ workspaceId: EVENT })).toBeNull();
  });
});
