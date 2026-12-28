import type { Request } from 'express';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { recordAudit } from '../audit/audit.service.js';
import { requestMeta } from '../auth/auth.routes.js';
import type { RequestMeta } from '../auth/auth.service.js';

/** Who is acting, for which business. The organization comes from the checked membership, never from the body. */
export interface BusinessActor {
  organizationId: string;
  userId: string;
  meta: RequestMeta;
}

export const businessActor = (req: Request): BusinessActor => ({
  organizationId: req.membership!.organizationId,
  userId: req.auth!.user.id,
  meta: requestMeta(req),
});

export function auditBusiness(
  db: PrismaClient | Prisma.TransactionClient,
  a: BusinessActor,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Prisma.InputJsonValue = {},
): Promise<void> {
  return recordAudit(db, {
    action,
    actorUserId: a.userId,
    organizationId: a.organizationId,
    targetType,
    targetId,
    metadata,
    ipAddress: a.meta.ipAddress ?? null,
    requestId: a.meta.requestId,
  });
}
