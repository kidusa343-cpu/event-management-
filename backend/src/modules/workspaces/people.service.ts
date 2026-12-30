import {
  WORKSPACE_ROLE_LABELS,
  canGrantRole,
  type CreateInvitationInput,
  type InvitableRole,
} from '@event-platform/shared';
import type { z } from 'zod';
import type { createdInvitationSchema, invitationPreviewSchema, invitationSchema, memberSchema, myInvitationSchema } from '@event-platform/shared';
import type { AppConfig } from '../../config/env.js';
import type { Clock } from '../../lib/clock.js';
import { generateToken, hashToken } from '../../lib/crypto.js';
import { Errors } from '../../lib/errors.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { recordAudit } from '../audit/audit.service.js';
import { assertCan, type WorkspaceAccess } from './access.js';
import { logActivity, membersWithRoles, notify, workspaceHref } from './journal.js';
import { PERSON, iso } from './mapper.js';

type Invitation = z.infer<typeof invitationSchema>;
type Member = z.infer<typeof memberSchema>;

export const INVITATION_TTL_DAYS = 14;
export const MAX_PENDING_INVITATIONS = 50;
export const MAX_MEMBERS = 100;

const INVITATION_INCLUDE = { invitedBy: PERSON } satisfies Prisma.WorkspaceInvitationInclude;
type InvitationRow = Prisma.WorkspaceInvitationGetPayload<{ include: typeof INVITATION_INCLUDE }>;

