'use client';

import { useState } from 'react';
import type { InvitationKind } from '@event-platform/shared';
import { FullDialog } from './FullDialog';
import { InvitationCard, type InvitationFace } from './InvitationCard';
import { InvitationStage } from './InvitationStage';

/** The whole experience, cover included, exactly as a guest gets it. */
export function InvitationPreview({ kind, face, guestName, onClose }: { kind: InvitationKind; face: InvitationFace; guestName: string | null; onClose: () => void }) {
  const [round, setRound] = useState(0);
  const [opened, setOpened] = useState(false);
  return (
    <FullDialog label="The invitation as a guest sees it" className="fd--room" onClose={onClose}>
      <div className="inv-room inv-light" data-kind={kind} data-design={face.design}>
        <div className="inv-room__bar">
          <button type="button" className="button button--light button--small" onClick={onClose}>Back</button>
          {opened && (
            <button type="button" className="button button--light button--small" onClick={() => { setOpened(false); setRound((n) => n + 1); }}>Open it again</button>
          )}
        </div>
        <div className="inv-room__card">
          <InvitationStage key={round} kind={kind} title={face.title} guestName={guestName} onOpened={() => setOpened(true)}>
            <InvitationCard face={face} />
          </InvitationStage>
        </div>
      </div>
    </FullDialog>
  );
}
