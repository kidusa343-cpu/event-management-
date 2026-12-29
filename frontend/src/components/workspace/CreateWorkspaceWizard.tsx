'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  LOCATION_KINDS,
  LOCATION_KIND_LABELS,
  WORKSPACE_EVENT_TYPES,
  WORKSPACE_EVENT_TYPE_LABELS,
  type LocationKind,
  type WorkspaceEventType,
} from '@event-platform/shared';
import { Picture } from '@/components/Picture';
import { userMessageFor } from '@/lib/api-client';
import { workspaceApi, workspaceMessageFor } from '@/lib/workspace-api';
import { EVENT_TYPE_BLURBS, EVENT_TYPE_PHOTOS, LOCATION_PHOTOS, WORKSPACE_CURRENCIES, parseAmount } from '@/lib/workspace-format';

const LOCATION_HINTS: Readonly<Record<LocationKind, string>> = {
  HOME: 'At your place',
  OFFICE: 'At work',
  VENUE: 'Find one on the marketplace',
  OTHER: 'Somewhere else — no need to say where yet',
  UNDECIDED: 'Decide later; explore as you go',
};

type Step = 0 | 1 | 2;

/**
 * Three light steps; only the first is required (a name and a type). Every later answer is optional
 * and can be changed from the workspace at any time.
 */
export function CreateWorkspaceWizard() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(0);
  const [type, setType] = useState<WorkspaceEventType | null>(null);
  const [name, setName] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [location, setLocation] = useState<LocationKind>('UNDECIDED');
  const [locationNote, setLocationNote] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [guests, setGuests] = useState('');
  const [budget, setBudget] = useState('');
  const [currency, setCurrency] = useState<string>('ETB');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function firstStepError(): string | null {
    if (!type) return 'Choose the kind of event.';
    if (!name.trim()) return 'Give your event a name.';
    return null;
  }

  async function create() {
    const problem = firstStepError();
    if (problem) {
      setStep(0);
      return setError(problem);
    }
    const budgetMinor = parseAmount(budget);
    if (Number.isNaN(budgetMinor)) return setError('Enter the budget as a number, e.g. 150000.');
    const guestEstimate = guests.trim() ? Number(guests) : null;
    if (guestEstimate !== null && (!Number.isInteger(guestEstimate) || guestEstimate < 1)) return setError('Guests must be a whole number.');
    if (startDate && endDate && endDate < startDate) return setError('The end date must be on or after the start date.');
    setError(null);
    setBusy(true);
    try {
      const w = await workspaceApi.create({
        name: name.trim(),
        eventType: type!,
        ...(type === 'CUSTOM' && customLabel.trim() ? { customTypeLabel: customLabel.trim() } : {}),
        locationKind: location,
        ...(location !== 'UNDECIDED' && locationNote.trim() ? { locationNote: locationNote.trim() } : {}),
        ...(startDate ? { startDate } : {}),
        ...(startDate && endDate ? { endDate } : {}),
        ...(guestEstimate !== null ? { guestEstimate } : {}),
        ...(budgetMinor !== null ? { budgetMinor } : {}),
        currency,
      });
      router.push(`/my-events/${w.id}/overview`);
    } catch (e) {
      setError(workspaceMessageFor(e, userMessageFor));
      setBusy(false);
    }
  }

  function next() {
    const problem = step === 0 ? firstStepError() : null;
    if (problem) return setError(problem);
    setError(null);
    setStep((s) => (s < 2 ? ((s + 1) as Step) : s));
  }

  return (
    <form
      className="ws-wizard"
      aria-label="Start planning"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (step < 2) next();
        else void create();
      }}
    >
      <ol className="ws-wizard__steps" aria-label={`Step ${step + 1} of 3`}>
        {[0, 1, 2].map((i) => <li key={i} data-active={i <= step} />)}
      </ol>

      {step === 0 && (
        <>
          <fieldset className="ws-choices">
            <legend className="visually-hidden">Kind of event</legend>
            {WORKSPACE_EVENT_TYPES.map((t) => (
              <label key={t} className="ws-choice">
                <input type="radio" name="eventType" value={t} checked={type === t} onChange={() => setType(t)} />
                <span className="ws-choice__media"><Picture src={EVENT_TYPE_PHOTOS[t].url} alt="" sizes="(max-width: 600px) 100vw, 260px" /></span>
                <span className="ws-choice__text">
                  <span className="ws-choice__name">{WORKSPACE_EVENT_TYPE_LABELS[t]}</span>
                  <span className="ws-choice__hint">{EVENT_TYPE_BLURBS[t]}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="ws-form__grid">
            <div className="field">
              <label htmlFor="new-name">Name your event</label>
              <input id="new-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. Hana & Dawit’s wedding" required />
            </div>
            {type === 'CUSTOM' && (
              <div className="field">
                <label htmlFor="new-custom">What kind of event? <span className="ws-muted">(optional)</span></label>
                <input id="new-custom" value={customLabel} onChange={(e) => setCustomLabel(e.target.value)} maxLength={60} placeholder="e.g. Baby shower" />
              </div>
            )}
          </div>
        </>
      )}

      {step === 1 && (
        <>
          <h2 className="ws-title">Where will it happen?</h2>
          <fieldset className="ws-choices">
            <legend className="visually-hidden">Location</legend>
            {LOCATION_KINDS.map((k) => (
              <label key={k} className="ws-choice">
                <input type="radio" name="locationKind" value={k} checked={location === k} onChange={() => setLocation(k)} />
                <span className="ws-choice__media"><Picture src={LOCATION_PHOTOS[k].url} alt="" sizes="(max-width: 600px) 100vw, 260px" /></span>
                <span className="ws-choice__text">
                  <span className="ws-choice__name">{LOCATION_KIND_LABELS[k]}</span>
                  <span className="ws-choice__hint">{LOCATION_HINTS[k]}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {location !== 'UNDECIDED' && (
            <div className="field">
              <label htmlFor="new-location-note">Any details? <span className="ws-muted">(optional)</span></label>
              <input id="new-location-note" value={locationNote} onChange={(e) => setLocationNote(e.target.value)} maxLength={200} />
            </div>
          )}
        </>
      )}

      {step === 2 && (
        <>
          <h2 className="ws-title">A few details, if you know them</h2>
          <p className="ws-muted">All optional. Leave anything blank and add it later.</p>
          <div className="ws-form__grid">
            <div className="field">
              <label htmlFor="new-start">Starts</label>
              <input id="new-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="new-end">Ends <span className="ws-muted">(multi-day)</span></label>
              <input id="new-end" type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="new-guests">Guests, roughly</label>
              <input id="new-guests" inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="new-budget">Budget</label>
              <input id="new-budget" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="new-currency">Currency</label>
              <select id="new-currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {WORKSPACE_CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>
        </>
      )}

      {error && <p className="notice notice--error" role="alert">{error}</p>}

      <div className="ws-form__actions">
        {step > 0 && (
          <button type="button" className="button button--ghost" onClick={() => { setError(null); setStep((s) => (s - 1) as Step); }}>Back</button>
        )}
        {step < 2 && <button type="submit" className="button button--primary">Continue</button>}
        {step === 2 && <button type="submit" className="button button--primary" disabled={busy}>{busy ? 'Creating…' : 'Create my event'}</button>}
        {step < 2 && type && name.trim() && (
          <button type="button" className="button button--ghost" disabled={busy} onClick={() => void create()}>Skip the rest and create</button>
        )}
      </div>
    </form>
  );
}
