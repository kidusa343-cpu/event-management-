import { Router } from 'express';
import { paginationQuerySchema, type AuditLog } from '@event-platform/shared';
import { parseInput, sendPage, toPage } from '../../lib/http.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { requirePlatformRole } from '../../middleware/authorize.js';

export function adminRouter(prisma: PrismaClient): Router {
  const router = Router();
  router.use(requirePlatformRole('ADMIN'));

  router.get('/audit-logs', async (req, res) => {
    const page = parseInput(paginationQuerySchema, req.query);
    const rows = await prisma.auditLog.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: page.limit + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        action: true,
        actorUserId: true,
        organizationId: true,
        targetType: true,
        targetId: true,
        requestId: true,
        createdAt: true,
      },
    });
    const { items, nextCursor } = toPage(rows, page.limit);
    const data: AuditLog[] = items.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
    sendPage(res, data, { nextCursor, limit: page.limit });
  });

  return router;
}
