'use client';

import Link, { useLinkStatus } from 'next/link';

/** Answers the press at once: from My Planning the whole event has to load before the list can show itself. */
function Words() {
  return useLinkStatus().pending ? 'Opening…' : 'Open checklist';
}

export function OpenChecklist({ workspaceId }: { workspaceId: string }) {
  return (
    <Link prefetch={false} href={`/my-events/${workspaceId}/tasks`} className="button button--ghost button--small button--arrow">
      <Words />
    </Link>
  );
}
