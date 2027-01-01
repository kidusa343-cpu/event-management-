import { createHash } from 'node:crypto';
import {
  ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  addDays,
  completedBy,
  importGuests,
  phoneKey,
  recommendedFor,
  toCsv,
  type AttachmentMimeType,
  type AddContactsInput,
  type CreateGuestInput,
  type CreateIdeaInput,
  type CreateRecordInput,
  type CreateScheduleEntryInput,
  type CreateTaskInput,
  type Guest,
  type Idea,
  type Recommendation,
  type ScheduleEntry,
  type Task,
  type UpdateGuestInput,
  type UpdateIdeaInput,
  type UpdateScheduleEntryInput,
  type UpdateTaskInput,
  type WorkspaceActivity,
  type WorkspaceRecord,
} from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { assertCan, can, type WorkspaceAccess } from './access.js';
import { MAX_TASKS, checklistFacts } from './checklist.js';
import { logActivity, notify, workspaceHref } from './journal.js';
import {
  ACTIVITY_INCLUDE,
  IDEA_INCLUDE,
  RECORD_INCLUDE,
  TASK_INCLUDE,
  dateOnly,
  toActivity,
  toDateOrNull,
  toGuest,
  toIdea,
  toRecord,
  toScheduleEntry,
  toTask,
  toAttachment,
} from './mapper.js';

type Db = PrismaClient | Prisma.TransactionClient;

export const LIMITS = {
  scheduleEntries: 1000,
  tasks: MAX_TASKS,
  ideas: 1000,
  guests: 5000,
  records: 1000,
  files: 200,
  fileBytesPerWorkspace: 200 * 1024 * 1024,
} as const;

const toDateTime = (v: string | null | undefined) => (v === null || v === undefined ? v : new Date(v));

