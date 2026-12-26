'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { userMessageFor } from '@/lib/api-client';
import { workspaceApi, workspaceMessageFor } from '@/lib/workspace-api';

/** Joins a workspace from an invitation addressed to this account (or carrying a link token). */
export function AcceptInvitationButton(props: { invitationId: string } | { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="ws-row">
      <button
        type="button"
        className="button button--primary button--small"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const { workspaceId } = await workspaceApi.acceptInvitation('token' in props ? { token: props.token } : { invitationId: props.invitationId });
            router.push(`/my-events/${workspaceId}/overview`);
          } catch (e) {
            setError(workspaceMessageFor(e, userMessageFor));
            setBusy(false);
          }
        }}
      >
        {busy ? 'Joining…' : 'Accept and open'}
      </button>
      {error && <span className="field-error" role="alert">{error}</span>}
    </span>
  );
}
