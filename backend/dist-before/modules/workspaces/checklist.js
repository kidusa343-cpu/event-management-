import { completedBy, recommendedFor, withCompletion, } from '@event-platform/shared';
import { TASK_INCLUDE, toTask } from './mapper.js';
export const MAX_TASKS = 1000;
/** What the events already have: My Choices with their bookings, guests, a budget and a schedule. */
export async function checklistFacts(db, workspaceIds) {
    const ids = [...new Set(workspaceIds)];
    if (ids.length === 0)
        return new Map();
    const [events, chosen] = await Promise.all([
        db.workspace.findMany({
            where: { id: { in: ids } },
            select: {
                id: true,
                budgetMinor: true,
                _count: { select: { guests: true, schedule: { where: { deletedAt: null, kind: { notIn: ['DEADLINE', 'REMINDER'] } } } } },
            },
        }),
        db.planItem.findMany({
            where: { workspaceId: { in: ids }, deletedAt: null, status: 'SELECTED' },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: {
                id: true,
                workspaceId: true,
                category: true,
                source: true,
                title: true,
                subtitle: true,
                providerName: true,
                listingState: true,
                booking: { select: { status: true } },
                vendorBooking: { select: { status: true } },
                vendor: { select: { tags: true } },
            },
        }),
    ]);
    const items = new Map(ids.map((id) => [id, []]));
    for (const i of chosen) {
        items.get(i.workspaceId).push({
            id: i.id,
            category: i.category,
            title: i.title,
            subtitle: i.subtitle,
            name: i.providerName ?? i.title,
            tags: i.vendor?.tags ?? [],
            own: i.source === 'CUSTOM',
            booked: i.booking?.status === 'CONFIRMED' || i.vendorBooking?.status === 'CONFIRMED',
            available: i.listingState !== 'UNAVAILABLE',
        });
    }
    return new Map(events.map((e) => [e.id, { items: items.get(e.id), guests: e._count.guests, hasBudget: e.budgetMinor !== null, planned: e._count.schedule }]));
}
/** Of open tasks, those that are not arranged yet. Events without open recommendations cost no query. */
export async function stillOpen(db, open) {
    const facts = await checklistFacts(db, open.filter((t) => t.suggestedKey !== null).map((t) => t.workspaceId));
    return open.filter((t) => withCompletion({ ...t, status: 'TODO' }, facts.get(t.workspaceId)).status !== 'DONE');
}
/** Puts recommendations on the list that it never had; one the customer removed is not brought back. */
async function addRecommendations(tx, event) {
    const known = new Set((await tx.workspaceTask.findMany({ where: { workspaceId: event.id, suggestedKey: { not: null } }, select: { suggestedKey: true } })).map((t) => t.suggestedKey));
    const missing = recommendedFor(event.eventType, event.locationKind).filter((r) => !known.has(r.key));
    const first = Date.now() - missing.length; // a millisecond apart: the list keeps the order of importance
    await tx.workspaceTask.createMany({
        data: missing.map((r, i) => ({ workspaceId: event.id, title: r.title, category: r.category ?? null, suggestedKey: r.key, createdAt: new Date(first + i) })),
    });
}
/**
 * Starts the checklist, once: with a new event, or when an event from before this feature is next opened.
 * Written without touching the event's version or date, as looking at it is not a change.
 */
export async function startChecklist(tx, workspaceId, now) {
    const claimed = await tx.$queryRaw `
    UPDATE workspaces SET checklist_started_at = ${now}
    WHERE id = ${workspaceId}::uuid AND checklist_started_at IS NULL AND status = 'ACTIVE'
    RETURNING event_type AS "eventType", location_kind AS "locationKind"`;
    if (claimed[0])
        await addRecommendations(tx, { id: workspaceId, ...claimed[0] });
}
/** Every item of the list as the customer sees it, started first if need be. */
export async function readChecklist(prisma, clock, workspaceId) {
    const event = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { status: true, checklistStartedAt: true } });
    if (event?.status === 'ACTIVE' && !event.checklistStartedAt)
        await prisma.$transaction((tx) => startChecklist(tx, workspaceId, clock()));
    const [rows, facts] = await Promise.all([
        prisma.workspaceTask.findMany({
            where: { workspaceId, deletedAt: null },
            orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }, { id: 'asc' }],
            take: MAX_TASKS,
            include: TASK_INCLUDE,
        }),
        checklistFacts(prisma, [workspaceId]),
    ]);
    return rows.map((t) => toTask(t, facts.get(workspaceId)));
}
/** After a change of the kind of event or its place: new recommendations come, untouched ones that no longer fit go. */
export async function followEvent(tx, workspaceId) {
    const event = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { id: true, eventType: true, locationKind: true, checklistStartedAt: true } });
    if (!event.checklistStartedAt)
        return;
    const fitting = recommendedFor(event.eventType, event.locationKind).map((r) => r.key);
    const untouched = await tx.workspaceTask.findMany({
        where: { workspaceId, deletedAt: null, version: 1, status: 'TODO', suggestedKey: { not: null, notIn: fitting }, subtasks: { none: { deletedAt: null } } },
        select: { id: true, suggestedKey: true },
    });
    const facts = untouched.length ? (await checklistFacts(tx, [workspaceId])).get(workspaceId) : null;
    const leaving = untouched.filter((t) => !completedBy(t.suggestedKey, facts));
    if (leaving.length)
        await tx.workspaceTask.deleteMany({ where: { id: { in: leaving.map((t) => t.id) } } });
    await addRecommendations(tx, event);
}
//# sourceMappingURL=checklist.js.map