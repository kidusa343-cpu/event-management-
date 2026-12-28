import { businessBookingListSchema, businessDashboardSchema, listingSchema, type ListingCard } from '@event-platform/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEV_CUSTOMER_EMAIL, DEV_VENDOR_BUSINESS_SLUG, seedVendorAccount } from '../../src/seed/vendor-account.js';
import { runSeed } from '../../src/seed/run-seed.js';
import { resetDatabase } from '../helpers/db.js';
import { createUser, loginAs, withCsrf, type LoggedIn } from '../helpers/factories.js';
import { createTestApp } from '../helpers/test-app.js';

const { app, prisma } = createTestApp();
const ADMIN = { adminEmail: 'dev-admin@test.local', adminPassword: 'a-Unique-dev-secret-42' };
const VENDOR = { email: 'dev-vendor@test.local', password: 'another-Unique-secret-7' };

let s: LoggedIn;
let base: string;

describe('SEED-VENDOR the vendor test account', () => {
  beforeEach(async () => {
    await resetDatabase(prisma);
    expect(await seedVendorAccount(prisma, VENDOR)).toEqual({ email: VENDOR.email, created: true, passwordUpdated: false, businessCreated: true });
    s = await loginAs(app, VENDOR.email, VENDOR.password);
    const org = await prisma.organization.findUniqueOrThrow({ where: { slug: DEV_VENDOR_BUSINESS_SLUG } });
    base = `/api/v1/organizations/${org.id}`;
  });

  it('signs in as an ordinary verified user who owns one business, never an administrator', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: VENDOR.email }, include: { memberships: { include: { organization: true } } } });
    expect(user).toMatchObject({ platformRole: 'USER', displayName: expect.stringContaining('dev-only') });
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.memberships.map((m) => [m.role, m.organization.slug])).toEqual([['OWNER', DEV_VENDOR_BUSINESS_SLUG]]);
  });

  it('finds its listings ready to use, and customers find the published ones', async () => {
    const cards = (await s.agent.get(`${base}/listings`)).body.data as ListingCard[];
    expect(cards.map((c) => [c.name, c.status]).sort()).toEqual([
      ['Blue Hour Pavilion', 'PUBLISHED'], ['Signature Dining', 'DRAFT'], ['Signature Floral & Décor', 'PUBLISHED'], ['Signature Motors', 'PUBLISHED'],
    ]);
    for (const c of cards) {
      const l = listingSchema.parse((await s.agent.get(`${base}/listings/${c.id}`)).body.data);
      expect([c.name, l.checklist.some((x) => !x.done)]).toEqual([c.name, c.status === 'DRAFT']);
      const page = await request(app).get(`/api/v1/${c.kind === 'VENUE' ? 'venues' : 'vendors'}/${c.slug}`);
      expect([c.name, page.status]).toEqual([c.name, c.status === 'DRAFT' ? 404 : 200]);
      expect(JSON.stringify(page.body)).not.toMatch(/dev-only|test account|Sample Customer/i);
    }
  });

  it('has bookings in every section of the booking page, made at real prices', async () => {
    const list = async (bucket: string) => businessBookingListSchema.parse((await s.agent.get(`${base}/bookings?bucket=${bucket}`)).body.data);
    expect((await list('new')).counts).toEqual({ new: 1, confirmed: 4, upcoming: 3, completed: 5, cancelled: 1 });
    for (const bucket of ['new', 'confirmed', 'completed']) {
      for (const b of (await list(bucket)).items) expect(b.lines.reduce((n, l) => n + l.amountMinor, 0)).toBe(b.totalMinor);
    }
    const d = businessDashboardSchema.parse((await s.agent.get(`${base}/dashboard`)).body.data);
    expect(d.listings).toEqual({ active: 3, drafts: 1 });
    expect(d.performance!.months.filter((m) => m.bookings > 0).length).toBeGreaterThanOrEqual(3);
    expect(d.requests).toHaveLength(1);
  });

  it('nobody can sign in as the sample customer', async () => {
    const res = await request(app).post('/api/v1/auth/login').set('Origin', 'http://localhost:3000').send({ email: DEV_CUSTOMER_EMAIL, password: VENDOR.password });
    expect(res.status).not.toBe(200);
  });

  it('a second seed keeps everything the account changed', async () => {
    const [card] = (await s.agent.get(`${base}/listings`)).body.data as ListingCard[];
    await s.agent.patch(`${base}/listings/${card!.id}`).set(withCsrf(s)).send({ name: 'My own name' }).expect(200);
    const before = [await prisma.vendorBooking.count(), await prisma.booking.count(), await prisma.vendor.count(), await prisma.venue.count()];
    expect(await seedVendorAccount(prisma, VENDOR)).toEqual({ email: VENDOR.email, created: false, passwordUpdated: false, businessCreated: false });
    expect([await prisma.vendorBooking.count(), await prisma.booking.count(), await prisma.vendor.count(), await prisma.venue.count()]).toEqual(before);
    expect((await s.agent.get(`${base}/listings/${card!.id}`)).body.data.name).toBe('My own name');
    // A new password in .env replaces the old one and ends its sessions.
    expect((await seedVendorAccount(prisma, { ...VENDOR, password: 'rotated-Unique-secret-8' })).passwordUpdated).toBe(true);
    await s.agent.get(`${base}/listings`).expect(401);
  });

  it('refuses to take over an account that belongs to someone else', async () => {
    const other = await createUser(prisma, { email: 'someone@test.local' });
    await expect(seedVendorAccount(prisma, { ...VENDOR, email: other.email })).rejects.toThrow(/someone else/);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).passwordHash).toBe(other.passwordHash);
  });

  it('the seed command creates it only when it is configured', async () => {
    await resetDatabase(prisma);
    expect((await runSeed(prisma, ADMIN)).vendorAccount).toBeNull();
    expect(await prisma.organization.count({ where: { slug: DEV_VENDOR_BUSINESS_SLUG } })).toBe(0);
    expect((await runSeed(prisma, { ...ADMIN, vendor: VENDOR })).vendorAccount).toMatchObject({ created: true, businessCreated: true });
  }, 120_000);
});
