import Link from 'next/link';
import type { ChecklistSummary } from '@event-platform/shared';
import { namesList } from '@/lib/workspace-format';

/** How far the checklist is, in one line, wherever the event is planned. The list itself is only in one place. */
export function ChecklistCard({ workspaceId, summary: { total, done, left } }: { workspaceId: string; summary: ChecklistSummary }) {
  if (total === 0) return null;
  return (
    <section className="ws-card ws-span-12 ws-checkcard" aria-labelledby="checklist-title">
      <div>
        <h2 id="checklist-title" className="ws-card__title">Your checklist</h2>
        <p className="ws-muted">{left.length === 0 ? 'Everything on it is taken care of.' : `${done.length} of ${total} done. Still to do: ${namesList(left, 3)}`}</p>
        <progress className="ws-progress" max={total} value={done.length} aria-label="Checklist" />
      </div>
      <Link prefetch={false} href={`/my-events/${workspaceId}/tasks`} className="button button--ghost button--small button--arrow">Open checklist</Link>
    </section>
  );
}
