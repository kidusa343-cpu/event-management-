import { Router, type RequestHandler } from 'express';
import { createFlightBookingSchema, flightSearchQuerySchema, idParamsSchema } from '@event-platform/shared';
import { idempotencyKey, parseInput, sendData } from '../../lib/http.js';
import { requireAuth } from '../../middleware/authorize.js';
import { requestMeta } from '../auth/auth.routes.js';
import type { FlightBookingService } from './flight-booking.service.js';
import type { FlightDesk } from './flight-offers.js';

/**
 * Everyone may know which airline flies here; its offers are for people planning an event, so signed in.
 * Never cached: fares move.
 */
export function flightRouter(desk: FlightDesk): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, 200, desk.service());
  });
  router.get('/offers', requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, 200, await desk.search(parseInput(flightSearchQuerySchema, req.query)));
  });
  return router;
}

export function flightBookingRouter(flights: FlightBookingService, mayBook: RequestHandler): Router {
  const router = Router();
  router.use(requireAuth);
  router.post('/', mayBook, async (req, res) => {
    const key = idempotencyKey(req);
    sendData(res, 201, await flights.book(req.auth!.user.id, parseInput(createFlightBookingSchema, req.body), key, requestMeta(req)));
  });
  router.post('/:id/cancel', async (req, res) => {
    const { id } = parseInput(idParamsSchema, req.params);
    sendData(res, 200, await flights.cancel(req.auth!.user.id, id, requestMeta(req)));
  });
  return router;
}
