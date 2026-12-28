import { UNBOOKABLE_UNITS } from '@event-platform/shared';
import type { PriceUnit } from '../../generated/prisma/client.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';

/**
 * Recomputes a vendor's denormalised starting price (cheapest package) and rating. Call it after
 * any change to the vendor's packages, options or reviews (the seed and the vendor website do), so
 * cards and price/rating sorting never need to aggregate across services at query time.
 */
export async function refreshVendorStats(db: PrismaClient | Prisma.TransactionClient, vendorId: string): Promise<void> {
  const vendor = await db.vendor.findUniqueOrThrow({ where: { id: vendorId }, select: { category: true } });
  // Only packages that can be booked set the "from" price (vehicles are never hired by the hour).
  const refused = (UNBOOKABLE_UNITS[vendor.category] ?? []) as PriceUnit[];
  const [cheapest, rating] = await Promise.all([
    db.vendorPackage.findFirst({
      where: { service: { vendorId, active: true }, ...(refused.length ? { unit: { notIn: refused } } : {}) },
      orderBy: [{ priceMinor: 'asc' }, { id: 'asc' }],
      select: { priceMinor: true, unit: true },
    }),
    db.vendorReview.aggregate({ where: { vendorId }, _avg: { rating: true }, _count: { _all: true } }),
  ]);
  await db.vendor.update({
    where: { id: vendorId },
    data: {
      startingPriceMinor: cheapest?.priceMinor ?? null,
      startingPriceUnit: cheapest?.unit ?? null,
      ratingAverage: rating._avg.rating,
      reviewCount: rating._count._all,
    },
  });
}
