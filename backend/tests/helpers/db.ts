import type { PrismaClient } from '../../src/lib/prisma.js';

/**
 * Wipes all application data between tests (schema and migrations are kept).
 *
 * DELETE is used for regular tables because TRUNCATE allocates new relation files and costs
 * ~2 s per call on a small database. audit_logs blocks DELETE by design (append-only trigger),
 * so it is the one table that is TRUNCATEd — and only when it actually contains rows.
 */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction([
    prisma.notification.deleteMany(),
    prisma.workspace.deleteMany(),
    prisma.event.deleteMany(),
    prisma.booking.deleteMany(),
    prisma.bookingRequest.deleteMany(),
    prisma.vendorBooking.deleteMany(),
    prisma.selection.deleteMany(),
    prisma.venue.deleteMany(),
    prisma.vendor.deleteMany(),
    prisma.membership.deleteMany(),
    prisma.organization.deleteMany(),
    prisma.userToken.deleteMany(),
    prisma.session.deleteMany(),
    prisma.user.deleteMany(),
  ]);
  const [row] = await prisma.$queryRaw<{ has_rows: boolean }[]>`SELECT EXISTS (SELECT 1 FROM audit_logs) AS has_rows`;
  if (row?.has_rows) await prisma.$executeRaw`TRUNCATE TABLE audit_logs`;
}
