import { randomBytes } from 'node:crypto';
import type {
  CreateOrganizationRequest,
  Organization,
  OrganizationMember,
  OrgRole,
  PaginationQuery,
} from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import { toPage } from '../../lib/http.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { recordAudit } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.service.js';

/** "Abyssinia Fleet & Co." → "abyssinia-fleet-co"; empty when the name has no Latin letters or digits. */
export function slugBase(name: string, max = 140): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, max)
    .replace(/^-+|-+$/g, '');
}

export function slugify(name: string): string {
  const base = slugBase(name);
  const suffix = randomBytes(4).toString('hex');
  return base ? `${base}-${suffix}` : `org-${suffix}`;
}

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  kind: Organization['kind'];
  createdAt: Date;
}

function toOrganization(org: OrgRow, myRole: OrgRole): Organization {
  return { id: org.id, name: org.name, slug: org.slug, kind: org.kind, createdAt: org.createdAt.toISOString(), myRole };
}

const ORG_SELECT = { id: true, name: true, slug: true, kind: true, createdAt: true } as const;

export class OrganizationService {
  constructor(private readonly prisma: PrismaClient) {}

  /** Creates the organization and the creator's OWNER membership atomically. */
  async create(userId: string, input: CreateOrganizationRequest, meta: RequestMeta): Promise<Organization> {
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
  async listForUser(userId: string, page: PaginationQuery) {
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
  async getById(orgId: string, myRole: OrgRole): Promise<Organization> {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: ORG_SELECT });
    if (!org) throw Errors.notFound('Organization');
    return toOrganization(org, myRole);
  }

  async listMembers(orgId: string, page: PaginationQuery) {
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
    const members: OrganizationMember[] = items.map((m) => ({
      userId: m.user.id,
      displayName: m.user.displayName,
      email: m.user.email,
      role: m.role,
      joinedAt: m.createdAt.toISOString(),
    }));
    return { items: members, nextCursor };
  }
}
