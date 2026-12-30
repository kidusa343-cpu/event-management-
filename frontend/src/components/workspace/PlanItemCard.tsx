'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BOOKING_MODES, BOOKING_PERIOD_LABELS, PLAN_CATEGORY_LABELS, bookingWhenLabel, type BookingPeriod, type PlanItem } from '@event-platform/shared';
import { api } from '@/lib/api-client';
import { inWorkspaceHref, workspaceMarketBase } from '@/lib/market-links';
import { formatPrice } from '@/lib/vendor-format';
import { workspaceApi } from '@/lib/workspace-api';
import { amountInput, fieldText, parseAmount, priceLabel, suggestionKindFor } from '@/lib/workspace-format';
import { Amount, ItemBadges, PriceDetails, WsImage } from './PlanBits';
import { useWorkspace } from './WorkspaceContext';

const VENUE_PERIODS = (BOOKING_MODES.VENUES.kind === 'PERIOD' ? BOOKING_MODES.VENUES.periods : []) as readonly BookingPeriod[];

function VenueScheduleForm({ item, onDone }: { item: PlanItem; onDone: () => void }) {
  const { workspace, save } = useWorkspace();
  const s = item.venue?.schedule ?? null;
  const current = s && 'period' in s ? s.period : '';
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="ws-form"
      aria-label={`Date and period for ${item.title}`}
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const date = fieldText(f, 'date');
        const period = fieldText(f, 'period') as BookingPeriod | null;
        const guestCount = Number(fieldText(f, 'guestCount'));
        if (!date || !period || !Number.isInteger(guestCount) || guestCount < 1) return setError('Choose the date, the period and the number of guests.');
        setError(null);
        const r = await save(() => workspaceApi.updateItem(workspace.id, item.id, { version: item.version, venue: { schedule: { date, period, guestCount } } }), { toast: 'Price updated from the venue’s listed rates' });
        if (r) onDone();
      }}
    >
      <div className="ws-form__grid">
        <div className="field"><label htmlFor={`d-${item.id}`}>Date</label><input id={`d-${item.id}`} name="date" type="date" defaultValue={s?.date ?? workspace.startDate ?? ''} required /></div>
        <div className="field">
          <label htmlFor={`p-${item.id}`}>Period</label>
          <select id={`p-${item.id}`} name="period" defaultValue={current} required>
            <option value="" disabled>Choose</option>
            {VENUE_PERIODS.map((p) => <option key={p} value={p}>{BOOKING_PERIOD_LABELS[p]}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor={`g-${item.id}`}>Guests</label><input id={`g-${item.id}`} name="guestCount" inputMode="numeric" defaultValue={s?.guestCount ?? workspace.guestEstimate ?? ''} required /></div>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="ws-form__actions"><button type="submit" className="button button--secondary button--small">Get the listed price</button></div>
    </form>
  );
}

/** "Sat 6 Feb 2027 · Dinner · 80 guests" for a planned venue. */
function venueWhen(item: PlanItem): string | null {
  const s = item.venue?.schedule;
  if (!s) return null;
  const when = 'period' in s ? bookingWhenLabel(s.date, null, s.period) : `${bookingWhenLabel(s.date, null, null)} · ${s.startTime}–${s.endTime}`;
  return `${when} · ${s.guestCount} guests`;
}

function CustomItemForm({ item, onDone }: { item: PlanItem; onDone: () => void }) {
  const { workspace, save } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="ws-form"
      aria-label={`Edit ${item.title}`}
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const amount = parseAmount(String(f.get('amount') ?? ''));
        if (Number.isNaN(amount)) return setError('Enter the amount as a number, or leave it blank if you don’t know it yet.');
        setError(null);
        const r = await save(
          () =>
            workspaceApi.updateItem(workspace.id, item.id, {
              version: item.version,
              title: fieldText(f, 'title') ?? item.title,
              subtitle: fieldText(f, 'subtitle'),
              amountMinor: amount,
              currency: String(f.get('currency') ?? workspace.currency),
            }),
          { toast: 'Saved' },
        );
        if (r) onDone();
      }}
    >
      <div className="ws-form__grid">
        <div className="field"><label htmlFor={`t-${item.id}`}>What</label><input id={`t-${item.id}`} name="title" defaultValue={item.title} maxLength={140} required /></div>
        <div className="field"><label htmlFor={`st-${item.id}`}>Details</label><input id={`st-${item.id}`} name="subtitle" defaultValue={item.subtitle ?? ''} maxLength={200} /></div>
        <div className="field"><label htmlFor={`a-${item.id}`}>Your figure <span className="ws-muted">(blank if unknown)</span></label><input id={`a-${item.id}`} name="amount" inputMode="decimal" defaultValue={amountInput(item.price.totalMinor)} /></div>
        <div className="field"><label htmlFor={`c-${item.id}`}>Currency</label><input id={`c-${item.id}`} name="currency" defaultValue={item.price.currency ?? workspace.currency} maxLength={3} pattern="[A-Z]{3}" /></div>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="ws-form__actions"><button type="submit" className="button button--secondary button--small">Save</button></div>
    </form>
  );
}

