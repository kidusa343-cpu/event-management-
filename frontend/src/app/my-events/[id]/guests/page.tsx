import { InvitationSection } from '@/components/invitation/InvitationSection';
import { GuestBoard } from '@/components/workspace/GuestBoard';
import { invitationFonts } from '@/lib/invitation-fonts';
import { getGuestInvitation, getGuests } from '@/lib/server-api';
import { loadSection } from '@/lib/workspace-server';
import '@/styles/invitation.css';
import '@/styles/invitation-covers.css';
import '@/styles/invitation-room.css';
import '@/styles/invitation-editor.css';

export default async function GuestsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [list, invitation] = await loadSection(id, () => Promise.all([getGuests(id), getGuestInvitation(id)]));
  return (
    <div className={invitationFonts}>
      <div className="ws-head">
        <div>
          <h2>Guests</h2>
          <p>Design the invitation, choose who gets it, and see who’s coming.</p>
        </div>
      </div>
      <InvitationSection invitation={invitation} sampleName={list.guests[0]?.name ?? null} />
      <GuestBoard list={list} />
    </div>
  );
}
