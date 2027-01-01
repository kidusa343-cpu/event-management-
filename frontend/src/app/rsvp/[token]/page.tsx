import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { invitationDate } from '@event-platform/shared';
import { PublicInvitationView } from '@/components/invitation/PublicInvitationView';
import { invitationFonts } from '@/lib/invitation-fonts';
import { getPublicInvitation } from '@/lib/server-api';
import '@/styles/invitation.css';
import '@/styles/invitation-covers.css';
import '@/styles/invitation-room.css';

type Props = { params: Promise<{ token: string }> };

/** What a chat shows under the link: the event, never the guest's name. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const invitation = await getPublicInvitation((await params).token);
  const robots = { index: false, follow: false };
  if (!invitation) return { title: { absolute: 'Invitation' }, robots };
  const title = `You are invited: ${invitation.title}`;
  const description = [invitationDate(invitation.startDate, invitation.endDate), invitation.place].filter(Boolean).join(', ') || invitation.intro;
  return { title: { absolute: title }, description, openGraph: { title, description, type: 'website' }, robots };
}

export default async function GuestInvitationPage({ params }: Props) {
  const { token } = await params;
  const invitation = await getPublicInvitation(token);
  if (!invitation) notFound();
  return (
    <div className={invitationFonts}>
      <PublicInvitationView token={token} invitation={invitation} />
    </div>
  );
}