export class PeopleService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly options: Pick<AppConfig, 'appBaseUrl' | 'emailDelivery'>,
  ) {}

  private status(i: Pick<InvitationRow, 'acceptedAt' | 'revokedAt' | 'expiresAt'>): Invitation['status'] {
    if (i.acceptedAt) return 'ACCEPTED';
    if (i.revokedAt) return 'REVOKED';
    return i.expiresAt <= this.clock() ? 'EXPIRED' : 'PENDING';
  }

  private toInvitation(i: InvitationRow): Invitation {
    return {
      id: i.id,
      channel: i.channel,
      role: i.role as InvitableRole,
      target: i.channel === 'ACCOUNT' ? i.email : i.channel === 'PHONE' ? i.phone : null,
      status: this.status(i),
      expiresAt: iso(i.expiresAt),
      createdAt: iso(i.createdAt),
      invitedBy: i.invitedBy ? { id: i.invitedBy.id, displayName: i.invitedBy.displayName } : null,
    };
  }

  async people(access: WorkspaceAccess): Promise<{ members: Member[]; invitations: Invitation[] }> {
    const [members, invitations] = await Promise.all([
      this.prisma.workspaceMember.findMany({
        where: { workspaceId: access.workspaceId },
        orderBy: [{ createdAt: 'asc' }],
        select: { role: true, createdAt: true, user: { select: { id: true, displayName: true, email: true } } },
      }),
      access.role === 'OWNER' || access.role === 'ADMIN'
        ? this.prisma.workspaceInvitation.findMany({
            where: { workspaceId: access.workspaceId, acceptedAt: null, revokedAt: null, expiresAt: { gt: this.clock() } },
            orderBy: { createdAt: 'desc' },
            take: MAX_PENDING_INVITATIONS,
            include: INVITATION_INCLUDE,
          })
        : Promise.resolve([]),
    ]);
    const order = { OWNER: 0, ADMIN: 1, EDITOR: 2, VIEWER: 3 } as const;
    return {
      members: members
        .map((m) => ({ userId: m.user.id, displayName: m.user.displayName, email: m.user.email, role: m.role, joinedAt: iso(m.createdAt) }))
        .sort((a, b) => order[a.role] - order[b.role]),
      invitations: invitations.map((i) => this.toInvitation(i)),
    };
  }

  /**
   * Creates an invitation and returns its link once (only a hash of the token is stored). Inviting an
   * email answers the same whether or not an account exists, so it cannot be used to probe accounts;
   * an existing account also gets an in-app invitation. Phone numbers are recorded and the link is
   * returned for the inviter to send — the platform does not send SMS.
   */
  async invite(access: WorkspaceAccess, input: CreateInvitationInput, meta: { ip?: string | null; requestId?: string }): Promise<z.infer<typeof createdInvitationSchema>> {
    assertCan(access, 'members:invite');
    if (!canGrantRole(access.role, input.role)) throw Errors.forbidden();
    const now = this.clock();
    const pending = await this.prisma.workspaceInvitation.count({ where: { workspaceId: access.workspaceId, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } } });
    if (pending >= MAX_PENDING_INVITATIONS) throw Errors.conflict('Too many open invitations. Revoke some first.');
    let inviteeId: string | null = null;
    let known = false; // the account has proved that the address is its own
    const email = input.channel === 'ACCOUNT' ? input.email.toLowerCase() : null;
    if (email) {
      const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, status: true, emailVerifiedAt: true } });
      if (user?.status === 'ACTIVE') {
        const member = await this.prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: access.workspaceId, userId: user.id } } });
        if (member) throw Errors.conflict('That person is already part of this workspace.');
        inviteeId = user.id;
        known = user.emailVerifiedAt !== null;
      }
    }
    const token = generateToken();
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.workspaceInvitation.create({
        data: {
          workspaceId: access.workspaceId,
          channel: input.channel,
          role: input.role,
          email,
          phone: input.channel === 'PHONE' ? input.phone.replace(/[^\d+]/g, '') : null,
          inviteeId,
          tokenHash: hashToken(token),
          invitedById: access.userId,
          expiresAt: new Date(now.getTime() + INVITATION_TTL_DAYS * 86_400_000),
        },
        include: { ...INVITATION_INCLUDE, workspace: { select: { name: true } } },
      });
      const who = input.channel === 'ACCOUNT' ? email : input.channel === 'PHONE' ? 'a phone number' : 'anyone with the link';
      await logActivity(tx, access.workspaceId, access.userId, 'member.invited', `Invited ${who} as ${WORKSPACE_ROLE_LABELS[input.role]}`);
      await recordAudit(tx, {
        action: 'workspace.invitation.created',
        actorUserId: access.userId,
        targetType: 'workspace',
        targetId: access.workspaceId,
        metadata: { channel: input.channel, role: input.role },
        ipAddress: meta.ip ?? null,
        requestId: meta.requestId ?? null,
      });
      if (inviteeId && known) {
        await notify(tx, [inviteeId], access.userId, {
          kind: 'INVITATION',
          title: `You’re invited to help plan ${created.workspace.name}`,
          body: `Join as ${WORKSPACE_ROLE_LABELS[input.role]}.`,
          href: '/my-events?invitations=1',
          workspaceId: null,
        });
      }
      return created;
    });
    return { ...this.toInvitation(row), link: `${this.options.appBaseUrl}/invite/${token}` };
  }

  async revoke(access: WorkspaceAccess, invitationId: string): Promise<void> {
    assertCan(access, 'members:invite');
    const inv = await this.prisma.workspaceInvitation.findFirst({ where: { id: invitationId, workspaceId: access.workspaceId }, select: { role: true, acceptedAt: true } });
    if (!inv) throw Errors.notFound('Invitation');
    if (!canGrantRole(access.role, inv.role as InvitableRole)) throw Errors.forbidden();
    if (inv.acceptedAt) throw Errors.invalidTransition('This invitation was already accepted.');
    await this.prisma.workspaceInvitation.update({ where: { id: invitationId }, data: { revokedAt: this.clock() } });
    await logActivity(this.prisma, access.workspaceId, access.userId, 'member.invitation-revoked', 'Revoked an invitation');
  }

  private async findOpen(where: Prisma.WorkspaceInvitationWhereInput) {
    const inv = await this.prisma.workspaceInvitation.findFirst({
      where,
      include: { invitedBy: PERSON, workspace: { select: { id: true, name: true, eventType: true, status: true } } },
    });
    if (!inv || this.status(inv) !== 'PENDING' || inv.workspace.status !== 'ACTIVE') throw Errors.invalidToken();
    return inv;
  }

  async preview(token: string): Promise<z.infer<typeof invitationPreviewSchema>> {
    if (token.length < 20 || token.length > 200) throw Errors.invalidToken();
    const inv = await this.findOpen({ tokenHash: hashToken(token) });
    return {
      workspaceName: inv.workspace.name,
      eventType: inv.workspace.eventType,
      role: inv.role as InvitableRole,
      invitedBy: inv.invitedBy?.displayName ?? 'The organiser',
      expiresAt: iso(inv.expiresAt),
    };
  }

  /** Invitations sent to this person's address, once they have confirmed that it is theirs. */
  async mine(user: { id: string; emailVerifiedAt: Date | null }): Promise<z.infer<typeof myInvitationSchema>[]> {
    if (!user.emailVerifiedAt) return [];
    const rows = await this.prisma.workspaceInvitation.findMany({
      where: { inviteeId: user.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: this.clock() }, workspace: { status: 'ACTIVE' } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { invitedBy: PERSON, workspace: { select: { id: true, name: true } } },
    });
    return rows.map((i) => ({
      id: i.id,
      workspaceId: i.workspace.id,
      workspaceName: i.workspace.name,
      role: i.role as InvitableRole,
      invitedBy: i.invitedBy?.displayName ?? 'The organiser',
      expiresAt: iso(i.expiresAt),
    }));
  }

  /**
   * Accepts once: the invitation is claimed atomically, so a link used twice (or by two people at the
   * same moment) admits exactly one person. An invitation addressed to an email can only be used by
   * the account with that email, after it has confirmed the address: anybody can sign up with any address.
   * Where no email is sent, nobody can confirm one; there the link itself, which the organiser hands over, is the proof.
   */
  async accept(user: { id: string; email: string; emailVerifiedAt: Date | null }, ref: { token: string } | { invitationId: string }): Promise<{ workspaceId: string }> {
    const inv = await this.findOpen('token' in ref ? { tokenHash: hashToken(ref.token) } : { id: ref.invitationId, inviteeId: user.id });
    if (inv.channel === 'ACCOUNT' && inv.email !== user.email.toLowerCase()) throw Errors.invalidToken();
    const proven = user.emailVerifiedAt !== null || (this.options.emailDelivery === 'off' && 'token' in ref);
    if (inv.channel === 'ACCOUNT' && !proven) throw Errors.emailNotVerified();
    const existing = await this.prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: inv.workspaceId, userId: user.id } } });
    if (existing) return { workspaceId: inv.workspaceId };
    await this.prisma.$transaction(async (tx) => {
      const now = this.clock();
      const { count } = await tx.workspaceInvitation.updateMany({
        where: { id: inv.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
        data: { acceptedAt: now, acceptedById: user.id },
      });
      if (count === 0) throw Errors.invalidToken();
      if ((await tx.workspaceMember.count({ where: { workspaceId: inv.workspaceId } })) >= MAX_MEMBERS) throw Errors.conflict('This workspace is full.');
      await tx.workspaceMember.create({ data: { workspaceId: inv.workspaceId, userId: user.id, role: inv.role } });
      const name = (await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { displayName: true } })).displayName;
      await logActivity(tx, inv.workspaceId, user.id, 'member.joined', `${name} joined as ${WORKSPACE_ROLE_LABELS[inv.role]}`);
      await notify(tx, await membersWithRoles(tx, inv.workspaceId, ['OWNER', 'ADMIN']), user.id, {
        kind: 'INVITATION',
        title: `${name} joined ${inv.workspace.name}`,
        href: workspaceHref(inv.workspaceId, 'people'),
        workspaceId: inv.workspaceId,
      });
    });
    return { workspaceId: inv.workspaceId };
  }

  async changeRole(access: WorkspaceAccess, userId: string, role: InvitableRole): Promise<void> {
    assertCan(access, 'members:manage');
    const member = await this.prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: access.workspaceId, userId } }, include: { user: { select: { displayName: true } } } });
    if (!member) throw Errors.notFound('Member');
    if (member.role === 'OWNER') throw Errors.invalidTransition('The owner’s role cannot be changed.');
    await this.prisma.$transaction(async (tx) => {
      await tx.workspaceMember.update({ where: { workspaceId_userId: { workspaceId: access.workspaceId, userId } }, data: { role } });
      if (role === 'VIEWER') await tx.workspaceTask.updateMany({ where: { workspaceId: access.workspaceId, assigneeId: userId }, data: { assigneeId: null } });
      await logActivity(tx, access.workspaceId, access.userId, 'member.role', `${member.user.displayName} is now ${WORKSPACE_ROLE_LABELS[role]}`);
      await recordAudit(tx, { action: 'workspace.member.role-changed', actorUserId: access.userId, targetType: 'workspace', targetId: access.workspaceId, metadata: { userId, from: member.role, to: role } });
    });
  }

  async removeMember(access: WorkspaceAccess, userId: string): Promise<void> {
    const self = userId === access.userId;
    if (!self) assertCan(access, 'members:manage');
    const member = await this.prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: access.workspaceId, userId } }, include: { user: { select: { displayName: true } } } });
    if (!member) throw Errors.notFound('Member');
    if (member.role === 'OWNER') throw Errors.invalidTransition('The owner cannot leave or be removed. Delete the workspace instead.');
    await this.prisma.$transaction(async (tx) => {
      await tx.workspaceMember.delete({ where: { workspaceId_userId: { workspaceId: access.workspaceId, userId } } });
      await tx.workspaceTask.updateMany({ where: { workspaceId: access.workspaceId, assigneeId: userId }, data: { assigneeId: null } });
      await logActivity(tx, access.workspaceId, access.userId, self ? 'member.left' : 'member.removed', self ? `${member.user.displayName} left the workspace` : `Removed ${member.user.displayName}`);
      await recordAudit(tx, { action: self ? 'workspace.member.left' : 'workspace.member.removed', actorUserId: access.userId, targetType: 'workspace', targetId: access.workspaceId, metadata: { userId } });
    });
  }
}
