import { randomBytes } from 'node:crypto';
import {
  BOOKING_PERIOD_LABELS,
  INVITATION_WORDING,
  LISTING_PHOTO_MIME_TYPES,
  WHOLE_DAY_PERIODS,
  invitationDesign,
  invitationKindFor,
  type GuestInvitation,
  type SaveGuestInvitationInput,
} from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { can, type WorkspaceAccess } from './access.js';
import { logActivity } from './journal.js';
import { FILE_META, dateOnly, toAttachment } from './mapper.js';
import { isPeriodSchedule, storedVenueConfigSchema } from './pricing.js';

type Db = PrismaClient | Prisma.TransactionClient;

/** What an invitation needs to know about its event. */
export const INVITED_EVENT = {
  id: true,
  name: true,
  eventType: true,
  customTypeLabel: true,
  locationKind: true,
  locationNote: true,
  startDate: true,
  endDate: true,
  status: true,
  items: { where: { category: 'VENUES', status: 'SELECTED', deletedAt: null }, orderBy: [{ priceStatus: 'desc' }, { createdAt: 'asc' }], take: 1, select: { title: true, location: true, configuration: true } },
  guestInvitation: { include: { picture: FILE_META } },
} satisfies Prisma.WorkspaceSelect;
export type InvitedEvent = Prisma.WorkspaceGetPayload<{ select: typeof INVITED_EVENT }>;

const NO_WORDS: GuestInvitation['own'] = { title: null, intro: null, greeting: null, message: null, time: null, place: null };

/** The chosen venue's place and hours. Whole-day bookings say nothing about when guests should come. */
function venueFacts([venue]: InvitedEvent['items']): { time: string | null; place: string | null } | null {
  if (!venue) return null;
  const schedule = storedVenueConfigSchema.safeParse(venue.configuration).data?.schedule ?? null;
  const time = !schedule ? null : !isPeriodSchedule(schedule) ? schedule.startTime : WHOLE_DAY_PERIODS.has(schedule.period) ? null : BOOKING_PERIOD_LABELS[schedule.period];
  return { time, place: [venue.title, venue.location].filter(Boolean).join(', ').slice(0, 200) };
}

/** The invitation as it stands: what the planner saved, over what the event says by itself. */
export function toInvitation(event: InvitedEvent, showLink: boolean): GuestInvitation {
  const saved = event.guestInvitation;
  const kind = invitationKindFor(event.eventType, event.customTypeLabel ?? event.name);
  const { intro, greeting, message } = INVITATION_WORDING[kind];
  const venue = venueFacts(event.items);
  return {
    kind,
    design: invitationDesign(kind, saved?.design ?? null).key,
    own: saved ? { title: saved.title, intro: saved.intro, greeting: saved.greeting, message: saved.message, time: saved.time, place: saved.place } : NO_WORDS,
    automatic: { title: event.name, intro, greeting, message, time: venue?.time ?? null, place: venue?.place ?? event.locationNote },
    startDate: dateOnly(event.startDate),
    endDate: dateOnly(event.endDate),
    picture: saved?.picture ? toAttachment(saved.picture) : null,
    maxPlusOnes: saved?.maxPlusOnes ?? 1,
    askDietary: saved?.askDietary ?? true,
    openToken: showLink ? (saved?.openToken ?? null) : null,
    version: saved?.version ?? 0,
  };
}

export class GuestInvitationService {
  constructor(private readonly prisma: PrismaClient) {}

  private event(db: Db, workspaceId: string): Promise<InvitedEvent> {
    return db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: INVITED_EVENT });
  }

  async get(access: WorkspaceAccess): Promise<GuestInvitation> {
    return toInvitation(await this.event(this.prisma, access.workspaceId), can(access, 'guests:manage'));
  }

  async save(access: WorkspaceAccess, input: SaveGuestInvitationInput): Promise<GuestInvitation> {
    const { version, ...data } = input;
    const { workspaceId } = access;
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.guestInvitation.findUnique({ where: { workspaceId }, select: { pictureId: true } });
      if (data.pictureId && data.pictureId !== before?.pictureId) {
        const picture = await tx.workspaceFile.findFirst({ where: { id: data.pictureId, workspaceId }, select: { mimeType: true } });
        if (!picture || !(LISTING_PHOTO_MIME_TYPES as readonly string[]).includes(picture.mimeType)) {
          throw Errors.validation([{ path: 'pictureId', message: 'Choose a picture that was uploaded to this event' }]);
        }
      }
      await this.write(tx, workspaceId, version, data);
      if (before?.pictureId && before.pictureId !== data.pictureId) await this.discardPicture(tx, before.pictureId);
      await logActivity(tx, workspaceId, access.userId, 'invitation.updated', version === 0 ? 'Designed the guest invitation' : 'Changed the guest invitation');
      return toInvitation(await this.event(tx, workspaceId), true);
    });
  }

  /** The one link for everybody: on with a new key, or off. People who answered through it keep their own links. */
  async setLink(access: WorkspaceAccess, { on, version }: { on: boolean; version: number }): Promise<GuestInvitation> {
    const { workspaceId } = access;
    return this.prisma.$transaction(async (tx) => {
      await this.write(tx, workspaceId, version, { openToken: on ? randomBytes(16).toString('hex') : null });
      await logActivity(tx, workspaceId, access.userId, 'invitation.updated', on ? 'Made a shared invitation link' : 'Turned the shared invitation link off');
      return toInvitation(await this.event(tx, workspaceId), true);
    });
  }

  /** Creates the invitation at version 0, else changes the version the planner was looking at. */
  private async write(tx: Prisma.TransactionClient, workspaceId: string, version: number, data: Prisma.GuestInvitationUncheckedUpdateManyInput): Promise<void> {
    if (version === 0) {
      const { count } = await tx.guestInvitation.createMany({ data: [{ ...(data as Prisma.GuestInvitationCreateManyInput), workspaceId }], skipDuplicates: true });
      if (count === 0) throw Errors.versionConflict('The invitation');
      return;
    }
    const { count } = await tx.guestInvitation.updateMany({ where: { workspaceId, version }, data: { ...data, version: { increment: 1 } } });
    if (count === 0) throw Errors.versionConflict('The invitation');
  }

  /** A picture that is no longer on the invitation is deleted, unless it is also an idea, a record or an attachment. */
  private async discardPicture(tx: Prisma.TransactionClient, id: string): Promise<void> {
    await tx.workspaceFile.deleteMany({ where: { id, ideas: { none: {} }, records: { none: {} }, attachments: { none: {} } } });
  }
}
