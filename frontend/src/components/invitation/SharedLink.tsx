'use client';

import { useSyncExternalStore } from 'react';
import type { GuestInvitation } from '@event-platform/shared';
import { ShareLink, invitationUrl } from '@/components/workspace/ShareLink';
import { useWorkspace } from '@/components/workspace/WorkspaceContext';
import { workspaceApi } from '@/lib/workspace-api';

/** One link for a whole group chat. Off until the planner asks for it. */
export function SharedLink({ invitation: { openToken, version }, title }: { invitation: GuestInvitation; title: string }) {
  const { workspace, save } = useWorkspace();
  const url = useSyncExternalStore(() => () => undefined, () => (openToken ? invitationUrl(openToken) : ''), () => '');
  const set = (on: boolean, toast: string) => void save(() => workspaceApi.setInvitationLink(workspace.id, { on, version }), { toast });

  return (
    <div className="ig-link">
      <h4>One link for everybody</h4>
      <p>For a group chat. Whoever opens it gives their name, answers, and is added to your list. Anyone who has the link can do that, so for most guests their own link below is better.</p>
      {openToken ? (
        <>
          <div className="ws-link-box">
            <label className="visually-hidden" htmlFor="shared-link">Shared invitation link</label>
            <input id="shared-link" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
            <ShareLink token={openToken} text={`You are invited: ${title}`} to={null} />
          </div>
          <div className="ws-row">
            <button type="button" className="link-button" onClick={() => { if (window.confirm('Turn the shared link off? It stops working for everyone who has it. Guests who answered keep their own links.')) set(false, 'Shared link turned off'); }}>Turn it off</button>
            <button type="button" className="link-button" onClick={() => { if (window.confirm('Make a new shared link? The one you have sent stops working. Guests who answered keep their own links.')) set(true, 'New shared link made'); }}>Make a new one</button>
          </div>
        </>
      ) : (
        <div className="ws-row"><button type="button" className="button button--secondary button--small" onClick={() => set(true, 'Shared link made')}>Make a shared link</button></div>
      )}
    </div>
  );
}
