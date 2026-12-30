'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { COOKIES, type AddPlanItemInput, type PlanCategory, type VendorConfiguration, type WorkspaceCard } from '@event-platform/shared';
import { usePlanning } from '@/components/planning/PlanningContext';
import { ApiError, readCookie, userMessageFor } from '@/lib/api-client';
import { myPlanningHref, type PlannedListing } from '@/lib/planning';
import { workspaceApi, workspaceMessageFor } from '@/lib/workspace-api';
import { suggestionKindFor } from '@/lib/workspace-format';
import '@/styles/workspace.css';

/** What is being added: a venue, a flight offer, or a vendor option with the package, quantities and extras shown. */
export type PlanTarget =
  | { source: 'VENUE'; venueId: string }
  | { source: 'FLIGHT'; offerId: string }
  | { source: 'VENDOR_OPTION'; vendorSlug: string; optionSlug: string; selection: Required<Pick<VendorConfiguration, 'packageId' | 'quantities' | 'extras'>> | null };

export interface AddToWorkspaceProps {
  target: PlanTarget;
  /** The listing's own name, e.g. the vehicle model or the venue. */
  name: string;
  category: PlanCategory;
  photo: { url: string; alt: string } | null;
  /** The listing's public page (`/venues/<slug>`, `/vendors/<slug>/<option>`): how a planned item is recognised. */
  href: string;
}

type WithoutStatus<T> = T extends unknown ? Omit<T, 'status'> : never;
type PlanItemRef = WithoutStatus<Extract<AddPlanItemInput, { source: 'VENUE' | 'VENDOR_OPTION' | 'FLIGHT' }>>;

type Loaded = { state: 'closed' } | { state: 'loading' } | { state: 'signed-out' } | { state: 'ready'; workspaces: WorkspaceCard[] };
type Kind = 'SELECTED' | 'SAVED' | 'SUGGEST' | 'IDEA';

/** The plan item to send: only the listing reference and the chosen configuration (the server prices it). */
function itemFor(target: PlanTarget): PlanItemRef | null {
  if (target.source === 'VENUE') return { source: 'VENUE', venueId: target.venueId };
  if (target.source === 'FLIGHT') return { source: 'FLIGHT', offerId: target.offerId };
  if (!target.selection) return null;
  return { source: 'VENDOR_OPTION', vendorSlug: target.vendorSlug, optionSlug: target.optionSlug, ...target.selection };
}

const LIST_NAME = { SELECTED: 'My Choices', SAVED: 'Maybe' } as const;

/**
 * Inside an event: adds this exact listing to My Choices or Maybe — or, once it is there, says so and
 * offers to move or remove it. Nothing navigates away; My Planning and the browse bar update at once.
 */
