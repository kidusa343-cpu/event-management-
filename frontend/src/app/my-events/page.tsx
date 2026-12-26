import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LOCATION_KIND_LABELS, PLAN_CATEGORY_LABELS, type WorkspaceCard } from '@event-platform/shared';
import { Picture } from '@/components/Picture';
import { AcceptInvitationButton } from '@/components/workspace/AcceptInvitationButton';
import { getCurrentUser, getMyInvitations, getWorkspaces } from '@/lib/server-api';
import { EVENT_TYPE_PHOTOS, countdown, eventTypeLabel, formatEventDates } from '@/lib/workspace-format';

export const metadata: Metadata = { title: 'My events' };

function Cover({ card }: { card: WorkspaceCard }) {
  const cover = card.cover ?? EVENT_TYPE_PHOTOS[card.eventType];
  return cover.url.startsWith('/api/') ? <img src={cover.url} alt="" loading="lazy" /> : <Picture src={cover.url} alt="" sizes="(max-width: 700px) 100vw, 400px" />;
}

function EventCard({ card }: { card: WorkspaceCard }) {
  const dates = formatEventDates(card.startDate, card.endDate);
  const when = countdown(card.startDate, new Date());
  const where = card.locationKind === 'UNDECIDED' ? 'Place not decided yet' : (card.locationNote ?? LOCATION_KIND_LABELS[card.locationKind]);
  const href = `/my-events/${card.id}/overview`;
  return (
    <li className="ws-event">
      <div className="ws-event__media">
        <Cover card={card} />
        <span className="ws-event__type">{eventTypeLabel(card)}</span>
      </div>
      <div className="ws-event__body">
        <h2 className="ws-event__title"><Link prefetch={false} href={href}>{card.name}</Link></h2>
        <p className="ws-muted">
          {dates ?? 'Date not set'}{when && card.status === 'ACTIVE' ? ` · ${when}` : ''} · {where}
        </p>
        {card.preview.length > 0 ? (
          <div className="ws-row">
            <ul className="ws-event__preview" aria-label="Chosen so far">
              {card.preview.slice(0, 4).map((p) => (
                <li key={`${p.category}-${p.title}`} title={`${PLAN_CATEGORY_LABELS[p.category]}: ${p.title}`}>
                  {p.image && <Picture src={p.image.url} alt={p.title} sizes="48px" />}
                </li>
              ))}
            </ul>
            <span className="ws-muted">{card.selectedCount} chosen</span>
          </div>
        ) : (
          <p className="ws-muted">Nothing chosen yet</p>
        )}
        <div>
          <progress className="ws-progress" max={card.progress.total} value={card.progress.done} aria-label="Planning progress" />
          <p className="ws-muted">{card.progress.done} of {card.progress.total} planning steps{card.role !== 'OWNER' ? ` · you are a collaborator, planned by ${card.owner.displayName}` : ''}</p>
        </div>
        <Link prefetch={false} href={href} className="button button--primary button--small ws-event__cta" tabIndex={-1} aria-hidden="true">
          {card.status === 'ARCHIVED' ? 'Open' : 'Continue planning'}
        </Link>
      </div>
    </li>
  );
}

export default async function MyEventsPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  const user = await getCurrentUser().catch(() => null);
  if (!user) redirect('/login?next=%2Fmy-events');
  const archived = (await searchParams).show === 'archived';
  const [cards, invitations] = await Promise.all([getWorkspaces(archived ? 'ARCHIVED' : 'ACTIVE'), getMyInvitations()]);

  return (
    <div className="container section">
      <div className="ws-head">
        <div>
          <p className="eyebrow">My events</p>
          <h1 className="display display--dark">{archived ? 'Archived events' : 'Your events'}</h1>
          <p className="section__lede">Each event has one workspace: the places and services you choose, the schedule, guests, tasks and ideas, with the people helping you.</p>
        </div>
        <div className="ws-head__actions">
          <Link prefetch={false} href="/notifications" className="button button--ghost button--small">Notifications</Link>
          <Link prefetch={false} href={archived ? '/my-events' : '/my-events?show=archived'} className="button button--ghost button--small">
            {archived ? 'Back to active events' : 'Archived'}
          </Link>
          <Link prefetch={false} href="/my-events/new" className="button button--primary">Start planning</Link>
        </div>
      </div>

      {invitations.length > 0 && (
        <section className="ws-card ws-stack" aria-labelledby="invites-title">
          <h2 id="invites-title" className="ws-card__title">You’re invited to help plan</h2>
          <ul className="ws-list">
            {invitations.map((i) => (
              <li key={i.id} className="ws-row ws-row--between">
                <span><strong>{i.workspaceName}</strong> <span className="ws-muted">· {i.invitedBy} invited you as {i.role.toLowerCase()}</span></span>
                <AcceptInvitationButton invitationId={i.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {cards.length === 0 ? (
        <div className="ws-empty">
          <h2 className="ws-title">{archived ? 'No archived events' : 'Plan something wonderful'}</h2>
          <p>{archived ? 'Events you archive are kept here, ready to restore.' : 'Start with a name and the kind of event. Dates, place, guests and budget can come later — you can explore the marketplace without a workspace too.'}</p>
          {!archived && (
            <div className="ws-row">
              <Link prefetch={false} href="/my-events/new" className="button button--primary">Start planning</Link>
              <Link prefetch={false} href="/explore" className="button button--ghost">Explore first</Link>
            </div>
          )}
        </div>
      ) : (
        <ul className="ws-events">
          {cards.map((c) => <EventCard key={c.id} card={c} />)}
          {!archived && (
            <li className="ws-event ws-event--new">
              <div className="ws-stack">
                <p className="ws-title">Another event?</p>
                <Link prefetch={false} href="/my-events/new" className="button button--secondary">Start planning</Link>
              </div>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
