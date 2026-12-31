'use client';

import Link from 'next/link';
import { useRouter, useSearchParams, useSelectedLayoutSegment } from 'next/navigation';
import { Fragment, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { LOCATION_KIND_LABELS, WORKSPACE_ROLE_LABELS, type Workspace } from '@event-platform/shared';
import { Picture } from '@/components/Picture';
import { planningExploreHref } from '@/lib/planning';
import { workspaceApi } from '@/lib/workspace-api';
import { EVENT_TYPE_PHOTOS, WORKSPACE_SECTIONS, countdown, eventTypeLabel, formatEventDates } from '@/lib/workspace-format';
import { SaveIndicator, WorkspaceProvider, useWorkspace } from './WorkspaceContext';
import { WorkspaceDetailsForm } from './WorkspaceDetailsForm';

/** The marketplace photo used as the workspace's cover (explicit, first chosen item's, or the event type's). */
export function coverOf(w: Workspace) {
  return w.cover ?? { ...EVENT_TYPE_PHOTOS[w.eventType], credit: null };
}

function SectionNav() {
  const { workspace } = useWorkspace();
  const segment = useSelectedLayoutSegment() ?? 'overview';
  const list = useRef<HTMLUListElement>(null);
  // On a phone the bar is wider than the screen: it moves to the section the customer is in.
  useEffect(() => {
    const bar = list.current!;
    const here = bar.querySelector('[aria-current="page"]')?.getBoundingClientRect();
    if (here) bar.scrollLeft += here.left - bar.getBoundingClientRect().left - (bar.clientWidth - here.width) / 2;
  }, [segment]);
  return (
    <nav className="ws-nav" aria-label="Workspace sections">
      <ul className="ws-nav__list" ref={list}>
        {WORKSPACE_SECTIONS.map((s) => (
          <Fragment key={s.key}>
            <li>
              {/* No prefetch: every section is a per-person dynamic page, and prefetching all ten after each
                  navigation and save multiplied API load ~10× (one owner alone exhausted the per-IP limit). */}
              <Link href={s.href(workspace.id)} prefetch={false} className="ws-nav__link" aria-current={segment === s.key ? 'page' : undefined}>
                {s.label}
              </Link>
            </li>
            {s.key === 'overview' && (
              <li>
                {/* The marketplace, inside this event: choosing and booking never leave the workspace. */}
                <Link href={planningExploreHref(workspace.id)} prefetch={false} className="ws-nav__link ws-nav__link--explore">Explore</Link>
              </li>
            )}
          </Fragment>
        ))}
      </ul>
    </nav>
  );
}

/** "Pick a date" and similar next steps link to `?edit=details`: open the details editor. */
function OpenEditorFromQuery({ onOpen }: { onOpen: () => void }) {
  const wanted = useSearchParams().get('edit') === 'details';
  useEffect(() => {
    if (wanted) onOpen();
  }, [wanted, onOpen]);
  return null;
}

function Identity() {
  const { workspace: w, can, save } = useWorkspace();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const openEditor = useCallback(() => setEditing(true), []);
  const cover = coverOf(w);
  const dates = formatEventDates(w.startDate, w.endDate);
  const when = countdown(w.startDate, new Date());
  const where = w.locationKind === 'UNDECIDED' ? 'Place not decided yet' : (w.locationNote ?? LOCATION_KIND_LABELS[w.locationKind]);

  return (
    <header className="ws-hero">
      <div className="ws-hero__media">
        {cover.url.startsWith('/api/') ? (
          <img src={cover.url} alt="" className="ws-hero__image" />
        ) : (
          <Picture src={cover.url} alt="" sizes="100vw" className="ws-hero__image" priority />
        )}
      </div>
      <div className="container ws-hero__inner">
        <p className="eyebrow eyebrow--light">{eventTypeLabel(w)}</p>
        <h1 className="ws-hero__title">{w.name}</h1>
        <ul className="ws-hero__facts" aria-label="Event details">
          <li>{dates ?? 'Date not set'}{when && w.startDate ? <span className="ws-hero__countdown"> · {when}</span> : null}</li>
          <li>{where}</li>
          {w.guestEstimate !== null && <li>About {w.guestEstimate} guests</li>}
        </ul>
        <div className="ws-hero__bar">
          <span className="ws-role" data-role={w.role}>{WORKSPACE_ROLE_LABELS[w.role]}{w.role !== 'OWNER' ? ` · planned by ${w.owner.displayName}` : ''}</span>
          {w.status === 'ARCHIVED' && <span className="ws-role" data-role="ARCHIVED">Archived · read only</span>}
          <SaveIndicator />
          <div className="ws-hero__actions">
            {can('workspace:manage') && w.status === 'ACTIVE' && (
              <button type="button" className="button button--glass button--small" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>
                {editing ? 'Close details' : 'Edit details'}
              </button>
            )}
            {can('workspace:manage') && (
              <div className="ws-menu">
                <button type="button" className="button button--glass button--small" aria-expanded={menu} aria-haspopup="true" onClick={() => setMenu((v) => !v)}>
                  More
                </button>
                {menu && (
                  <ul className="ws-menu__list">
                    <li>
                      <button
                        type="button"
                        onClick={async () => {
                          setMenu(false);
                          const copy = await save(() => workspaceApi.duplicate(w.id), { refresh: false });
                          if (copy) router.push(`/my-events/${copy.id}/overview`);
                        }}
                      >
                        Duplicate
                      </button>
                    </li>
                    <li>
                      {w.status === 'ACTIVE' ? (
                        <button type="button" onClick={async () => { setMenu(false); await save(() => workspaceApi.archive(w.id, w.version), { toast: 'Archived. You can restore it any time.' }); }}>
                          Archive
                        </button>
                      ) : (
                        <button type="button" onClick={async () => { setMenu(false); await save(() => workspaceApi.restore(w.id, w.version), { toast: 'Restored' }); }}>
                          Restore
                        </button>
                      )}
                    </li>
                    <li>
                      <button
                        type="button"
                        className="ws-menu__danger"
                        onClick={async () => {
                          setMenu(false);
                          if (!window.confirm(`Delete “${w.name}” and everything in it? This cannot be undone.`)) return;
                          const done = await save(async () => { await workspaceApi.remove(w.id, w.version); return true; }, { refresh: false });
                          if (done) router.push('/my-events');
                        }}
                      >
                        Delete…
                      </button>
                    </li>
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      {can('workspace:manage') && w.status === 'ACTIVE' && (
        <Suspense fallback={null}>
          <OpenEditorFromQuery onOpen={openEditor} />
        </Suspense>
      )}
      {editing && (
        <div className="container ws-hero__editor" id="details">
          <WorkspaceDetailsForm workspace={w} />
        </div>
      )}
    </header>
  );
}

/** Browsing inside the event uses the marketplace's full-width pages and its own small browse bar. */
function Frame({ children }: { children: ReactNode }) {
  const browsing = useSelectedLayoutSegment() === 'explore';
  if (browsing) return <div className="ws ws--browsing">{children}</div>;
  return (
    <div className="ws">
      <Identity />
      <div className="ws-nav__wrap">
        <div className="container">
          <SectionNav />
        </div>
      </div>
      <div className="container ws-body">{children}</div>
    </div>
  );
}

export function WorkspaceShell({ workspace, userId, children }: { workspace: Workspace; userId: string; children: ReactNode }) {
  return (
    <WorkspaceProvider workspace={workspace} userId={userId}>
      <Frame>{children}</Frame>
    </WorkspaceProvider>
  );
}
