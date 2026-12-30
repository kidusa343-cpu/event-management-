import { Router, type RequestHandler } from 'express';
import {
  HEADERS,
  IDEMPOTENCY_KEY_RE,
  createBookingRequestSchema,
  declineRequestSchema,
  idParamsSchema,
  orgRequestParamsSchema,
} from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import { parseInput, sendData } from '../../lib/http.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { requireAuth, requireOrgPermission } from '../../middleware/authorize.js';
import { requestMeta } from '../auth/auth.routes.js';
import type { BookingService } from './booking.service.js';

export function bookingRequestRouter(bookings: BookingService, mayBook: RequestHandler): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/', mayBook, async (req, res) => {
    const key = req.get(HEADERS.idempotencyKey);
    if (!key || !IDEMPOTENCY_KEY_RE.test(key)) {
      throw Errors.validation([{ path: 'Idempotency-Key', message: 'Header must be 16–128 URL-safe characters' }]);
    }
    const input = parseInput(createBookingRequestSchema, req.body);
    sendData(res, 201, await bookings.createRequest(req.auth!.user.id, input, key, requestMeta(req)));
  });

  router.get('/', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, 200, await bookings.listForCustomer(req.auth!.user.id));
  });

  router.get('/:id', async (req, res) => {
    const { id } = parseInput(idParamsSchema, req.params);
    sendData(res, 200, await bookings.getForCustomer(req.auth!.user.id, id));
  });

  router.post('/:id/withdraw', async (req, res) => {
    const { id } = parseInput(idParamsSchema, req.params);
    sendData(res, 200, await bookings.withdraw(req.auth!.user.id, id, requestMeta(req)));
  });

  return router;
}

export function bookingRouter(bookings: BookingService): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, 200, await bookings.listBookings(req.auth!.user.id));
  });
  return router;
}

export function eventRouter(bookings: BookingService): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/', async (req, res) => sendData(res, 200, await bookings.listEvents(req.auth!.user.id)));
  router.get('/:id', async (req, res) => {
    const { id } = parseInput(idParamsSchema, req.params);
    sendData(res, 200, await bookings.getEvent(req.auth!.user.id, id));
  });
  return router;
}

/** Venue-side inbox, mounted under /organizations. */
export function manageBookingRouter(bookings: BookingService, prisma: PrismaClient): Router {
  const router = Router();

  router.get('/:orgId/booking-requests', requireOrgPermission(prisma, 'bookings:read'), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, 200, await bookings.listForOrganization(req.membership!.organizationId));
  });

  router.post('/:orgId/booking-requests/:id/accept', requireOrgPermission(prisma, 'bookings:respond'), async (req, res) => {
    const { orgId, id } = parseInput(orgRequestParamsSchema, req.params);
    sendData(res, 200, await bookings.accept(orgId, id, req.auth!.user.id, requestMeta(req)));
  });

  router.post('/:orgId/booking-requests/:id/decline', requireOrgPermission(prisma, 'bookings:respond'), async (req, res) => {
    const { orgId, id } = parseInput(orgRequestParamsSchema, req.params);
    const { reason } = parseInput(declineRequestSchema, req.body ?? {});
    sendData(res, 200, await bookings.decline(orgId, id, req.auth!.user.id, reason, requestMeta(req)));
  });

  return router;
}
