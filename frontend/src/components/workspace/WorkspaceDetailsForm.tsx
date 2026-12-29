'use client';

import { useState } from 'react';
import {
  LOCATION_KINDS,
  LOCATION_KIND_LABELS,
  WORKSPACE_EVENT_TYPES,
  WORKSPACE_EVENT_TYPE_LABELS,
  type LocationKind,
  type Workspace,
  type WorkspaceEventType,
} from '@event-platform/shared';
import { workspaceApi } from '@/lib/workspace-api';
import { WORKSPACE_CURRENCIES, amountInput, fieldText, parseAmount } from '@/lib/workspace-format';
import { useWorkspace } from './WorkspaceContext';

/** Edit the event's details. Only the name and type are required; everything else can stay open. */
export function WorkspaceDetailsForm({ workspace: w }: { workspace: Workspace }) {
  const { save } = useWorkspace();
  const [type, setType] = useState<WorkspaceEventType>(w.eventType);
  const [location, setLocation] = useState<LocationKind>(w.locationKind);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const budget = parseAmount(String(f.get('budget') ?? ''));
    if (Number.isNaN(budget)) return setError('Enter the budget as a number, e.g. 150000 or 1250.50.');
    const guests = fieldText(f, 'guests');
    const guestEstimate = guests === null ? null : Number(guests);
    if (guestEstimate !== null && (!Number.isInteger(guestEstimate) || guestEstimate < 1)) return setError('Guests must be a whole number.');
    const startDate = fieldText(f, 'startDate');
    const endDate = fieldText(f, 'endDate');
    if (startDate && endDate && endDate < startDate) return setError('The end date must be on or after the start date.');
    setError(null);
    await save(
      () =>
        workspaceApi.update(w.id, {
          version: w.version,
          name: fieldText(f, 'name') ?? w.name,
          eventType: type,
          customTypeLabel: type === 'CUSTOM' ? fieldText(f, 'customTypeLabel') : null,
          locationKind: location,
          locationNote: location === 'UNDECIDED' ? null : fieldText(f, 'locationNote'),
          startDate,
          endDate: startDate ? endDate : null,
          guestEstimate,
          budgetMinor: budget,
          currency: String(f.get('currency') ?? w.currency),
          description: fieldText(f, 'description'),
        }),
      { toast: 'Details saved' },
    );
  }

  return (
    <form className="ws-card ws-form" onSubmit={onSubmit} aria-label="Event details" noValidate>
      <div className="ws-form__grid">
        <div className="field">
          <label htmlFor="ws-name">Event name</label>
          <input id="ws-name" name="name" required maxLength={120} defaultValue={w.name} />
        </div>
        <div className="field">
          <label htmlFor="ws-type">Type of event</label>
          <select id="ws-type" value={type} onChange={(e) => setType(e.target.value as WorkspaceEventType)}>
            {WORKSPACE_EVENT_TYPES.map((t) => <option key={t} value={t}>{WORKSPACE_EVENT_TYPE_LABELS[t]}</option>)}
          </select>
        </div>
        {type === 'CUSTOM' && (
          <div className="field">
            <label htmlFor="ws-custom">Call it</label>
            <input id="ws-custom" name="customTypeLabel" maxLength={60} defaultValue={w.customTypeLabel ?? ''} placeholder="e.g. Baby shower" />
          </div>
        )}
        <div className="field">
          <label htmlFor="ws-location">Where</label>
          <select id="ws-location" value={location} onChange={(e) => setLocation(e.target.value as LocationKind)}>
            {LOCATION_KINDS.map((k) => <option key={k} value={k}>{LOCATION_KIND_LABELS[k]}</option>)}
          </select>
        </div>
        {location !== 'UNDECIDED' && (
          <div className="field">
            <label htmlFor="ws-location-note">Place details <span className="ws-muted">(optional)</span></label>
            <input id="ws-location-note" name="locationNote" maxLength={200} defaultValue={w.locationNote ?? ''} />
          </div>
        )}
        <div className="field">
          <label htmlFor="ws-start">Starts <span className="ws-muted">(optional)</span></label>
          <input id="ws-start" name="startDate" type="date" defaultValue={w.startDate ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="ws-end">Ends <span className="ws-muted">(optional)</span></label>
          <input id="ws-end" name="endDate" type="date" defaultValue={w.endDate ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="ws-guests">Guests, roughly <span className="ws-muted">(optional)</span></label>
          <input id="ws-guests" name="guests" inputMode="numeric" defaultValue={w.guestEstimate ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="ws-budget">Budget <span className="ws-muted">(optional)</span></label>
          <input id="ws-budget" name="budget" inputMode="decimal" defaultValue={amountInput(w.budgetMinor)} />
        </div>
        <div className="field">
          <label htmlFor="ws-currency">Budget currency</label>
          <select id="ws-currency" name="currency" defaultValue={w.currency}>
            {WORKSPACE_CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="ws-description">Notes about the event <span className="ws-muted">(optional)</span></label>
        <textarea id="ws-description" name="description" maxLength={2000} defaultValue={w.description ?? ''} />
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="ws-form__actions">
        <button type="submit" className="button button--primary">Save details</button>
      </div>
    </form>
  );
}
