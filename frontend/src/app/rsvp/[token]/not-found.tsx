import '@/styles/invitation-room.css';

export default function InvitationNotFound() {
  return (
    <div className="inv-room inv-light inv-room--empty">
      <h1>This invitation is not here any more</h1>
      <p>The link may be incomplete, or the host has changed it. Please ask your host to send it to you again.</p>
    </div>
  );
}
