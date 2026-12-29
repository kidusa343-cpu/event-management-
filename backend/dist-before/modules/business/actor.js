import { recordAudit } from '../audit/audit.service.js';
import { requestMeta } from '../auth/auth.routes.js';
export const businessActor = (req) => ({
    organizationId: req.membership.organizationId,
    userId: req.auth.user.id,
    meta: requestMeta(req),
});
export function auditBusiness(db, a, action, targetType, targetId, metadata = {}) {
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
//# sourceMappingURL=actor.js.map