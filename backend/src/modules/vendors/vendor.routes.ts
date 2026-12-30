import { Router } from 'express';
import { vendorCategoriesQuerySchema, vendorSearchQuerySchema, vendorSlugParamsSchema } from '@event-platform/shared';
import { FRESH, parseInput, sendData, sendPage } from '../../lib/http.js';
import type { VendorDiscoveryService } from './vendor.service.js';

/** Public, read-only vendor discovery (published vendors only). Browsing needs no venue or event. */
export function vendorRouter(vendors: VendorDiscoveryService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = parseInput(vendorSearchQuerySchema, req.query);
    const { items, nextCursor } = await vendors.search(q);
    res.setHeader('Cache-Control', FRESH);
    sendPage(res, items, { nextCursor, limit: q.limit });
  });

  router.get('/categories', async (req, res) => {
    const destination = parseInput(vendorCategoriesQuerySchema, req.query);
    res.setHeader('Cache-Control', FRESH);
    sendData(res, 200, await vendors.categories(destination));
  });

  router.get('/:slug', async (req, res) => {
    const { slug } = parseInput(vendorSlugParamsSchema, req.params);
    res.setHeader('Cache-Control', FRESH);
    sendData(res, 200, await vendors.getBySlug(slug));
  });

  return router;
}
