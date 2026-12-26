import { Router, type Request } from 'express';
import { blockedDateSchema, localDateSchema, offeredPeriodsSchema, uuidSchema, venuePeriodWindowsSchema } from '@event-platform/shared';
import { z } from 'zod';
import { parseInput, sendData } from '../../lib/http.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { requireOrgPermission } from '../../middleware/authorize.js';
import { requestMeta } from '../auth/auth.routes.js';
import type { SupplierService } from './supplier.service.js';

const venueParams = z.object({ orgId: uuidSchema, venueId: uuidSchema }).strict();
const optionParams = z.object({ orgId: uuidSchema, optionId: uuidSchema }).strict();
const venueDateParams = venueParams.extend({ date: localDateSchema }).strict();
const optionDateParams = optionParams.extend({ date: localDateSchema }).strict();

const actor = (req: Request) => ({ organizationId: req.membership!.organizationId, userId: req.auth!.user.id, meta: requestMeta(req) });

/** Supplier-managed availability, mounted under /organizations (membership is checked per request). */
export function supplierRouter(suppliers: SupplierService, prisma: PrismaClient): Router {
  const router = Router();
  const read = requireOrgPermission(prisma, 'venues:read');
  const write = requireOrgPermission(prisma, 'venues:write');

  router.get('/:orgId/availability', read, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, 200, await suppliers.overview(req.membership!.organizationId));
  });

  router.put('/:orgId/venues/:venueId/periods', write, async (req, res) => {
    const { venueId } = parseInput(venueParams, req.params);
    const windows = parseInput(venuePeriodWindowsSchema, req.body);
    await suppliers.setVenuePeriods(actor(req), venueId, windows);
    res.status(204).end();
  });

  router.post('/:orgId/venues/:venueId/blocked-dates', write, async (req, res) => {
    const { venueId } = parseInput(venueParams, req.params);
    const { date, reason } = parseInput(blockedDateSchema, req.body);
    await suppliers.blockVenueDate(actor(req), venueId, date, reason);
    res.status(204).end();
  });

  router.delete('/:orgId/venues/:venueId/blocked-dates/:date', write, async (req, res) => {
    const { venueId, date } = parseInput(venueDateParams, req.params);
    await suppliers.unblockVenueDate(actor(req), venueId, date);
    res.status(204).end();
  });

  router.put('/:orgId/options/:optionId/periods', write, async (req, res) => {
    const { optionId } = parseInput(optionParams, req.params);
    const { periods } = parseInput(offeredPeriodsSchema, req.body);
    await suppliers.setOptionPeriods(actor(req), optionId, periods);
    res.status(204).end();
  });

  router.post('/:orgId/options/:optionId/blocked-dates', write, async (req, res) => {
    const { optionId } = parseInput(optionParams, req.params);
    const { date, reason } = parseInput(blockedDateSchema, req.body);
    await suppliers.blockOptionDate(actor(req), optionId, date, reason);
    res.status(204).end();
  });

  router.delete('/:orgId/options/:optionId/blocked-dates/:date', write, async (req, res) => {
    const { optionId, date } = parseInput(optionDateParams, req.params);
    await suppliers.unblockOptionDate(actor(req), optionId, date);
    res.status(204).end();
  });

  return router;
}
