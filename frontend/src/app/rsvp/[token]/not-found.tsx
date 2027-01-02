import { Seal } from '@/components/invitation/Seal';
import { invitationFonts } from '@/lib/invitation-fonts';
import '@/styles/invitation.css';
import '@/styles/invitation-covers.css';
import '@/styles/invitation-room.css';

export default function InvitationNotFound() {
  return (
    <div className={invitationFonts}>
      <div className="inv-room inv-room--empty" data-design="cathedral-veil">
        <Seal design="cathedral-veil" title={null} />
        <h1>This invitation is not here any more</h1>
        <p>The link may be incomplete, or the host has changed it. Please ask your host to send it to you again.</p>
      </div>
    </div>
  );
}
