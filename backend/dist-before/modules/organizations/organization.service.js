import { randomBytes } from 'node:crypto';
import { Errors } from '../../lib/errors.js';
import { toPage } from '../../lib/http.js';
import { recordAudit } from '../audit/audit.service.js';
/** "Abyssinia Fleet & Co." → "abyssinia-fleet-co"; empty when the name has no Latin letters or digits. */
export function slugBase(name, max = 140) {
    return name
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, max)
        .replace(/^-+|-+$/g, '');
}
export function slugify(name) {
    const base = slugBase(name);
    const suffix = randomBytes(4).toString('hex');
    return base ? `${base}-${suffix}` : `org-${suffix}`;
}
function toOrganization(org, myRole) {
    return { id: org.id, name: org.name, slug: org.slug, kind: org.kind, createdAt: org.createdAt.toISOString(), myRole };
}
const ORG_SELECT = { id: true, name: true, slug: true, kind: true, createdAt: true };
export class OrganizationService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    /** Creates the organization and the creator's OWNER membership atomically. */
    async create(userId, input, meta) {
        const org = await this.prisma.$transaction(async (tx) => {
            const created = await tx.organization.create({
                data: { name: input.name, kind: input.kind, slug: slugify(input.name) },
                select: ORG_SELECT,
            });
            await tx.membership.create({ data: { organizationId: created.id, userId, role: 'OWNER' } });
            await recordAudit(tx, {
                action: 'organization.created',
                actorUserId: userId,
                organizationId: created.id,
                targetType: 'organization',
                targetId: created.id,
                ipAddress: meta.ipAddress ?? null,
                requestId: meta.requestId,
            });
            return created;
        });
        return toOrganization(org, 'OWNER');
    }
    /** Lists only organizations the user is a member of (tenant isolation by construction). */
    async listForUser(userId, page) {
        const rows = await this.prisma.membership.findMany({
            where: { userId },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: page.limit + 1,
            ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
            select: { id: true, role: true, organization: { select: ORG_SELECT } },
        });
        const { items, nextCursor } = toPage(rows, page.limit);
        return { items: items.map((m) => toOrganization(m.organization, m.role)), nextCursor };
    }
    /** Caller's membership was already verified by requireOrgPermission. */
    async getById(orgId, myRole) {
        const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: ORG_SELECT });
        if (!org)
            throw Errors.notFound('Organization');
        return toOrganization(org, myRole);
    }
    async listMembers(orgId, page) {
        const rows = await this.prisma.membership.findMany({
            where: { organizationId: orgId },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: page.limit + 1,
            ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
            select: {
                id: true,
                role: true,
                createdAt: true,
                user: { select: { id: true, displayName: true, email: true } },
            },
        });
        const { items, nextCursor } = toPage(rows, page.limit);
        const members = items.map((m) => ({
            userId: m.user.id,
            displayName: m.user.displayName,
            email: m.user.email,
            role: m.role,
            joinedAt: m.createdAt.toISOString(),
        }));
        return { items: members, nextCursor };
    }
}
//# sourceMappingURL=organization.service.js.map