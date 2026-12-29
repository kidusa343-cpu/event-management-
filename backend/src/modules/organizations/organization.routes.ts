import { Router } from 'express';
import { createOrganizationRequestSchema, paginationQuerySchema } from '@event-platform/shared';
import { parseInput, sendData, sendPage } from '../../lib/http.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { requireAuth, requireOrgPermission } from '../../middleware/authorize.js';
import { requestMeta } from '../auth/auth.routes.js';
import type { OrganizationService } from './organization.service.js';

export function organizationRouter(orgs: OrganizationService, prisma: PrismaClient): Router {
  const router = Router();

  // Vendors start right after registering: no confirmed address and no approval is asked for.
  router.post('/', requireAuth, async (req, res) => {
    const input = parseInput(createOrganizationRequestSchema, req.body);
    const org = await orgs.create(req.auth!.user.id, input, requestMeta(req));
    sendData(res, 201, org);
  });

  router.get('/', requireAuth, async (req, res) => {
    const page = parseInput(paginationQuerySchema, req.query);
    const { items, nextCursor } = await orgs.listForUser(req.auth!.user.id, page);
    sendPage(res, items, { nextCursor, limit: page.limit });
  });

  router.get('/:orgId', requireOrgPermission(prisma, 'org:read'), async (req, res) => {
    const { organizationId, role } = req.membership!;
    sendData(res, 200, await orgs.getById(organizationId, role));
  });

  router.get('/:orgId/members', requireOrgPermission(prisma, 'members:read'), async (req, res) => {
    const page = parseInput(paginationQuerySchema, req.query);
    const { items, nextCursor } = await orgs.listMembers(req.membership!.organizationId, page);
    sendPage(res, items, { nextCursor, limit: page.limit });
  });

  return router;
}
