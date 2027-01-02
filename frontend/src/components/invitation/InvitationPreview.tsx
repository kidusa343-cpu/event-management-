'use client';

import { useState } from 'react';
import type { InvitationKind } from '@event-platform/shared';
import { FullDialog } from './FullDialog';
import { InvitationCard, type InvitationFace } from './InvitationCard';
import { InvitationStage } from './InvitationStage';

/** The whole experience, from the closed cover to the letter, as a guest gets it; only the form for the answer is left out. */
export function InvitationPreview({ kind, face, guestName, onClose }: { kind: InvitationKind; face: InvitationFace; guestName: string | null; onClose: () => void }) {
  const [round, setRound] = useState(0);
  const [opened, setOpened] = useState(false);
  return (
    <FullDialog label="The invitation as a guest sees it" className="fd--room" onClose={onClose}>
      <div className="inv-room" data-design={face.design}>
        <div className="inv-room__bar">
          <button type="button" className="button button--light button--small" onClick={onClose}>Back</button>
          {opened && (
            <button type="button" className="button button--light button--small" onClick={() => { setOpened(false); setRound((n) => n + 1); }}>Open it again</button>
          )}
        </div>
        <InvitationStage key={round} kind={kind} design={face.design} title={face.title} guestName={guestName} onOpened={() => setOpened(true)}>
          <InvitationCard page face={face}>
            <p className="inv-room__note">Here your guests accept, decline or say maybe.</p>
          </InvitationCard>
        </InvitationStage>
      </div>
    </FullDialog>
  );
}
