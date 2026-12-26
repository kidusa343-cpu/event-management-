import { Router } from 'express';
import { vendorSearchQuerySchema, vendorSlugParamsSchema } from '@event-platform/shared';
import { parseInput, sendData, sendPage } from '../../lib/http.js';
import type { VendorDiscoveryService } from './vendor.service.js';

/** Public, read-only vendor discovery (published vendors only). Browsing needs no venue or event. */
export function vendorRouter(vendors: VendorDiscoveryService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = parseInput(vendorSearchQuerySchema, req.query);
    const { items, nextCursor } = await vendors.search(q);
    res.setHeader('Cache-Control', 'public, max-age=30');
    sendPage(res, items, { nextCursor, limit: q.limit });
  });

  router.get('/categories', async (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=30');
    sendData(res, 200, await vendors.categories());
  });

  router.get('/:slug', async (req, res) => {
    const { slug } = parseInput(vendorSlugParamsSchema, req.params);
    // Booked dates are informational here (no booking is made from this page); 30 s is fresh enough.
    res.setHeader('Cache-Control', 'public, max-age=30');
    sendData(res, 200, await vendors.getBySlug(slug));
  });

  return router;
}
