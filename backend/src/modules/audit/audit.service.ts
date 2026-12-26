import type { Prisma, PrismaClient } from '../../lib/prisma.js';

export interface AuditEntry {
  action: string;
  actorUserId?: string | null;
  organizationId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
  requestId?: string | null;
}

type Db = Pick<PrismaClient, 'auditLog'> | Prisma.TransactionClient;

/** Append-only audit trail. Never put secrets or raw credentials in metadata. */
export async function recordAudit(db: Db, entry: AuditEntry): Promise<void> {
  await db.auditLog.create({
    data: {
      action: entry.action,
      actorUserId: entry.actorUserId ?? null,
      organizationId: entry.organizationId ?? null,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      ...(entry.metadata === undefined ? {} : { metadata: entry.metadata }),
      ipAddress: entry.ipAddress ?? null,
      requestId: entry.requestId ?? null,
    },
  });
}
