import type { Prisma } from './prisma.js';

/**
 * A listing's own lock, held until the transaction ends (transaction advisory lock, `listing:<id>`).
 *
 * Bookings hold it shared while they check the listing, its dates and its price and write the booking;
 * whoever changes the listing or its calendar holds it alone. So a change is either seen by a booking or
 * waits for it: nobody books a date that was just closed, a listing that was just taken down, or a price
 * that just changed. Bookings do not wait for each other here — the unique slot index and the
 * `bookings_no_overlap` constraint decide between those.
 */
const key = (id: string) => `listing:${id}`;

export async function changeListing(tx: Prisma.TransactionClient, id: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key(id)}, 0))`;
}

export async function holdListing(tx: Prisma.TransactionClient, id: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended(${key(id)}, 0))`;
}

/**
 * For venue bookings: the listing held shared, and confirmations of the same venue one after another
 * (`booking:venue:<id>`), in one round trip. Nobody holds a listing alone and then waits for the second
 * lock, so the two cannot block each other.
 */
export async function holdVenueForBooking(tx: Prisma.TransactionClient, id: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended(${key(id)}, 0)), pg_advisory_xact_lock(hashtextextended(${`booking:venue:${id}`}, 0))`;
}
