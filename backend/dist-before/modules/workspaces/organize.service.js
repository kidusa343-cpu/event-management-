import { createHash } from 'node:crypto';
import { ATTACHMENT_MIME_TYPES, MAX_ATTACHMENT_BYTES, addDays, completedBy, importGuests, recommendedFor, toCsv, } from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import { assertCan, can } from './access.js';
import { MAX_TASKS, checklistFacts, readChecklist } from './checklist.js';
import { logActivity, notify, workspaceHref } from './journal.js';
import { ACTIVITY_INCLUDE, IDEA_INCLUDE, RECORD_INCLUDE, TASK_INCLUDE, dateOnly, toActivity, toDateOrNull, toGuest, toIdea, toRecord, toScheduleEntry, toTask, toAttachment, } from './mapper.js';
export const LIMITS = {
    scheduleEntries: 1000,
    tasks: MAX_TASKS,
    ideas: 1000,
    guests: 5000,
    records: 1000,
    files: 200,
    fileBytesPerWorkspace: 200 * 1024 * 1024,
};
const toDateTime = (v) => (v === null || v === undefined ? v : new Date(v));
/** Magic bytes of the formats we accept; the declared type must match the content. */
export function sniffMime(data) {
    if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff)
        return 'image/jpeg';
    if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
        return 'image/png';
    if (data.length >= 12 && data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP')
        return 'image/webp';
    if (data.length >= 5 && data.subarray(0, 5).toString('latin1') === '%PDF-')
        return 'application/pdf';
    return null;
}
/** A display file name: no paths, no control characters, bounded. */
export function cleanFileName(raw, mime) {
    let name = '';
    try {
        name = decodeURIComponent(raw ?? '');
    }
    catch {
        name = raw ?? '';
    }
    name = name.split(/[\\/]/).pop() ?? '';
    // eslint-disable-next-line no-control-regex
    name = name.replace(/[\u0000-\u001f\u007f"<>]/g, '').trim().slice(0, 150);
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[mime];
    return name || `attachment.${ext}`;
}
export class OrganizeService {
    prisma;
    clock;
    constructor(prisma, clock) {
        this.prisma = prisma;
        this.clock = clock;
    }
    async inWorkspace(db, model, workspaceId, id, label) {
        if (!id)
            return;
        const where = { id, workspaceId };
        const found = model === 'planItem'
            ? await db.planItem.findFirst({ where: { ...where, deletedAt: null }, select: { id: true } })
            : model === 'workspaceFile'
                ? await db.workspaceFile.findFirst({ where, select: { id: true } })
                : await db.ideaCollection.findFirst({ where, select: { id: true } });
        if (!found)
            throw Errors.validation([{ path: label, message: `That ${label.replace(/Id$/, '')} is not in this workspace.` }]);
    }
    // ── Schedule ─────────────────────────────────────────────────────────────────────────────
    async schedule(workspaceId) {
        const rows = await this.prisma.scheduleEntry.findMany({
            where: { workspaceId, deletedAt: null },
            orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
            take: LIMITS.scheduleEntries,
        });
        return rows.map(toScheduleEntry);
    }
    async addScheduleEntry(db, access, input, actorId = access.userId) {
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
    async updateScheduleEntry(access, id, input) {
        const current = await this.prisma.scheduleEntry.findFirst({ where: { id, workspaceId: access.workspaceId, deletedAt: null } });
        if (!current)
            throw Errors.notFound('Schedule entry');
        await this.inWorkspace(this.prisma, 'planItem', access.workspaceId, input.itemId, 'itemId');
        const startsAt = input.startsAt ? new Date(input.startsAt) : current.startsAt;
        const endsAt = input.endsAt === undefined ? current.endsAt : toDateTime(input.endsAt);
        if (endsAt && endsAt <= startsAt)
            throw Errors.validation([{ path: 'endsAt', message: 'The end must be after the start' }]);
        const { version, ...rest } = input;
        const data = { version: { increment: 1 } };
        for (const [k, v] of Object.entries(rest))
            if (v !== undefined)
                data[k] = v;
        if (input.startsAt)
            data.startsAt = startsAt;
        if (input.endsAt !== undefined)
            data.endsAt = endsAt ?? null;
        if (input.remindAt !== undefined)
            data.remindAt = toDateTime(input.remindAt) ?? null;
        return this.prisma.$transaction(async (tx) => {
            const { count } = await tx.scheduleEntry.updateMany({ where: { id, version }, data });
            if (count === 0)
                throw Errors.versionConflict('This schedule entry');
            await logActivity(tx, access.workspaceId, access.userId, 'schedule.updated', `Changed “${current.title}” in the schedule`);
            return toScheduleEntry(await tx.scheduleEntry.findUniqueOrThrow({ where: { id } }));
        });
    }
    async removeScheduleEntry(access, id, restore = false) {
        const current = await this.prisma.scheduleEntry.findFirst({ where: { id, workspaceId: access.workspaceId } });
        if (!current)
            throw Errors.notFound('Schedule entry');
        const row = await this.prisma.scheduleEntry.update({ where: { id }, data: { deletedAt: restore ? null : this.clock(), version: { increment: 1 } } });
        await logActivity(this.prisma, access.workspaceId, access.userId, restore ? 'schedule.restored' : 'schedule.removed', `${restore ? 'Put back' : 'Removed'} “${current.title}”`);
        return toScheduleEntry(row);
    }
    // ── Tasks ────────────────────────────────────────────────────────────────────────────────
    tasks(workspaceId) {
        return readChecklist(this.prisma, this.clock, workspaceId);
    }
    async assertAssignable(db, workspaceId, assigneeId) {
        if (!assigneeId)
            return;
        const m = await db.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId, userId: assigneeId } }, select: { role: true } });
        if (!m || m.role === 'VIEWER')
            throw Errors.validation([{ path: 'assigneeId', message: 'Tasks can be assigned to the owner, admins and editors of this workspace.' }]);
    }
    async addTask(db, access, input, options = {}) {
        let parent = null;
        if (input.parentId) {
            parent = await db.workspaceTask.findFirst({ where: { id: input.parentId, workspaceId: access.workspaceId, deletedAt: null }, select: { id: true, assigneeId: true, parentId: true } });
            if (!parent)
                throw Errors.validation([{ path: 'parentId', message: 'That task is not in this workspace.' }]);
            if (parent.parentId)
                throw Errors.validation([{ path: 'parentId', message: 'Subtasks cannot have their own subtasks.' }]);
        }
        if (!options.system && !can(access, 'tasks:manage')) {
            // Editors may break down a task assigned to them into subtasks (assigned to themselves).
            const ownSubtask = parent?.assigneeId === access.userId && can(access, 'tasks:work-assigned') && (input.assigneeId ?? access.userId) === access.userId;
            if (!ownSubtask)
                throw Errors.forbidden();
            input = { ...input, assigneeId: access.userId };
        }
        await this.assertAssignable(db, access.workspaceId, input.assigneeId);
        if ((await db.workspaceTask.count({ where: { workspaceId: access.workspaceId, deletedAt: null } })) >= LIMITS.tasks)
            throw Errors.conflict('The task list is full.');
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
        if (row.assigneeId)
            await this.notifyAssigned(db, access, row.assigneeId, row.title);
        return toTask(row);
    }
    async notifyAssigned(db, access, assigneeId, title) {
        await notify(db, [assigneeId], access.userId, { kind: 'TASK_ASSIGNED', title: `New task for you: ${title}`, href: workspaceHref(access.workspaceId, 'tasks'), workspaceId: access.workspaceId });
    }
    async updateTask(access, id, input) {
        const task = await this.prisma.workspaceTask.findFirst({ where: { id, workspaceId: access.workspaceId, deletedAt: null }, include: { parent: { select: { assigneeId: true } } } });
        if (!task)
            throw Errors.notFound('Task');
        if (!can(access, 'tasks:manage')) {
            const mine = task.assigneeId === access.userId || task.parent?.assigneeId === access.userId;
            const onlyStatus = Object.keys(input).every((k) => k === 'status' || k === 'version');
            if (!(mine && can(access, 'tasks:work-assigned') && onlyStatus))
                throw Errors.forbidden();
        }
        await this.assertAssignable(this.prisma, access.workspaceId, input.assigneeId);
        const { version, dueDate, remindAt, ...rest } = input;
        const data = { version: { increment: 1 } };
        for (const [k, v] of Object.entries(rest))
            if (v !== undefined)
                data[k] = v;
        if (dueDate !== undefined)
            data.dueDate = toDateOrNull(dueDate) ?? null;
        if (remindAt !== undefined)
            data.remindAt = toDateTime(remindAt) ?? null;
        if (input.status)
            data.completedAt = input.status === 'DONE' ? (task.completedAt ?? this.clock()) : null;
        const facts = task.suggestedKey ? (await checklistFacts(this.prisma, [access.workspaceId])).get(access.workspaceId) : null;
        const arranged = facts ? completedBy(task.suggestedKey, facts) : null;
        const shown = task.status !== 'NOT_NEEDED' && facts && completedBy(task.suggestedKey, facts, task.reopenedFor) ? 'DONE' : task.status;
        // Unticked although it is arranged: that no longer ticks it off, something chosen later does.
        if (input.status)
            data.reopenedFor = arranged && (input.status === 'TODO' || input.status === 'IN_PROGRESS') ? arranged.ids : [];
        return this.prisma.$transaction(async (tx) => {
            const { count } = await tx.workspaceTask.updateMany({ where: { id, version }, data });
            if (count === 0)
                throw Errors.versionConflict('This task');
            if (input.status && input.status !== shown) {
                const verb = { TODO: 'Reopened', IN_PROGRESS: 'Started', DONE: 'Completed', NOT_NEEDED: 'Marked as not needed:' }[input.status];
                await logActivity(tx, access.workspaceId, access.userId, 'task.status', `${verb} “${task.title}”`);
            }
            if (input.assigneeId && input.assigneeId !== task.assigneeId)
                await this.notifyAssigned(tx, access, input.assigneeId, input.title ?? task.title);
            return toTask(await tx.workspaceTask.findUniqueOrThrow({ where: { id }, include: TASK_INCLUDE }), facts ?? undefined);
        });
    }
    async removeTask(access, id, restore = false) {
        const task = await this.prisma.workspaceTask.findFirst({ where: { id, workspaceId: access.workspaceId }, select: { id: true, title: true } });
        if (!task)
            throw Errors.notFound('Task');
        const at = restore ? null : this.clock();
        await this.prisma.$transaction([
            this.prisma.workspaceTask.updateMany({ where: { OR: [{ id }, { parentId: id }] }, data: { deletedAt: at, version: { increment: 1 } } }),
            this.prisma.workspaceActivity.create({ data: { workspaceId: access.workspaceId, actorId: access.userId, action: restore ? 'task.restored' : 'task.removed', summary: `${restore ? 'Put back' : 'Removed'} the task “${task.title}”`.slice(0, 300) } }),
        ]);
    }
    /** Recommendations for this event that are not on its checklist: mostly those the customer removed. */
    async taskSuggestions(workspaceId) {
        const ws = await this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { eventType: true, locationKind: true, startDate: true, checklistStartedAt: true } });
        if (!ws.checklistStartedAt)
            return []; // they are put on the list when it is first opened
        const listed = new Set((await this.prisma.workspaceTask.findMany({ where: { workspaceId, deletedAt: null, suggestedKey: { not: null } }, select: { suggestedKey: true } })).map((t) => t.suggestedKey));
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
    async addSuggestedTasks(access, keys) {
        const available = new Map((await this.taskSuggestions(access.workspaceId)).map((r) => [r.key, r]));
        const chosen = [...new Set(keys)].map((k) => available.get(k)).filter((r) => r !== undefined);
        if (chosen.length === 0)
            throw Errors.validation([{ path: 'keys', message: 'Those suggestions are not available.' }]);
        return this.prisma.$transaction(async (tx) => {
            const out = [];
            for (const r of chosen) {
                const removed = await tx.workspaceTask.findFirst({
                    where: { workspaceId: access.workspaceId, suggestedKey: r.key, deletedAt: { not: null } },
                    orderBy: { deletedAt: 'desc' },
                    select: { id: true, title: true },
                });
                if (!removed) {
                    out.push(await this.addTask(tx, access, { title: r.title, category: r.category ?? null, suggestedKey: r.key }));
                    continue;
                }
                await tx.workspaceTask.updateMany({ where: { OR: [{ id: removed.id }, { parentId: removed.id }] }, data: { deletedAt: null, version: { increment: 1 } } });
                await logActivity(tx, access.workspaceId, access.userId, 'task.restored', `Put back the task “${removed.title}”`);
                out.push(toTask(await tx.workspaceTask.findUniqueOrThrow({ where: { id: removed.id }, include: TASK_INCLUDE })));
            }
            return out;
        });
    }
    // ── Ideas ────────────────────────────────────────────────────────────────────────────────
    async ideas(workspaceId) {
        const [ideas, collections] = await Promise.all([
            this.prisma.idea.findMany({ where: { workspaceId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: LIMITS.ideas, include: IDEA_INCLUDE }),
            this.prisma.ideaCollection.findMany({ where: { workspaceId }, orderBy: { name: 'asc' }, include: { _count: { select: { ideas: true } } } }),
        ]);
        return { ideas: ideas.map(toIdea), collections: collections.map((c) => ({ id: c.id, name: c.name, ideaCount: c._count.ideas })) };
    }
    async addIdea(access, input) {
        await this.inWorkspace(this.prisma, 'ideaCollection', access.workspaceId, input.collectionId, 'collectionId');
        if (input.kind === 'UPLOAD') {
            const file = await this.prisma.workspaceFile.findFirst({ where: { id: input.fileId, workspaceId: access.workspaceId }, select: { mimeType: true } });
            if (!file || !file.mimeType.startsWith('image/'))
                throw Errors.validation([{ path: 'fileId', message: 'Upload an image to this workspace first.' }]);
        }
        if ((await this.prisma.idea.count({ where: { workspaceId: access.workspaceId } })) >= LIMITS.ideas)
            throw Errors.conflict('The moodboard is full.');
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
    async ownIdea(access, id) {
        const idea = await this.prisma.idea.findFirst({ where: { id, workspaceId: access.workspaceId }, select: { id: true, authorId: true, title: true } });
        if (!idea)
            throw Errors.notFound('Idea');
        if (!can(access, 'ideas:manage-any') && !(can(access, 'ideas:create') && idea.authorId === access.userId))
            throw Errors.forbidden();
        return idea;
    }
    async updateIdea(access, id, input) {
        await this.ownIdea(access, id);
        await this.inWorkspace(this.prisma, 'ideaCollection', access.workspaceId, input.collectionId, 'collectionId');
        const { version, ...rest } = input;
        const data = { version: { increment: 1 } };
        for (const [k, v] of Object.entries(rest))
            if (v !== undefined)
                data[k] = v;
        const { count } = await this.prisma.idea.updateMany({ where: { id, version }, data });
        if (count === 0)
            throw Errors.versionConflict('This idea');
        return toIdea(await this.prisma.idea.findUniqueOrThrow({ where: { id }, include: IDEA_INCLUDE }));
    }
    async removeIdea(access, id) {
        const idea = await this.ownIdea(access, id);
        await this.prisma.idea.delete({ where: { id } });
        await logActivity(this.prisma, access.workspaceId, access.userId, 'idea.removed', `Removed an idea${idea.title ? `: ${idea.title}` : ''}`);
    }
    async addCollection(access, name) {
        if ((await this.prisma.ideaCollection.count({ where: { workspaceId: access.workspaceId } })) >= 100)
            throw Errors.conflict('Too many collections.');
        try {
            const c = await this.prisma.ideaCollection.create({ data: { workspaceId: access.workspaceId, name } });
            return { id: c.id, name: c.name, ideaCount: 0 };
        }
        catch (error) {
            if (error.code === 'P2002')
                throw Errors.conflict('A collection with that name already exists.');
            throw error;
        }
    }
    async removeCollection(access, id) {
        const { count } = await this.prisma.ideaCollection.deleteMany({ where: { id, workspaceId: access.workspaceId } });
        if (count === 0)
            throw Errors.notFound('Collection');
    }
    // ── Guests ───────────────────────────────────────────────────────────────────────────────
    async guests(workspaceId) {
        const rows = await this.prisma.guest.findMany({ where: { workspaceId }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: LIMITS.guests });
        const guests = rows.map(toGuest);
        const attending = guests.filter((g) => g.rsvp === 'ATTENDING');
        return {
            guests,
            summary: {
                invited: guests.filter((g) => g.invitationStatus === 'INVITED').length,
                attending: attending.length,
                declined: guests.filter((g) => g.rsvp === 'DECLINED').length,
                pending: guests.filter((g) => g.rsvp === 'PENDING' || g.rsvp === 'MAYBE').length,
                expectedAttendance: attending.reduce((n, g) => n + 1 + g.plusOnes, 0),
                total: guests.length,
            },
            groups: [...new Set(guests.map((g) => g.group).filter((g) => g !== null))].sort(),
        };
    }
    async addGuest(access, input) {
        if ((await this.prisma.guest.count({ where: { workspaceId: access.workspaceId } })) >= LIMITS.guests)
            throw Errors.conflict(`A guest list can hold up to ${LIMITS.guests} guests.`);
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
        return toGuest(row);
    }
    async updateGuest(access, id, input) {
        const exists = await this.prisma.guest.findFirst({ where: { id, workspaceId: access.workspaceId }, select: { id: true } });
        if (!exists)
            throw Errors.notFound('Guest');
        const { version, ...rest } = input;
        const data = { version: { increment: 1 } };
        for (const [k, v] of Object.entries(rest))
            if (v !== undefined)
                data[k] = k === 'email' && typeof v === 'string' ? v.toLowerCase() : v;
        const { count } = await this.prisma.guest.updateMany({ where: { id, version }, data });
        if (count === 0)
            throw Errors.versionConflict('This guest');
        return toGuest(await this.prisma.guest.findUniqueOrThrow({ where: { id } }));
    }
    async removeGuest(access, id) {
        const { count } = await this.prisma.guest.deleteMany({ where: { id, workspaceId: access.workspaceId } });
        if (count === 0)
            throw Errors.notFound('Guest');
    }
    /** Appends guests from CSV; people already on the list (same email) are skipped, not duplicated. */
    async importGuests(access, csv) {
        const parsed = importGuests(csv);
        const existing = await this.prisma.guest.findMany({ where: { workspaceId: access.workspaceId, email: { not: null } }, select: { email: true } });
        const seen = new Set(existing.map((g) => g.email));
        const fresh = parsed.guests.filter((g) => {
            if (!g.email)
                return true;
            if (seen.has(g.email))
                return false;
            seen.add(g.email);
            return true;
        });
        const current = await this.prisma.guest.count({ where: { workspaceId: access.workspaceId } });
        if (current + fresh.length > LIMITS.guests)
            throw Errors.conflict(`A guest list can hold up to ${LIMITS.guests} guests.`);
        if (fresh.length) {
            await this.prisma.guest.createMany({ data: fresh.map((g) => ({ workspaceId: access.workspaceId, ...g })) });
            await logActivity(this.prisma, access.workspaceId, access.userId, 'guests.imported', `Imported ${fresh.length} guest${fresh.length === 1 ? '' : 's'}`);
        }
        return { added: fresh.length, skipped: parsed.guests.length - fresh.length, errors: parsed.errors };
    }
    async exportGuests(workspaceId) {
        const { guests } = await this.guests(workspaceId);
        return toCsv(['Name', 'Email', 'Phone', 'Group', 'Invitation', 'RSVP', 'Plus ones', 'Dietary', 'Notes'], guests.map((g) => [g.name, g.email, g.phone, g.group, g.invitationStatus === 'INVITED' ? 'Invited' : 'Not invited', g.rsvp.charAt(0) + g.rsvp.slice(1).toLowerCase(), g.plusOnes, g.dietary, g.notes]));
    }
    // ── Records, activity ────────────────────────────────────────────────────────────────────
    async records(workspaceId) {
        const rows = await this.prisma.workspaceRecord.findMany({ where: { workspaceId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: LIMITS.records, include: RECORD_INCLUDE });
        return rows.map(toRecord);
    }
    async addRecord(access, input) {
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
    async removeRecord(access, id) {
        const record = await this.prisma.workspaceRecord.findFirst({ where: { id, workspaceId: access.workspaceId }, select: { system: true } });
        if (!record)
            throw Errors.notFound('Record');
        if (record.system)
            throw Errors.invalidTransition('Records written by the platform are kept as history.');
        await this.prisma.workspaceRecord.delete({ where: { id } });
    }
    async activity(workspaceId) {
        const rows = await this.prisma.workspaceActivity.findMany({ where: { workspaceId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100, include: ACTIVITY_INCLUDE });
        return rows.map(toActivity);
    }
    // ── Files ────────────────────────────────────────────────────────────────────────────────
    async upload(access, body, declaredType, rawName) {
        assertCan(access, 'files:upload');
        const declared = (declaredType ?? '').split(';')[0].trim().toLowerCase();
        if (!ATTACHMENT_MIME_TYPES.includes(declared))
            throw Errors.fileRejected('Upload a JPEG, PNG or WebP image, or a PDF.');
        if (!Buffer.isBuffer(body) || body.length === 0)
            throw Errors.fileRejected('The file is empty.');
        if (body.length > MAX_ATTACHMENT_BYTES)
            throw Errors.fileRejected('Files can be up to 5 MB.');
        const sniffed = sniffMime(body);
        if (sniffed !== declared)
            throw Errors.fileRejected('The file’s content does not match its type.');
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
    async file(workspaceId, id) {
        const file = await this.prisma.workspaceFile.findFirst({ where: { id, workspaceId }, select: { name: true, mimeType: true, sizeBytes: true, data: true, sha256: true } });
        if (!file)
            throw Errors.notFound('File');
        return file;
    }
}
//# sourceMappingURL=organize.service.js.map