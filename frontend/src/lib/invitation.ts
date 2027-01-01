import { greetGuest, invitationDate, invitationWords, type GuestInvitation, type PublicInvitation } from '@event-platform/shared';
import type { InvitationFace } from '@/components/invitation/InvitationCard';

type Draft = Pick<GuestInvitation, 'design' | 'own' | 'automatic' | 'startDate' | 'endDate'>;

/** The planner's invitation as the card for one guest; without a name it greets "guest". */
export function faceFor(invitation: Draft, guestName: string | null, pictureUrl: string | null): InvitationFace {
  const { greeting, ...words } = invitationWords(invitation);
  return { ...words, design: invitation.design, greeting: greetGuest(greeting, guestName), date: invitationDate(invitation.startDate, invitation.endDate), pictureUrl };
}

/** The invitation a guest opened from a link. */
export function faceOfPublic(invitation: PublicInvitation, pictureUrl: string | null): InvitationFace {
  const { design, title, intro, greeting, message, time, place, startDate, endDate } = invitation;
  return { design, title, intro, greeting, message, time, place, date: invitationDate(startDate, endDate), pictureUrl };
}
