import {
  INVITATION_WORDING,
  answersClosed,
  greetGuest,
  invitationWords,
  inviteTokenSchema,
  type PublicInvitation,
  type answerInvitationSchema,
} from '@event-platform/shared';
import type { z } from 'zod';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { INVITED_EVENT, toInvitation, type InvitedEvent } from './guest-invitation.service.js';
import { LIMITS } from './organize.service.js';

type Db = PrismaClient | Prisma.TransactionClient;
type Answer = z.output<typeof answerInvitationSchema>;

/** How many people one shared link can put on the list. */
const MAX_JOINED = 1000;

const GUEST = { id: true, name: true, rsvp: true, plusOnes: true, plusOnesAllowed: true, dietary: true, respondedAt: true, joinedByLink: true, inviteToken: true } satisfies Prisma.GuestSelect;
type GuestRow = Prisma.GuestGetPayload<{ select: typeof GUEST }>;
interface Invited {
  event: InvitedEvent;
  /** Null on the link for everybody. */
  guest: GuestRow | null;
}

/**
 * Invitations as guests open them. Whoever holds a link sees that one invitation and answers for that one
 * guest: nothing here returns other guests, contact details, notes, or ids a guest could go further with.
 */
export class RsvpService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
  ) {}

  async see(token: string): Promise<PublicInvitation> {
    return this.show(await this.find(this.prisma, token));
  }

  /** Notes an answer, or a changed one. On the link for everybody the visitor joins the list with a link of their own. */
  async answer(token: string, input: Answer): Promise<{ token: string; invitation: PublicInvitation }> {
    return this.prisma.$transaction(async (tx) => {
      const { event, guest } = await this.find(tx, token);
      if (this.closed(event)) throw Errors.conflict('This event has taken place, so answers can no longer be changed.');
      const settings = toInvitation(event, false);
      const allowed = plusOnesAllowed(settings.maxPlusOnes, guest);
      if (input.plusOnes > allowed) {
        throw Errors.validation([{ path: 'plusOnes', message: allowed === 0 ? 'This invitation is for you alone' : `You can bring up to ${allowed} ${allowed === 1 ? 'person' : 'people'}` }]);
      }
      const coming = input.answer !== 'DECLINED';
      const answered = {
        rsvp: input.answer,
        plusOnes: coming ? input.plusOnes : 0,
        ...(settings.askDietary ? { dietary: coming ? input.dietary || null : null } : {}),
        invitationStatus: 'INVITED' as const, // they have it in their hands
        respondedAt: this.clock(),
      };
      const saved = guest
        ? await tx.guest.update({
            where: { id: guest.id },
            data: {
              ...answered,
              // The number the planner had put down stays what this guest may bring.
              ...(guest.respondedAt ? {} : { plusOnesAllowed: Math.max(guest.plusOnesAllowed, guest.plusOnes) }),
              ...(guest.joinedByLink && input.name ? { name: input.name } : {}),
              version: { increment: 1 },
            },
            select: GUEST,
          })
        : await this.join(tx, event.id, input.name, answered);
      return { token: saved.inviteToken, invitation: this.show({ event, guest: saved }) };
    });
  }

  async picture(token: string) {
    const { event } = await this.find(this.prisma, token);
    const id = event.guestInvitation?.picture?.id;
    const file = id ? await this.prisma.workspaceFile.findUnique({ where: { id }, select: { mimeType: true, sizeBytes: true, data: true, sha256: true } }) : null;
    if (!file) throw Errors.notFound('Picture');
    return file;
  }

  private async join(tx: Prisma.TransactionClient, workspaceId: string, name: string | undefined, answered: Omit<Prisma.GuestCreateManyInput, 'workspaceId' | 'name'>): Promise<GuestRow> {
    if (!name) throw Errors.validation([{ path: 'name', message: 'Please tell us your name' }]);
    await tx.$queryRaw`SELECT id FROM workspaces WHERE id = ${workspaceId}::uuid FOR UPDATE`; // the count below holds
    const [all, joined] = await Promise.all([tx.guest.count({ where: { workspaceId } }), tx.guest.count({ where: { workspaceId, joinedByLink: true } })]);
    if (joined >= MAX_JOINED || all >= LIMITS.guests) throw Errors.conflict('This link has reached its limit. Please ask the host for an invitation of your own.');
    return tx.guest.create({ data: { ...answered, workspaceId, name, joinedByLink: true }, select: GUEST });
  }

  private async find(db: Db, token: string): Promise<Invited> {
    const found = inviteTokenSchema.safeParse(token).success ? await this.lookUp(db, token) : null;
    if (!found || found.event.status !== 'ACTIVE') throw Errors.notFound('Invitation');
    return found;
  }

  private async lookUp(db: Db, token: string): Promise<Invited | null> {
    const own = await db.guest.findUnique({ where: { inviteToken: token }, select: { ...GUEST, workspace: { select: INVITED_EVENT } } });
    if (own) {
      const { workspace: event, ...guest } = own;
      return { event, guest };
    }
    const shared = await db.guestInvitation.findUnique({ where: { openToken: token }, select: { workspace: { select: INVITED_EVENT } } });
    return shared && { event: shared.workspace, guest: null };
  }

  private closed(event: InvitedEvent): boolean {
    const { startDate, endDate } = toInvitation(event, false);
    return answersClosed(startDate, endDate, this.clock());
  }

  private show({ event, guest }: Invited): PublicInvitation {
    const i = toInvitation(event, false);
    const { greeting, ...words } = invitationWords(i);
    return {
      kind: i.kind,
      design: i.design,
      ...words,
      greeting: greetGuest(greeting, guest?.name ?? null),
      question: INVITATION_WORDING[i.kind].question,
      startDate: i.startDate,
      endDate: i.endDate,
      picture: i.picture ? i.picture.id.slice(0, 8) : null,
      guest: guest && { name: guest.name, rsvp: guest.rsvp, plusOnes: guest.plusOnes, dietary: guest.dietary, mayRename: guest.joinedByLink },
      plusOnesAllowed: plusOnesAllowed(i.maxPlusOnes, guest),
      askDietary: i.askDietary,
      closed: this.closed(event),
    };
  }
}

/** What everybody may bring, or more when the planner put a higher number down for this guest. */
const plusOnesAllowed = (everybody: number, guest: GuestRow | null) => Math.max(everybody, guest?.plusOnesAllowed ?? 0, guest?.plusOnes ?? 0);
