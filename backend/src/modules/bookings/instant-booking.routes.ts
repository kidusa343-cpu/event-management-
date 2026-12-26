import { Router, type Request } from 'express';
import {
  HEADERS,
  IDEMPOTENCY_KEY_RE,
  createVendorBookingSchema,
  idParamsSchema,
  createVenueBookingSchema,
  optionAvailabilityQuerySchema,
  optionParamsSchema,
  venueIdParamsSchema,
  venueCalendarQuerySchema,
  venuePeriodsQuerySchema,
} from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import { parseInput, sendData } from '../../lib/http.js';
import { requireAuth, requireVerifiedEmail } from '../../middleware/authorize.js';
import { requestMeta } from '../auth/auth.routes.js';
import type { InstantBookingService } from './instant-booking.service.js';

function idempotencyKey(req: Request): string {
  const key = req.get(HEADERS.idempotencyKey);
  if (!key || !IDEMPOTENCY_KEY_RE.test(key)) {
    throw Errors.validation([{ path: 'Idempotency-Key', message: 'Header must be 16–128 URL-safe characters' }]);
  }
  return key;
}

/** Public: which periods a venue has free on a date, with the venue's own price for each. */
export function venuePeriodRouter(instant: InstantBookingService): Router {
  const router = Router();
  router.get('/:venueId/periods', async (req, res) => {
    const { venueId } = parseInput(venueIdParamsSchema, req.params);
    const { date, guests } = parseInput(venuePeriodsQuerySchema, req.query);
    res.setHeader('Cache-Control', 'no-store'); // availability must never be served stale
    sendData(res, 200, await instant.venuePeriods(venueId, date, guests ?? null));
  });
  router.get('/:venueId/calendar', async (req, res) => {
    const { venueId } = parseInput(venueIdParamsSchema, req.params);
    const { from } = parseInput(venueCalendarQuerySchema, req.query);
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, 200, await instant.venueCalendar(venueId, from));
  });
  return router;
}

/** Public: the dates (and periods) one vendor option can still be booked. */
export function optionAvailabilityRouter(instant: InstantBookingService): Router {
  const router = Router();
  router.get('/:slug/options/:option/availability', async (req, res) => {
    const { slug, option } = parseInput(optionParamsSchema, req.params);
    const { from } = parseInput(optionAvailabilityQuerySchema, req.query);
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, 200, await instant.optionAvailability(slug, option, from));
  });
  return router;
}

/** Immediate bookings: confirmed at once, no request waiting for the supplier. */
export function instantBookingRouter(instant: InstantBookingService): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/venue', requireVerifiedEmail, async (req, res) => {
    const key = idempotencyKey(req);
    const input = parseInput(createVenueBookingSchema, req.body);
    sendData(res, 201, await instant.bookVenue(req.auth!.user.id, input, key, requestMeta(req)));
  });

  router.post('/vendor', requireVerifiedEmail, async (req, res) => {
    const key = idempotencyKey(req);
    const input = parseInput(createVendorBookingSchema, req.body);
    sendData(res, 201, await instant.bookVendor(req.auth!.user.id, input, key, requestMeta(req)));
  });

  router.post('/venue/:id/cancel', async (req, res) => {
    const { id } = parseInput(idParamsSchema, req.params);
    sendData(res, 200, await instant.cancelVenueBooking(req.auth!.user.id, id, requestMeta(req)));
  });

  router.post('/vendor/:id/cancel', async (req, res) => {
    const { id } = parseInput(idParamsSchema, req.params);
    sendData(res, 200, await instant.cancelVendorBooking(req.auth!.user.id, id, requestMeta(req)));
  });

  router.get('/vendor', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, 200, await instant.listVendorBookings(req.auth!.user.id));
  });

  return router;
}