/**
 * One saved or chosen place/service. Saving, choosing and booking are different states and are always
 * labelled as such; the price shown is the listing's exact price (or "Awaiting confirmation").
 */
export function PlanItemCard({ item, chosenInCategory }: { item: PlanItem; chosenInCategory: readonly PlanItem[] }) {
  const { workspace, can, save, notify } = useWorkspace();
  const [editing, setEditing] = useState<'notes' | 'details' | null>(null);
  const id = workspace.id;
  const chosen = item.status === 'SELECTED';
  const booked = item.price.status === 'BOOKED';
  const unavailable = item.listingState === 'UNAVAILABLE';
  const canDecide = can('plan:decide');
  const canEdit = can(chosen ? 'plan:decide' : 'plan:save');
  const isFlight = item.source === 'FLIGHT';
  const other = chosenInCategory.filter((c) => c.id !== item.id && c.price.status !== 'BOOKED' && (c.source === 'FLIGHT') === isFlight);
  // Listings open inside this event, so booking or changing them never leaves the workspace.
  const href = item.href ? inWorkspaceHref(item.href, workspaceMarketBase(id)) : null;
  const bookHref = href && canDecide && !booked && !unavailable && item.source !== 'CUSTOM' ? (isFlight ? href : `${href}?plan_item=${item.id}`) : null;
  const cancellable = booked && canDecide && item.booking?.status === 'CONFIRMED';

  async function choose() {
    const r = await save(() => workspaceApi.updateItem(id, item.id, { version: item.version, status: 'SELECTED' }));
    if (r) notify(`${item.title} moved to My Choices`, () => workspaceApi.updateItem(id, item.id, { version: r.version, status: 'SAVED' }));
  }
  async function unchoose() {
    const r = await save(() => workspaceApi.updateItem(id, item.id, { version: item.version, status: 'SAVED' }));
    if (r) notify(`${item.title} moved to Maybe`, () => workspaceApi.updateItem(id, item.id, { version: r.version, status: 'SELECTED' }));
  }
  async function replace(current: PlanItem) {
    const r = await save(() => workspaceApi.replaceItem(id, current.id, item.id, current.version));
    if (r) notify(`${item.title} is in My Choices instead of ${current.title}`);
  }
  async function remove() {
    const r = await save(async () => { await workspaceApi.removeItem(id, item.id, item.version); return true; });
    if (r) notify(`Removed ${item.title}`, () => workspaceApi.restoreItem(id, item.id));
  }
  async function cancelBooking() {
    const b = item.booking;
    if (!b) return;
    if (!window.confirm(`Cancel the booking of ${item.title} for ${b.label}?${isFlight ? '' : ' The date becomes free for others at once.'}`)) return;
    await save(() => api.cancelBooking(b.kind, b.id), { toast: `Booking of ${item.title} cancelled. It stays in your plan at ${isFlight ? 'the price you saved' : 'its listed price'}.` });
  }
  async function suggestChoosing() {
    await save(
      () => workspaceApi.suggest(id, { kind: suggestionKindFor(item.category), title: `Choose ${item.title}`, proposal: { type: 'SELECT_ITEM', itemId: item.id } }),
      { toast: 'Suggestion sent to the owner' },
    );
  }

  return (
    <li className="ws-item" data-status={item.status}>
      <div className="ws-item__media">
        {booked && <span className="ws-item__flag">{item.flight?.sample ? 'Test booking' : 'Booked'}</span>}
        {item.image ? <WsImage url={item.image.url} alt={item.image.alt} sizes="(max-width: 640px) 100vw, 160px" /> : <span className="ws-item__placeholder" aria-hidden="true">{isFlight ? '\u2708\uFE0E' : item.title.slice(0, 1)}</span>}
      </div>
      <div className="ws-item__body">
        <div className="ws-row ws-row--between">
          <div>
            <h4 className="ws-item__title">{href ? <Link prefetch={false} href={href}>{item.title}</Link> : item.title}</h4>
            <p className="ws-muted">
              {[item.providerName, item.subtitle].filter(Boolean).join(' · ') || PLAN_CATEGORY_LABELS[item.category]}
              {item.addedBy && item.addedBy.id !== workspace.owner.id ? ` · added by ${item.addedBy.displayName}` : ''}
            </p>
            {item.location && <p className="ws-item__location">{item.location}</p>}
          </div>
          <Amount price={item.price} />
        </div>
        <ItemBadges item={item} />
        {item.booking && <p className="ws-item__booking">{item.flight?.sample ? 'Test booking' : 'Booked'} for {item.booking.label}</p>}
        {!item.booking && venueWhen(item) && <p className="ws-item__booking ws-item__booking--planned">{venueWhen(item)}</p>}
        {item.details.length > 0 && (
          <ul className="ws-item__details" aria-label={`What ${item.title} includes`}>
            {item.details.slice(0, 6).map((d) => <li key={d}>{d}</li>)}
          </ul>
        )}

        {item.listingState === 'CHANGED' && item.pendingPrice && (
          <div className="ws-alert">
            <p>The listing’s price is now <strong>{item.pendingPrice.totalMinor !== null && item.pendingPrice.currency ? formatPrice(item.pendingPrice.totalMinor, item.pendingPrice.currency) : 'awaiting confirmation'}</strong>. Your saved price stays until {can('prices:accept') ? 'you accept the new one' : 'the owner accepts the new one'}.</p>
            {can('prices:accept') && (
              <button type="button" className="button button--small button--secondary" onClick={() => void save(() => workspaceApi.acceptPrice(id, item.id, item.version), { toast: 'New price accepted' })}>
                Accept new price
              </button>
            )}
          </div>
        )}
        {unavailable && <p className="ws-alert ws-alert--danger">This listing is no longer available. It stays in your plan with its saved details, but it can’t be chosen.</p>}

        <details className="ws-more">
          <summary>Price details</summary>
          <PriceDetails price={item.price} totalLabel={priceLabel(item)} />
          {isFlight && !item.flight?.sample && item.price.note && <p className="ws-muted">{item.price.note}</p>}
          {item.price.pricedAt && <p className="ws-muted">{isFlight ? 'Price found on' : 'Price taken from the listing on'} {new Date(item.price.pricedAt).toLocaleDateString('en-GB', { timeZone: 'UTC' })}.</p>}
        </details>

        {item.notes && editing !== 'notes' && <p className="ws-idea__note">{item.notes}</p>}

        {editing === 'notes' && (
          <form
            className="ws-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await save(() => workspaceApi.updateItem(id, item.id, { version: item.version, notes: fieldText(new FormData(e.currentTarget), 'notes') }));
              if (r) setEditing(null);
            }}
          >
            <div className="field">
              <label htmlFor={`n-${item.id}`}>Notes</label>
              <textarea id={`n-${item.id}`} name="notes" defaultValue={item.notes ?? ''} maxLength={2000} />
            </div>
            <div className="ws-form__actions">
              <button type="submit" className="button button--secondary button--small">Save notes</button>
              <button type="button" className="button button--ghost button--small" onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </form>
        )}
        {editing === 'details' && item.source === 'VENUE' && <VenueScheduleForm item={item} onDone={() => setEditing(null)} />}
        {editing === 'details' && item.source === 'CUSTOM' && <CustomItemForm item={item} onDone={() => setEditing(null)} />}

        <div className="ws-row">
          {!chosen && canDecide && !unavailable && (
            <button type="button" className="button button--primary button--small" onClick={() => void choose()}>Move to My Choices</button>
          )}
          {!chosen && canDecide && !unavailable && other.length === 1 && (
            <button type="button" className="button button--secondary button--small" onClick={() => void replace(other[0]!)}>Use instead of {other[0]!.title}</button>
          )}
          {!chosen && !canDecide && can('suggestions:create') && !unavailable && (
            <button type="button" className="button button--secondary button--small" onClick={() => void suggestChoosing()}>Suggest for My Choices</button>
          )}
          {chosen && canDecide && !booked && (
            <button type="button" className="button button--ghost button--small" onClick={() => void unchoose()}>Move to Maybe</button>
          )}
          {bookHref && <Link prefetch={false} href={bookHref} className="button button--secondary button--small">Book</Link>}
          {href && !bookHref && <Link prefetch={false} href={href} className="button button--ghost button--small">{isFlight ? 'View flight' : 'View listing'}</Link>}
          {cancellable && <button type="button" className="button button--ghost button--small ws-item__cancel" onClick={() => void cancelBooking()}>Cancel booking</button>}
          {canEdit && !booked && (item.source === 'VENUE' || item.source === 'CUSTOM') && editing !== 'details' && (
            <button type="button" className="button button--ghost button--small" onClick={() => setEditing('details')}>
              {item.source === 'VENUE' ? (item.venue?.schedule ? 'Change date & period' : 'Set date & period') : 'Edit'}
            </button>
          )}
          {can('plan:save') && editing !== 'notes' && (
            <button type="button" className="button button--ghost button--small" onClick={() => setEditing('notes')}>{item.notes ? 'Edit notes' : 'Add notes'}</button>
          )}
          {item.image && item.source !== 'CUSTOM' && can('ideas:create') && (
            <button
              type="button"
              className="link-button"
              onClick={() => void save(() => workspaceApi.addIdea(id, { kind: 'MARKETPLACE_PHOTO', imageUrl: item.image!.url, title: item.title, category: item.category, sourceHref: item.href }), { toast: 'Photo saved to ideas', refresh: false })}
            >
              Save photo to ideas
            </button>
          )}
          {canEdit && !booked && (
            <button type="button" className="link-button" onClick={() => void remove()}>Remove</button>
          )}
        </div>
      </div>
    </li>
  );
}
