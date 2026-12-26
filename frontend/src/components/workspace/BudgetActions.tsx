'use client';

import { useState } from 'react';
import type { PlanItem } from '@event-platform/shared';
import { formatMoney } from '@/lib/format';
import { workspaceApi } from '@/lib/workspace-api';
import { fieldText, parseAmount, shortDate } from '@/lib/workspace-format';
import { useWorkspace } from './WorkspaceContext';

export function AcceptPriceButton({ item }: { item: PlanItem }) {
  const { workspace, can, save } = useWorkspace();
  if (!can('prices:accept')) return <span className="ws-muted">Waiting for the owner to review</span>;
  return (
    <button type="button" className="button button--secondary button--small" onClick={() => void save(() => workspaceApi.acceptPrice(workspace.id, item.id, item.version), { toast: 'New price accepted' })}>
      Accept new price
    </button>
  );
}

export interface OwnBooking {
  id: string;
  venueName: string;
  startsAt: string;
  totalMinor: number;
  currency: string;
}

/**
 * Links one of the owner's own confirmed venue bookings to a chosen venue, so the agreed price is
 * kept. This never creates, changes or pays for a booking.
 */
export function LinkBooking({ item, bookings }: { item: PlanItem; bookings: readonly OwnBooking[] }) {
  const { workspace, save } = useWorkspace();
  if (item.booking) {
    return (
      <button type="button" className="link-button" onClick={() => void save(() => workspaceApi.updateItem(workspace.id, item.id, { version: item.version, bookingId: null }), { toast: 'Booking unlinked; the listed price applies again' })}>
        Unlink booking
      </button>
    );
  }
  if (bookings.length === 0) return null;
  return (
    <form
      className="ws-row"
      onSubmit={(e) => {
        e.preventDefault();
        const bookingId = fieldText(new FormData(e.currentTarget), 'bookingId');
        if (bookingId) void save(() => workspaceApi.updateItem(workspace.id, item.id, { version: item.version, bookingId }), { toast: 'Booking linked; its agreed price is kept' });
      }}
    >
      <label className="visually-hidden" htmlFor={`b-${item.id}`}>Your confirmed booking</label>
      <select id={`b-${item.id}`} name="bookingId" className="ws-task__status">
        {bookings.map((b) => <option key={b.id} value={b.id}>{shortDate(b.startsAt)} · {formatMoney(b.totalMinor, b.currency)}</option>)}
      </select>
      <button type="submit" className="button button--ghost button--small">Link my confirmed booking</button>
    </form>
  );
}

/** Collaborators can propose a budget; only the owner sets it. */
export function SuggestBudget() {
  const { workspace, can, save } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  if (can('workspace:manage') || !can('suggestions:create')) return null;
  return (
    <details className="ws-more">
      <summary>Suggest a budget</summary>
      <form
        className="ws-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const amount = parseAmount(String(f.get('amount') ?? ''));
          if (amount === null || Number.isNaN(amount)) return setError('Enter an amount.');
          setError(null);
          await save(
            () => workspaceApi.suggest(workspace.id, { kind: 'BUDGET', title: `Set the budget to ${formatMoney(amount, workspace.currency)}`, reason: fieldText(f, 'reason'), proposal: { type: 'BUDGET', budgetMinor: amount, currency: workspace.currency } }),
            { toast: 'Suggestion sent to the owner' },
          );
        }}
      >
        <div className="ws-form__grid">
          <div className="field"><label htmlFor="sb-amount">Amount in {workspace.currency}</label><input id="sb-amount" name="amount" inputMode="decimal" required /></div>
          <div className="field"><label htmlFor="sb-reason">Why <span className="ws-muted">(optional)</span></label><input id="sb-reason" name="reason" maxLength={2000} /></div>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="ws-form__actions"><button type="submit" className="button button--secondary button--small">Send suggestion</button></div>
      </form>
    </details>
  );
}
