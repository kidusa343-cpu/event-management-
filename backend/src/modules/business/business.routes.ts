import { Router } from 'express';
import {
  businessBookingParamsSchema,
  businessBookingsQuerySchema,
  calendarParamsSchema,
  calendarQuerySchema,
  createListingSchema,
  hasPermission,
  listingIdParamsSchema,
  listingOptionInputSchema,
  listingOptionParamsSchema,
  listingPhotosSchema,
  setCalendarDatesSchema,
  supplierCancelSchema,
  updateBusinessProfileSchema,
} from '@event-platform/shared';
import { parseInput, sendData } from '../../lib/http.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { requireOrgPermission } from '../../middleware/authorize.js';
import { businessActor } from './actor.js';
import type { BookingDeskService } from './booking-desk.service.js';
import type { CalendarService } from './calendar.service.js';
import type { DashboardService } from './dashboard.service.js';
import type { ListingService } from './listing.service.js';
import type { ProfileService } from './profile.service.js';

export interface BusinessServices {
  listings: ListingService;
  calendar: CalendarService;
  desk: BookingDeskService;
  dashboard: DashboardService;
  profile: ProfileService;
}

/**
 * The vendor website's API, mounted under /organizations. Every route checks the caller's membership
 * and permission first, and every query below is scoped to that organization: another business's
 * listing, option, photo or booking is answered 404, exactly like one that does not exist.
 */
export function businessRouter(s: BusinessServices, prisma: PrismaClient): Router {
  const router = Router();
  const can = {
    readOrg: requireOrgPermission(prisma, 'org:read'),
    editOrg: requireOrgPermission(prisma, 'org:update'),
    read: requireOrgPermission(prisma, 'venues:read'),
    write: requireOrgPermission(prisma, 'venues:write'),
    readBookings: requireOrgPermission(prisma, 'bookings:read'),
    respond: requireOrgPermission(prisma, 'bookings:respond'),
  };
  // Private to the business: never kept by a browser or proxy cache.
  router.use('/:orgId', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/:orgId/dashboard', can.readBookings, async (req, res) => {
    const { organizationId, role } = req.membership!;
    sendData(res, 200, await s.dashboard.get(organizationId, hasPermission(role, 'finance:read')));
  });

  router.get('/:orgId/profile', can.readOrg, async (req, res) => sendData(res, 200, await s.profile.get(req.membership!.organizationId, req.membership!.role)));
  router.patch('/:orgId/profile', can.editOrg, async (req, res) => {
    const input = parseInput(updateBusinessProfileSchema, req.body);
    sendData(res, 200, await s.profile.update(businessActor(req), req.membership!.role, input));
  });

  // ── Listings ─────────────────────────────────────────────────────────────────────────────────
  router.get('/:orgId/listings', can.read, async (req, res) => sendData(res, 200, await s.listings.list(req.membership!.organizationId)));
  router.post('/:orgId/listings', can.write, async (req, res) => sendData(res, 201, await s.listings.create(businessActor(req), parseInput(createListingSchema, req.body))));

  router.get('/:orgId/listings/:listingId', can.read, async (req, res) => {
    const { listingId } = parseInput(listingIdParamsSchema, req.params);
    sendData(res, 200, await s.listings.get(req.membership!.organizationId, listingId));
  });
  router.patch('/:orgId/listings/:listingId', can.write, async (req, res) => {
    const { listingId } = parseInput(listingIdParamsSchema, req.params);
    sendData(res, 200, await s.listings.update(businessActor(req), listingId, req.body));
  });
  router.delete('/:orgId/listings/:listingId', can.write, async (req, res) => {
    const { listingId } = parseInput(listingIdParamsSchema, req.params);
    await s.listings.remove(businessActor(req), listingId);
    res.status(204).end();
  });
  router.put('/:orgId/listings/:listingId/photos', can.write, async (req, res) => {
    const { listingId } = parseInput(listingIdParamsSchema, req.params);
    sendData(res, 200, await s.listings.setPhotos(businessActor(req), listingId, parseInput(listingPhotosSchema, req.body).photos));
  });
  router.post('/:orgId/listings/:listingId/publish', can.write, async (req, res) => {
    const { listingId } = parseInput(listingIdParamsSchema, req.params);
    sendData(res, 200, await s.listings.publish(businessActor(req), listingId));
  });
  router.post('/:orgId/listings/:listingId/unpublish', can.write, async (req, res) => {
    const { listingId } = parseInput(listingIdParamsSchema, req.params);
    sendData(res, 200, await s.listings.unpublish(businessActor(req), listingId));
  });

  router.post('/:orgId/listings/:listingId/options', can.write, async (req, res) => {
    const { listingId } = parseInput(listingIdParamsSchema, req.params);
    sendData(res, 201, await s.listings.addOption(businessActor(req), listingId, parseInput(listingOptionInputSchema, req.body)));
  });
  router.put('/:orgId/listings/:listingId/options/:optionId', can.write, async (req, res) => {
    const { listingId, optionId } = parseInput(listingOptionParamsSchema, req.params);
    sendData(res, 200, await s.listings.updateOption(businessActor(req), listingId, optionId, parseInput(listingOptionInputSchema, req.body)));
  });
  router.delete('/:orgId/listings/:listingId/options/:optionId', can.write, async (req, res) => {
    const { listingId, optionId } = parseInput(listingOptionParamsSchema, req.params);
    sendData(res, 200, await s.listings.removeOption(businessActor(req), listingId, optionId));
  });

  // ── Availability ─────────────────────────────────────────────────────────────────────────────
  router.get('/:orgId/calendar/:target/:id', can.read, async (req, res) => {
    const { target, id } = parseInput(calendarParamsSchema, req.params);
    const { month } = parseInput(calendarQuerySchema, req.query);
    sendData(res, 200, await s.calendar.get(req.membership!.organizationId, target, id, month));
  });
  router.put('/:orgId/calendar/:target/:id/dates', can.write, async (req, res) => {
    const { target, id } = parseInput(calendarParamsSchema, req.params);
    await s.calendar.setDates(businessActor(req), target, id, parseInput(setCalendarDatesSchema, req.body));
    res.status(204).end();
  });

  // ── Bookings ─────────────────────────────────────────────────────────────────────────────────
  router.get('/:orgId/bookings', can.readBookings, async (req, res) => {
    const { bucket, limit } = parseInput(businessBookingsQuerySchema, req.query);
    sendData(res, 200, await s.desk.list(req.membership!.organizationId, bucket, limit));
  });
  router.get('/:orgId/bookings/:source/:id', can.readBookings, async (req, res) => {
    const { source, id } = parseInput(businessBookingParamsSchema, req.params);
    sendData(res, 200, await s.desk.get(req.membership!.organizationId, source, id));
  });
  router.post('/:orgId/bookings/:source/:id/cancel', can.respond, async (req, res) => {
    const { source, id } = parseInput(businessBookingParamsSchema, req.params);
    const { reason } = parseInput(supplierCancelSchema, req.body);
    sendData(res, 200, await s.desk.cancel(businessActor(req), source, id, reason));
  });

  return router;
}