/** Magic bytes of the formats we accept; the declared type must match the content. */
export function sniffMime(data: Buffer): AttachmentMimeType | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (data.length >= 12 && data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (data.length >= 5 && data.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}

/** A display file name: no paths, no control characters, bounded. */
export function cleanFileName(raw: string | undefined, mime: AttachmentMimeType): string {
  let name = '';
  try {
    name = decodeURIComponent(raw ?? '');
  } catch {
    name = raw ?? '';
  }
  name = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  name = name.replace(/[\u0000-\u001f\u007f"<>]/g, '').trim().slice(0, 150);
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[mime];
  return name || `attachment.${ext}`;
}

export class OrganizeService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
  ) {}

  private async inWorkspace(db: Db, model: 'planItem' | 'workspaceFile' | 'ideaCollection', workspaceId: string, id: string | null | undefined, label: string): Promise<void> {
    if (!id) return;
    const where = { id, workspaceId };
    const found =
      model === 'planItem'
        ? await db.planItem.findFirst({ where: { ...where, deletedAt: null }, select: { id: true } })
        : model === 'workspaceFile'
          ? await db.workspaceFile.findFirst({ where, select: { id: true } })
          : await db.ideaCollection.findFirst({ where, select: { id: true } });
    if (!found) throw Errors.validation([{ path: label, message: `That ${label.replace(/Id$/, '')} is not in this workspace.` }]);
  }

  // ── Schedule ─────────────────────────────────────────────────────────────────────────────

  async schedule(workspaceId: string): Promise<ScheduleEntry[]> {
    const rows = await this.prisma.scheduleEntry.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: LIMITS.scheduleEntries,
    });
    return rows.map(toScheduleEntry);
  }

  async addScheduleEntry(db: Db, access: WorkspaceAccess, input: CreateScheduleEntryInput, actorId = access.userId): Promise<ScheduleEntry> {
    await this.inWorkspace(db, 'planItem', access.workspaceId, input.itemId, 'itemId');
    if ((await db.scheduleEntry.count({ where: { workspaceId: access.workspaceId, deletedAt: null } })) >= LIMITS.scheduleEntries) {
      throw Errors.conflict('The schedule is full.');
    }
    const row = await db.scheduleEntry.create({
      data: {
        workspaceId: access.workspaceId,
        title: input.title,
        kind: input.kind,
        startsAt: new Date(input.startsAt),
        endsAt: toDateTime(input.endsAt) ?? null,
        allDay: input.allDay ?? false,
        location: input.location ?? null,
        notes: input.notes ?? null,
        itemId: input.itemId ?? null,
        remindAt: toDateTime(input.remindAt) ?? null,
        createdById: actorId,
      },
    });
    await logActivity(db, access.workspaceId, access.userId, 'schedule.added', `Added “${row.title}” to the schedule`);
    return toScheduleEntry(row);
  }

  async updateScheduleEntry(access: WorkspaceAccess, id: string, input: UpdateScheduleEntryInput): Promise<ScheduleEntry> {
    const current = await this.prisma.scheduleEntry.findFirst({ where: { id, workspaceId: access.workspaceId, deletedAt: null } });
    if (!current) throw Errors.notFound('Schedule entry');
    await this.inWorkspace(this.prisma, 'planItem', access.workspaceId, input.itemId, 'itemId');
    const startsAt = input.startsAt ? new Date(input.startsAt) : current.startsAt;
    const endsAt = input.endsAt === undefined ? current.endsAt : toDateTime(input.endsAt);
    if (endsAt && endsAt <= startsAt) throw Errors.validation([{ path: 'endsAt', message: 'The end must be after the start' }]);
    const { version, ...rest } = input;
    const data: Prisma.ScheduleEntryUpdateManyMutationInput & { itemId?: string | null } = { version: { increment: 1 } };
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) (data as Record<string, unknown>)[k] = v;
    if (input.startsAt) data.startsAt = startsAt;
    if (input.endsAt !== undefined) data.endsAt = endsAt ?? null;
    if (input.remindAt !== undefined) data.remindAt = toDateTime(input.remindAt) ?? null;
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.scheduleEntry.updateMany({ where: { id, version }, data });
      if (count === 0) throw Errors.versionConflict('This schedule entry');
      await logActivity(tx, access.workspaceId, access.userId, 'schedule.updated', `Changed “${current.title}” in the schedule`);
      return toScheduleEntry(await tx.scheduleEntry.findUniqueOrThrow({ where: { id } }));
    });
  }

  async removeScheduleEntry(access: WorkspaceAccess, id: string, restore = false): Promise<ScheduleEntry> {
    const current = await this.prisma.scheduleEntry.findFirst({ where: { id, workspaceId: access.workspaceId } });
    if (!current) throw Errors.notFound('Schedule entry');
    const row = await this.prisma.scheduleEntry.update({ where: { id }, data: { deletedAt: restore ? null : this.clock(), version: { increment: 1 } } });
    await logActivity(this.prisma, access.workspaceId, access.userId, restore ? 'schedule.restored' : 'schedule.removed', `${restore ? 'Put back' : 'Removed'} “${current.title}”`);
    return toScheduleEntry(row);
  }

  // ── Tasks ────────────────────────────────────────────────────────────────────────────────

  private async assertAssignable(db: Db, workspaceId: string, assigneeId: string | null | undefined): Promise<void> {
    if (!assigneeId) return;
    const m = await db.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId, userId: assigneeId } }, select: { role: true } });
    if (!m || m.role === 'VIEWER') throw Errors.validation([{ path: 'assigneeId', message: 'Tasks can be assigned to the owner, admins and editors of this workspace.' }]);
  }

  async addTask(db: Db, access: WorkspaceAccess, input: CreateTaskInput & { suggestedKey?: string }, options: { system?: boolean } = {}): Promise<Task> {
    let parent: { id: string; assigneeId: string | null; parentId: string | null } | null = null;
    if (input.parentId) {
      parent = await db.workspaceTask.findFirst({ where: { id: input.parentId, workspaceId: access.workspaceId, deletedAt: null }, select: { id: true, assigneeId: true, parentId: true } });
      if (!parent) throw Errors.validation([{ path: 'parentId', message: 'That task is not in this workspace.' }]);
      if (parent.parentId) throw Errors.validation([{ path: 'parentId', message: 'Subtasks cannot have their own subtasks.' }]);
    }
    if (!options.system && !can(access, 'tasks:manage')) {
      // Editors may break down a task assigned to them into subtasks (assigned to themselves).
      const ownSubtask = parent?.assigneeId === access.userId && can(access, 'tasks:work-assigned') && (input.assigneeId ?? access.userId) === access.userId;
      if (!ownSubtask) throw Errors.forbidden();
      input = { ...input, assigneeId: access.userId };
    }
    await this.assertAssignable(db, access.workspaceId, input.assigneeId);
    if ((await db.workspaceTask.count({ where: { workspaceId: access.workspaceId, deletedAt: null } })) >= LIMITS.tasks) throw Errors.conflict('The task list is full.');
    const row = await db.workspaceTask.create({
      data: {
        workspaceId: access.workspaceId,
        parentId: input.parentId ?? null,
        title: input.title,
        notes: input.notes ?? null,
        dueDate: toDateOrNull(input.dueDate) ?? null,
        remindAt: toDateTime(input.remindAt) ?? null,
        priority: input.priority ?? 'NORMAL',
        assigneeId: input.assigneeId ?? null,
        category: input.category ?? null,
        suggestedKey: input.suggestedKey ?? null,
        createdById: access.userId,
      },
      include: TASK_INCLUDE,
    });
    await logActivity(db, access.workspaceId, access.userId, 'task.added', `Added the task “${row.title}”`);
    if (row.assigneeId) await this.notifyAssigned(db, access, row.assigneeId, row.title);
    return toTask(row);
  }

  private async notifyAssigned(db: Db, access: WorkspaceAccess, assigneeId: string, title: string) {
    await notify(db, [assigneeId], access.userId, { kind: 'TASK_ASSIGNED', title: `New task for you: ${title}`, href: workspaceHref(access.workspaceId, 'tasks'), workspaceId: access.workspaceId });
  }

  async updateTask(access: WorkspaceAccess, id: string, input: UpdateTaskInput): Promise<Task> {
    const task = await this.prisma.workspaceTask.findFirst({ where: { id, workspaceId: access.workspaceId, deletedAt: null }, include: { parent: { select: { assigneeId: true } } } });
    if (!task) throw Errors.notFound('Task');
    if (!can(access, 'tasks:manage')) {
      const mine = task.assigneeId === access.userId || task.parent?.assigneeId === access.userId;
      const onlyStatus = Object.keys(input).every((k) => k === 'status' || k === 'version');
      if (!(mine && can(access, 'tasks:work-assigned') && onlyStatus)) throw Errors.forbidden();
    }
    await this.assertAssignable(this.prisma, access.workspaceId, input.assigneeId);
    const { version, dueDate, remindAt, ...rest } = input;
    const data: Prisma.WorkspaceTaskUncheckedUpdateManyInput = { version: { increment: 1 } };
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) (data as Record<string, unknown>)[k] = v;
    if (dueDate !== undefined) data.dueDate = toDateOrNull(dueDate) ?? null;
    if (remindAt !== undefined) data.remindAt = toDateTime(remindAt) ?? null;
    if (input.status) data.completedAt = input.status === 'DONE' ? (task.completedAt ?? this.clock()) : null;
    const facts = task.suggestedKey ? (await checklistFacts(this.prisma, [access.workspaceId])).get(access.workspaceId)! : null;
    const arranged = facts ? completedBy(task.suggestedKey!, facts) : null;
    const shown = task.status !== 'NOT_NEEDED' && facts && completedBy(task.suggestedKey!, facts, task.reopenedFor) ? 'DONE' : task.status;
    // Unticked although it is arranged: that no longer ticks it off, something chosen later does.
    if (input.status) data.reopenedFor = arranged && (input.status === 'TODO' || input.status === 'IN_PROGRESS') ? arranged.ids : [];
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.workspaceTask.updateMany({ where: { id, version }, data });
      if (count === 0) throw Errors.versionConflict('This task');
      if (input.status && input.status !== shown) {
        const verb = { TODO: 'Reopened', IN_PROGRESS: 'Started', DONE: 'Completed', NOT_NEEDED: 'Marked as not needed:' }[input.status];
        await logActivity(tx, access.workspaceId, access.userId, 'task.status', `${verb} “${task.title}”`);
      }
      if (input.assigneeId && input.assigneeId !== task.assigneeId) await this.notifyAssigned(tx, access, input.assigneeId, input.title ?? task.title);
      return toTask(await tx.workspaceTask.findUniqueOrThrow({ where: { id }, include: TASK_INCLUDE }), facts ?? undefined);
    });
  }

  /** Removes a task with its steps, or puts it back with those that went with it. */
  async removeTask(access: WorkspaceAccess, id: string, restore = false): Promise<void> {
    const task = await this.prisma.workspaceTask.findFirst({ where: { id, workspaceId: access.workspaceId }, select: { id: true, title: true, deletedAt: true } });
    if (!task) throw Errors.notFound('Task');
    if ((task.deletedAt === null) === restore) return; // it is already so
    const at = restore ? null : this.clock();
    await this.prisma.$transaction([
      this.prisma.workspaceTask.updateMany({ where: { OR: [{ id }, { parentId: id }], deletedAt: task.deletedAt }, data: { deletedAt: at, version: { increment: 1 } } }),
      this.prisma.workspaceActivity.create({ data: { workspaceId: access.workspaceId, actorId: access.userId, action: restore ? 'task.restored' : 'task.removed', summary: `${restore ? 'Put back' : 'Removed'} the task “${task.title}”`.slice(0, 300) } }),
    ]);
  }

  /** Recommendations for this event that are not on its checklist: mostly those the customer removed. */
  async taskSuggestions(workspaceId: string): Promise<(Recommendation & { dueDate: string | null })[]> {
    const ws = await this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { eventType: true, locationKind: true, startDate: true, checklistStartedAt: true } });
    if (!ws.checklistStartedAt) return []; // they are put on the list when it is first opened
    const listed = new Set(
      (await this.prisma.workspaceTask.findMany({ where: { workspaceId, deletedAt: null, suggestedKey: { not: null } }, select: { suggestedKey: true } })).map((t) => t.suggestedKey),
    );
    const today = this.clock().toISOString().slice(0, 10);
    const start = dateOnly(ws.startDate);
    return recommendedFor(ws.eventType, ws.locationKind)
      .filter((r) => !listed.has(r.key))
      .map((r) => {
        const due = start ? addDays(start, -r.daysBefore) : null;
        return { ...r, dueDate: due && due >= today ? due : null };
      });
  }

  /** Puts recommendations (back) on the checklist; one that was removed returns as it was. */
  async addSuggestedTasks(access: WorkspaceAccess, keys: readonly string[]): Promise<Task[]> {
    const available = new Map((await this.taskSuggestions(access.workspaceId)).map((r) => [r.key, r]));
    const chosen = [...new Set(keys)].map((k) => available.get(k)).filter((r): r is NonNullable<typeof r> => r !== undefined);
    if (chosen.length === 0) throw Errors.validation([{ path: 'keys', message: 'Those suggestions are not available.' }]);
    return this.prisma.$transaction(async (tx) => {
      const out: Task[] = [];
      for (const r of chosen) {
        const removed = await tx.workspaceTask.findFirst({
          where: { workspaceId: access.workspaceId, suggestedKey: r.key, deletedAt: { not: null } },
          orderBy: { deletedAt: 'desc' },
          select: { id: true, title: true, deletedAt: true },
        });
        if (!removed) {
          out.push(await this.addTask(tx, access, { title: r.title, category: r.category ?? null, suggestedKey: r.key }));
          continue;
        }
        await tx.workspaceTask.updateMany({ where: { OR: [{ id: removed.id }, { parentId: removed.id }], deletedAt: removed.deletedAt }, data: { deletedAt: null, version: { increment: 1 } } });
        await logActivity(tx, access.workspaceId, access.userId, 'task.restored', `Put back the task “${removed.title}”`);
        out.push(toTask(await tx.workspaceTask.findUniqueOrThrow({ where: { id: removed.id }, include: TASK_INCLUDE })));
      }
      return out;
    });
  }

  // ── Ideas ────────────────────────────────────────────────────────────────────────────────

  async ideas(workspaceId: string) {
    const [ideas, collections, filed] = await Promise.all([
      this.prisma.idea.findMany({ where: { workspaceId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: LIMITS.ideas, include: IDEA_INCLUDE }),
      this.prisma.ideaCollection.findMany({ where: { workspaceId }, orderBy: { name: 'asc' } }),
      this.prisma.idea.groupBy({ by: ['collectionId'], where: { workspaceId, collectionId: { not: null } }, _count: { _all: true } }),
    ]);
    const per = new Map(filed.map((f) => [f.collectionId, f._count._all]));
    return { ideas: ideas.map(toIdea), collections: collections.map((c) => ({ id: c.id, name: c.name, ideaCount: per.get(c.id) ?? 0 })) };
  }

  async addIdea(access: WorkspaceAccess, input: CreateIdeaInput): Promise<Idea> {
    await this.inWorkspace(this.prisma, 'ideaCollection', access.workspaceId, input.collectionId, 'collectionId');
    if (input.kind === 'UPLOAD') {
      const file = await this.prisma.workspaceFile.findFirst({ where: { id: input.fileId, workspaceId: access.workspaceId }, select: { mimeType: true } });
      if (!file || !file.mimeType.startsWith('image/')) throw Errors.validation([{ path: 'fileId', message: 'Upload an image to this workspace first.' }]);
    }
    if ((await this.prisma.idea.count({ where: { workspaceId: access.workspaceId } })) >= LIMITS.ideas) throw Errors.conflict('The moodboard is full.');
    const row = await this.prisma.idea.create({
      data: {
        workspaceId: access.workspaceId,
        kind: input.kind,
        title: input.title ?? null,
        note: input.note ?? null,
        imageUrl: input.kind === 'MARKETPLACE_PHOTO' ? input.imageUrl : null,
        fileId: input.kind === 'UPLOAD' ? input.fileId : null,
        linkUrl: input.kind === 'LINK' ? input.linkUrl : null,
        sourceHref: input.sourceHref ?? null,
        category: input.category ?? null,
        collectionId: input.collectionId ?? null,
        status: input.status ?? 'UNDECIDED',
        authorId: access.userId,
      },
      include: IDEA_INCLUDE,
    });
    await logActivity(this.prisma, access.workspaceId, access.userId, 'idea.added', `Added an idea${row.title ? `: ${row.title}` : ''}`);
    return toIdea(row);
  }

  private async ownIdea(access: WorkspaceAccess, id: string) {
    const idea = await this.prisma.idea.findFirst({ where: { id, workspaceId: access.workspaceId }, select: { id: true, authorId: true, title: true } });
    if (!idea) throw Errors.notFound('Idea');
    if (!can(access, 'ideas:manage-any') && !(can(access, 'ideas:create') && idea.authorId === access.userId)) throw Errors.forbidden();
    return idea;
  }

  async updateIdea(access: WorkspaceAccess, id: string, input: UpdateIdeaInput): Promise<Idea> {
    await this.ownIdea(access, id);
    await this.inWorkspace(this.prisma, 'ideaCollection', access.workspaceId, input.collectionId, 'collectionId');
    const { version, ...rest } = input;
    const data: Record<string, unknown> = { version: { increment: 1 } };
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) data[k] = v;
    const { count } = await this.prisma.idea.updateMany({ where: { id, version }, data });
    if (count === 0) throw Errors.versionConflict('This idea');
    return toIdea(await this.prisma.idea.findUniqueOrThrow({ where: { id }, include: IDEA_INCLUDE }));
  }

  async removeIdea(access: WorkspaceAccess, id: string): Promise<void> {
    const idea = await this.ownIdea(access, id);
    await this.prisma.idea.delete({ where: { id } });
    await logActivity(this.prisma, access.workspaceId, access.userId, 'idea.removed', `Removed an idea${idea.title ? `: ${idea.title}` : ''}`);
  }

  async addCollection(access: WorkspaceAccess, name: string) {
    if ((await this.prisma.ideaCollection.count({ where: { workspaceId: access.workspaceId } })) >= 100) throw Errors.conflict('Too many collections.');
    try {
      const c = await this.prisma.ideaCollection.create({ data: { workspaceId: access.workspaceId, name } });
      return { id: c.id, name: c.name, ideaCount: 0 };
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw Errors.conflict('A collection with that name already exists.');
      throw error;
    }
  }

  async removeCollection(access: WorkspaceAccess, id: string): Promise<void> {
    const { count } = await this.prisma.ideaCollection.deleteMany({ where: { id, workspaceId: access.workspaceId } });
    if (count === 0) throw Errors.notFound('Collection');
  }

  // ── Guests ───────────────────────────────────────────────────────────────────────────────

  async guests(workspaceId: string, withLinks: boolean) {
    const rows = await this.prisma.guest.findMany({ where: { workspaceId }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: LIMITS.guests });
    const guests = rows.map((g) => toGuest(g, withLinks));
    const attending = guests.filter((g) => g.rsvp === 'ATTENDING');
    return {
      guests,
      summary: {
        invited: guests.filter((g) => g.invitationStatus === 'INVITED').length,
        attending: attending.length,
        declined: guests.filter((g) => g.rsvp === 'DECLINED').length,
        maybe: guests.filter((g) => g.rsvp === 'MAYBE').length,
        awaiting: guests.filter((g) => g.rsvp === 'PENDING').length,
        pending: guests.filter((g) => g.rsvp === 'PENDING' || g.rsvp === 'MAYBE').length,
        expectedAttendance: attending.reduce((n, g) => n + 1 + g.plusOnes, 0),
        total: guests.length,
      },
      groups: [...new Set(guests.map((g) => g.group).filter((g): g is string => g !== null))].sort(),
    };
  }

  async addGuest(access: WorkspaceAccess, input: CreateGuestInput): Promise<Guest> {
    if ((await this.prisma.guest.count({ where: { workspaceId: access.workspaceId } })) >= LIMITS.guests) throw Errors.conflict(`A guest list can hold up to ${LIMITS.guests} guests.`);
    const row = await this.prisma.guest.create({
      data: {
        workspaceId: access.workspaceId,
        name: input.name,
        email: input.email?.toLowerCase() ?? null,
        phone: input.phone ?? null,
        group: input.group ?? null,
        invitationStatus: input.invitationStatus ?? 'NOT_INVITED',
        rsvp: input.rsvp ?? 'PENDING',
        plusOnes: input.plusOnes ?? 0,
        dietary: input.dietary ?? null,
        notes: input.notes ?? null,
      },
    });
    return toGuest(row, true);
  }

  async updateGuest(access: WorkspaceAccess, id: string, input: UpdateGuestInput): Promise<Guest> {
    const exists = await this.prisma.guest.findFirst({ where: { id, workspaceId: access.workspaceId }, select: { id: true } });
    if (!exists) throw Errors.notFound('Guest');
    const { version, ...rest } = input;
    const data: Record<string, unknown> = { version: { increment: 1 } };
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) data[k] = k === 'email' && typeof v === 'string' ? v.toLowerCase() : v;
    const { count } = await this.prisma.guest.updateMany({ where: { id, version }, data });
    if (count === 0) throw Errors.versionConflict('This guest');
    return toGuest(await this.prisma.guest.findUniqueOrThrow({ where: { id } }), true);
  }

  async removeGuest(access: WorkspaceAccess, id: string): Promise<void> {
    const { count } = await this.prisma.guest.deleteMany({ where: { id, workspaceId: access.workspaceId } });
    if (count === 0) throw Errors.notFound('Guest');
  }

  /** Appends guests from CSV; people already on the list (same email) are skipped, not duplicated. */
  async importGuests(access: WorkspaceAccess, csv: string) {
    const parsed = importGuests(csv);
    const existing = await this.prisma.guest.findMany({ where: { workspaceId: access.workspaceId, email: { not: null } }, select: { email: true } });
    const seen = new Set(existing.map((g) => g.email));
    const fresh = parsed.guests.filter((g) => {
      if (!g.email) return true;
      if (seen.has(g.email)) return false;
      seen.add(g.email);
      return true;
    });
    const current = await this.prisma.guest.count({ where: { workspaceId: access.workspaceId } });
    if (current + fresh.length > LIMITS.guests) throw Errors.conflict(`A guest list can hold up to ${LIMITS.guests} guests.`);
    if (fresh.length) {
      await this.prisma.guest.createMany({ data: fresh.map((g) => ({ workspaceId: access.workspaceId, ...g })) });
      await logActivity(this.prisma, access.workspaceId, access.userId, 'guests.imported', `Imported ${fresh.length} guest${fresh.length === 1 ? '' : 's'}`);
    }
    return { added: fresh.length, skipped: parsed.guests.length - fresh.length, errors: parsed.errors };
  }

  /**
   * Puts the people a planner chose from their contacts on the list. Somebody who is on it already is left
   * as they are and named in the answer: the same number, or the same name when there is no number.
   */
  async addContacts(access: WorkspaceAccess, { contacts }: AddContactsInput) {
    return this.prisma.$transaction(async (tx) => {
      // One at a time per event: two of these together would both find the list without the other's people.
      await tx.$queryRaw`SELECT id FROM workspaces WHERE id = ${access.workspaceId}::uuid FOR UPDATE`;
      const existing = await tx.guest.findMany({ where: { workspaceId: access.workspaceId }, select: { name: true, phone: true } });
      const key = (g: { name: string; phone: string | null }) => (g.phone ? phoneKey(g.phone) : g.name.toLowerCase());
      const seen = new Set(existing.flatMap((g) => [key(g), g.name.toLowerCase()]));
      const fresh: typeof contacts = [];
      const already: string[] = [];
      for (const c of contacts) {
        if (seen.has(key(c))) already.push(c.name);
        else {
          seen.add(key(c));
          fresh.push(c);
        }
      }
      if (existing.length + fresh.length > LIMITS.guests) throw Errors.conflict(`A guest list can hold up to ${LIMITS.guests} guests.`);
      if (fresh.length) {
        await tx.guest.createMany({ data: fresh.map((c) => ({ workspaceId: access.workspaceId, ...c })) });
        await logActivity(tx, access.workspaceId, access.userId, 'guests.imported', `Added ${fresh.length} guest${fresh.length === 1 ? '' : 's'} from their contacts`);
      }
      return { added: fresh.length, already };
    });
  }

  async exportGuests(workspaceId: string): Promise<string> {
    const { guests } = await this.guests(workspaceId, false);
    return toCsv(
      ['Name', 'Email', 'Phone', 'Group', 'Invitation', 'RSVP', 'Plus ones', 'Dietary', 'Notes'],
      guests.map((g) => [g.name, g.email, g.phone, g.group, g.invitationStatus === 'INVITED' ? 'Invited' : 'Not invited', g.rsvp.charAt(0) + g.rsvp.slice(1).toLowerCase(), g.plusOnes, g.dietary, g.notes]),
    );
  }

  // ── Records, activity ────────────────────────────────────────────────────────────────────

  async records(workspaceId: string): Promise<WorkspaceRecord[]> {
    const rows = await this.prisma.workspaceRecord.findMany({ where: { workspaceId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: LIMITS.records, include: RECORD_INCLUDE });
    return rows.map(toRecord);
  }

  async addRecord(access: WorkspaceAccess, input: CreateRecordInput): Promise<WorkspaceRecord> {
    await this.inWorkspace(this.prisma, 'workspaceFile', access.workspaceId, input.fileId, 'fileId');
    await this.inWorkspace(this.prisma, 'planItem', access.workspaceId, input.itemId, 'itemId');
    const row = await this.prisma.workspaceRecord.create({
      data: {
        workspaceId: access.workspaceId,
        kind: input.kind,
        title: input.title,
        note: input.note ?? null,
        date: toDateOrNull(input.date) ?? null,
        fileId: input.fileId ?? null,
        itemId: input.itemId ?? null,
        createdById: access.userId,
      },
      include: RECORD_INCLUDE,
    });
    await logActivity(this.prisma, access.workspaceId, access.userId, 'record.added', `Filed “${row.title}” in My Records`);
    return toRecord(row);
  }

  async removeRecord(access: WorkspaceAccess, id: string): Promise<void> {
    const record = await this.prisma.workspaceRecord.findFirst({ where: { id, workspaceId: access.workspaceId }, select: { system: true } });
    if (!record) throw Errors.notFound('Record');
    if (record.system) throw Errors.invalidTransition('Records written by the platform are kept as history.');
    await this.prisma.workspaceRecord.delete({ where: { id } });
  }

  async activity(workspaceId: string): Promise<WorkspaceActivity[]> {
    const rows = await this.prisma.workspaceActivity.findMany({ where: { workspaceId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100, include: ACTIVITY_INCLUDE });
    return rows.map(toActivity);
  }

  // ── Files ────────────────────────────────────────────────────────────────────────────────

  async upload(access: WorkspaceAccess, body: unknown, declaredType: string | undefined, rawName: string | undefined) {
    assertCan(access, 'files:upload');
    const declared = (declaredType ?? '').split(';')[0]!.trim().toLowerCase();
    if (!(ATTACHMENT_MIME_TYPES as readonly string[]).includes(declared)) throw Errors.fileRejected('Upload a JPEG, PNG or WebP image, or a PDF.');
    if (!Buffer.isBuffer(body) || body.length === 0) throw Errors.fileRejected('The file is empty.');
    if (body.length > MAX_ATTACHMENT_BYTES) throw Errors.fileRejected('Files can be up to 5 MB.');
    const sniffed = sniffMime(body);
    if (sniffed !== declared) throw Errors.fileRejected('The file’s content does not match its type.');
    const usage = await this.prisma.workspaceFile.aggregate({ where: { workspaceId: access.workspaceId }, _sum: { sizeBytes: true }, _count: { _all: true } });
    if (usage._count._all >= LIMITS.files || (usage._sum.sizeBytes ?? 0) + body.length > LIMITS.fileBytesPerWorkspace) {
      throw Errors.fileRejected('This workspace has reached its storage limit.');
    }
    const row = await this.prisma.workspaceFile.create({
      data: {
        workspaceId: access.workspaceId,
        uploadedById: access.userId,
        name: cleanFileName(rawName, sniffed),
        mimeType: sniffed,
        sizeBytes: body.length,
        sha256: createHash('sha256').update(body).digest('hex'),
        data: new Uint8Array(body),
      },
      select: { id: true, workspaceId: true, name: true, mimeType: true, sizeBytes: true },
    });
    return toAttachment(row);
  }

  async file(workspaceId: string, id: string) {
    const file = await this.prisma.workspaceFile.findFirst({ where: { id, workspaceId }, select: { name: true, mimeType: true, sizeBytes: true, data: true, sha256: true } });
    if (!file) throw Errors.notFound('File');
    return file;
  }
}