function AddToPlanningEvent({ target, name, category, href }: AddToWorkspaceProps) {
  const plan = usePlanning()!;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const item = itemFor(target);
  const planned: PlannedListing | undefined = plan.planned.find((p) => (target.source === 'FLIGHT' ? p.offerId === target.offerId : p.href === href));
  const selection = target.source === 'VENDOR_OPTION' ? target.selection : null;
  const otherPackage = !!(planned && selection && planned.packageId && planned.packageId !== selection.packageId);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(done);
      router.refresh();
    } catch (e) {
      setError(workspaceMessageFor(e, userMessageFor));
    } finally {
      setBusy(false);
    }
  }

  const add = (status: 'SELECTED' | 'SAVED') =>
    item && run(() => workspaceApi.addItem(plan.id, { ...item, status }), `${name} added to ${LIST_NAME[status]}.`);
  const suggest = () =>
    item && item.source !== 'FLIGHT' && run(() => workspaceApi.suggest(plan.id, { kind: suggestionKindFor(category), title: `Consider ${name}`, proposal: { type: 'ADD_ITEM', item: { ...item, status: 'SAVED' } } }), `${name} suggested to the event owner.`);

  return (
    <div className="ws-add plan-add" aria-live="polite" data-testid="planning-add" data-state={planned?.status ?? 'NONE'}>
      {planned ? (
        <>
          <p className="plan-add__status" data-testid="planning-status">
            <span className="plan-add__check" aria-hidden="true">✓</span>
            {planned.booked ? `${planned.sample ? 'Test booking' : 'Booked'} · ${planned.bookingLabel ?? ''}` : `In ${LIST_NAME[planned.status]}`}
            <span className="plan-add__event"> for {plan.name}</span>
          </p>
          {!planned.booked && (
            <div className="ws-row">
              {planned.status === 'SAVED' && plan.canDecide && (
                <button type="button" className="button button--primary button--small" disabled={busy}
                  onClick={() => void run(() => workspaceApi.updateItem(plan.id, planned.id, { version: planned.version, status: 'SELECTED' }), `${name} moved to My Choices.`)}>
                  Move to My Choices
                </button>
              )}
              {planned.status === 'SELECTED' && plan.canSave && (
                <button type="button" className="button button--secondary button--small" disabled={busy}
                  onClick={() => void run(() => workspaceApi.updateItem(plan.id, planned.id, { version: planned.version, status: 'SAVED' }), `${name} moved to Maybe.`)}>
                  Move to Maybe
                </button>
              )}
              {plan.canSave && (
                <button type="button" className="button button--ghost button--small" disabled={busy}
                  onClick={() => void run(() => workspaceApi.removeItem(plan.id, planned.id, planned.version), `${name} removed from your plan.`)}>
                  Remove
                </button>
              )}
            </div>
          )}
          {otherPackage && !planned.booked && plan.canSave && (
            <p className="field-hint">
              Your plan has another package of this option.{' '}
              <button type="button" className="link-button" disabled={busy || !item}
                onClick={() => void add(planned.status === 'SELECTED' && plan.canDecide ? 'SELECTED' : 'SAVED')}>Add this package too</button>
            </p>
          )}
        </>
      ) : (
        <>
          <p className="ws-add__title">Add to {plan.name}</p>
          {!item && <p className="field-hint">Fix the quantities above to add this option.</p>}
          <div className="ws-row">
            {plan.canDecide && (
              <button type="button" className="button button--primary button--small" disabled={busy || !item} onClick={() => void add('SELECTED')}>Add to My Choices</button>
            )}
            {plan.canSave && (
              <button type="button" className="button button--secondary button--small" disabled={busy || !item} onClick={() => void add('SAVED')}>Add to Maybe</button>
            )}
            {!plan.canSave && plan.canSuggest && target.source !== 'FLIGHT' && (
              <button type="button" className="button button--primary button--small" disabled={busy || !item} onClick={() => void suggest()}>Suggest to the owner</button>
            )}
          </div>
          <p className="field-hint">
            {target.source === 'FLIGHT' && !plan.canSave
              ? 'The event’s owner and admins can save flights.'
              : 'The exact listed price comes with it. My Choices count toward your total; Maybe does not. Adding is not booking.'}
          </p>
        </>
      )}
      {notice && (
        <p className="notice notice--success" role="status" data-testid="planning-notice">
          {notice} <Link prefetch={false} href={myPlanningHref(plan.id)}>See My Planning</Link>
        </p>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

/**
 * "Add to my event" on a venue or vendor option. Sends only the listing reference and the chosen
 * package, quantities and extras — the server prices it from the published listing. What a person can
 * do depends on their role in that event; nothing here books or pays.
 */
export function AddToWorkspace(props: AddToWorkspaceProps) {
  const plan = usePlanning();
  if (plan) return <AddToPlanningEvent {...props} />;
  return <AddToAnyEvent {...props} />;
}

function AddToAnyEvent({ target, name, category, photo }: AddToWorkspaceProps) {
  const pathname = usePathname();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'closed' });
  const [workspaceId, setWorkspaceId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ message: string; href: string; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = target.source === 'VENUE' ? target.venueId : target.source === 'FLIGHT' ? target.offerId : target.optionSlug;

  async function open() {
    // The cookie comes and goes with the session: without it the request could only be refused.
    if (!readCookie(COOKIES.csrf)) return setLoaded({ state: 'signed-out' });
    setLoaded({ state: 'loading' });
    try {
      const all = await workspaceApi.list();
      const usable = all.filter((w) => w.status === 'ACTIVE' && w.role !== 'VIEWER');
      setWorkspaceId(usable[0]?.id ?? '');
      setLoaded({ state: 'ready', workspaces: usable });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setLoaded({ state: 'signed-out' });
      else {
        setError(userMessageFor(e));
        setLoaded({ state: 'closed' });
      }
    }
  }

  if (loaded.state === 'closed' || loaded.state === 'loading') {
    return (
      <div className="ws-add">
        <button type="button" className="button button--primary button--block" onClick={() => void open()} disabled={loaded.state === 'loading'}>
          {loaded.state === 'loading' ? 'Loading your events…' : 'Add to my event'}
        </button>
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    );
  }
  if (loaded.state === 'signed-out') {
    return (
      <div className="ws-add">
        <p className="ws-add__title">Plan with {name}</p>
        <p className="field-hint">Sign in to add it to an event. You can keep browsing without one.</p>
        <Link prefetch={false} href={`/login?next=${encodeURIComponent(pathname)}`} className="button button--primary button--small">Sign in</Link>
      </div>
    );
  }

  const workspace = loaded.workspaces.find((w) => w.id === workspaceId);
  if (!workspace) {
    return (
      <div className="ws-add">
        <p className="ws-add__title">No event to add it to yet</p>
        <Link prefetch={false} href="/my-events/new" className="button button--primary button--small">Start planning an event</Link>
      </div>
    );
  }
  const can = (a: string) => workspace.actions.includes(a as WorkspaceCard['actions'][number]);
  const item = itemFor(target);

  async function run(kind: Kind) {
    if (!workspace) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      if (kind === 'IDEA') {
        if (!photo) return;
        await workspaceApi.addIdea(workspace.id, { kind: 'MARKETPLACE_PHOTO', imageUrl: photo.url, title: name, category, sourceHref: pathname });
        setDone({ message: `Photo saved to ideas in ${workspace.name}`, href: `/my-events/${workspace.id}/ideas`, label: 'Open ideas' });
        return;
      }
      if (!item) return;
      if (kind === 'SUGGEST') {
        if (item.source === 'FLIGHT') return; // saved from inside the event only
        await workspaceApi.suggest(workspace.id, { kind: suggestionKindFor(category), title: `Consider ${name}`, proposal: { type: 'ADD_ITEM', item: { ...item, status: 'SAVED' } } });
        setDone({ message: `Suggested to ${workspace.owner.displayName}`, href: `/my-events/${workspace.id}/people`, label: 'See suggestions' });
      } else {
        await workspaceApi.addItem(workspace.id, { ...item, status: kind });
        setDone({ message: `Added to ${kind === 'SELECTED' ? 'My Choices' : 'Maybe'} in ${workspace.name}`, href: myPlanningHref(workspace.id), label: 'Open in My Planning' });
      }
    } catch (e) {
      setError(workspaceMessageFor(e, userMessageFor));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ws-add" aria-live="polite">
      <div className="field">
        <label htmlFor={`ws-pick-${key}`}>Add to</label>
        <select id={`ws-pick-${key}`} value={workspace.id} onChange={(e) => { setWorkspaceId(e.target.value); setDone(null); }}>
          {loaded.workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </div>
      {!item && <p className="field-hint">Fix the quantities above to add this option.</p>}
      <div className="ws-row">
        {can('plan:decide') && (
          <button type="button" className="button button--primary button--small" disabled={busy || !item} onClick={() => void run('SELECTED')}>Add to My Choices</button>
        )}
        {can('plan:save') && (
          <button type="button" className="button button--secondary button--small" disabled={busy || !item} onClick={() => void run('SAVED')}>Add to Maybe</button>
        )}
        {!can('plan:save') && can('suggestions:create') && (
          <button type="button" className="button button--primary button--small" disabled={busy || !item} onClick={() => void run('SUGGEST')}>Suggest to {workspace.owner.displayName}</button>
        )}
        {photo && can('ideas:create') && (
          <button type="button" className="button button--ghost button--small" disabled={busy} onClick={() => void run('IDEA')}>Save photo to ideas</button>
        )}
      </div>
      <p className="field-hint">The exact listed price comes with it. My Choices count toward your total; Maybe does not. Adding is not booking.</p>
      {done && (
        <p className="notice notice--success" role="status">
          {done.message}. <Link prefetch={false} href={done.href}>{done.label}</Link>
        </p>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
