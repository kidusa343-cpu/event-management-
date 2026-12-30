import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { SAMPLE_VENUES } from '../../src/seed/demo-international.js';
import { DEMO_VENUES, venuePhoto } from '../../src/seed/demo-venues.js';
import { DEV_ADMIN_DISPLAY_NAME, runSeed } from '../../src/seed/run-seed.js';
import { createTestApp } from '../helpers/test-app.js';

const config = { adminEmail: 'dev-admin@example.test', adminPassword: 'seed-Secret-for-tests-91' };

describe('SEED development seed', () => {
  it('creates a hashed, verified, labelled dev admin who can log in, plus demo venues', async () => {
    const { app, prisma } = createTestApp();
    const result = await runSeed(prisma, config);
    expect(result).toMatchObject({ adminCreated: true, venues: SAMPLE_VENUES.length });

    const admin = await prisma.user.findUniqueOrThrow({ where: { email: config.adminEmail } });
    expect(admin.passwordHash).toMatch(/^\$argon2id\$/);
    expect(admin.passwordHash).not.toContain(config.adminPassword);
    expect(admin).toMatchObject({ platformRole: 'ADMIN', displayName: DEV_ADMIN_DISPLAY_NAME });
    expect(admin.emailVerifiedAt).not.toBeNull();

    const login = await request(app).post('/api/v1/auth/login').set('Origin', 'http://localhost:3000').send({ email: config.adminEmail, password: config.adminPassword });
    expect(login.status).toBe(200);

    const venues = await prisma.venue.findMany({ include: { images: true } });
    expect(venues).toHaveLength(SAMPLE_VENUES.length);
    expect(venues.every((v) => v.isDemo && v.status === 'PUBLISHED')).toBe(true);
    expect(venues.every((v) => v.images.length >= 3 && v.images.every((i) => i.url.startsWith('/venues/')))).toBe(true);
    for (const v of venues) {
      const source = SAMPLE_VENUES.find((d) => d.slug === v.slug)!;
      expect(v.images.map((i) => i.url).sort(), v.slug).toEqual(source.images.map((_, i) => venuePhoto(source, i + 1)).sort());
    }

    const list = await request(app).get('/api/v1/venues?limit=50');
    expect(list.body.data).toHaveLength(SAMPLE_VENUES.length);
    expect(list.body.data.every((v: { isDemo: boolean }) => v.isDemo)).toBe(true);
  });

  it('is repeatable: a second run changes nothing and keeps the same hash', async () => {
    const { prisma } = createTestApp();
    await runSeed(prisma, config);
    const before = await prisma.user.findUniqueOrThrow({ where: { email: config.adminEmail } });
    const counts = async () => [await prisma.venue.count(), await prisma.venueImage.count(), await prisma.venueReview.count(), await prisma.user.count(), await prisma.membership.count()];
    const c1 = await counts();
    const second = await runSeed(prisma, config);
    expect(second).toMatchObject({ adminCreated: false, passwordUpdated: false });
    expect(await counts()).toEqual(c1);
    expect((await prisma.user.findUniqueOrThrow({ where: { email: config.adminEmail } })).passwordHash).toBe(before.passwordHash);
  });

  it('rotates the hash and revokes sessions when the .env password changes', async () => {
    const { app, prisma } = createTestApp();
    await runSeed(prisma, config);
    await request(app).post('/api/v1/auth/login').set('Origin', 'http://localhost:3000').send({ email: config.adminEmail, password: config.adminPassword });
    expect(await prisma.session.count()).toBe(1);
    const rotated = await runSeed(prisma, { ...config, adminPassword: 'another-Secret-for-tests-17' });
    expect(rotated.passwordUpdated).toBe(true);
    expect(await prisma.session.count()).toBe(0);
  });

  it('never overwrites a real (non-demo) venue that shares a slug', async () => {
    const { prisma } = createTestApp();
    await runSeed(prisma, config);
    await prisma.venue.update({ where: { slug: DEMO_VENUES[0]!.slug }, data: { isDemo: false } });
    await expect(runSeed(prisma, config)).rejects.toThrow(/non-demo/);
  });
});
