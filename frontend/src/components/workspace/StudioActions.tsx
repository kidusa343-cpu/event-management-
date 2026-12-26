'use client';

import { workspaceApi } from '@/lib/workspace-api';
import { Can, useWorkspace } from './WorkspaceContext';

/** Brings the venues saved on the marketplace (Maybe / My Choices) into this plan as saved items. */
export function ImportSelectionsButton() {
  const { workspace, save, notify } = useWorkspace();
  return (
    <Can action="plan:save">
      <button
        type="button"
        className="button button--ghost button--small"
        onClick={async () => {
          const r = await save(() => workspaceApi.importSelections(workspace.id));
          if (r) notify(r.added === 0 ? 'No new saved venues to bring in.' : `Brought in ${r.added} saved venue${r.added === 1 ? '' : 's'}.`);
        }}
      >
        Bring in my saved venues
      </button>
    </Can>
  );
}
