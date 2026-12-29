import { canInWorkspace, workspaceIdParamsSchema } from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import { parseInput } from '../../lib/http.js';
export async function loadAccess(prisma, workspaceId, userId) {
    const row = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
        select: { role: true, workspace: { select: { ownerId: true, status: true } } },
    });
    if (!row)
        return null;
    return { workspaceId, userId, role: row.role, ownerId: row.workspace.ownerId, archived: row.workspace.status === 'ARCHIVED' };
}
/**
 * Object-level authorization for `/workspaces/:workspaceId/**`. Non-members get 404 (no existence
 * oracle); members without the action get 403; changes to an archived workspace get 409.
 * The role is re-read from the database on every request, so a removed member loses access at once.
 */
export function requireWorkspace(prisma, action, options = {}) {
    const write = options.write ?? action !== 'workspace:view';
    return async (req, _res, next) => {
        if (!req.auth)
            return next(Errors.unauthenticated());
        const { workspaceId } = parseInput(workspaceIdParamsSchema.loose(), { workspaceId: req.params['workspaceId'] });
        const access = await loadAccess(prisma, workspaceId, req.auth.user.id);
        if (!access)
            return next(Errors.notFound('Workspace'));
        if (!canInWorkspace(access.role, action))
            return next(Errors.forbidden());
        if (access.archived && write) {
            return next(Errors.invalidTransition('This workspace is archived. Restore it to keep planning.'));
        }
        req.workspace = access;
        next();
    };
}
export function can(access, action) {
    return canInWorkspace(access.role, action);
}
export function assertCan(access, action) {
    if (!canInWorkspace(access.role, action))
        throw Errors.forbidden();
}
//# sourceMappingURL=access.js.map