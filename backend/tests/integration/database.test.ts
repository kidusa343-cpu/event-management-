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
