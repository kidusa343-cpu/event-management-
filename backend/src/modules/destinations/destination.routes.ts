import { Router } from 'express';
import type { Destination } from '@event-platform/shared';
import { FRESH, sendData } from '../../lib/http.js';
import { Prisma, type PrismaClient } from '../../lib/prisma.js';
import { placesIn } from '../venues/venue.service.js';

/** Public: the countries and cities where something is published, whatever its category. */
export function destinationRouter(prisma: PrismaClient): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    const places = await prisma.$queryRaw<{ country: string; city: string }[]>(Prisma.sql`
      ${placesIn(Prisma.empty)}
      SELECT country, city FROM places
      UNION
      SELECT v.country, v.city FROM vendors v WHERE v.status = 'PUBLISHED'`);
    const cities = new Map<string, string[]>();
    for (const { country, city } of places) cities.set(country, [...(cities.get(country) ?? []), city]);
    const byName = (a: string, b: string) => a.localeCompare(b, 'en');
    const destinations: Destination[] = [...cities.keys()].sort(byName).map((country) => ({ country, cities: cities.get(country)!.sort(byName) }));
    res.setHeader('Cache-Control', FRESH);
    sendData(res, 200, destinations);
  });
  return router;
}
