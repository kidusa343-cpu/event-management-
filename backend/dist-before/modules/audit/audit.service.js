/** Append-only audit trail. Never put secrets or raw credentials in metadata. */
export async function recordAudit(db, entry) {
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
//# sourceMappingURL=audit.service.js.map