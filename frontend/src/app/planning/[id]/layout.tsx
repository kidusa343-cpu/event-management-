import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { EventSwitcher } from '@/components/planning/EventSwitcher';
import { RefreshOnReturn } from '@/components/planning/RefreshOnReturn';
import { SaveIndicator, WorkspaceProvider } from '@/components/workspace/WorkspaceContext';
import { myPlanningHref, planningExploreHref } from '@/lib/planning';
import { getCurrentUser, getWorkspace, getWorkspaces } from '@/lib/server-api';
import { eventTypeLabel, formatEventDates } from '@/lib/workspace-format';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser().catch(() => null);
  const w = user ? await getWorkspace((await params).id).catch(() => null) : null;
  return { title: w ? `My Planning · ${w.name}` : 'My Planning' };
}

/**
 * My Planning, the one place to see and manage an event's selections. The event is always in the
 * address, so a plan can never show another event's items; the switcher moves between events.
 */
export default async function EventPlanningLayout({ params, children }: { params: Promise<{ id: string }>; children: ReactNode }) {
  const { id } = await params;
  const user = await getCurrentUser().catch(() => null);
  if (!user) redirect(`/login?next=${encodeURIComponent(myPlanningHref(id))}`);
  const [workspace, active] = await Promise.all([getWorkspace(id), getWorkspaces()]);
  if (!workspace) notFound();
  const events = active.some((e) => e.id === workspace.id) ? active : [workspace, ...active];

  return (
    // Keyed by event: a pending "Undo" or message never carries over to another event's plan.
    <WorkspaceProvider key={workspace.id} workspace={workspace} userId={user.id}>
      <RefreshOnReturn />
      <div className="container section plan-page">
        <header className="plan-page__header">
          <div>
            <p className="eyebrow">My Planning</p>
            <h1 className="display display--dark" data-testid="planning-event">{workspace.name}</h1>
            <p className="ws-muted">
              {eventTypeLabel(workspace)} · {formatEventDates(workspace.startDate, workspace.endDate) ?? 'Date not set'}
              {workspace.status === 'ARCHIVED' ? ' · Archived, read only' : ''}
            </p>
          </div>
          <div className="ws-head__actions">
            <SaveIndicator />
            <Link prefetch={false} href={`/my-events/${workspace.id}/overview`} className="button button--ghost button--small">Open event</Link>
            {workspace.status === 'ACTIVE' && <Link prefetch={false} href={planningExploreHref(workspace.id)} className="button button--primary button--small">Explore categories</Link>}
          </div>
        </header>
        <EventSwitcher events={events} current={workspace.id} />
        {children}
      </div>
    </WorkspaceProvider>
  );
}
