import { hasPermission, orgIdParamsSchema } from '@event-platform/shared';
import { Errors } from '../lib/errors.js';
import { parseInput } from '../lib/http.js';
export const requireAuth = (req, _res, next) => {
    next(req.auth ? undefined : Errors.unauthenticated());
};
export const requireVerifiedEmail = (req, _res, next) => {
    if (!req.auth)
        return next(Errors.unauthenticated());
    next(req.auth.user.emailVerifiedAt ? undefined : Errors.emailNotVerified());
};
export function requirePlatformRole(role) {
    return (req, _res, next) => {
        if (!req.auth)
            return next(Errors.unauthenticated());
        next(req.auth.user.platformRole === role ? undefined : Errors.forbidden());
    };
}
/**
 * Object-level authorization for organization-scoped routes (`:orgId`).
 * Non-members get 404 (no existence oracle); members without the permission get 403.
 */
export function requireOrgPermission(prisma, permission) {
    return async (req, _res, next) => {
        if (!req.auth)
            return next(Errors.unauthenticated());
        const { orgId } = parseInput(orgIdParamsSchema, { orgId: req.params['orgId'] });
        const membership = await prisma.membership.findUnique({
            where: { organizationId_userId: { organizationId: orgId, userId: req.auth.user.id } },
            select: { organizationId: true, role: true },
        });
        if (!membership)
            return next(Errors.notFound('Organization'));
        if (!hasPermission(membership.role, permission))
            return next(Errors.forbidden());
        req.membership = membership;
        next();
    };
}
//# sourceMappingURL=authorize.js.map