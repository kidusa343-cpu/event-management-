'use client';

import { useState } from 'react';
import { invitationDesign, type GuestInvitation } from '@event-platform/shared';
import { useWorkspace } from '@/components/workspace/WorkspaceContext';
import { faceFor } from '@/lib/invitation';
import { pictureOf } from '@/lib/invitation-art';
import { InvitationCard } from './InvitationCard';
import { InvitationEditor } from './InvitationEditor';
import { InvitationPreview } from './InvitationPreview';
import { SharedLink } from './SharedLink';

/** The event's invitation at the top of My Event → Guests: what it looks like, and the way in to change it. */
export function InvitationSection({ invitation, sampleName }: { invitation: GuestInvitation; sampleName: string | null }) {
  const { can, workspace } = useWorkspace();
  const [open, setOpen] = useState<'editor' | 'preview' | null>(null);
  const manage = can('guests:manage') && workspace.status === 'ACTIVE';
  const face = faceFor(invitation, sampleName, invitation.picture?.url ?? null);
  return (
    <section className="ig" aria-labelledby="ig-title">
      <div className="ig__window" aria-hidden="true">
        <img className="ig__air" src={pictureOf(invitation.design, 'blur')} alt="" />
        <div className="ig__card"><InvitationCard still face={face} /></div>
      </div>
      <div className="ig__text">
        <h3 id="ig-title">{invitation.version ? 'Your invitation' : 'An invitation is ready for you'}</h3>
        <p>
          {invitation.version
            ? `“${invitationDesign(invitation.kind, invitation.design).name}”, with every guest’s own name on it.`
            : 'We laid it out with your event’s name, date and place. Choose the design, make the words yours, and every guest gets it with their own name.'}
        </p>
        <div className="ws-row">
          {manage && <button type="button" className="button button--primary" onClick={() => setOpen('editor')}>{invitation.version ? 'Edit the invitation' : 'Design the invitation'}</button>}
          <button type="button" className="button button--ghost" onClick={() => setOpen('preview')}>See it as a guest</button>
        </div>
      </div>
      {manage && <SharedLink invitation={invitation} title={face.title} />}
      {open === 'editor' && <InvitationEditor invitation={invitation} sampleName={sampleName} onClose={() => setOpen(null)} />}
      {open === 'preview' && <InvitationPreview kind={invitation.kind} face={face} guestName={sampleName} onClose={() => setOpen(null)} />}
    </section>
  );
}
