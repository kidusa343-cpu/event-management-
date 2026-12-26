import type { NotificationKind } from '@event-platform/shared';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';

type Db = PrismaClient | Prisma.TransactionClient;

/** Append one line to the workspace's activity history. */
export async function logActivity(db: Db, workspaceId: string, actorId: string | null, action: string, summary: string): Promise<void> {
  await db.workspaceActivity.create({ data: { workspaceId, actorId, action, summary: summary.slice(0, 300) } });
}

export interface NotificationDraft {
  kind: NotificationKind;
  title: string;
  body?: string | null;
  href?: string | null;
  workspaceId?: string | null;
  /** Makes the notification idempotent per recipient (e.g. one per task deadline). */
  dedupeKey?: string;
}

/**
 * Notifies the given people, minus the person who caused it and anyone who turned this kind off.
 * Duplicates (same dedupe key) are skipped silently.
 */
export async function notify(db: Db, recipients: readonly string[], actorId: string | null, draft: NotificationDraft): Promise<number> {
  const unique = [...new Set(recipients)].filter((id) => id !== actorId);
  if (unique.length === 0) return 0;
  const muted = await db.notificationPreference.findMany({
    where: { userId: { in: unique }, kind: draft.kind, enabled: false },
    select: { userId: true },
  });
  const mutedIds = new Set(muted.map((m) => m.userId));
  const to = unique.filter((id) => !mutedIds.has(id));
  if (to.length === 0) return 0;
  const { count } = await db.notification.createMany({
    data: to.map((userId) => ({
      userId,
      kind: draft.kind,
      title: draft.title.slice(0, 200),
      body: draft.body?.slice(0, 500) ?? null,
      href: draft.href ?? null,
      workspaceId: draft.workspaceId ?? null,
      dedupeKey: draft.dedupeKey ?? null,
    })),
    skipDuplicates: true,
  });
  return count;
}

/** Members with one of the given roles. */
export async function membersWithRoles(db: Db, workspaceId: string, roles: readonly ('OWNER' | 'ADMIN' | 'EDITOR' | 'VIEWER')[]): Promise<string[]> {
  const rows = await db.workspaceMember.findMany({ where: { workspaceId, role: { in: [...roles] } }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

export const workspaceHref = (workspaceId: string, section = 'overview') => `/my-events/${workspaceId}/${section}`;
