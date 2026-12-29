/** Append one line to the workspace's activity history. */
export async function logActivity(db, workspaceId, actorId, action, summary) {
    await db.workspaceActivity.create({ data: { workspaceId, actorId, action, summary: summary.slice(0, 300) } });
}
/**
 * Notifies the given people, minus the person who caused it and anyone who turned this kind off.
 * Duplicates (same dedupe key) are skipped silently.
 */
export async function notify(db, recipients, actorId, draft) {
    const unique = [...new Set(recipients)].filter((id) => id !== actorId);
    if (unique.length === 0)
        return 0;
    const muted = await db.notificationPreference.findMany({
        where: { userId: { in: unique }, kind: draft.kind, enabled: false },
        select: { userId: true },
    });
    const mutedIds = new Set(muted.map((m) => m.userId));
    const to = unique.filter((id) => !mutedIds.has(id));
    if (to.length === 0)
        return 0;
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
export async function membersWithRoles(db, workspaceId, roles) {
    const rows = await db.workspaceMember.findMany({ where: { workspaceId, role: { in: [...roles] } }, select: { userId: true } });
    return rows.map((r) => r.userId);
}
export const workspaceHref = (workspaceId, section = 'overview') => `/my-events/${workspaceId}/${section}`;
//# sourceMappingURL=journal.js.map