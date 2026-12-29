import { Router } from 'express';
import { availabilityQuerySchema, quoteRequestSchema, venueIdParamsSchema, venueSearchQuerySchema } from '@event-platform/shared';
import { FRESH, parseInput, sendData, sendPage } from '../../lib/http.js';
/** Public, read-only discovery endpoints (published venues only). */
export function venueRouter(venues) {
    const router = Router();
    router.get('/', async (req, res) => {
        const q = parseInput(venueSearchQuerySchema, req.query);
        const { items, nextCursor } = await venues.search(q);
        res.setHeader('Cache-Control', FRESH);
        sendPage(res, items, { nextCursor, limit: q.limit });
    });
    router.get('/:venueId/availability', async (req, res) => {
        const { venueId } = parseInput(venueIdParamsSchema, req.params);
        const { date } = parseInput(availabilityQuerySchema, req.query);
        res.setHeader('Cache-Control', 'no-store'); // availability must never be served stale
        sendData(res, 200, await venues.dayAvailability(venueId, date));
    });
    router.post('/:venueId/quote', async (req, res) => {
        const { venueId } = parseInput(venueIdParamsSchema, req.params);
        const input = parseInput(quoteRequestSchema, req.body);
        res.setHeader('Cache-Control', 'no-store');
        sendData(res, 200, await venues.quote(venueId, input));
    });
    router.get('/:slug', async (req, res) => {
        res.setHeader('Cache-Control', FRESH);
        sendData(res, 200, await venues.getBySlug(String(req.params.slug)));
    });
    return router;
}
//# sourceMappingURL=venue.routes.js.map