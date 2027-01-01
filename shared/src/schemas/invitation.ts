import { z } from 'zod';
import { INVITATION_DESIGNS, INVITATION_KINDS } from '../catalog/invitation.js';
import { uuidSchema } from './common.js';
import { localDateSchema } from './venue.js';
import { attachmentSchema, guestRsvpSchema } from './workspace.js';

/** The key of an invitation link: 32 characters from the database, never guessable. */
export const inviteTokenSchema = z.string().regex(/^[0-9a-f]{32}$/, 'This link is not complete');
export const inviteTokenParamsSchema = z.object({ token: inviteTokenSchema });

export const invitationKindSchema = z.enum(INVITATION_KINDS);

/** Words of the planner's own. Null follows the event; an empty text leaves the line out. */
const own = (max: number) => z.string().trim().max(max).nullable();

/** The words of an invitation that can be changed. */
export const INVITATION_WORDS = ['title', 'intro', 'greeting', 'message', 'time', 'place'] as const;
export type InvitationWord = (typeof INVITATION_WORDS)[number];

const ownWords = {
  title: own(120),
  intro: own(160),
  greeting: own(60),
  message: own(1200),
  time: own(80),
  place: own(200),
};

export const saveGuestInvitationSchema = z
  .object({
    design: z.enum(INVITATION_DESIGNS.map((d) => d.key) as [string, ...string[]]),
    ...ownWords,
    /** An invitation always has a title: an empty one goes back to the event's name. */
    title: own(120).transform((t) => t || null),
    pictureId: uuidSchema.nullable(),
    maxPlusOnes: z.number().int().min(0).max(20),
    askDietary: z.boolean(),
    /** 0 when nothing has been saved yet. */
    version: z.number().int().min(0),
  })
  .strict();
export type SaveGuestInvitationInput = z.infer<typeof saveGuestInvitationSchema>;

/** Turns the one link for everybody on or off. Turning it on again makes a new one. */
export const openLinkSchema = z.object({ on: z.boolean(), version: z.number().int().min(0) }).strict();

const dates = { startDate: localDateSchema.nullable(), endDate: localDateSchema.nullable() };

/** The invitation as its planners see it: what they wrote, and what it says by itself. */
export const guestInvitationSchema = z.object({
  kind: invitationKindSchema,
  design: z.string(),
  own: z.object(ownWords),
  automatic: z.object({ title: z.string(), intro: z.string(), greeting: z.string(), message: z.string(), time: z.string().nullable(), place: z.string().nullable() }),
  ...dates,
  picture: attachmentSchema.nullable(),
  maxPlusOnes: z.number().int(),
  askDietary: z.boolean(),
  /** Key of the link for everybody; null when it is off, and for members who may not invite guests. */
  openToken: z.string().nullable(),
  version: z.number().int(),
});
export type GuestInvitation = z.infer<typeof guestInvitationSchema>;

// ── What a guest sees ─────────────────────────────────────────────────────────────────────

/** An invitation as it is shown to the one person who holds the link. Never anything about other guests. */
export const publicInvitationSchema = z.object({
  kind: invitationKindSchema,
  design: z.string(),
  title: z.string(),
  intro: z.string(),
  /** With the guest's name in it: "Dear Meron,". */
  greeting: z.string(),
  message: z.string(),
  question: z.string(),
  ...dates,
  time: z.string().nullable(),
  place: z.string().nullable(),
  /** Changes when the picture does; null without one. */
  picture: z.string().nullable(),
  /** Null on the link for everybody: the visitor says who they are. */
  guest: z
    .object({
      name: z.string(),
      rsvp: guestRsvpSchema,
      plusOnes: z.number().int(),
      dietary: z.string().nullable(),
      /** They wrote the name themselves, on the link for everybody, and can correct it. */
      mayRename: z.boolean(),
    })
    .nullable(),
  plusOnesAllowed: z.number().int(),
  askDietary: z.boolean(),
  /** The event is over: the invitation can still be read, not answered. */
  closed: z.boolean(),
});
export type PublicInvitation = z.infer<typeof publicInvitationSchema>;

export const GUEST_ANSWERS = ['ATTENDING', 'DECLINED', 'MAYBE'] as const;
export type GuestAnswer = (typeof GUEST_ANSWERS)[number];

export const answerInvitationSchema = z
  .object({
    answer: z.enum(GUEST_ANSWERS),
    /** Needed on the link for everybody; a personal link already knows who is answering. */
    name: z.string().trim().min(1, 'Please tell us your name').max(120).optional(),
    plusOnes: z.number().int().min(0).max(20).default(0),
    dietary: z.string().trim().max(300).nullable().default(null),
  })
  .strict();
export type AnswerInvitationInput = z.input<typeof answerInvitationSchema>;

/** The answer as it was noted, and the link it can be changed with. */
export const invitationAnswerSchema = z.object({ token: inviteTokenSchema, invitation: publicInvitationSchema });
export type InvitationAnswer = z.infer<typeof invitationAnswerSchema>;
