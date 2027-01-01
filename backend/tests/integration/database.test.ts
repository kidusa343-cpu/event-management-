import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createUser } from '../helpers/factories.js';
import { getTestPrisma } from '../helpers/test-app.js';

describe('FND-DB-01 database-level integrity controls', () => {
  it('migrations produced the expected tables', async () => {
    const prisma = getTestPrisma();
    const rows = await prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`;
    expect(rows.map((r) => r.table_name)).toEqual([
      '_prisma_migrations',
      'audit_logs',
      'booking_requests',
      'bookings',
      'events',
      'flight_bookings',
      'guest_invitations',
      'listing_photos',
      'memberships',
      'notification_preferences',
      'notifications',
      'organizations',
      'selections',
      'sessions',
      'user_tokens',
      'users',
      'vendor_blackouts',
      'vendor_booking_slots',
      'vendor_bookings',
      'vendor_extras',
      'vendor_images',
      'vendor_packages',
      'vendor_reviews',
      'vendor_service_blackouts',
      'vendor_service_images',
      'vendor_services',
      'vendors',
      'venue_blackouts',
      'venue_fees',
      'venue_images',
      'venue_opening_hours',
      'venue_pricing_rules',
      'venue_reviews',
      'venue_spaces',
      'venues',
      'workspace_activity',
      'workspace_files',
      'workspace_guests',
      'workspace_idea_collections',
      'workspace_ideas',
      'workspace_invitations',
      'workspace_items',
      'workspace_members',
      'workspace_records',
      'workspace_schedule_entries',
      'workspace_suggestion_attachments',
      'workspace_suggestion_comments',
      'workspace_suggestion_events',
      'workspace_suggestions',
      'workspace_tasks',
      'workspaces',
    ]);
  });

  it('BKG-DB confirmed bookings are protected by a GiST exclusion constraint (no overlapping blocks per venue)', async () => {
    const prisma = getTestPrisma();
    const rows = await prisma.$queryRaw<{ conname: string; def: string }[]>`
      SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'bookings_no_overlap' AND contype = 'x'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.def).toContain('EXCLUDE USING gist');
    expect(rows[0]!.def).toContain("WHERE ((status = 'CONFIRMED'");
  });

  it('DB-IDX-01 the hand-written search indexes are there (a generated migration once dropped four of them unnoticed)', async () => {
    const rows = await getTestPrisma().$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
         AND (indexdef LIKE '%USING gin%' OR indexname LIKE '%_order_idx' OR indexname = 'workspace_members_one_owner') ORDER BY indexname`;
    expect(rows.map((r) => r.indexname)).toEqual([
      'vendors_city_trgm_idx',
      'vendors_listing_order_idx',
      'vendors_name_trgm_idx',
      'vendors_tags_idx',
      'venues_listing_order_idx',
      'venues_name_trgm_idx',
      'venues_place_order_idx',
      'workspace_members_one_owner',
    ]);
  });

  it('DB-IDX-03 both search indexes hold every column the filters read, so a search never fetches the venues it leaves out', async () => {
    const rows = await getTestPrisma().$queryRaw<{ name: string; def: string }[]>`
      SELECT indexname AS name, indexdef AS def FROM pg_indexes WHERE indexname IN ('venues_listing_order_idx', 'venues_place_order_idx') ORDER BY 1`;
    expect(rows).toHaveLength(2);
    for (const { name, def } of rows) {
      const included = (/INCLUDE \(([^)]+)\)/.exec(def)?.[1] ?? '').split(', ');
      expect(included, name).toEqual(expect.arrayContaining(['category', 'max_capacity', 'event_types', 'open_days']));
    }
  });

  it('DB-IDX-02 the schema describes the database: the next generated migration would change nothing', () => {
    const root = fileURLToPath(new URL('../..', import.meta.url));
    const diff = spawnSync(
      process.execPath,
      [fileURLToPath(import.meta.resolve('prisma/build/index.js')), 'migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--script', '--exit-code'],
      { cwd: root, encoding: 'utf8', env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST } },
    );
    expect(diff.stdout.trim()).toBe('-- This is an empty migration.');
    expect(diff.status).toBe(0);
  }, 60_000);

  it('DB-MIG-01 suggested tasks from before get their new names; where two would get the same one, both tasks stay', async () => {
    const prisma = getTestPrisma();
    const user = await createUser(prisma);
    const event = () => prisma.workspace.create({ data: { ownerId: user.id, name: 'From before', eventType: 'WEDDING' } });
    const add = async (workspaceId: string, tasks: [key: string, title: string, removed?: boolean][]) => {
      for (const [i, [suggestedKey, title, removed]] of tasks.entries()) {
        await prisma.workspaceTask.create({ data: { workspaceId, suggestedKey, title, createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)), deletedAt: removed ? new Date() : null } });
      }
    };
    const keys = async (workspaceId: string) =>
      (await prisma.workspaceTask.findMany({ where: { workspaceId }, orderBy: { createdAt: 'asc' } })).map((t) => [t.title, t.suggestedKey]);
    const [a, b, c] = [await event(), await event(), await event()];
    await add(a.id, [['decor', 'Decor'], ['decorations', 'Decorations'], ['book-venue', 'Book the venue'], ['cake', 'Order the cake']]);
    await add(b.id, [['food', 'Food'], ['catering', 'Book catering'], ['catering-tasting', 'Tasting']]);
    await add(c.id, [['catering', 'Book catering', true], ['drinks-food', 'Food and drinks'], ['music', 'Music', true], ['lineup', 'Line-up', true]]);

    // The part of the migration that changes data, as it runs on a database with tasks in it.
    const sql = readFileSync(new URL('../../prisma/migrations/20261228230000_event_checklist/migration.sql', import.meta.url), 'utf8');
    const data = sql.replaceAll(/^--.*$/gm, '').split(';').map((x) => x.trim()).filter((x) => x && !x.startsWith('ALTER '));
    expect(data.length).toBeGreaterThan(0);
    await prisma.$transaction(data.map((x) => prisma.$executeRawUnsafe(x)));

    expect(await keys(a.id)).toEqual([['Decor', 'decoration'], ['Decorations', null], ['Book the venue', 'venue'], ['Order the cake', 'cake']]);
    expect(await keys(b.id)).toEqual([['Food', 'food'], ['Book catering', null], ['Tasting', null]]);
    // A removed one does not stand in the way, and still says that the customer did not want it.
    expect(await keys(c.id)).toEqual([['Book catering', 'food'], ['Food and drinks', 'food'], ['Music', 'entertainment'], ['Line-up', 'entertainment']]);
  });

  it('SEC-LOG audit_logs is append-only (UPDATE and DELETE rejected by trigger)', async () => {
    const prisma = getTestPrisma();
    const entry = await prisma.auditLog.create({ data: { action: 'test.event' } });
    await expect(prisma.auditLog.update({ where: { id: entry.id }, data: { action: 'tampered' } })).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: entry.id } })).rejects.toThrow(/append-only/);
    expect((await prisma.auditLog.findUniqueOrThrow({ where: { id: entry.id } })).action).toBe('test.event');
  });

  it('rejects non-normalized emails even if application validation is bypassed', async () => {
    const prisma = getTestPrisma();
    await expect(
      prisma.user.create({ data: { email: 'Mixed@Example.com', displayName: 'x', passwordHash: 'x' } }),
    ).rejects.toThrow(/users_email_normalized_chk/);
  });

  it('enforces one membership per user per organization', async () => {
    const prisma = getTestPrisma();
    const user = await createUser(prisma);
    const org = await prisma.organization.create({ data: { name: 'X', slug: 'x-unique', kind: 'VENDOR' } });
    await prisma.membership.create({ data: { organizationId: org.id, userId: user.id, role: 'STAFF' } });
    await expect(
      prisma.membership.create({ data: { organizationId: org.id, userId: user.id, role: 'OWNER' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('deleting a user cascades sessions/memberships but keeps audit history', async () => {
    const prisma = getTestPrisma();
    const user = await createUser(prisma);
    await prisma.session.create({
      data: { userId: user.id, tokenHash: 'a'.repeat(64), csrfTokenHash: 'b'.repeat(64), expiresAt: new Date(Date.now() + 60_000) },
    });
    await prisma.auditLog.create({ data: { action: 'x', actorUserId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
    expect(await prisma.session.count()).toBe(0);
    expect(await prisma.auditLog.count({ where: { actorUserId: user.id } })).toBe(1);
  });
});
