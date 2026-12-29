import { NOTIFICATION_KINDS, addDays, type Notification, type NotificationKind } from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { stillOpen } from './checklist.js';
import { notify, workspaceHref } from './journal.js';
import { toNotification } from './mapper.js';

export const DEADLINE_WINDOW_DAYS = 3;

export class NotificationService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
  ) {}

  /**
   * Deadline and reminder notices are generated when people look, not by a background job: each is
   * keyed (task/entry + date), so looking again never repeats one.
   */
  async sweepDeadlines(userId: string): Promise<void> {
    const now = this.clock();
    const today = now.toISOString().slice(0, 10);
    const horizon = new Date(`${addDays(today, DEADLINE_WINDOW_DAYS)}T23:59:59Z`);
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const memberships = await this.prisma.workspaceMember.findMany({
      where: { userId, workspace: { status: 'ACTIVE' } },
      select: { workspaceId: true, role: true },
    });
    if (memberships.length === 0) return;
    const ids = memberships.map((m) => m.workspaceId);
    const ownedIds = memberships.filter((m) => m.role === 'OWNER').map((m) => m.workspaceId);
    const leadIds = memberships.filter((m) => m.role === 'OWNER' || m.role === 'ADMIN').map((m) => m.workspaceId);
    const mineOrUnassignedOwned = [{ assigneeId: userId }, { assigneeId: null, workspaceId: { in: ownedIds } }];

    const [due, reminders, entries] = await Promise.all([
      this.prisma.workspaceTask.findMany({
        where: { workspaceId: { in: ids }, deletedAt: null, status: { in: ['TODO', 'IN_PROGRESS'] }, dueDate: { gte: new Date(`${today}T00:00:00Z`), lte: horizon }, OR: mineOrUnassignedOwned },
        select: { id: true, title: true, dueDate: true, workspaceId: true, suggestedKey: true, reopenedFor: true },
        take: 100,
      }),
      this.prisma.workspaceTask.findMany({
        where: { workspaceId: { in: ids }, deletedAt: null, status: { in: ['TODO', 'IN_PROGRESS'] }, remindAt: { gte: weekAgo, lte: now }, OR: mineOrUnassignedOwned },
        select: { id: true, title: true, remindAt: true, workspaceId: true, suggestedKey: true, reopenedFor: true },
        take: 100,
      }),
      leadIds.length
        ? this.prisma.scheduleEntry.findMany({
            where: {
              workspaceId: { in: leadIds },
              deletedAt: null,
              OR: [{ kind: 'DEADLINE', startsAt: { gte: now, lte: horizon } }, { remindAt: { gte: weekAgo, lte: now } }],
            },
            select: { id: true, title: true, kind: true, startsAt: true, remindAt: true, workspaceId: true },
            take: 100,
          })
        : Promise.resolve([]),
    ]);
    // Nobody is reminded of what is already arranged.
    for (const t of await stillOpen(this.prisma, due)) {
      const date = t.dueDate!.toISOString().slice(0, 10);
      await notify(this.prisma, [userId], null, { kind: 'DEADLINE', title: `Due ${date === today ? 'today' : `on ${date}`}: ${t.title}`, href: workspaceHref(t.workspaceId, 'tasks'), workspaceId: t.workspaceId, dedupeKey: `due:task:${t.id}:${date}` });
    }
    for (const t of await stillOpen(this.prisma, reminders)) {
      await notify(this.prisma, [userId], null, { kind: 'DEADLINE', title: `Reminder: ${t.title}`, href: workspaceHref(t.workspaceId, 'tasks'), workspaceId: t.workspaceId, dedupeKey: `remind:task:${t.id}:${t.remindAt!.toISOString()}` });
    }
    for (const e of entries) {
      const reminder = e.remindAt && e.remindAt <= now && e.remindAt >= weekAgo;
      const key = reminder ? `remind:entry:${e.id}:${e.remindAt!.toISOString()}` : `due:entry:${e.id}:${e.startsAt.toISOString()}`;
      await notify(this.prisma, [userId], null, {
        kind: 'DEADLINE',
        title: `${reminder ? 'Reminder' : 'Deadline'}: ${e.title}`,
        body: `${e.startsAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
        href: workspaceHref(e.workspaceId, 'schedule'),
        workspaceId: e.workspaceId,
        dedupeKey: key,
      });
    }
  }

  async list(userId: string, unreadOnly: boolean): Promise<{ notifications: Notification[]; unread: number }> {
    await this.sweepDeadlines(userId);
    const [rows, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId, ...(unreadOnly ? { readAt: null } : {}) },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { notifications: rows.map(toNotification), unread };
  }

  async markRead(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.notification.updateMany({ where: { id, userId }, data: { readAt: this.clock() } });
    if (count === 0) throw Errors.notFound('Notification');
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: this.clock() } });
  }

  async preferences(userId: string): Promise<Record<NotificationKind, boolean>> {
    const rows = await this.prisma.notificationPreference.findMany({ where: { userId } });
    const off = new Set(rows.filter((r) => !r.enabled).map((r) => r.kind));
    return Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, !off.has(k)])) as Record<NotificationKind, boolean>;
  }

  async setPreferences(userId: string, prefs: Partial<Record<NotificationKind, boolean | undefined>>): Promise<Record<NotificationKind, boolean>> {
    await this.prisma.$transaction(
      Object.entries(prefs).filter((e): e is [string, boolean] => e[1] !== undefined).map(([kind, enabled]) =>
        this.prisma.notificationPreference.upsert({
          where: { userId_kind: { userId, kind: kind as NotificationKind } },
          create: { userId, kind: kind as NotificationKind, enabled },
          update: { enabled },
        }),
      ),
    );
    return this.preferences(userId);
  }
}
